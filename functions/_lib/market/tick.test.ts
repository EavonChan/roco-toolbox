// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handleEggBotBridge } from '../eggBotBridge';
import { createListing, placeOrder, readPoints, shipOrder } from './store';
import { handleMarketTick, runMarketTick } from './tick';
import type { Env } from '../util';
import { asD1, openFullDb, type SqliteDatabase } from './testing/sqliteD1';

/**
 * 集市 tick（2026-12-08）：
 * 用完整 schema 的真 SQLite 跑「提醒 / 48h 自动确认 / 72h 退款 / 事件入队 / 机器人 claim」。
 */

const NOW = Date.UTC(2026, 11, 8, 0, 0, 0);
const HOUR = 3_600_000;
const TICK_TOKEN = 'market-tick-token-0123456789';
const BOT_TOKEN = 'bot-token-0123456789abcdef';

const eggSnapshot = {
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  labelSource: 'manual',
  location: 'bag',
  status: 'available',
  kind: 'ordinary',
  gameAccountKey: 'uid:100001',
};

async function setup(price = 30): Promise<{
  db: SqliteDatabase;
  d1: D1Database;
  env: Env;
  orderId: string;
  listingId: string;
}> {
  const db = openFullDb();
  const d1 = asD1(db);
  const env = { DB: d1, MARKET_TICK_TOKEN: TICK_TOKEN, EGG_BOT_BRIDGE_TOKEN: BOT_TOKEN } as Env;
  const listing = await createListing(d1, {
    accountId: 'acc-seller',
    eggKey: 'egg-tick-1',
    eggSnapshot,
    price,
    now: NOW,
  });
  const order = await placeOrder(d1, { buyerAccountId: 'acc-buyer', listingId: listing.id, now: NOW });
  return { db, d1, env, orderId: order.order.id, listingId: listing.id };
}

interface NotificationRow {
  id: string;
  group_id: string;
  trade_id: string;
  payload_json: string;
  status: string;
}

function notifications(
  db: SqliteDatabase,
  kind?: string,
): Array<NotificationRow & { payload: Record<string, any> }> {
  const rows = db
    .prepare(
      'SELECT id, group_id, trade_id, payload_json, status FROM egg_patrol_notifications ORDER BY created_at ASC, id ASC',
    )
    .all() as unknown as NotificationRow[];
  return rows
    .map((row) => ({ ...row, payload: JSON.parse(row.payload_json) as Record<string, any> }))
    .filter((row) => (kind ? row.payload.kind === kind : true));
}

const tickRequest = (token?: string): Request =>
  new Request('https://example.com/api/market/tick', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe('tick 鉴权', () => {
  test('无 token / 错 token 一律 401，正确 token 200', async () => {
    const db = openFullDb();
    const env = { DB: asD1(db), MARKET_TICK_TOKEN: TICK_TOKEN } as Env;

    const missing = await handleMarketTick(tickRequest(), env, NOW);
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });

    const wrong = await handleMarketTick(tickRequest('wrong-token'), env, NOW);
    expect(wrong.status).toBe(401);

    const good = await handleMarketTick(tickRequest(TICK_TOKEN), env, NOW);
    expect(good.status).toBe(200);
    expect(await good.json()).toMatchObject({ ok: true, reminded: 0, autoConfirmed: 0, refunded: 0, errors: 0 });

    // 未配置 secret 时 fail-closed：带了正确值也 401
    const unset = await handleMarketTick(tickRequest(TICK_TOKEN), { DB: asD1(db) } as Env, NOW);
    expect(unset.status).toBe(401);
    db.close();
  });

  test('GET 返回 405', async () => {
    const db = openFullDb();
    const env = { DB: asD1(db), MARKET_TICK_TOKEN: TICK_TOKEN } as Env;
    const response = await handleMarketTick(
      new Request('https://example.com/api/market/tick', {
        method: 'GET',
        headers: { Authorization: `Bearer ${TICK_TOKEN}` },
      }),
      env,
      NOW,
    );
    expect(response.status).toBe(405);
    db.close();
  });
});

