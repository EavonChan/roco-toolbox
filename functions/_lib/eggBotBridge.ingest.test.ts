// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handleEggBotBridge } from './eggBotBridge';
import { createGroupState } from './eggGroupState';
import type { Env } from './util';
import { emptyEggWorkflow } from '../../src/shared/eggWorkflow';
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
    expect(await response.json()).toMatchObject({
      ok: false,
      code: 'uid-unbound',
      error: expect.stringContaining('绑定'),
    });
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
});
