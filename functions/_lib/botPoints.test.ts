// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handleBotPointsUser, mergeBotPointsLedger, readBotPointsLedgerEntries } from './botPoints';
import { handleEggBotBridge } from './eggBotBridge';
import { handlePoints } from './market/http';
import { ensurePointsAccount } from './market/store';
import { asD1, openFullDb, type SqliteDatabase } from './market/testing/sqliteD1';
import { sha256Hex, type Env } from './util';

/**
 * 小阿布 QQ 群积分桥接（T-20261227-15）：
 * 绑定码生成 / 消费 / 过期、余额查询、扣分 / 退分幂等、解绑、流水合并。
 */

const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);
const USER_TOKEN = 'user-token-0123456789abcdef';
const BOT_TOKEN = 'bot-token-0123456789abcdef';
const QQ_USER = '10001';
const QQ_GROUP = '1124313894';

async function openDb(): Promise<{ db: SqliteDatabase; env: Env }> {
  const db = openFullDb();
  db.prepare(
    'INSERT INTO tokens (token_hash, account_id, created_at, last_used_at) VALUES (?, ?, ?, ?)',
  ).run(await sha256Hex(USER_TOKEN), 'acc-seller', NOW, NOW);
  return { db, env: { DB: asD1(db), EGG_BOT_BRIDGE_TOKEN: BOT_TOKEN } as unknown as Env };
}

