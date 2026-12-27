// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handleEggBotBridge } from './eggBotBridge';
import { createGroupState, loadGroupState } from './eggGroupState';
import type { Env } from './util';
import { emptyEggWorkflow, type WorkflowEgg } from '../../src/shared/eggWorkflow';
import type { BirthRecord } from '../../src/shared/birthLog';
import { pendingLabelEggIds } from '../../src/shared/eggLabeling';
import { asD1, openFullDb, type SqliteDatabase } from './market/testing/sqliteD1';

const TOKEN = 'test-token-0123456789abcdef';
const NOW = Date.UTC(2026, 11, 18, 0, 0, 0);

const scene = {
  code: 0,
  data: {
    home_scene_info: {
      snapshot_status: 'valid',
      egg_count: 1,
      eggs: [{
        actor_id: 'egg-1',
        nest_furniture_guid: 100,
        mother_candidate: { pet_gid: 'pet-1', pet_cfg_id: 3001, nature: 2, voice: 100 },
        father_candidates: [],
        biological_parentage_confirmed: true,
      }],
      home_pets: [],
    },
  },
};

function ingestRequest(payload: Record<string, unknown>, token = TOKEN): Request {
  return new Request('https://example.com/api/egg-bot/ingest', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

function envFor(db: SqliteDatabase): Env {
  return {
    DB: asD1(db),
    EGG_BOT_BRIDGE_TOKEN: TOKEN,
    CF_PAGES_BRANCH: 'main',
  } as unknown as Env;
}

const payload = { uid: '100001', qqGroupId: '1124313894', botId: '2946301083', scene };

async function openSeededDb(): Promise<SqliteDatabase> {
  const db = openFullDb();
  await createGroupState(asD1(db), { groupId: 'g1', state: emptyEggWorkflow(), now: NOW });
  return db;
}

type SceneEggSpec = {
  actorId: string;
  nestId: string;
  motherSpecies?: number;
  motherNature?: number;
  nestConfigId?: number;
};

/** 可造多颗蛋的完整家园场景（snapshot_status=valid + egg_count 与 eggs 长度一致）。 */
function sceneWithEggs(specs: readonly SceneEggSpec[]) {
  return {
    code: 0,
    data: {
      home_scene_info: {
        snapshot_status: 'valid',
        egg_count: specs.length,
        eggs: specs.map((spec) => ({
          actor_id: spec.actorId,
          nest_furniture_guid: spec.nestId,
          ...(spec.nestConfigId !== undefined ? { nest_furniture_config_id: spec.nestConfigId } : {}),
          mother_candidate: {
            pet_gid: `mother-${spec.actorId}`,
            pet_cfg_id: spec.motherSpecies ?? 3001,
            nature: spec.motherNature ?? 2,
            voice: 100,
          },
          father_candidates: [{
            pet_gid: `father-${spec.actorId}`,
            pet_cfg_id: 3004,
            nature: 2,
            voice: 100,
          }],
          biological_parentage_confirmed: true,
        })),
        home_pets: specs.flatMap((spec) => [
          { pet_gid: `mother-${spec.actorId}`, pet_cfg_id: spec.motherSpecies ?? 3001, weight: 55_348, height: 60 },
          { pet_gid: `father-${spec.actorId}`, pet_cfg_id: 3004, weight: 30_257, height: 65 },
        ]),
        breeding_pairs: [],
      },
    },
  };
}

const bagEgg = (id: string, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'acc-seller',
  gameAccountKey: 'uid:100001',
  eggGameId: 3001,
  nature: '',
  body: 'unknown',
  voice: 'unknown',
  provenance: 'self-bred',
  confidence: 'unknown',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'unknown',
  ...overrides,
});

const takenRecord = (id: string, motherId: string, motherNature: string): BirthRecord => ({
  id,
  accountId: 'acc-seller',
  gameAccountKey: 'uid:100001',
  eggGameId: 3001,
  actorId: `actor-${id}`,
  nestKey: `nest-${id}`,
  parents: {
    mother: { id: motherId, gameId: 3001, name: '', nature: motherNature, body: '大块头', voice: '+100' },
    fathers: [{ id: `father-${id}`, gameId: 3004, name: '', nature: '固执', body: '大块头', voice: '+100' }],
    confirmed: true,
  },
  firstSeenAt: 10,
  lastConfirmedAt: 20,
  takenAt: 20,
  takenAtSource: 'patrol',
  takenAtApprox: true,
});

describe('egg-bot ingest（状态拆表后）', () => {
  test('adds a reported home egg into the group stock（写入子表，meta 不再含 eggs）', async () => {
    const db = await openSeededDb();
    const response = await handleEggBotBridge(ingestRequest(payload), envFor(db), 1000);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, written: 1, seen: 1 });

    const meta = db
      .prepare("SELECT version, state_json FROM egg_matching_groups WHERE group_id = 'g1'")
      .get() as { version: number; state_json: string };
    expect(Number(meta.version)).toBe(1);
    expect(JSON.parse(meta.state_json)).not.toHaveProperty('eggs');
    const rows = db
      .prepare("SELECT account_id, egg_id, data_json FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .all() as Array<{ account_id: string; egg_id: string; data_json: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].account_id).toBe('acc-seller');
    expect(JSON.parse(rows[0].data_json)).toMatchObject({
      id: JSON.stringify(['uid:100001', 'home', 'egg-1']),
      accountId: 'acc-seller',
      gameAccountKey: 'uid:100001',
      eggGameId: 3001,
      location: 'home',
      provenance: 'self-bred',
    });
    db.close();
  });

  test('reporting the same scene again writes nothing（version 不 +1）', async () => {
    const db = await openSeededDb();
    const first = await handleEggBotBridge(ingestRequest(payload), envFor(db), 1000);
    expect(await first.json()).toMatchObject({ ok: true, written: 1 });
    const second = await handleEggBotBridge(ingestRequest(payload), envFor(db), 1000 + 60_000);
    expect(await second.json()).toMatchObject({ ok: true, written: 0 });
    const meta = db
      .prepare("SELECT version FROM egg_matching_groups WHERE group_id = 'g1'")
      .get() as { version: number };
    expect(Number(meta.version)).toBe(1);
    db.close();
  });

  test('an unbound uid returns a readable reason instead of failing', async () => {
    const db = await openSeededDb();
    const response = await handleEggBotBridge(
      ingestRequest({ ...payload, uid: '999999' }),
      envFor(db),
      1000,
    );
    expect(response.status).toBe(200);
    const body = await response.json() as { ok: boolean; code: string; error: string };
    expect(body).toMatchObject({
      ok: false,
      code: 'uid-unbound',
      error: '这个游戏号还没同步到你的小布助手账号',
    });
    expect(body.error).not.toContain('小组');
    db.close();
  });

  test('小组下线：UID 只在其它旧组有记录，也能同步（不再要求是本组成员）', async () => {
    const db = await openSeededDb();
    db.prepare(
      `INSERT INTO mother_group_accounts
       (group_id, game_account_key, member_account_id, account_name, source_exported_at, egg_game_ids)
       VALUES ('g-other', 'uid:400004', 'acc-other', '路人阿丙', '2026-12-07T00:00:00.000Z', '[]')`,
    ).run();
    const response = await handleEggBotBridge(
      ingestRequest({ ...payload, uid: '400004' }),
      envFor(db),
      1000,
    );
    expect(await response.json()).toMatchObject({ ok: true, written: 1, seen: 1 });
    const row = db
      .prepare("SELECT account_id FROM egg_matching_group_eggs WHERE group_id = 'g1' AND egg_id LIKE '[\"uid:400004\",%'")
      .get() as { account_id: string } | undefined;
    expect(row?.account_id).toBe('acc-other');
    db.close();
  });

  test('账号资源表里有归属的 UID 可直接同步（不依赖旧组成员表）', async () => {
    const db = await openSeededDb();
    db.prepare(
      `INSERT INTO account_resources
       (game_account_key, owner_account_id, account_name, source_exported_at, egg_game_ids, lines_json, source_group_id, source_published_at, updated_at)
       VALUES ('uid:400005', 'acc-buyer', '买家阿乙', '2026-12-07T00:00:00.000Z', '[]', NULL, NULL, NULL, ?)`,
    ).run(NOW);
    const response = await handleEggBotBridge(
      ingestRequest({ ...payload, uid: '400005' }),
      envFor(db),
      1000,
    );
    expect(await response.json()).toMatchObject({ ok: true, written: 1, seen: 1 });
    const row = db
      .prepare("SELECT account_id FROM egg_matching_group_eggs WHERE group_id = 'g1' AND egg_id LIKE '[\"uid:400005\",%'")
      .get() as { account_id: string } | undefined;
    expect(row?.account_id).toBe('acc-buyer');
    db.close();
  });

  test('a group that has not bound the bot is rejected', async () => {
    const db = await openSeededDb();
    const response = await handleEggBotBridge(
      ingestRequest({ ...payload, qqGroupId: '9999999999' }),
      envFor(db),
      1000,
    );
    expect(await response.json()).toMatchObject({
      ok: false,
      code: 'group-unbound',
      error: expect.stringContaining('接入'),
    });
    db.close();
  });

  test('a wrong bridge token is rejected before touching the DB', async () => {
    const db = await openSeededDb();
    const response = await handleEggBotBridge(ingestRequest(payload, 'wrong-token'), envFor(db), 1000);
    expect(response.status).toBe(401);
    db.close();
  });

  test('ingest 状态乐观锁冲突：返回 409 conflict 结构化 JSON', async () => {
    const db = await openSeededDb();
    const base = asD1(db);
    const wrapped = {
      prepare: (sql: string) => base.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        db.prepare("UPDATE egg_matching_groups SET version = version + 1 WHERE group_id = 'g1'").run();
        return base.batch(statements);
      },
    } as unknown as D1Database;
    const env = { ...envFor(db), DB: wrapped } as unknown as Env;
    const response = await handleEggBotBridge(ingestRequest(payload), env, 1000);
    expect(response.status).toBe(409);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeTruthy();
    expect(await response.json()).toEqual({
      ok: false,
      code: 'conflict',
      error: '蛋仓正在更新，请稍后重试',
    });
    db.close();
  });

  test('S32 容量路径：meta 超过 1.9MB 时 ingest 仍返回 200 stock-full，不写库', async () => {
    const db = openFullDb();
    const lines = Array.from({ length: 15_000 }, (_, index) => ({
      id: `line-${index}`,
      accountId: 'acc-seller',
      eggGameId: 3001,
      nature: '平和',
      body: '大块头',
      voice: '婉转声',
      gameAccountKey: 'uid:100001',
      motherId: 'm1',
      fatherId: 'f1',
    }));
    const huge: Record<string, unknown> = { ...emptyEggWorkflow(), lines };
    delete huge.eggs;
    const hugeJson = JSON.stringify(huge);
    expect(hugeJson.length).toBeGreaterThan(1_900_000);
    db.prepare(
      `INSERT INTO egg_matching_groups (group_id, version, state_json, mutation_id, updated_at)
       VALUES ('g1', 0, ?, '', ?)`,
    ).run(hugeJson, NOW);

    const response = await handleEggBotBridge(ingestRequest(payload), envFor(db), 1000);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: false,
      code: 'stock-full',
      error: '蛋仓数据已满，请联系管理员清理',
    });
    const meta = db
      .prepare("SELECT version, state_json FROM egg_matching_groups WHERE group_id = 'g1'")
      .get() as { version: number; state_json: string };
    expect(Number(meta.version)).toBe(0);
    expect(meta.state_json).toBe(hugeJson);
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'")
      .get() as { n: number };
    expect(Number(count.n)).toBe(0);
    db.close();
  });

  /* ---------------- 2026-12-18 生蛋记录 + 自动标注 ---------------- */

  test('ingest 新场景 4 颗：meta birthLog 4 条、子表 4 行；同场景不重复，31 分钟后刷新 lastConfirmedAt', async () => {
    const db = await openSeededDb();
    const bigPayload = { ...payload, scene: sceneWithEggs([
      { actorId: 'egg-a', nestId: 'nest-a', nestConfigId: 1001072 },
      { actorId: 'egg-b', nestId: 'nest-b' },
      { actorId: 'egg-c', nestId: 'nest-c' },
      { actorId: 'egg-d', nestId: 'nest-d' },
    ]) };

    const first = await handleEggBotBridge(ingestRequest(bigPayload), envFor(db), 1000);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, written: 4, labeled: 0, seen: 4 });

    const loaded = await loadGroupState(asD1(db), 'g1');
    expect(loaded?.state.eggs.filter(egg => egg.location === 'home')).toHaveLength(4);
    expect(loaded?.state.birthLog).toHaveLength(4);
    for (const record of loaded!.state.birthLog!) {
      expect(record).toMatchObject({
        accountId: 'acc-seller',
        gameAccountKey: 'uid:100001',
        eggGameId: 3001,
        firstSeenAt: 1000,
        lastConfirmedAt: 1000,
      });
      expect(record.id).toBe(`birth:${JSON.stringify(['uid:100001', record.actorId, 1000])}`);
      expect(record.parents.mother).toMatchObject({
        id: `mother-${record.actorId}`, gameId: 3001, name: '喵喵',
        heightPercent: 31.82, weightPercent: 100,
      });
      expect(record.parents.fathers?.[0]).toMatchObject({
        id: `father-${record.actorId}`, gameId: 3004, name: '迪莫',
        heightPercent: 45.83, weightPercent: 100,
      });
    }
    expect(loaded?.state.birthLog?.find(record => record.actorId === 'egg-a')?.greenNest).toBe(true);
    expect(loaded?.state.birthLog?.find(record => record.actorId === 'egg-b')?.greenNest).toBe(false);

    const homeEgg = loaded?.state.eggs.find(egg => egg.id === JSON.stringify(['uid:100001', 'home', 'egg-a']));
    expect(homeEgg).toMatchObject({
      greenNest: true,
      parents: {
        mother: { name: '喵喵', heightPercent: 31.82, weightPercent: 100 },
        fathers: [{ name: '迪莫', heightPercent: 45.83, weightPercent: 100 }],
      },
    });

    const meta = db.prepare("SELECT version, state_json FROM egg_matching_groups WHERE group_id = 'g1'")
      .get() as { version: number; state_json: string };
    const metaState = JSON.parse(meta.state_json) as { birthLog?: unknown[]; eggs?: unknown };
    expect(metaState.birthLog).toHaveLength(4);
    expect(metaState.eggs).toBeUndefined();
    expect(Number(meta.version)).toBe(1);
    const rows = db.prepare("SELECT COUNT(*) AS n FROM egg_matching_group_eggs WHERE group_id = 'g1'").get() as { n: number };
    expect(Number(rows.n)).toBe(4);

    // 同一场景 60 秒后再报：不重复新增、不写库（version 不 +1）
    const same = await handleEggBotBridge(ingestRequest(bigPayload), envFor(db), 1000 + 60_000);
    expect(await same.json()).toMatchObject({ ok: true, written: 0, seen: 4 });
    expect(Number((db.prepare("SELECT version FROM egg_matching_groups WHERE group_id = 'g1'").get() as { version: number }).version)).toBe(1);

    // 31 分钟后同场景再报：不重复新增，生蛋记录 lastConfirmedAt 刷新
    const later = await handleEggBotBridge(ingestRequest(bigPayload), envFor(db), 1000 + 31 * 60_000);
    expect(await later.json()).toMatchObject({ ok: true, written: 0, seen: 4 });
    const after = JSON.parse((db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string }).state_json) as { birthLog: Array<Record<string, unknown>> };
    expect(after.birthLog).toHaveLength(4);
    for (const record of after.birthLog) {
      expect(record.firstSeenAt).toBe(1000);
      expect(record.lastConfirmedAt).toBe(1000 + 31 * 60_000);
    }
    db.close();
  });

  test('2026-12-19 ingest 刷新旧 open 生蛋记录：补父母名称与高重，不新建记录', async () => {
    const db = openFullDb();
    const legacy: BirthRecord = {
      id: 'birth:legacy', accountId: 'acc-seller', gameAccountKey: 'uid:100001',
      eggGameId: 3001, actorId: 'egg-a', nestKey: 'nest-a',
      parents: {
        mother: {
          id: 'mother-egg-a', gameId: 3001, name: '', nature: '', body: 'unknown', voice: '', voiceDb: 100,
        },
        fathers: [{
          id: 'father-egg-a', gameId: 3004, name: '', nature: '', body: 'unknown', voice: '', voiceDb: 100,
        }],
        confirmed: true,
      },
      greenNest: false, firstSeenAt: 10, lastConfirmedAt: 10,
    };
    await createGroupState(asD1(db), {
      groupId: 'g1',
      state: { ...emptyEggWorkflow(), birthLog: [legacy] },
      now: NOW,
    });
    const response = await handleEggBotBridge(
      ingestRequest({ ...payload, scene: sceneWithEggs([{ actorId: 'egg-a', nestId: 'nest-a' }]) }),
      envFor(db),
      1000,
    );
    expect(await response.json()).toMatchObject({ ok: true, written: 1, seen: 1 });
    const loaded = await loadGroupState(asD1(db), 'g1');
    expect(loaded?.state.birthLog).toHaveLength(1);
    expect(loaded?.state.birthLog?.[0]).toMatchObject({
      id: 'birth:legacy',
      parents: {
        mother: { name: '喵喵', heightPercent: 31.82, weightPercent: 100 },
        fathers: [{ name: '迪莫', heightPercent: 45.83, weightPercent: 100 }],
      },
    });
    const homeEgg = loaded?.state.eggs.find(egg => egg.location === 'home');
    expect(homeEgg?.parents).toMatchObject({
      mother: { name: '喵喵', heightPercent: 31.82, weightPercent: 100 },
      fathers: [{ name: '迪莫', heightPercent: 45.83, weightPercent: 100 }],
    });
    db.close();
  });

  test('完整场景蛋消失 → birthLog 标已取走；不同 actorId 重现新增；不完整场景不误标', async () => {
    const db = await openSeededDb();
    const firstPayload = { ...payload, scene: sceneWithEggs([{ actorId: 'egg-1', nestId: 'nest-1' }]) };
    const first = await handleEggBotBridge(ingestRequest(firstPayload), envFor(db), 1000);
    expect(await first.json()).toMatchObject({ ok: true, written: 1, seen: 1 });

    // 不完整场景：bridge 直接拒绝，birthLog 不被误标已取走
    const partial = {
      ...payload,
      scene: {
        ...sceneWithEggs([{ actorId: 'egg-1', nestId: 'nest-1' }]),
        data: { home_scene_info: { ...sceneWithEggs([{ actorId: 'egg-1', nestId: 'nest-1' }]).data.home_scene_info, snapshot_status: 'partial' } },
      },
    };
    const rejected = await handleEggBotBridge(ingestRequest(partial), envFor(db), 1500);
    expect(await rejected.json()).toMatchObject({ ok: false, error: '家园场景还没准备好，请稍后再试' });
    expect((await loadGroupState(asD1(db), 'g1'))?.state.birthLog?.[0].takenAt).toBeUndefined();

    // 完整空场景：当前未取走记录标已取走（takenAt 为巡查发现，approx）
    const gone = await handleEggBotBridge(
      ingestRequest({ ...payload, scene: sceneWithEggs([]) }), envFor(db), 2000,
    );
    expect(await gone.json()).toMatchObject({ ok: true, written: 0, labeled: 0, seen: 0 });
    const afterGone = await loadGroupState(asD1(db), 'g1');
    expect(afterGone?.state.birthLog).toHaveLength(1);
    expect(afterGone?.state.birthLog?.[0]).toMatchObject({
      actorId: 'egg-1', takenAt: 2000, takenAtSource: 'patrol', takenAtApprox: true,
    });

    // 同一窝位再来一颗不同 actorId 的蛋：旧记录保留已取走，新记录新建且未取走
    const reborn = await handleEggBotBridge(
      ingestRequest({ ...payload, scene: sceneWithEggs([{ actorId: 'egg-2', nestId: 'nest-1' }]) }), envFor(db), 3000,
    );
    expect(await reborn.json()).toMatchObject({ ok: true, written: 1, seen: 1 });
    const afterReborn = await loadGroupState(asD1(db), 'g1');
    expect(afterReborn?.state.birthLog).toHaveLength(2);
    expect(afterReborn?.state.birthLog?.[0]).toMatchObject({
      actorId: 'egg-1', takenAt: 2000, takenAtSource: 'patrol', takenAtApprox: true,
    });
    expect(afterReborn?.state.birthLog?.[1]).toMatchObject({
      actorId: 'egg-2', eggGameId: 3001, firstSeenAt: 3000, lastConfirmedAt: 3000,
    });
    expect(afterReborn?.state.birthLog?.[1].takenAt).toBeUndefined();
    db.close();
  });

  test('ingest 联动自动标注：候选唯一 → 标背包蛋（system + parents + birthRecordId + matchedEggId），待标注移除', async () => {
    const db = openFullDb();
    const initial = { ...emptyEggWorkflow(), eggs: [bagEgg('bag-1')] };
    await createGroupState(asD1(db), { groupId: 'g1', state: initial, now: NOW });
    const oneEgg = { ...payload, scene: sceneWithEggs([{ actorId: 'egg-auto', nestId: 'nest-auto' }]) };

    const first = await handleEggBotBridge(ingestRequest(oneEgg), envFor(db), 1000);
    expect(await first.json()).toMatchObject({ ok: true, written: 1, labeled: 0, seen: 1 });
    const afterFirst = await loadGroupState(asD1(db), 'g1');
    expect(afterFirst?.state.birthLog).toHaveLength(1);
    expect(afterFirst?.state.birthLog?.[0]).toMatchObject({
      actorId: 'egg-auto', firstSeenAt: 1000, lastConfirmedAt: 1000,
    });
    expect(afterFirst?.state.birthLog?.[0].takenAt).toBeUndefined();
    expect(afterFirst?.state.eggs.find(egg => egg.id === 'bag-1')).toMatchObject({ labelSource: 'unknown' });

    // 下一轮完整空场景：记录标已取走，背包蛋命中唯一候选 → 自动标注
    const gone = await handleEggBotBridge(
      ingestRequest({ ...payload, scene: sceneWithEggs([]) }), envFor(db), 2000,
    );
    expect(await gone.json()).toMatchObject({ ok: true, written: 0, labeled: 1, seen: 0 });
    const after = await loadGroupState(asD1(db), 'g1');
    const record = after!.state.birthLog![0];
    expect(record).toMatchObject({
      takenAt: 2000, takenAtSource: 'patrol', takenAtApprox: true, matchedEggId: 'bag-1',
    });
    const bag = after!.state.eggs.find(egg => egg.id === 'bag-1');
    expect(bag).toMatchObject({
      labelSource: 'system',
      confidence: 'system',
      birthRecordId: record.id,
    });
    expect(bag?.parents?.mother?.id).toBe('mother-egg-auto');
    expect(bag?.nature).not.toBe('');
    expect(pendingLabelEggIds(after!.state, 'acc-seller', 'uid:100001')).not.toContain('bag-1');
    db.close();
  });

  test('ingest 自动标注：候选不唯一仍待标注；手动标注蛋不被覆盖', async () => {
    // 候选不唯一：两条结论冲突的已取走记录 + 一颗未标注背包蛋
    const conflictDb = openFullDb();
    await createGroupState(asD1(conflictDb), {
      groupId: 'g1',
      state: {
        ...emptyEggWorkflow(),
        eggs: [bagEgg('bag-pending')],
        birthLog: [
          takenRecord('r1', 'mother-1', '固执'),
          takenRecord('r2', 'mother-2', '开朗'),
        ],
      },
      now: NOW,
    });
    const pendingResp = await handleEggBotBridge(
      ingestRequest({ ...payload, scene: sceneWithEggs([]) }), envFor(conflictDb), 1000,
    );
    expect(await pendingResp.json()).toMatchObject({ ok: true, written: 0, labeled: 0, seen: 0 });
    const pendingState = await loadGroupState(asD1(conflictDb), 'g1');
    expect(pendingState?.state.eggs.find(egg => egg.id === 'bag-pending')).toMatchObject({ labelSource: 'unknown' });
    expect(pendingState?.state.birthLog?.every(record => record.matchedEggId === undefined)).toBe(true);
    expect(pendingLabelEggIds(pendingState!.state, 'acc-seller', 'uid:100001')).toContain('bag-pending');
    conflictDb.close();

    // 手动标注蛋：即使候选唯一也不能被自动标注覆盖
    const manualDb = openFullDb();
    await createGroupState(asD1(manualDb), {
      groupId: 'g1',
      state: {
        ...emptyEggWorkflow(),
        eggs: [bagEgg('bag-manual', {
          labelSource: 'manual', confidence: 'manual', nature: '开朗', body: '大块头', voice: '婉转声',
        })],
        birthLog: [takenRecord('r1', 'mother-1', '固执')],
      },
      now: NOW,
    });
    const manualResp = await handleEggBotBridge(
      ingestRequest({ ...payload, scene: sceneWithEggs([]) }), envFor(manualDb), 1000,
    );
    expect(await manualResp.json()).toMatchObject({ ok: true, written: 0, labeled: 0, seen: 0 });
    const manualState = await loadGroupState(asD1(manualDb), 'g1');
    expect(manualState?.state.eggs.find(egg => egg.id === 'bag-manual')).toMatchObject({
      labelSource: 'manual', confidence: 'manual', nature: '开朗', body: '大块头', voice: '婉转声',
    });
    expect(manualState?.state.birthLog?.[0].matchedEggId).toBeUndefined();
    manualDb.close();
  });
});
