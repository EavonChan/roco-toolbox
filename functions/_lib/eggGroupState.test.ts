// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EGG_GROUP_STATE_MAX_BYTES,
  EggGroupStateCapacityError,
  createGroupState,
  loadGroupState,
  loadGroupStates,
  planGroupStateSave,
  saveGroupState,
  serializeEggStateMeta,
} from './eggGroupState';
import { createDemand } from '../../src/shared/eggMatching';
import {
  emptyEggWorkflow,
  type EggWorkflowState,
  type PublishedEggLine,
  type WorkflowEgg,
  type WorkflowTrade,
} from '../../src/shared/eggWorkflow';
import { asD1, openFullDb, type SqliteDatabase } from './market/testing/sqliteD1';

/**
 * 2026-12-18 蛋仓状态拆表：真 SQLite 跑 layer + migration。
 * 关键证据：2208 颗蛋能无损 roundtrip、meta 行不再线性膨胀、旧 state 迁移可重跑、
 * 空/非法 state 不炸、CAS 冲突语义不变、容量保护仍有效。
 */

const NOW = Date.UTC(2026, 11, 18, 0, 0, 0);
const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_SQL = readFileSync(path.resolve(here, '../migrations/2026-12-18-egg-state-split.sql'), 'utf8');
const SCHEMA_SQL = readFileSync(path.resolve(here, '../schema.sql'), 'utf8');

const eggOf = (
  id: string,
  accountId = 'acc-seller',
  gameAccountKey = 'uid:100001',
  overrides: Partial<WorkflowEgg> = {},
): WorkflowEgg => ({
  id,
  accountId,
  gameAccountKey,
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'self-bred',
  confidence: 'manual',
  status: 'available',
  kind: 'ordinary',
  listed: false,
  location: 'bag',
  labelSource: 'manual',
  ...overrides,
});

const lineOf = (id: string, accountId = 'acc-seller'): PublishedEggLine => ({
  id,
  accountId,
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  gameAccountKey: 'uid:100001',
  motherId: 'm1',
  fatherId: 'f1',
});

const stateWith = (eggs: WorkflowEgg[], overrides: Partial<EggWorkflowState> = {}): EggWorkflowState => {
  const trade: WorkflowTrade = {
    id: 'trade-1',
    groupId: 'g1',
    demandId: 'demand-1',
    supplierAccountId: 'acc-seller',
    demanderAccountId: 'acc-buyer',
    give: eggOf('give', 'acc-seller'),
    receive: eggOf('receive', 'acc-buyer'),
    type: 'spot',
    status: 'proposed',
    placed: false,
    createdAt: NOW,
  };
  return {
    ...emptyEggWorkflow(),
    eggs,
    demands: [createDemand({
      id: 'demand-1',
      groupId: 'g1',
      demanderAccountId: 'acc-seller',
      eggGameId: 3001,
      natures: ['平和'],
      body: '大块头',
      voice: '婉转声',
      quantity: 1,
    })],
    trades: [trade],
    lines: [lineOf('line-1')],
    watermarks: { '["acc-seller","uid:100001","bag"]': NOW },
    orders: { '["acc-seller"]': ['egg-0'] },
    ...overrides,
  };
};

const blockOf = (sql: string): string => {
  const startMarker = '-- >>> egg-state-split (2026-12-18)';
  const endMarker = '-- <<< egg-state-split (2026-12-18)';
  const normalized = sql.replace(/\r\n/g, '\n');
  const start = normalized.indexOf(startMarker);
  const end = normalized.indexOf(endMarker);
  if (start < 0 || end < 0 || end < start) throw new Error('egg-state-split 区块缺失');
  return normalized.slice(start, end + endMarker.length);
};

/** 模拟拆表前的库：完整 schema 里去掉子表，只留旧 state_json(含 eggs)。 */
const openPreSplitDb = (): SqliteDatabase => {
  const db = openFullDb();
  db.exec('DROP TABLE IF EXISTS egg_matching_group_eggs;');
  return db;
};