describe('发货提醒', () => {
  test('0h/8h/16h/24h 各产一次，重复 tick 不重复，eventId 稳定', async () => {
    const { db, d1, env, orderId } = await setup();
    await shipOrder(d1, 'acc-seller', orderId, NOW);
    const ids: string[] = [];

    for (const hours of [0, 8, 16, 24]) {
      const result = await runMarketTick(env, NOW + hours * HOUR);
      expect(result.reminded).toBe(1);
      const reminds = notifications(db, 'market.ship.remind');
      expect(reminds).toHaveLength(hours === 0 ? 1 : ids.length + 1);
      const latest = reminds[reminds.length - 1];
      ids.push(latest.id);
      expect(latest.id).toBe(`market:ship.remind:${orderId}:${hours / 8}`);
    }

    const repeat = await runMarketTick(env, NOW + 24 * HOUR);
    expect(repeat.reminded).toBe(0);
    expect(notifications(db, 'market.ship.remind')).toHaveLength(4);
    expect(notifications(db, 'market.ship.remind').map((row) => row.id)).toEqual(ids);

    const payload = notifications(db, 'market.ship.remind')[0].payload;
    expect(notifications(db, 'market.ship.remind')[0].status).toBe('pending');
    expect(payload).toMatchObject({
      kind: 'market.ship.remind',
      orderId,
      price: 30,
      uids: ['200002'],
      sellerUid: '100001',
      buyerUid: '200002',
      sellerAccountId: 'acc-seller',
      buyerAccountId: 'acc-buyer',
      attempt: 0,
    });
    expect(notifications(db, 'market.ship.remind')[0].id.startsWith('market:ship.remind:')).toBe(true);
    expect(payload.eggName).toBeTruthy();
    expect(payload.message).toContain('点「我已收到」');
    expect(
      db.prepare("SELECT side FROM egg_patrol_notifications WHERE id = ?").get(notifications(db, 'market.ship.remind')[0].id),
    ).toMatchObject({ side: 'market-ship-remind' });

    // 机器人 claim 时 marketNotificationCurrent 必须认 shipped 状态（否则提醒全被过滤）
    const claim = await handleEggBotBridge(
      new Request('https://example.com/api/egg-bot/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${BOT_TOKEN}` },
        body: JSON.stringify({ botId: '2946301083', qqGroupId: '1124313894' }),
      }),
      env,
      NOW + 24 * HOUR,
    );
    const claimed = (await claim.json()) as { events: Array<Record<string, any>> };
    expect(claimed.events.filter((event) => event.kind === 'market.ship.remind')).toHaveLength(4);
    db.close();
  });
});

describe('48h 自动确认', () => {
  test('shipped 到 48h：确认收货、卖家到账、listing sold、事件只一条', async () => {
    const { db, d1, env, orderId, listingId } = await setup();
    await shipOrder(d1, 'acc-seller', orderId, NOW + HOUR);

    const result = await runMarketTick(env, NOW + 48 * HOUR);
    expect(result.autoConfirmed).toBe(1);
    expect(result.refunded).toBe(0);
    expect(await readPoints(d1, 'acc-buyer', NOW + 48 * HOUR)).toEqual({ available: 70, settling: 0 });
    expect(await readPoints(d1, 'acc-seller', NOW + 48 * HOUR)).toEqual({ available: 130, settling: 0 });
    expect(db.prepare('SELECT status FROM market_listings WHERE id = ?').get(listingId)).toMatchObject({
      status: 'sold',
    });

    const overdue = notifications(db, 'market.confirm.overdue');
    expect(overdue).toHaveLength(1);
    expect(overdue[0].id).toBe(`market:confirm.overdue:${orderId}:0`);
    expect(overdue[0].payload).toMatchObject({
      kind: 'market.confirm.overdue',
      orderId,
      price: 30,
      uids: ['100001', '200002'],
      autoConfirmAt: NOW + 48 * HOUR,
    });
    expect(
      db.prepare('SELECT side FROM egg_patrol_notifications WHERE id = ?').get(overdue[0].id),
    ).toMatchObject({ side: 'market-confirm-overdue' });

    const again = await runMarketTick(env, NOW + 49 * HOUR);
    expect(again.autoConfirmed).toBe(0);
    expect(notifications(db, 'market.confirm.overdue')).toHaveLength(1);
    db.close();
  });
});

