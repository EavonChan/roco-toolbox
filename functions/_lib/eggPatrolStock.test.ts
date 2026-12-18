// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { recordIngestedHomeEggs, recordProducedPatrolEggs } from './eggPatrolStock';
import { createGroupState, loadGroupState } from './eggGroupState';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../src/shared/eggWorkflow';
import type { IngestedHomeEgg } from '../../src/shared/eggPatrolStock';
import { asD1, openFullDb } from './market/testing/sqliteD1';

/**
 * 2026-12-18 拆表后的巡查 / 机器人入库：
 * 2208 颗蛋的组能继续追加；version 冲突会重读重试；离开判定也写回子表。
 */

const NOW = Date.UTC(2026, 11, 18, 0, 0, 0);

const eggOf = (id: string, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'acc-seller',
  gameAccountKey: 'uid:100001',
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

const stateWith = (eggs: WorkflowEgg[]): EggWorkflowState => ({ ...emptyEggWorkflow(), eggs });

const ingestedEgg: IngestedHomeEgg = {
  eggGameId: 3005,
  egg: {
    actorId: 'new-actor',
    nestId: 'nest-1',
    mother: null,
    fathers: [],
    biologicalParentageConfirmed: true,
  },
};

describe('入库 2208 颗蛋的组', () => {
  test('追加新蛋成功，原顺序不变，meta 行仍很小', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const eggs = Array.from({ length: 2208 }, (_, index) => eggOf(`egg-${index}`));
    await createGroupState(d1, { groupId: 'g1', state: stateWith(eggs), now: NOW });
    const result = await recordIngestedHomeEggs(d1, 'g1', 'acc-seller', '100001', [ingestedEgg], NOW + 1000);
    expect(result).toEqual({ written: 1, labeled: 0 });

    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded?.state.eggs).toHaveLength(2209);
    expect(loaded?.state.eggs[0].id).toBe('egg-0');
    expect(loaded?.state.eggs[2208].location).toBe('home');
    const meta = db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string };
    expect(meta.state_json.length).toBeLessThan(100_000);
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(2209);
    db.close();
  });

  test('version 冲突：第一次 CAS 落空后重读重试，新蛋仍然写入', async () => {
    const db = openFullDb();
    await createGroupState(asD1(db), { groupId: 'g1', state: stateWith([eggOf('egg-0')]), now: NOW });
    const base = asD1(db);
    let injected = false;
    const wrapped = {
      prepare: (sql: string) => base.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        if (!injected) {
          injected = true;
          // 模拟另一个写者在我们读完之后把 version +1。
          db.prepare("UPDATE egg_matching_groups SET version = version + 1 WHERE group_id = 'g1'").run();
        }
        return base.batch(statements);
      },
    } as unknown as D1Database;

    const result = await recordIngestedHomeEggs(wrapped, 'g1', 'acc-seller', '100001', [ingestedEgg], NOW + 1000);
    expect(result).toEqual({ written: 1, labeled: 0 });
    const loaded = await loadGroupState(asD1(db), 'g1');
    expect(loaded?.state.eggs).toHaveLength(2);
    expect(loaded?.state.eggs.some((egg) => egg.location === 'home')).toBe(true);
    expect(loaded?.version).toBe(2);
    db.close();
  });

  test('RV-124：旧结构 meta 有 $.eggs 时首次 ingest 保存不丢旧蛋', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const legacy = [eggOf('legacy-0'), eggOf('legacy-1')];
    db.prepare(
      `INSERT INTO egg_matching_groups (group_id, version, state_json, mutation_id, updated_at)
       VALUES ('g1', 0, ?, '', ?)`,
    ).run(JSON.stringify(stateWith(legacy)), NOW);
    const result = await recordIngestedHomeEggs(d1, 'g1', 'acc-seller', '100001', [ingestedEgg], NOW + 1000);
    expect(result).toEqual({ written: 1, labeled: 0 });
    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded?.state.eggs.map((egg) => egg.id).slice(0, 2)).toEqual(['legacy-0', 'legacy-1']);
    expect(loaded?.state.eggs).toHaveLength(3);
    const meta = db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string };
    expect(JSON.parse(meta.state_json)).not.toHaveProperty('eggs');
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(3);
    db.close();
  });
});

describe('巡查离开判定也走子表', () => {
  test('空 presence 给家园蛋写 leftHomeAt，子表同步更新', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    const homeEgg = eggOf(JSON.stringify(['uid:100001', 'home', 'old-actor']), { location: 'home' });
    await createGroupState(d1, { groupId: 'g1', state: stateWith([homeEgg]), now: NOW });
    const result = await recordProducedPatrolEggs(d1, 'g1', [], NOW + 1000, {
      accountId: 'acc-seller',
      uid: '100001',
      actorIds: [],
    });
    expect(result).toBe(0);
    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded?.state.eggs[0].leftHomeAt).toBe(NOW + 1000);
    expect(loaded?.version).toBe(1);
    db.close();
  });
});
