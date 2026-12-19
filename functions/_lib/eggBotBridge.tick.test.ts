// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { handleEggBotBridge } from './eggBotBridge';
import { EGG_STATE_MAX_BYTES } from './eggStateCapacity';
import type { Env } from './util';
import { emptyEggWorkflow, type WorkflowEgg } from '../../src/shared/eggWorkflow';

/** Vite/vitest 不认 `node:sqlite` 这个新内建模块，用 Node 22+ 的 getBuiltinModule 直接取。 */
interface SqliteStatement {
  run(...args: unknown[]): { changes: number | bigint };
  get(...args: unknown[]): unknown;
  all(...args: unknown[]): unknown[];
}
interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}
const sqlite = (process as unknown as {
  getBuiltinModule(id: string): { DatabaseSync?: new (path: string) => SqliteDatabase };
}).getBuiltinModule('node:sqlite');
if (!sqlite?.DatabaseSync) throw new Error('node:sqlite unavailable');
const DatabaseSync = sqlite.DatabaseSync;

/**
 * 2026-12-18 线上 hotfix：tick 巡查路径撞 1.9MB 容量上限必须返回 200 + stock-full，
 * 不再让 recordProducedPatrolEggs 的容量异常吞掉整轮或冒成 500。
 * 用内存 SQLite 跑真实 schema（与 tools/test/egg-patrol-api.test.mjs 同款表结构）。
 */
const TOKEN = 'test-token-0123456789abcdef';
const TIME = Date.parse('2026-11-16T08:00:00+08:00');

function stateJsonWith(fillerLength: number, eggs: readonly WorkflowEgg[] = []): string {
  const line = {
    eggGameId: 3062, nature: '固执', body: '', voice: '', gameAccountKey: 'uid:293143',
    motherId: 'capture_293143_64299', fatherId: 'capture_293143_64037',
  };
  const trade = {
    id: 'trade', groupId: 'g', demandId: 'd', supplierAccountId: 'b', demanderAccountId: 'a',
    type: 'custom', status: 'accepted', placed: true, createdAt: 1, line,
    give: { id: 'line', accountId: 'b', eggGameId: 3062, nature: '固执', body: '', voice: '', status: 'reserved' },
    receive: null,
  };
  return JSON.stringify({
    ...emptyEggWorkflow(), trades: [trade], ...(eggs.length ? { eggs } : {}), filler: 'x'.repeat(fillerLength),
  });
}

const tickBagEgg: WorkflowEgg = {
  id: 'bag-tick-1',
  accountId: 'b',
  gameAccountKey: 'uid:293143',
  eggGameId: 3062,
  nature: '',
  body: 'unknown',
  voice: 'unknown',
  provenance: 'self-bred',
  confidence: 'unknown',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'unknown',
};

const scene = (ids: string[]) => ({
  code: 0,
  data: {
    home_scene_info: {
      snapshot_status: 'valid',
      egg_count: ids.length,
      eggs: ids.map((id) => ({
        actor_id: id,
        nest_furniture_guid: '5170452278714212143',
        mother_candidate: {
          pet_gid: 64299, furniture_guid_exact: '5170452278714212143',
          pet_cfg_id: 3062, nature: 2, voice: 100,
        },
        father_candidates: [{
          pet_gid: 64037, furniture_guid_exact: '453835583565763747',
          pet_cfg_id: 3744, nature: 2, voice: 100,
        }],
        biological_parentage_confirmed: false,
      })),
      home_pets: [
        { pet_gid: 64299, pet_cfg_id: 3062, weight: 55348, height: 120 },
        { pet_gid: 64037, pet_cfg_id: 3744, weight: 30257, height: 85 },
      ],
      breeding_pairs: [],
    },
  },
});

function database(initialStateJson: string) {
  const sql: SqliteDatabase = new DatabaseSync(':memory:');
  sql.exec(readFileSync('functions/schema.sql', 'utf8'));
  for (const id of ['a', 'b']) {
    sql.prepare('INSERT INTO accounts(id,recovery_hash,created_at,last_seen_at) VALUES(?,?,1,1)').run(id, id);
  }
  sql.prepare('INSERT INTO mother_groups(id,owner_account_id,name,invite_hash,created_at) VALUES(?,?,?,?,1)')
    .run('g', 'a', '小组', 'g');
  for (const id of ['a', 'b']) {
    sql.prepare('INSERT INTO mother_group_members(group_id,account_id,display_name,joined_at) VALUES(?,?,?,1)')
      .run('g', id, id);
  }
  sql.prepare(`INSERT INTO egg_bot_bindings(group_id,qq_group_id,bot_id,binding_version,enabled,updated_at)
    VALUES(?,?,?,?,1,1)`).run('g', '123456', '654321', 'v1');
  sql.prepare('INSERT INTO egg_matching_groups(group_id,state_json,version,updated_at) VALUES(?,?,0,1)')
    .run('g', initialStateJson);
  const prepare = (query: string) => {
    let params: unknown[] = [];
    const statement: Record<string, unknown> = {
      bind(...values: unknown[]) { params = values; return statement; },
      async first() { return sql.prepare(query).get(...params) ?? null; },
      async all() { return { results: sql.prepare(query).all(...params) }; },
      async run() {
        const result = sql.prepare(query).run(...params);
        return { success: true, meta: { changes: Number(result.changes) } };
      },
    };
    return statement;
  };
  const DB = {
    prepare,
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.run());
        sql.exec('COMMIT');
        return out;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = {
    DB,
    EGG_BOT_BRIDGE_TOKEN: TOKEN,
    ROCOM_PATROL_API_KEY: 'fixture-key',
  } as unknown as Env;
  return { sql, env };
}