describe('72h 未发货退款', () => {
  test('settling 到 72h：全额退回、订单 cancelled、listing 恢复在售、事件只一条', async () => {
    const { db, d1, env, orderId, listingId } = await setup();

    // 未发货的单子不产买家确认提醒（BOT 对齐：remind 的 uids = 买家）
    const early = await runMarketTick(env, NOW + 24 * HOUR);
    expect(early.reminded).toBe(0);
    expect(notifications(db, 'market.ship.remind')).toHaveLength(0);

    const result = await runMarketTick(env, NOW + 72 * HOUR);
    expect(result.refunded).toBe(1);
    expect(result.autoConfirmed).toBe(0);
    expect(await readPoints(d1, 'acc-buyer', NOW + 72 * HOUR)).toEqual({ available: 100, settling: 0 });
    expect(db.prepare('SELECT status FROM market_orders WHERE id = ?').get(orderId)).toMatchObject({
      status: 'cancelled',
    });
    expect(db.prepare('SELECT status FROM market_listings WHERE id = ?').get(listingId)).toMatchObject({
      status: 'active',
    });

    const timeout = notifications(db, 'market.ship.timeout');
    expect(timeout).toHaveLength(1);
    expect(timeout[0].id).toBe(`market:ship.timeout:${orderId}:0`);
    expect(timeout[0].payload).toMatchObject({
      kind: 'market.ship.timeout',
      orderId,
      uids: ['100001', '200002'],
      refundAmount: 30,
      price: 30,
    });
    expect(
      db.prepare('SELECT side FROM egg_patrol_notifications WHERE id = ?').get(timeout[0].id),
    ).toMatchObject({ side: 'market-ship-timeout' });

    const again = await runMarketTick(env, NOW + 73 * HOUR);
    expect(again.refunded).toBe(0);
    expect(notifications(db, 'market.ship.timeout')).toHaveLength(1);
    db.close();
  });

  test('48h 与 72h 同时到期：shipped 走自动确认，不再退款', async () => {
    const { db, d1, env, orderId } = await setup();
    await shipOrder(d1, 'acc-seller', orderId, NOW + HOUR);

    const result = await runMarketTick(env, NOW + 73 * HOUR);
    expect(result.autoConfirmed).toBe(1);
    expect(result.refunded).toBe(0);
    expect(notifications(db, 'market.confirm.overdue')).toHaveLength(1);
    expect(notifications(db, 'market.ship.timeout')).toHaveLength(0);
    db.close();
  });

  test('settling 到 73h 走退款（见回执口径：settling 不参与 48h 自动确认）', async () => {
    const { db, env } = await setup();
    const result = await runMarketTick(env, NOW + 73 * HOUR);
    expect(result.refunded).toBe(1);
    expect(result.autoConfirmed).toBe(0);
    expect(notifications(db, 'market.ship.timeout')).toHaveLength(1);
    expect(notifications(db, 'market.confirm.overdue')).toHaveLength(0);
    db.close();
  });
});

describe('事件入队与机器人 claim', () => {
  test('下单立即产 market.order.created，字段完整；机器人 claim 能领到', async () => {
    const { db, env, orderId } = await setup();
    const created = notifications(db, 'market.order.created');
    expect(created).toHaveLength(1);
    expect(created[0].id).toBe(`market:order.created:${orderId}:0`);
    expect(created[0].payload).toMatchObject({
      kind: 'market.order.created',
      orderId,
      price: 30,
      uids: ['100001'],
      sellerUid: '100001',
      buyerUid: '200002',
      sellerAccountId: 'acc-seller',
      buyerAccountId: 'acc-buyer',
    });
    expect(created[0].payload.message).toContain('有人买了你的蛋');
    expect(
      db.prepare('SELECT side FROM egg_patrol_notifications WHERE id = ?').get(created[0].id),
    ).toMatchObject({ side: 'market-order-created' });

    const response = await handleEggBotBridge(
      new Request('https://example.com/api/egg-bot/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${BOT_TOKEN}` },
        body: JSON.stringify({ botId: '2946301083', qqGroupId: '1124313894' }),
      }),
      env,
      NOW,
    );
    const body = (await response.json()) as { events: Array<Record<string, any>> };
    expect(body.events.some((event) => event.kind === 'market.order.created')).toBe(true);
    db.close();
  });
});