async function userCall(
  env: Env,
  method: string,
  path: string,
  now = NOW,
  body?: unknown,
): Promise<{ status: number; body: Record<string, any> }> {
  const response = await handleBotPointsUser(
    new Request(`https://example.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${USER_TOKEN}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    null,
    now,
  );
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

async function bridgeCall(
  env: Env,
  action: string,
  body: unknown,
  now = NOW,
): Promise<{ status: number; body: Record<string, any> }> {
  const response = await handleEggBotBridge(
    new Request(`https://example.com/api/egg-bot/points/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${BOT_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env,
    now,
  );
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

async function newCode(env: Env, now = NOW): Promise<string> {
  const result = await userCall(env, 'POST', '/api/bot-points/bind-code', now);
  expect(result.status).toBe(200);
  expect(result.body.ok).toBe(true);
  return result.body.code as string;
}

async function bind(env: Env, qqUserId = QQ_USER, now = NOW): Promise<void> {
  const code = await newCode(env, now);
  const result = await bridgeCall(
    env,
    'bind',
    { qqUserId, code, qqGroupId: QQ_GROUP, botId: '2946301083' },
    now,
  );
  expect(result.body).toMatchObject({ ok: true, balance: 100 });
}

describe('绑定码', () => {
  test('生成 6 位大写无易混字符，只存 SHA-256，消费后不可复用', async () => {
    const { db, env } = await openDb();

    const created = await userCall(env, 'POST', '/api/bot-points/bind-code');
    expect(created.body.ok).toBe(true);
    const code = String(created.body.code);
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(code).toHaveLength(6);
    expect(created.body.expiresAt).toBe(NOW + 10 * 60 * 1000);

    const stored = db
      .prepare('SELECT code_hash, account_id, expires_at, consumed_at FROM qq_bot_bind_codes')
      .get() as Record<string, unknown>;
    expect(stored.code_hash).toBe(await sha256Hex(code));
    expect(stored.code_hash).not.toBe(code);
    expect(stored.account_id).toBe('acc-seller');
    expect(stored.expires_at).toBe(NOW + 10 * 60 * 1000);
    expect(stored.consumed_at).toBeNull();

    const bound = await bridgeCall(env, 'bind', {
      qqUserId: QQ_USER,
      code,
      qqGroupId: QQ_GROUP,
      botId: '2946301083',
    });
    expect(bound.status).toBe(200);
    expect(bound.body).toEqual({ ok: true, balance: 100 });
    expect(
      db.prepare('SELECT consumed_at FROM qq_bot_bind_codes WHERE code_hash = ?').get(stored.code_hash),
    ).toMatchObject({ consumed_at: NOW });

    const again = await bridgeCall(env, 'bind', { qqUserId: QQ_USER, code });
    expect(again.body).toEqual({ ok: false, code: 'invalid_code', error: '绑定码无效或已过期' });
    db.close();
  });

  test('过期绑定码不可消费；错误码返回 invalid_code', async () => {
    const { db, env } = await openDb();
    const code = await newCode(env, NOW);
    const expired = await bridgeCall(
      env,
      'bind',
      { qqUserId: QQ_USER, code },
      NOW + 10 * 60 * 1000 + 1,
    );
    expect(expired.body).toEqual({ ok: false, code: 'invalid_code', error: '绑定码无效或已过期' });

    const wrong = await bridgeCall(env, 'bind', { qqUserId: QQ_USER, code: 'ZZZZZZ' });
    expect(wrong.body).toEqual({ ok: false, code: 'invalid_code', error: '绑定码无效或已过期' });

    const left = db.prepare('SELECT COUNT(*) AS n FROM qq_bot_user_bindings').get() as { n: number };
    expect(left.n).toBe(0);
    db.close();
  });

  test('同账号重新绑定覆盖旧 QQ；同 QQ 换绑到新账号', async () => {
    const { db, env } = await openDb();
    await bind(env, '20001');
    await bind(env, '20002');

    const rows = db
      .prepare('SELECT qq_user_id, account_id FROM qq_bot_user_bindings ORDER BY qq_user_id')
      .all() as Array<{ qq_user_id: string; account_id: string }>;
    expect(rows).toEqual([{ qq_user_id: '20002', account_id: 'acc-seller' }]);

    const buyerToken = 'buyer-token-0123456789abcdef';
    db.prepare(
      'INSERT INTO tokens (token_hash, account_id, created_at, last_used_at) VALUES (?, ?, ?, ?)',
    ).run(await sha256Hex(buyerToken), 'acc-buyer', NOW, NOW);
    const buyerResponse = await handleBotPointsUser(
      new Request('https://example.com/api/bot-points/bind-code', {
        method: 'POST',
        headers: { Authorization: `Bearer ${buyerToken}` },
      }),
      env,
      null,
      NOW,
    );
    expect(buyerResponse.status).toBe(200);
    const code = ((await buyerResponse.json()) as { code: string }).code;

    const moved = await bridgeCall(env, 'bind', { qqUserId: '20002', code });
    expect(moved.body).toEqual({ ok: true, balance: 100 });
    const after = db
      .prepare('SELECT qq_user_id, account_id FROM qq_bot_user_bindings ORDER BY qq_user_id')
      .all() as Array<{ qq_user_id: string; account_id: string }>;
    expect(after).toEqual([{ qq_user_id: '20002', account_id: 'acc-buyer' }]);
    db.close();
  });
});

describe('用户端绑定接口', () => {
  test('GET /api/bot-points/binding 未绑 / 已绑；DELETE 解绑', async () => {
    const { db, env } = await openDb();
    expect((await userCall(env, 'GET', '/api/bot-points/binding')).body).toEqual({
      ok: true,
      bound: false,
    });

    await bind(env, QQ_USER);
    expect((await userCall(env, 'GET', '/api/bot-points/binding')).body).toEqual({
      ok: true,
      bound: true,
      qqUserId: QQ_USER,
      boundAt: NOW,
    });

    expect((await userCall(env, 'DELETE', '/api/bot-points/binding')).body).toEqual({ ok: true });
    expect((await userCall(env, 'GET', '/api/bot-points/binding')).body).toEqual({
      ok: true,
      bound: false,
    });
    db.close();
  });

  test('未登录访问用户端接口返回 401', async () => {
    const { db, env } = await openDb();
    const response = await handleBotPointsUser(
      new Request('https://example.com/api/bot-points/bind-code', { method: 'POST' }),
      env,
      null,
      NOW,
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
    db.close();
  });
});

describe('余额与扣分', () => {
  test('未绑查余额 bound=false / balance=0；已绑查余额', async () => {
    const { db, env } = await openDb();
    const unbound = await bridgeCall(env, 'balance', { qqUserId: QQ_USER });
    expect(unbound.body).toEqual({ ok: true, bound: false, balance: 0 });

    await bind(env, QQ_USER);
    const bound = await bridgeCall(env, 'balance', { qqUserId: QQ_USER });
    expect(bound.body).toEqual({ ok: true, bound: true, balance: 100 });
    db.close();
  });

  test('正常扣分、重复 requestId 幂等、余额不足、未绑定', async () => {
    const { db, env } = await openDb();
    const unbound = await bridgeCall(env, 'charge', {
      requestId: 'req-unbound',
      qqUserId: QQ_USER,
      amount: 2,
      command: '查蛋',
    });
    expect(unbound.status).toBe(200);
    expect(unbound.body).toEqual({ ok: false, code: 'unbound', error: '尚未绑定小布助手账号' });

    await bind(env, QQ_USER);
    const charged = await bridgeCall(env, 'charge', {
      requestId: 'req-1',
      qqUserId: QQ_USER,
      qqGroupId: QQ_GROUP,
      amount: 30,
      command: '查蛋',
      detail: '查了 3 窝',
    });
    expect(charged.status).toBe(200);
    expect(charged.body).toEqual({ ok: true, charged: 30, balance: 70, ledgerId: 'req-1' });
    expect(
      db.prepare('SELECT available FROM points_accounts WHERE account_id = ?').get('acc-seller'),
    ).toMatchObject({ available: 70 });
    expect(
      db
        .prepare('SELECT amount, status, command, detail FROM qq_bot_points_events WHERE request_id = ?')
        .get('req-1'),
    ).toMatchObject({ amount: 30, status: 'charged', command: '查蛋', detail: '查了 3 窝' });

    const repeat = await bridgeCall(env, 'charge', {
      requestId: 'req-1',
      qqUserId: QQ_USER,
      amount: 30,
      command: '查蛋',
    });
    expect(repeat.body).toEqual({
      ok: true,
      charged: 30,
      balance: 70,
      ledgerId: 'req-1',
      idempotent: true,
    });
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM qq_bot_points_events WHERE request_id = 'req-1'")
      .get() as { n: number };
    expect(count.n).toBe(1);

    const insufficient = await bridgeCall(env, 'charge', {
      requestId: 'req-2',
      qqUserId: QQ_USER,
      amount: 100,
      command: '抽蛋',
    });
    expect(insufficient.status).toBe(200);
    expect(insufficient.body).toEqual({
      ok: false,
      code: 'insufficient_points',
      balance: 70,
      required: 100,
      error: '积分不足',
    });
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM qq_bot_points_events WHERE request_id = ?').get('req-2'),
    ).toMatchObject({ n: 0 });

    for (const amount of [0, -1, 501, 1.5]) {
      const bad = await bridgeCall(env, 'charge', {
        requestId: `bad-${amount}`,
        qqUserId: QQ_USER,
        amount,
        command: '查蛋',
      });
      expect(bad.status).toBe(400);
      expect(bad.body.ok).toBe(false);
    }
    db.close();
  });
});

describe('退分', () => {
  test('正常退分、重复退分幂等、未知记录 not_found', async () => {
    const { db, env } = await openDb();
    await bind(env, QQ_USER);
    await bridgeCall(env, 'charge', {
      requestId: 'req-refund',
      qqUserId: QQ_USER,
      amount: 30,
      command: '抽蛋',
    });

    const refunded = await bridgeCall(
      env,
      'refund',
      { requestId: 'req-refund', reason: '没出蛋' },
      NOW + 1000,
    );
    expect(refunded.body).toEqual({ ok: true, refunded: 30, balance: 100 });
    expect(
      db
        .prepare('SELECT status, refunded_at, refund_reason FROM qq_bot_points_events WHERE request_id = ?')
        .get('req-refund'),
    ).toMatchObject({ status: 'refunded', refunded_at: NOW + 1000, refund_reason: '没出蛋' });

    const again = await bridgeCall(
      env,
      'refund',
      { requestId: 'req-refund', reason: '重复请求' },
      NOW + 2000,
    );
    expect(again.body).toEqual({
      ok: true,
      refunded: 30,
      balance: 100,
      idempotent: true,
    });
    expect(
      db.prepare('SELECT available FROM points_accounts WHERE account_id = ?').get('acc-seller'),
    ).toMatchObject({ available: 100 });

    const missing = await bridgeCall(env, 'refund', { requestId: 'req-none' });
    expect(missing.status).toBe(200);
    expect(missing.body).toEqual({ ok: false, code: 'not_found', error: '未找到对应扣分记录' });
    db.close();
  });
});

describe('解绑后无法扣分', () => {
  test('DELETE 解绑后查余额未绑、扣分 unbound', async () => {
    const { db, env } = await openDb();
    await bind(env, QQ_USER);
    await userCall(env, 'DELETE', '/api/bot-points/binding');

    expect((await bridgeCall(env, 'balance', { qqUserId: QQ_USER })).body).toEqual({
      ok: true,
      bound: false,
      balance: 0,
    });
    const blocked = await bridgeCall(env, 'charge', {
      requestId: 'req-after-unbind',
      qqUserId: QQ_USER,
      amount: 2,
      command: '查蛋',
    });
    expect(blocked.body).toEqual({ ok: false, code: 'unbound', error: '尚未绑定小布助手账号' });
    db.close();
  });
});

describe('积分明细合并', () => {
  test('GET /api/points/ledger 合并扣分与退分，按 createdAt DESC 并带小阿布标签', async () => {
    const { db, env } = await openDb();
    const d1 = asD1(db);
    await ensurePointsAccount(d1, 'acc-seller', NOW - 10000);
    await bind(env, QQ_USER);
    await bridgeCall(env, 'charge', {
      requestId: 'req-ledger',
      qqUserId: QQ_USER,
      amount: 20,
      command: '抽蛋',
    }, NOW + 1000);
    await bridgeCall(env, 'refund', {
      requestId: 'req-ledger',
      reason: '失败退回',
    }, NOW + 2000);

    const response = await handlePoints(
      new Request('https://example.com/api/points/ledger', {
        method: 'GET',
        headers: { Authorization: `Bearer ${USER_TOKEN}` },
      }),
      env,
      null,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ledger: Array<Record<string, any>> };
    expect(body.ledger.map((entry) => [entry.createdAt, entry.delta])).toEqual([
      [NOW + 2000, 20],
      [NOW + 1000, -20],
      [NOW - 10000, 100],
    ]);
    expect(body.ledger[0]).toMatchObject({
      delta: 20,
      kind: 'bot',
      refId: 'req-ledger',
      label: '小阿布 · 抽蛋 退回',
    });
    expect(body.ledger[1]).toMatchObject({
      delta: -20,
      kind: 'bot',
      refId: 'req-ledger',
      label: '小阿布 · 抽蛋',
    });

    const entries = await readBotPointsLedgerEntries(d1, 'acc-seller');
    expect(entries).toHaveLength(2);
    db.close();
  });

  test('新表尚未创建时静默回退，不影响既有集市流水', async () => {
    const { db } = await openDb();
    const d1 = asD1(db);
    db.exec('DROP TABLE qq_bot_points_events');
    const existing = [{ id: 'initial:acc-seller', delta: 100, kind: 'initial', refId: null, createdAt: NOW }];
    const merged = await mergeBotPointsLedger(d1, 'acc-seller', existing);
    expect(merged).toEqual(existing);
    db.close();
  });
});