const insertLegacyGroup = (db: SqliteDatabase, groupId: string, stateJson: string, version = 0): void => {
  db.prepare(
    `INSERT INTO egg_matching_groups (group_id, version, state_json, mutation_id, updated_at)
     VALUES (?, ?, ?, '', ?)`,
  ).run(groupId, version, stateJson, NOW);
};

describe('存取层：2208 颗蛋 roundtrip', () => {
  test('2208 颗蛋按原顺序无损读写，meta 完整，state_json 行远小于 2MB', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const eggs = Array.from({ length: 2208 }, (_, index) => eggOf(
      `egg-${index}`,
      index % 2 === 0 ? 'acc-seller' : 'acc-buyer',
      index % 2 === 0 ? 'uid:100001' : 'uid:200002',
    ));
    const state = stateWith(eggs);
    expect(await createGroupState(d1, { groupId: 'g1', state, now: NOW })).toBe(true);

    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded).not.toBeNull();
    expect(loaded!.state.eggs).toHaveLength(2208);
    expect(loaded!.state.eggs.map((egg) => egg.id)).toEqual(eggs.map((egg) => egg.id));
    expect(loaded!.state.eggs.map((egg) => egg.accountId)).toEqual(eggs.map((egg) => egg.accountId));
    expect(loaded!.eggSnapshots.size).toBe(2208);
    expect(loaded!.state.demands).toEqual(state.demands);
    expect(loaded!.state.trades).toEqual(state.trades);
    expect(loaded!.state.lines).toEqual(state.lines);
    expect(loaded!.state.watermarks).toEqual(state.watermarks);
    expect(loaded!.state.orders).toEqual(state.orders);

    const metaRow = db
      .prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'")
      .get() as { state_json: string };
    expect(metaRow.state_json.length).toBeLessThan(100_000);
    expect(metaRow.state_json.length).toBeLessThan(EGG_GROUP_STATE_MAX_BYTES);
    expect(JSON.parse(metaRow.state_json)).not.toHaveProperty('eggs');
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(2208);
    const first = db
      .prepare("SELECT ord FROM egg_matching_group_eggs WHERE group_id = 'g1' AND egg_id = 'egg-0'")
      .get() as { ord: number };
    expect(Number(first.ord)).toBe(0);
    db.close();
  });

  test('includeEggs:false 只读 meta，不查子表', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    await createGroupState(d1, { groupId: 'g1', state: stateWith([eggOf('egg-0')]), now: NOW });
    const meta = await loadGroupState(d1, 'g1', { includeEggs: false });
    expect(meta?.state.eggs).toEqual([]);
    expect(meta?.eggSnapshots.size).toBe(0);
    expect(meta?.state.trades).toHaveLength(1);
    const many = await loadGroupStates(d1, ['g1'], { includeEggs: false });
    expect(many.get('g1')?.state.eggs).toEqual([]);
    db.close();
  });
});

