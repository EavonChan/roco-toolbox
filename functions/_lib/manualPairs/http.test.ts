// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { asD1 } from '../testing/sqliteD1';
import { route } from '../router';
import { sha256Hex, type Env } from '../util';
import { handleManualPairs } from './http';
import { openManualPairsDb } from './testing/sqliteD1';

/**
 * 手动配对 HTTP 层（2026-12-13）：
 * 登录态、路由、状态码与错误码；业务细节在 store.test.ts 覆盖。
 */

const NOW = Date.UTC(2026, 11, 13, 10, 0, 0);
const A_TOKEN = 'manual-pairs-a-token-123456';
const B_TOKEN = 'manual-pairs-b-token-123456';

async function openHttpDb(): Promise<{ db: ReturnType<typeof openManualPairsDb>; env: Env }> {
  const db = openManualPairsDb();
  const token = db.prepare(
    'INSERT INTO tokens (token_hash, account_id, created_at, last_used_at) VALUES (?, ?, ?, ?)',
  );
  token.run(await sha256Hex(A_TOKEN), 'acc-a', NOW, NOW);
  token.run(await sha256Hex(B_TOKEN), 'acc-b', NOW, NOW);
  return { db, env: { DB: asD1(db) } as unknown as Env };
}

function request(path: string, token: string | null, method = 'GET', body?: unknown): Request {
  return new Request(`https://example.com${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const get = (path: string, token: string | null) => request(path, token);
const put = (path: string, token: string | null, body?: unknown) => request(path, token, 'PUT', body);
const del = (path: string, token: string | null) => request(path, token, 'DELETE');

const read = async (response: Response): Promise<Record<string, any>> =>
  (await response.json()) as Record<string, any>;

const pairBody = (overrides: Record<string, unknown> = {}) => ({
  gameAccountKey: 'uid:100001',
  eggGameId: 3005,
  motherPetId: 'capture_100001_11',
  fatherPetId: 'capture_100001_22',
  ...overrides,
});

const createPair = async (
  env: Env,
  token = A_TOKEN,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, any>> => {
  const response = await handleManualPairs(put('/api/manual-pairs', token, pairBody(overrides)), env, null);
  expect(response.status).toBe(200);
  return (await read(response)).pair as Record<string, any>;
};

describe('登录态', () => {
  test('未登录 GET / PUT / DELETE 都是 401 UNAUTHENTICATED', async () => {
    const { db, env } = await openHttpDb();
    for (const response of [
      await handleManualPairs(get('/api/manual-pairs', null), env, null),
      await handleManualPairs(put('/api/manual-pairs', null, pairBody()), env, null),
      await handleManualPairs(del('/api/manual-pairs/some-id', null), env, null),
    ]) {
      expect(response.status).toBe(401);
      expect(await read(response)).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
    }
    db.close();
  });
});

describe('PUT / GET', () => {
  test('PUT 新建后 GET 能按角色 / 物种查到同一条', async () => {
    const { db, env } = await openHttpDb();
    const pair = await createPair(env);
    expect(pair).toMatchObject({
      gameAccountKey: 'uid:100001',
      eggGameId: 3005,
      motherPetId: 'capture_100001_11',
      fatherPetId: 'capture_100001_22',
      deletedAt: null,
    });

    const all = await handleManualPairs(get('/api/manual-pairs', A_TOKEN), env, null);
    expect(all.status).toBe(200);
    expect((await read(all)).pairs).toEqual([pair]);

    const scoped = await handleManualPairs(
      get('/api/manual-pairs?gameAccountKey=uid:100001&eggGameId=3005', A_TOKEN),
      env,
      null,
    );
    expect((await read(scoped)).pairs).toEqual([pair]);

    const otherRole = await handleManualPairs(
      get('/api/manual-pairs?gameAccountKey=uid:200002', A_TOKEN),
      env,
      null,
    );
    expect((await read(otherRole)).pairs).toEqual([]);
    db.close();
  });

  test('重复 PUT 内容相同：同一 id，updatedAt 不变', async () => {
    const { db, env } = await openHttpDb();
    const first = await createPair(env);
    const again = await createPair(env);
    expect(again.id).toBe(first.id);
    expect(again.updatedAt).toBe(first.updatedAt);
    expect((await read(await handleManualPairs(get('/api/manual-pairs', A_TOKEN), env, null))).pairs)
      .toHaveLength(1);
    db.close();
  });

  test('不同账号互相看不到', async () => {
    const { db, env } = await openHttpDb();
    await createPair(env, A_TOKEN);
    const bList = await handleManualPairs(get('/api/manual-pairs', B_TOKEN), env, null);
    expect((await read(bList)).pairs).toEqual([]);
    db.close();
  });
});

describe('DELETE / includeDeleted', () => {
  test('DELETE 后默认列表隐藏，includeDeleted=1 能看到 tombstone', async () => {
    const { db, env } = await openHttpDb();
    const pair = await createPair(env);
    const removed = await handleManualPairs(del(`/api/manual-pairs/${pair.id}`, A_TOKEN), env, null);
    expect(removed.status).toBe(200);
    const tombstone = (await read(removed)).pair as Record<string, any>;
    expect(tombstone.deletedAt).toEqual(expect.any(Number));

    expect((await read(await handleManualPairs(get('/api/manual-pairs', A_TOKEN), env, null))).pairs)
      .toEqual([]);
    const withDeleted = await handleManualPairs(
      get('/api/manual-pairs?includeDeleted=1', A_TOKEN),
      env,
      null,
    );
    expect((await read(withDeleted)).pairs).toEqual([tombstone]);
    db.close();
  });

  test('重复 DELETE 幂等：deletedAt 不变', async () => {
    const { db, env } = await openHttpDb();
    const pair = await createPair(env);
    const first = (await read(await handleManualPairs(del(`/api/manual-pairs/${pair.id}`, A_TOKEN), env, null)))
      .pair as Record<string, any>;
    const again = (await read(await handleManualPairs(del(`/api/manual-pairs/${pair.id}`, A_TOKEN), env, null)))
      .pair as Record<string, any>;
    expect(again).toEqual(first);
    db.close();
  });

  test('删别人的行 403 NOT_PAIR_OWNER；不存在的 id 404 PAIR_NOT_FOUND', async () => {
    const { db, env } = await openHttpDb();
    const pair = await createPair(env, A_TOKEN);

    const foreign = await handleManualPairs(del(`/api/manual-pairs/${pair.id}`, B_TOKEN), env, null);
    expect(foreign.status).toBe(403);
    expect(await read(foreign)).toMatchObject({ code: 'NOT_PAIR_OWNER' });

    const missing = await handleManualPairs(del('/api/manual-pairs/missing-id', A_TOKEN), env, null);
    expect(missing.status).toBe(404);
    expect(await read(missing)).toMatchObject({ code: 'PAIR_NOT_FOUND' });
    db.close();
  });
});

describe('非法输入与路由', () => {
  test('非法 body 返回 400 INVALID_INPUT', async () => {
    const { db, env } = await openHttpDb();
    const cases: Array<Record<string, unknown>> = [
      {},
      pairBody({ gameAccountKey: '2987777' }),
      pairBody({ eggGameId: 0 }),
      pairBody({ eggGameId: '3005' }),
      pairBody({ motherPetId: '' }),
      pairBody({ fatherPetId: 'capture_100001_11' }),
    ];
    for (const body of cases) {
      const response = await handleManualPairs(put('/api/manual-pairs', A_TOKEN, body), env, null);
      expect(response.status).toBe(400);
      expect(await read(response)).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    }
    expect((await read(await handleManualPairs(get('/api/manual-pairs', A_TOKEN), env, null))).pairs)
      .toEqual([]);
    db.close();
  });

  test('非法查询参数返回 400 INVALID_INPUT', async () => {
    const { db, env } = await openHttpDb();
    for (const query of ['?eggGameId=abc', '?eggGameId=0', '?gameAccountKey=2987777']) {
      const response = await handleManualPairs(get(`/api/manual-pairs${query}`, A_TOKEN), env, null);
      expect(response.status, query).toBe(400);
      expect(await read(response)).toMatchObject({ code: 'INVALID_INPUT' });
    }
    db.close();
  });

  test('不支持的方法 / 路径返回 404 NOT_FOUND', async () => {
    const { db, env } = await openHttpDb();
    for (const response of [
      await handleManualPairs(request('/api/manual-pairs', A_TOKEN, 'POST', pairBody()), env, null),
      await handleManualPairs(get('/api/manual-pairs/a/b', A_TOKEN), env, null),
      await handleManualPairs(put('/api/manual-pairs/a/b', A_TOKEN, pairBody()), env, null),
    ]) {
      expect(response.status).toBe(404);
      expect(await read(response)).toMatchObject({ code: 'NOT_FOUND' });
    }
    db.close();
  });

  test('router 把 /api/manual-pairs 交给手动配对 handler', async () => {
    const { db, env } = await openHttpDb();
    const response = await route(put('/api/manual-pairs', A_TOKEN, pairBody()), env);
    expect(response.status).toBe(200);
    expect((await read(response)).pair).toMatchObject({ eggGameId: 3005 });
    db.close();
  });
});