function tickRequest(): Request {
  return new Request('https://example.com/api/egg-bot/tick', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: '{}',
  });
}

const byteLengthOf = (text: string): number => new TextEncoder().encode(text).byteLength;

describe('egg-bot tick state capacity (2026-12-18)', () => {
  test('1.5MB~1.9MB 之间的 state_json 可以正常合并巡查产出的蛋', async () => {
    const initialJson = stateJsonWith(1_520_000);
    expect(byteLengthOf(initialJson)).toBeGreaterThan(1_500_000);
    expect(byteLengthOf(initialJson)).toBeLessThan(EGG_STATE_MAX_BYTES);
    const db = database(initialJson);
    const response = await handleEggBotBridge(tickRequest(), db.env, TIME, async () => Response.json(scene(['egg1'])));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, queried: 1, queued: 1 });
    const storedRow = String((db.sql.prepare('SELECT state_json FROM egg_matching_groups WHERE group_id=?').get('g') as { state_json: string }).state_json);
    const stored = JSON.parse(storedRow) as { eggs?: unknown[] };
    expect(stored).not.toHaveProperty('eggs');
    const eggs = db.sql.prepare('SELECT data_json FROM egg_matching_group_eggs WHERE group_id=?').all('g') as Array<{ data_json: string }>;
    expect(eggs).toHaveLength(1);
    expect(byteLengthOf(storedRow)).toBeLessThan(EGG_STATE_MAX_BYTES);
    db.sql.close();
  });

  test('meta 已超过 1.9MB：tick 返回 200 stock-full，不抛 500、不写坏 state', async () => {
    const initialJson = stateJsonWith(1_900_200);
    expect(byteLengthOf(initialJson)).toBeGreaterThan(EGG_STATE_MAX_BYTES);
    expect(byteLengthOf(initialJson)).toBeLessThan(2_000_000);
    const db = database(initialJson);
    const response = await handleEggBotBridge(tickRequest(), db.env, TIME, async () => Response.json(scene(['egg1'])));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: false,
      code: 'stock-full',
      error: '蛋仓数据已满，请联系管理员清理',
      queried: 1,
      queued: 1,
    });
    const stored = String((db.sql.prepare('SELECT state_json FROM egg_matching_groups WHERE group_id=?').get('g') as { state_json: string }).state_json);
    expect(stored).toBe(initialJson);
    const eggs = db.sql.prepare('SELECT data_json FROM egg_matching_group_eggs WHERE group_id=?').all('g') as Array<{ data_json: string }>;
    expect(eggs).toHaveLength(0);
    db.sql.close();
  });

  test('tick 巡查产出写 birthLog 到 meta（子表 1 行），字段/父母/窝位齐全', async () => {
    const db = database(stateJsonWith(0));
    const response = await handleEggBotBridge(tickRequest(), db.env, TIME, async () => Response.json(scene(['egg1'])));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, queried: 1, queued: 1 });

    const metaRow = db.sql.prepare('SELECT state_json FROM egg_matching_groups WHERE group_id=?').get('g') as { state_json: string };
    const meta = JSON.parse(metaRow.state_json) as { birthLog?: Array<Record<string, unknown>>; eggs?: unknown };
    expect(meta.eggs).toBeUndefined();
    expect(meta.birthLog).toHaveLength(1);
    expect(meta.birthLog?.[0]).toMatchObject({
      id: `birth:${JSON.stringify(['uid:293143', 'egg1', TIME])}`,
      accountId: 'b',
      gameAccountKey: 'uid:293143',
      eggGameId: 3062,
      actorId: 'egg1',
      nestKey: '5170452278714212143',
      firstSeenAt: TIME,
      lastConfirmedAt: TIME,
    });
    expect((meta.birthLog?.[0].parents as { mother?: { id?: string } }).mother?.id).toBe('64299');
    expect(meta.birthLog?.[0].greenNest).toBe(false);
    const birthParents = meta.birthLog?.[0].parents as {
      mother?: { id?: string; name?: string; heightPercent?: number; weightPercent?: number };
      fathers?: Array<{ id?: string; name?: string; heightPercent?: number; weightPercent?: number }>;
    } | undefined;
    expect(birthParents?.mother).toMatchObject({
      id: '64299', name: '小独角兽', heightPercent: 51.16, weightPercent: 98.21,
    });
    expect(birthParents?.fathers?.[0]).toMatchObject({
      id: '64037', name: '火红尾', heightPercent: 50, weightPercent: 98.13,
    });
    expect(new TextEncoder().encode(metaRow.state_json).byteLength).toBeLessThan(EGG_STATE_MAX_BYTES);
    const eggs = db.sql.prepare('SELECT data_json FROM egg_matching_group_eggs WHERE group_id=?').all('g') as Array<{ data_json: string }>;
    expect(eggs).toHaveLength(1);
    expect(JSON.parse(eggs[0].data_json)).toMatchObject({ location: 'home', eggGameId: 3062 });
    const eggRow = JSON.parse(eggs[0].data_json) as {
      greenNest?: boolean;
      parents?: {
        mother?: { name?: string; heightPercent?: number; weightPercent?: number };
        fathers?: Array<{ name?: string; heightPercent?: number; weightPercent?: number }>;
      };
    };
    expect(eggRow.greenNest).toBe(false);
    expect(eggRow.parents?.mother).toMatchObject({ name: '小独角兽', heightPercent: 51.16, weightPercent: 98.21 });
    expect(eggRow.parents?.fathers?.[0]).toMatchObject({ name: '火红尾', heightPercent: 50, weightPercent: 98.13 });
    db.sql.close();
  });

  test('tick 完整空场景：birthLog 标已取走 + 自动标注背包蛋（meta/子表都正确）', async () => {
    const db = database(stateJsonWith(0));
    db.sql.prepare(`INSERT INTO egg_matching_group_eggs(group_id, account_id, egg_id, ord, data_json)
      VALUES (?,?,?,?,?)`).run('g', 'b', 'bag-tick-1', 0, JSON.stringify(tickBagEgg));
    const firstTime = TIME;
    const first = await handleEggBotBridge(tickRequest(), db.env, firstTime, async () => Response.json(scene(['egg1'])));
    expect(await first.json()).toMatchObject({ ok: true, queried: 1, queued: 1 });
    const afterFirst = db.sql.prepare('SELECT state_json FROM egg_matching_groups WHERE group_id=?').get('g') as { state_json: string };
    const firstMeta = JSON.parse(afterFirst.state_json) as { birthLog?: Array<Record<string, unknown>> };
    expect(firstMeta.birthLog).toHaveLength(1);
    expect(firstMeta.birthLog?.[0].takenAt).toBeUndefined();
    const bagBefore = db.sql.prepare('SELECT data_json FROM egg_matching_group_eggs WHERE group_id=? AND egg_id=?').get('g', 'bag-tick-1') as { data_json: string };
    expect(JSON.parse(bagBefore.data_json)).toMatchObject({ labelSource: 'unknown' });

    // 31 分钟后（缓存到期）空场景：记录了蛋不在家园 → birthLog takenAt + autoLabel 背包蛋
    const secondTime = firstTime + 31 * 60_000;
    const second = await handleEggBotBridge(tickRequest(), db.env, secondTime, async () => Response.json(scene([])));
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ ok: true, queried: 1, queued: 0 });

    const metaRow = db.sql.prepare('SELECT state_json FROM egg_matching_groups WHERE group_id=?').get('g') as { state_json: string };
    const meta = JSON.parse(metaRow.state_json) as { birthLog?: Array<Record<string, unknown>> };
    expect(meta.birthLog?.[0]).toMatchObject({
      actorId: 'egg1',
      takenAt: secondTime,
      takenAtSource: 'patrol',
      takenAtApprox: true,
      matchedEggId: 'bag-tick-1',
    });
    const bagAfter = db.sql.prepare('SELECT data_json FROM egg_matching_group_eggs WHERE group_id=? AND egg_id=?').get('g', 'bag-tick-1') as { data_json: string };
    const bag = JSON.parse(bagAfter.data_json) as { labelSource?: string; birthRecordId?: string; parents?: { mother?: { id?: string; name?: string; heightPercent?: number; weightPercent?: number } }; nature?: string };
    expect(bag).toMatchObject({ labelSource: 'system', birthRecordId: meta.birthLog?.[0].id });
    expect(bag.parents?.mother).toMatchObject({
      id: '64299', name: '小独角兽', heightPercent: 51.16, weightPercent: 98.21,
    });
    expect(bag.nature).not.toBe('');
    db.sql.close();
  });
});