describe('存取层：diff 写回 / 顺序 / CAS / 容量', () => {
  test('只写变化的蛋：改一颗 + 删一颗 + 追加一颗，未变的 ord 不重排', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    await createGroupState(d1, {
      groupId: 'g1',
      state: stateWith([eggOf('egg-0'), eggOf('egg-1'), eggOf('egg-2')]),
      now: NOW,
    });
    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded).not.toBeNull();
    loaded!.state.eggs[0].nature = '固执';
    loaded!.state.eggs.splice(1, 1);
    loaded!.state.eggs.push(eggOf('egg-new'));
    const saved = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: loaded!.version,
      previousSnapshots: loaded!.eggSnapshots,
      nextState: loaded!.state,
      now: NOW + 1000,
    });
    expect(saved.saved).toBe(true);
    expect(saved.version).toBe(1);
    expect(saved.upsertedEggs).toBe(2);
    expect(saved.deletedEggs).toBe(1);

    const reloaded = await loadGroupState(d1, 'g1');
    expect(reloaded!.state.eggs.map((egg) => egg.id)).toEqual(['egg-0', 'egg-2', 'egg-new']);
    const ords = db
      .prepare("SELECT egg_id, ord FROM egg_matching_group_eggs WHERE group_id = 'g1' ORDER BY ord")
      .all() as Array<{ egg_id: string; ord: number }>;
    expect(ords.map((row) => [row.egg_id, Number(row.ord)])).toEqual([
      ['egg-0', 0],
      ['egg-2', 2],
      ['egg-new', 3],
    ]);
    db.close();
  });

  test('顺序改变时重新编号，全部蛋仍在', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    await createGroupState(d1, {
      groupId: 'g1',
      state: stateWith([eggOf('egg-0'), eggOf('egg-1'), eggOf('egg-2')]),
      now: NOW,
    });
    const loaded = await loadGroupState(d1, 'g1');
    loaded!.state.eggs.reverse();
    const saved = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: loaded!.version,
      previousSnapshots: loaded!.eggSnapshots,
      nextState: loaded!.state,
      now: NOW + 1000,
    });
    expect(saved.saved).toBe(true);
    const reloaded = await loadGroupState(d1, 'g1');
    expect(reloaded!.state.eggs.map((egg) => egg.id)).toEqual(['egg-2', 'egg-1', 'egg-0']);
    db.close();
  });

  test('CAS：旧 version 写回 saved=false 且不落子表；重读后能写成功', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    await createGroupState(d1, { groupId: 'g1', state: stateWith([eggOf('egg-0')]), now: NOW });
    const first = await loadGroupState(d1, 'g1');
    const second = await loadGroupState(d1, 'g1');
    expect(first!.version).toBe(0);
    expect(second!.version).toBe(0);

    first!.state.eggs[0].nature = '固执';
    const firstSave = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: first!.version,
      previousSnapshots: first!.eggSnapshots,
      nextState: first!.state,
      now: NOW + 1000,
    });
    expect(firstSave.saved).toBe(true);

    second!.state.eggs[0].voice = '-100';
    const staleSave = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: second!.version,
      previousSnapshots: second!.eggSnapshots,
      nextState: second!.state,
      now: NOW + 2000,
    });
    expect(staleSave.saved).toBe(false);
    expect((await loadGroupState(d1, 'g1'))!.state.eggs[0].voice).toBe('婉转声');

    const latest = await loadGroupState(d1, 'g1');
    latest!.state.eggs[0].voice = '-100';
    const retry = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: latest!.version,
      previousSnapshots: latest!.eggSnapshots,
      nextState: latest!.state,
      now: NOW + 3000,
    });
    expect(retry.saved).toBe(true);
    const final = await loadGroupState(d1, 'g1');
    expect(final!.state.eggs[0]).toMatchObject({ nature: '固执', voice: '-100' });
    db.close();
  });

  test('meta 超过 1.9MB 容量保护：抛 EggGroupStateCapacityError', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const lines = Array.from({ length: 15_000 }, (_, index) => lineOf(`line-${index}`));
    const huge = stateWith([], { lines });
    expect(serializeEggStateMeta(huge).length).toBeGreaterThan(EGG_GROUP_STATE_MAX_BYTES);
    expect(() => planGroupStateSave(d1, {
      groupId: 'g1',
      expectedVersion: 0,
      previousSnapshots: new Map(),
      nextState: huge,
      now: NOW,
    })).toThrow(EggGroupStateCapacityError);
    db.close();
  });
});

describe('RV-124：旧结构（meta 仍有 $.eggs）保存不能丢蛋', () => {
  for (const count of [1, 3]) {
    test(`旧结构 ${count} 颗：load 读到、无变化 save 也全量落子表`, async () => {
      const db = openFullDb();
      const d1 = asD1(db);
      const eggs = Array.from({ length: count }, (_, index) => eggOf(`legacy-${index}`));
      const meta = stateWith([]);
      insertLegacyGroup(db, 'g1', JSON.stringify({ ...meta, eggs }), 2);

      const loaded = await loadGroupState(d1, 'g1');
      expect(loaded).not.toBeNull();
      expect(loaded!.state.eggs.map((egg) => egg.id)).toEqual(eggs.map((egg) => egg.id));

      const saved = await saveGroupState(d1, {
        groupId: 'g1',
        expectedVersion: loaded!.version,
        previousSnapshots: loaded!.eggSnapshots,
        nextState: loaded!.state,
        now: NOW + 1000,
      });
      expect(saved.saved).toBe(true);
      expect(saved.version).toBe(3);
      expect(saved.upsertedEggs).toBe(count);
      expect(saved.deletedEggs).toBe(0);

      const rows = db
        .prepare("SELECT egg_id, ord FROM egg_matching_group_eggs WHERE group_id = 'g1' ORDER BY ord")
        .all() as Array<{ egg_id: string; ord: number }>;
      expect(rows.map((row) => [row.egg_id, Number(row.ord)])).toEqual(
        eggs.map((egg, index) => [egg.id, index]),
      );
      const metaAfter = JSON.parse(
        (db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string }).state_json,
      ) as Record<string, unknown>;
      expect(metaAfter).not.toHaveProperty('eggs');

      const reloaded = await loadGroupState(d1, 'g1');
      expect(reloaded!.state.eggs).toEqual(eggs);
      // 第二次无变化保存是正常空 diff。
      const second = await saveGroupState(d1, {
        groupId: 'g1',
        expectedVersion: reloaded!.version,
        previousSnapshots: reloaded!.eggSnapshots,
        nextState: reloaded!.state,
        now: NOW + 2000,
      });
      expect(second.saved).toBe(true);
      expect(second.upsertedEggs).toBe(0);
      expect(second.deletedEggs).toBe(0);
      db.close();
    });
  }

  test('loadGroupStates 批量路径同样把旧蛋当未落库，保存后子表齐全', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const eggs = [eggOf('legacy-a'), eggOf('legacy-b')];
    insertLegacyGroup(db, 'g1', JSON.stringify({ ...stateWith([]), eggs }), 1);
    const records = await loadGroupStates(d1, ['g1']);
    const record = records.get('g1');
    expect(record?.state.eggs.map((egg) => egg.id)).toEqual(['legacy-a', 'legacy-b']);
    const saved = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: record!.version,
      previousSnapshots: record!.eggSnapshots,
      nextState: record!.state,
      now: NOW + 1000,
    });
    expect(saved.upsertedEggs).toBe(2);
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(2);
    db.close();
  });

  test('子表已有行 + meta 还有旧 $.eggs：两边蛋都保留，meta 多出的蛋下次保存落子表', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const legacy = [eggOf('legacy-a'), eggOf('legacy-b')];
    insertLegacyGroup(db, 'g1', JSON.stringify({ ...stateWith([]), eggs: legacy }), 0);
    db.prepare(
      `INSERT INTO egg_matching_group_eggs (group_id, account_id, egg_id, ord, data_json)
       VALUES ('g1', 'acc-seller', 'legacy-a', 0, ?)`,
    ).run(JSON.stringify(legacy[0]));

    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded!.state.eggs.map((egg) => egg.id)).toEqual(['legacy-a', 'legacy-b']);
    expect(loaded!.eggSnapshots.size).toBe(1);
    const saved = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: loaded!.version,
      previousSnapshots: loaded!.eggSnapshots,
      nextState: loaded!.state,
      now: NOW + 1000,
    });
    expect(saved.upsertedEggs).toBe(1); // legacy-b 首次落子表；legacy-a 已在子表
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(2);
    expect((await loadGroupState(d1, 'g1'))!.state.eggs.map((egg) => egg.id))
      .toEqual(['legacy-a', 'legacy-b']);
    db.close();
  });

  test('旧结构并发冲突：stale save 不落子表，成功后重读再写不丢蛋', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const eggs = [eggOf('legacy-0'), eggOf('legacy-1')];
    insertLegacyGroup(db, 'g1', JSON.stringify({ ...stateWith([]), eggs }), 0);
    const first = await loadGroupState(d1, 'g1');
    const second = await loadGroupState(d1, 'g1');

    first!.state.eggs[0].nature = '固执';
    const firstSave = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: first!.version,
      previousSnapshots: first!.eggSnapshots,
      nextState: first!.state,
      now: NOW + 1000,
    });
    expect(firstSave.saved).toBe(true);
    expect(firstSave.upsertedEggs).toBe(2);

    second!.state.eggs[1].voice = '-100';
    const stale = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: second!.version,
      previousSnapshots: second!.eggSnapshots,
      nextState: second!.state,
      now: NOW + 2000,
    });
    expect(stale.saved).toBe(false);

    const afterFirst = await loadGroupState(d1, 'g1');
    expect(afterFirst!.state.eggs.map((egg) => egg.id)).toEqual(['legacy-0', 'legacy-1']);
    expect(afterFirst!.state.eggs[0].nature).toBe('固执');
    expect(afterFirst!.eggSnapshots.size).toBe(2);

    afterFirst!.state.eggs[1].voice = '-100';
    const retry = await saveGroupState(d1, {
      groupId: 'g1',
      expectedVersion: afterFirst!.version,
      previousSnapshots: afterFirst!.eggSnapshots,
      nextState: afterFirst!.state,
      now: NOW + 3000,
    });
    expect(retry.saved).toBe(true);
    expect(retry.upsertedEggs).toBe(1);
    const final = await loadGroupState(d1, 'g1');
    expect(final!.state.eggs[1].voice).toBe('-100');
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(2);
    db.close();
  });
});

describe('migration SQL：旧 state_json → 子表', () => {
  test('搬鸡蛋保持顺序、移除 $.eggs，可重跑；空/非法 state 不炸', async () => {
    const db = openPreSplitDb();
    const oldEggs = [eggOf('old-0', 'acc-seller', 'uid:100001'), eggOf('old-1', 'acc-buyer', 'uid:200002'), eggOf('old-2')];
    const meta = stateWith([]);
    insertLegacyGroup(db, 'g1', JSON.stringify({ ...meta, eggs: oldEggs }), 3);
    insertLegacyGroup(db, 'g2', '{}');
    insertLegacyGroup(db, 'g3', '');
    insertLegacyGroup(db, 'g4', 'not-json');

    expect(() => db.exec(MIGRATION_SQL)).not.toThrow();
    expect(() => db.exec(MIGRATION_SQL)).not.toThrow();

    const rows = db
      .prepare("SELECT egg_id, ord, account_id FROM egg_matching_group_eggs WHERE group_id = 'g1' ORDER BY ord")
      .all() as Array<{ egg_id: string; ord: number; account_id: string }>;
    expect(rows.map((row) => [row.egg_id, Number(row.ord), row.account_id])).toEqual([
      ['old-0', 0, 'acc-seller'],
      ['old-1', 1, 'acc-buyer'],
      ['old-2', 2, 'acc-seller'],
    ]);
    const metaAfter = JSON.parse(
      (db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string }).state_json,
    ) as Record<string, unknown>;
    expect(metaAfter).not.toHaveProperty('eggs');
    for (const groupId of ['g2', 'g3', 'g4']) {
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = ?')
        .get(groupId) as { n: number };
      expect(Number(count.n), groupId).toBe(0);
    }
    const loaded = await loadGroupState(asD1(db), 'g1');
    expect(loaded?.state.eggs.map((egg) => egg.id)).toEqual(['old-0', 'old-1', 'old-2']);
    expect(loaded?.version).toBe(3);
    db.close();
  });

  test('schema.sql 与 migration 的 egg-state-split 区块逐字一致', () => {
    expect(blockOf(SCHEMA_SQL)).toBe(blockOf(MIGRATION_SQL));
  });

  test('migration 在 2208 颗蛋的旧 state 上无损、顺序不变', async () => {
    const db = openPreSplitDb();
    const eggs = Array.from({ length: 2208 }, (_, index) => eggOf(`old-${index}`));
    const oldState = stateWith(eggs);
    insertLegacyGroup(db, 'g1', JSON.stringify(oldState), 7);
    expect(() => db.exec(MIGRATION_SQL)).not.toThrow();
    const loaded = await loadGroupState(asD1(db), 'g1');
    expect(loaded?.version).toBe(7);
    expect(loaded?.state.eggs).toHaveLength(2208);
    expect(loaded?.state.eggs.map((egg) => egg.id)).toEqual(eggs.map((egg) => egg.id));
    expect(loaded?.state.demands).toEqual(oldState.demands);
    expect(loaded?.state.trades).toEqual(oldState.trades);
    const meta = db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string };
    expect(JSON.parse(meta.state_json)).not.toHaveProperty('eggs');
    db.close();
  });
});
