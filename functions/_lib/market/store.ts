/**
 * 集市服务端存储层（2026-12-07）：挂单 / 订单 / 积分账户 / 积分流水。
 *
 * 状态机（2026-12-07 22:5x 用户拍板）：买家可在 settling 直接确认收货（settling → completed），
 * 卖家先发货则走 settling → shipped → completed；cancelled 只从 settling / shipped 进入。
 *
 * 一致性策略（见回执的「并发与一致性」）：
 * - 挂单占用用条件更新 + 唯一索引兜底：`WHERE status='active'`，同一挂单同时只能有一笔进行中订单；
 * - 钱与订单状态在同一个 `batch()`（D1 单事务）里，任一条失败整批回滚；
 * - 每个「只能发生一次」的动作都有一枚请求级 nonce 写进 `points_ledger.id`，后续扣款 / 加分
 *   以「这枚 nonce 的流水存在」为条件，因此重复确认 / 重复撤单不会重复转账；
 * - `points_accounts.available CHECK(available >= 0)` 兜住并发下的余额不足（整批回滚）。
 */
import { shanghaiDayKey } from '../../../src/domain/market';
import { listBlockedReason, type ListBlockedReason } from '../../../src/shared/eggStore';
import type { WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { newId } from '../util';
import { enqueueMarketEvent, marketEggName } from './events';

export const INITIAL_POINTS = 100;
export const SIGNIN_POINTS = 50;
export const PRICE_MIN = 1;
export const PRICE_MAX = 999;

export type MarketErrorCode =
  | 'UNAUTHENTICATED'
  | 'INVALID_INPUT'
  | 'INVALID_PRICE'
  | 'NOT_FOUND'
  | 'LISTING_NOT_FOUND'
  | 'ORDER_NOT_FOUND'
  | 'NOT_LISTING_OWNER'
  | 'NOT_SELLER'
  | 'NOT_BUYER'
  | 'NOT_ORDER_PARTY'
  | 'CANNOT_BUY_OWN'
  | 'LISTING_NOT_ACTIVE'
  | 'LISTING_HAS_ORDER'
  | 'EGG_ALREADY_LISTED'
  | 'LISTING_BLOCKED'
  | 'INSUFFICIENT_POINTS'
  /** 保留未用：2026-12-07 22:5x 起允许 settling 直接确认；S30 仍可识别该 code。 */
  | 'ORDER_NOT_SHIPPED'
  | 'ORDER_NOT_SHIPPABLE'
  | 'ORDER_COMPLETED'
  | 'ORDER_CANCELLED'
  | 'CANCEL_NOT_ALLOWED'
  /** 账户数字与订单不一致（只可能是人为改库）；返回 500，让管理员介入。 */
  | 'INCONSISTENT_BALANCE';

export class MarketError extends Error {
  constructor(
    readonly code: MarketErrorCode,
    message: string,
    /** 仅 LISTING_BLOCKED 使用：chuanwo / unlabeled / medal / unavailable */
    readonly reason?: ListBlockedReason,
  ) {
    super(message);
    this.name = 'MarketError';
  }
}

const BLOCKED_MESSAGES: Record<ListBlockedReason, string> = {
  chuanwo: '这颗蛋是串窝蛋，不能上架',
  unlabeled: '这颗蛋还没标注，先标注性格 / 体型 / 声音',
  medal: '这颗蛋不是双奖牌，不能上架',
  unavailable: '这颗蛋不在背包或不可流通',
};

export interface PointsView {
  available: number;
  settling: number;
}

export interface MarketListingView {
  id: string;
  accountId: string;
  eggKey: string;
  eggSnapshot: unknown;
  price: number;
  status: 'active' | 'ordered' | 'sold' | 'cancelled';
  createdAt: number;
  updatedAt: number;
  sellerName: string | null;
}

export interface MarketOrderView {
  id: string;
  listingId: string;
  buyerAccountId: string;
  sellerAccountId: string;
  price: number;
  status: 'settling' | 'shipped' | 'completed' | 'cancelled';
  createdAt: number;
  shippedAt: number | null;
  remindCount: number;
  completedAt: number | null;
  cancelledAt: number | null;
  eggKey: string | null;
  eggSnapshot: unknown;
  listingStatus: string | null;
  buyerName: string | null;
  sellerName: string | null;
  /** 以当前登录账号视角：buy = 我是买家，sell = 我是卖家。 */
  side: 'buy' | 'sell';
}

export interface LedgerEntryView {
  id: string;
  delta: number;
  kind: 'signin' | 'buy' | 'sell' | 'refund' | 'initial';
  refId: string | null;
  createdAt: number;
}

interface ListingRow {
  id: string;
  account_id: string;
  egg_key: string;
  egg_snapshot: string;
  price: number;
  status: MarketListingView['status'];
  created_at: number;
  updated_at: number;
  seller_name: string | null;
}

interface OrderRow {
  id: string;
  listing_id: string;
  buyer_account_id: string;
  seller_account_id: string;
  price: number;
  status: MarketOrderView['status'];
  created_at: number;
  shipped_at: number | null;
  remind_count: number;
  completed_at: number | null;
  cancelled_at: number | null;
  egg_key: string | null;
  egg_snapshot: string | null;
  listing_status: string | null;
  buyer_name: string | null;
  seller_name: string | null;
}

const parseSnapshot = (raw: string | null): unknown => {
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
};

const toListing = (row: ListingRow): MarketListingView => ({
  id: row.id,
  accountId: row.account_id,
  eggKey: row.egg_key,
  eggSnapshot: parseSnapshot(row.egg_snapshot),
  price: row.price,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  sellerName: row.seller_name,
});

const toOrder = (row: OrderRow, viewerAccountId: string): MarketOrderView => ({
  id: row.id,
  listingId: row.listing_id,
  buyerAccountId: row.buyer_account_id,
  sellerAccountId: row.seller_account_id,
  price: row.price,
  status: row.status,
  createdAt: row.created_at,
  shippedAt: row.shipped_at,
  remindCount: row.remind_count,
  completedAt: row.completed_at,
  cancelledAt: row.cancelled_at,
  eggKey: row.egg_key,
  eggSnapshot: parseSnapshot(row.egg_snapshot),
  listingStatus: row.listing_status,
  buyerName: row.buyer_name,
  sellerName: row.seller_name,
  side: row.buyer_account_id === viewerAccountId ? 'buy' : 'sell',
});

export function assertPrice(price: unknown): asserts price is number {
  if (
    typeof price !== 'number' ||
    !Number.isInteger(price) ||
    price < PRICE_MIN ||
    price > PRICE_MAX
  ) {
    throw new MarketError('INVALID_PRICE', `价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
  }
}

/** 上架资格直接复用蛋仓的同一套判定（非串窝 + 已标注 + 双奖牌 + 可流通）。 */
export function listingBlockedReason(snapshot: Record<string, unknown>): ListBlockedReason | null {
  return listBlockedReason(snapshot as unknown as WorkflowEgg);
}

export async function ensurePointsAccount(
  db: D1Database,
  accountId: string,
  now = Date.now(),
): Promise<PointsView> {
  const row = await db
    .prepare('SELECT available, settling FROM points_accounts WHERE account_id = ?')
    .bind(accountId)
    .first<PointsView>();
  if (row) return { available: row.available, settling: row.settling };
  // 首次访问：账户 100 分 + 一条 initial 流水，同批落库；并发首次访问靠主键去重。
  await db.batch([
    db
      .prepare(
        'INSERT OR IGNORE INTO points_accounts (account_id, available, settling, updated_at) VALUES (?, ?, 0, ?)',
      )
      .bind(accountId, INITIAL_POINTS, now),
    db
      .prepare(
        `INSERT OR IGNORE INTO points_ledger (id, account_id, delta, kind, ref_id, created_at)
         VALUES (?, ?, ?, 'initial', NULL, ?)`,
      )
      .bind(`initial:${accountId}`, accountId, INITIAL_POINTS, now),
  ]);
  const created = await db
    .prepare('SELECT available, settling FROM points_accounts WHERE account_id = ?')
    .bind(accountId)
    .first<PointsView>();
  return created ?? { available: INITIAL_POINTS, settling: 0 };
}

export async function readPoints(
  db: D1Database,
  accountId: string,
  now = Date.now(),
): Promise<PointsView> {
  return ensurePointsAccount(db, accountId, now);
}

export async function readLedger(
  db: D1Database,
  accountId: string,
  now = Date.now(),
  limit = 100,
): Promise<LedgerEntryView[]> {
  await ensurePointsAccount(db, accountId, now);
  const { results } = await db
    .prepare(
      `SELECT id, delta, kind, ref_id, created_at
         FROM points_ledger
        WHERE account_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?`,
    )
    .bind(accountId, Math.max(1, Math.min(200, Math.trunc(limit))))
    .all<{ id: string; delta: number; kind: LedgerEntryView['kind']; ref_id: string | null; created_at: number }>();
  return results.map((row) => ({
    id: row.id,
    delta: row.delta,
    kind: row.kind,
    refId: row.ref_id,
    createdAt: row.created_at,
  }));
}

export interface SignInResult {
  signedIn: boolean;
  alreadySignedIn: boolean;
  pointsAwarded: number;
  day: string;
  points: PointsView;
}

/** 每日签到：北京日期切日；账户 / 初始流水 / 当日签到流水同批写入。
 *  签到流水主键按「账号 + 日期」确定，插入成功才由触发器加分（重复签到整批无操作）。 */
export async function signIn(
  db: D1Database,
  accountId: string,
  at = Date.now(),
): Promise<SignInResult> {
  const day = shanghaiDayKey(at);
  const ledgerId = `signin:${accountId}:${day}`;
  const results = await db.batch([
    db
      .prepare(
        'INSERT OR IGNORE INTO points_accounts (account_id, available, settling, updated_at) VALUES (?, ?, 0, ?)',
      )
      .bind(accountId, INITIAL_POINTS, at),
    db
      .prepare(
        `INSERT OR IGNORE INTO points_ledger (id, account_id, delta, kind, ref_id, created_at)
         VALUES (?, ?, ?, 'initial', NULL, ?)`,
      )
      .bind(`initial:${accountId}`, accountId, INITIAL_POINTS, at),
    db
      .prepare(
        `INSERT OR IGNORE INTO points_ledger (id, account_id, delta, kind, ref_id, created_at)
         VALUES (?, ?, ?, 'signin', ?, ?)`,
      )
      .bind(ledgerId, accountId, SIGNIN_POINTS, day, at),
  ]);
  const signedIn = (results[2]?.meta.changes ?? 0) > 0;
  return {
    signedIn,
    alreadySignedIn: !signedIn,
    pointsAwarded: signedIn ? SIGNIN_POINTS : 0,
    day,
    points: await readPoints(db, accountId, at),
  };
}

async function readListingRow(db: D1Database, listingId: string): Promise<ListingRow | null> {
  return db
    .prepare(
      `SELECT l.id, l.account_id, l.egg_key, l.egg_snapshot, l.price, l.status,
              l.created_at, l.updated_at, a.username AS seller_name
         FROM market_listings l
         LEFT JOIN accounts a ON a.id = l.account_id
        WHERE l.id = ?`,
    )
    .bind(listingId)
    .first<ListingRow>();
}

async function readOrderRow(db: D1Database, orderId: string): Promise<OrderRow | null> {
  return db
    .prepare(
      `SELECT o.id, o.listing_id, o.buyer_account_id, o.seller_account_id, o.price,
              o.status, o.created_at, o.shipped_at, o.remind_count, o.completed_at,
              o.cancelled_at, l.egg_key, l.egg_snapshot, l.status AS listing_status,
              b.username AS buyer_name, s.username AS seller_name
         FROM market_orders o
         JOIN market_listings l ON l.id = o.listing_id
         LEFT JOIN accounts b ON b.id = o.buyer_account_id
         LEFT JOIN accounts s ON s.id = o.seller_account_id
        WHERE o.id = ?`,
    )
    .bind(orderId)
    .first<OrderRow>();
}

export async function listListings(db: D1Database): Promise<MarketListingView[]> {
  const { results } = await db
    .prepare(
      `SELECT l.id, l.account_id, l.egg_key, l.egg_snapshot, l.price, l.status,
              l.created_at, l.updated_at, a.username AS seller_name
         FROM market_listings l
         LEFT JOIN accounts a ON a.id = l.account_id
        WHERE l.status = 'active'
        ORDER BY l.created_at DESC, l.id DESC`,
    )
    .all<ListingRow>();
  return results.map(toListing);
}

export interface CreateListingInput {
  accountId: string;
  eggKey: string;
  eggSnapshot: Record<string, unknown>;
  price: number;
  now?: number;
}

export async function createListing(
  db: D1Database,
  input: CreateListingInput,
): Promise<MarketListingView> {
  const now = input.now ?? Date.now();
  assertPrice(input.price);
  const reason = listingBlockedReason(input.eggSnapshot);
  if (reason) throw new MarketError('LISTING_BLOCKED', BLOCKED_MESSAGES[reason], reason);

  const existing = await db
    .prepare(
      `SELECT id FROM market_listings
        WHERE egg_key = ? AND status IN ('active', 'ordered')`,
    )
    .bind(input.eggKey)
    .first<{ id: string }>();
  if (existing) throw new MarketError('EGG_ALREADY_LISTED', '这颗蛋已经在售或已被下单');

  const id = newId();
  try {
    await db
      .prepare(
        `INSERT INTO market_listings
           (id, account_id, egg_key, egg_snapshot, price, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      )
      .bind(id, input.accountId, input.eggKey, JSON.stringify(input.eggSnapshot), input.price, now, now)
      .run();
  } catch (error) {
    // 唯一索引兜底：同一颗蛋并发上架只有一条能成功
    if (/UNIQUE constraint failed/i.test(String(error))) {
      throw new MarketError('EGG_ALREADY_LISTED', '这颗蛋已经在售或已被下单');
    }
    throw error;
  }
  const row = await readListingRow(db, id);
  if (!row) throw new MarketError('LISTING_NOT_FOUND', '挂单不存在');
  return toListing(row);
}

export async function updateListingPrice(
  db: D1Database,
  accountId: string,
  listingId: string,
  price: number,
  now = Date.now(),
): Promise<MarketListingView> {
  assertPrice(price);
  const row = await readListingRow(db, listingId);
  if (!row) throw new MarketError('LISTING_NOT_FOUND', '挂单不存在');
  if (row.account_id !== accountId) {
    throw new MarketError('NOT_LISTING_OWNER', '只能改自己的挂单');
  }
  if (row.status === 'ordered') throw new MarketError('LISTING_HAS_ORDER', '已有订单，不能改价');
  if (row.status !== 'active') throw new MarketError('LISTING_NOT_ACTIVE', '只有在售的挂单可以改价');

  const result = await db
    .prepare(
      `UPDATE market_listings
          SET price = ?, updated_at = ?
        WHERE id = ? AND status = 'active'
          AND NOT EXISTS (
            SELECT 1 FROM market_orders
             WHERE listing_id = ? AND status IN ('settling', 'shipped')
          )`,
    )
    .bind(price, now, listingId, listingId)
    .run();
  if ((result.meta.changes ?? 0) === 0) {
    const current = await readListingRow(db, listingId);
    if (current?.status === 'ordered') throw new MarketError('LISTING_HAS_ORDER', '已有订单，不能改价');
    throw new MarketError('LISTING_NOT_ACTIVE', '只有在售的挂单可以改价');
  }
  return toListing((await readListingRow(db, listingId)) as ListingRow);
}

export async function cancelListing(
  db: D1Database,
  accountId: string,
  listingId: string,
  now = Date.now(),
): Promise<MarketListingView> {
  const row = await readListingRow(db, listingId);
  if (!row) throw new MarketError('LISTING_NOT_FOUND', '挂单不存在');
  if (row.account_id !== accountId) {
    throw new MarketError('NOT_LISTING_OWNER', '只能下架自己的挂单');
  }
  // 幂等：已下架直接返回当前状态
  if (row.status === 'cancelled') return toListing(row);
  if (row.status === 'ordered') throw new MarketError('LISTING_HAS_ORDER', '已有订单，不能下架');
  if (row.status !== 'active') throw new MarketError('LISTING_NOT_ACTIVE', '只有在售的挂单可以下架');

  const result = await db
    .prepare(
      `UPDATE market_listings
          SET status = 'cancelled', updated_at = ?
        WHERE id = ? AND status = 'active'
          AND NOT EXISTS (
            SELECT 1 FROM market_orders
             WHERE listing_id = ? AND status IN ('settling', 'shipped')
          )`,
    )
    .bind(now, listingId, listingId)
    .run();
  if ((result.meta.changes ?? 0) === 0) {
    throw new MarketError('LISTING_HAS_ORDER', '已有订单，不能下架');
  }
  return toListing((await readListingRow(db, listingId)) as ListingRow);
}

export interface PlaceOrderResult {
  order: MarketOrderView;
  points: PointsView;
}

export async function placeOrder(
  db: D1Database,
  input: { buyerAccountId: string; listingId: string; now?: number },
): Promise<PlaceOrderResult> {
  const now = input.now ?? Date.now();
  const listing = await db
    .prepare('SELECT id, account_id, price, status FROM market_listings WHERE id = ?')
    .bind(input.listingId)
    .first<{ id: string; account_id: string; price: number; status: string }>();
  if (!listing) throw new MarketError('LISTING_NOT_FOUND', '挂单不存在');
  if (listing.account_id === input.buyerAccountId) {
    throw new MarketError('CANNOT_BUY_OWN', '不能买自己的挂单');
  }
  if (listing.status !== 'active') throw new MarketError('LISTING_NOT_ACTIVE', '这颗蛋已经不在售');

  await ensurePointsAccount(db, input.buyerAccountId, now);

  const orderId = newId();
  const buyLedgerId = `buy:${orderId}`;
  let results: { meta: { changes: number } }[];
  try {
    results = await db.batch([
      // 1) 原子占用：只有仍处于 active 的挂单能生成订单
      db
        .prepare(
          `INSERT INTO market_orders
             (id, listing_id, buyer_account_id, seller_account_id, price, status, created_at, remind_count)
           SELECT ?, l.id, ?, l.account_id, l.price, 'settling', ?, 0
             FROM market_listings l
            WHERE l.id = ? AND l.status = 'active' AND l.account_id <> ?`,
        )
        .bind(orderId, input.buyerAccountId, now, input.listingId, input.buyerAccountId),
      // 2) 后面的写入都以「本请求的订单真的插进去了」为条件，避免挂单被别人先抢走时留下半截数据
      db
        .prepare(
          `UPDATE market_listings SET status = 'ordered', updated_at = ?
            WHERE id = ? AND EXISTS (SELECT 1 FROM market_orders WHERE id = ?)`,
        )
        .bind(now, input.listingId, orderId),
      db
        .prepare(
          `UPDATE points_accounts
              SET available = available - (SELECT price FROM market_orders WHERE id = ?),
                  settling = settling + (SELECT price FROM market_orders WHERE id = ?),
                  updated_at = ?
            WHERE account_id = ?
              AND EXISTS (SELECT 1 FROM market_orders WHERE id = ?)`,
        )
        .bind(orderId, orderId, now, input.buyerAccountId, orderId),
      db
        .prepare(
          `INSERT INTO points_ledger (id, account_id, delta, kind, ref_id, created_at)
           SELECT ?, ?, -price, 'buy', id, ?
             FROM market_orders WHERE id = ?`,
        )
        .bind(buyLedgerId, input.buyerAccountId, now, orderId),
    ]);
  } catch (error) {
    if (/CHECK constraint failed/i.test(String(error))) {
      throw new MarketError('INSUFFICIENT_POINTS', '积分不足');
    }
    if (/UNIQUE constraint failed/i.test(String(error))) {
      throw new MarketError('LISTING_NOT_ACTIVE', '这颗蛋已经不在售');
    }
    throw error;
  }
  if ((results[0]?.meta.changes ?? 0) === 0) {
    throw new MarketError('LISTING_NOT_ACTIVE', '这颗蛋已经不在售');
  }
  const order = await readOrderRow(db, orderId);
  if (!order) throw new MarketError('ORDER_NOT_FOUND', '订单不存在');
  const view = toOrder(order, input.buyerAccountId);
  // 下单事件立即入队（不等 tick）；没有绑定群 / 事件写失败都不影响订单本身。
  try {
    await enqueueMarketEvent(db, {
      order: {
        id: view.id,
        buyerAccountId: view.buyerAccountId,
        sellerAccountId: view.sellerAccountId,
        price: view.price,
        createdAt: view.createdAt,
        eggSnapshot: view.eggSnapshot,
      },
      kind: 'market.order.created',
      targetAccountId: view.sellerAccountId,
      otherAccountId: view.buyerAccountId,
      message: `有人买了你的蛋：${marketEggName(view.eggSnapshot)} · ${view.price} 积分，请到「我的订单」点已发货`,
      now,
    });
  } catch (error) {
    console.error('market event:', error);
  }
  return {
    order: view,
    points: await readPoints(db, input.buyerAccountId, now),
  };
}

export async function listOrders(
  db: D1Database,
  accountId: string,
): Promise<MarketOrderView[]> {
  const { results } = await db
    .prepare(
      `SELECT o.id, o.listing_id, o.buyer_account_id, o.seller_account_id, o.price,
              o.status, o.created_at, o.shipped_at, o.remind_count, o.completed_at,
              o.cancelled_at, l.egg_key, l.egg_snapshot, l.status AS listing_status,
              b.username AS buyer_name, s.username AS seller_name
         FROM market_orders o
         JOIN market_listings l ON l.id = o.listing_id
         LEFT JOIN accounts b ON b.id = o.buyer_account_id
         LEFT JOIN accounts s ON s.id = o.seller_account_id
        WHERE o.buyer_account_id = ? OR o.seller_account_id = ?
        ORDER BY o.created_at DESC, o.id DESC`,
    )
    .bind(accountId, accountId)
    .all<OrderRow>();
  return results.map((row) => toOrder(row, accountId));
}

export async function shipOrder(
  db: D1Database,
  accountId: string,
  orderId: string,
  now = Date.now(),
): Promise<MarketOrderView> {
  const row = await readOrderRow(db, orderId);
  if (!row) throw new MarketError('ORDER_NOT_FOUND', '订单不存在');
  if (row.seller_account_id !== accountId) throw new MarketError('NOT_SELLER', '只有卖家可以发货');
  // 幂等：重复点发货返回当前状态
  if (row.status === 'shipped') return toOrder(row, accountId);
  if (row.status === 'completed') throw new MarketError('ORDER_NOT_SHIPPABLE', '订单已完成，不能再发货');
  if (row.status === 'cancelled') throw new MarketError('ORDER_NOT_SHIPPABLE', '订单已取消，不能再发货');

  await db
    .prepare(
      `UPDATE market_orders SET status = 'shipped', shipped_at = ?
        WHERE id = ? AND status = 'settling'`,
    )
    .bind(now, orderId)
    .run();
  // 并发：撤单先落库时这里要报 409，而不是把 cancelled 当 shipped 返回
  const finalRow = await readOrderRow(db, orderId);
  if (!finalRow || finalRow.status !== 'shipped') {
    if (finalRow?.status === 'cancelled') {
      throw new MarketError('ORDER_NOT_SHIPPABLE', '订单已取消，不能再发货');
    }
    if (finalRow?.status === 'completed') {
      throw new MarketError('ORDER_NOT_SHIPPABLE', '订单已完成，不能再发货');
    }
    throw new MarketError('ORDER_NOT_SHIPPABLE', '订单状态已变化，请刷新后重试');
  }
  return toOrder(finalRow, accountId);
}

export interface ConfirmOrderResult {
  order: MarketOrderView;
  points: PointsView;
}

export async function confirmOrder(
  db: D1Database,
  accountId: string,
  orderId: string,
  now = Date.now(),
): Promise<ConfirmOrderResult> {
  const row = await readOrderRow(db, orderId);
  if (!row) throw new MarketError('ORDER_NOT_FOUND', '订单不存在');
  if (row.buyer_account_id !== accountId) throw new MarketError('NOT_BUYER', '只有买家可以确认收货');
  if (row.status === 'completed') {
    return { order: toOrder(row, accountId), points: await readPoints(db, accountId, now) };
  }
  if (row.status === 'cancelled') throw new MarketError('ORDER_CANCELLED', '订单已取消');
  // 买家可以在卖家发货前直接确认收货（settling → completed）；seller 侧仍可先点发货。
  // 见 docs/方案/集市-交易流程-2026-12-06.md §12.3 与用户 2026-12-07 22:5x 拍板。

  await ensurePointsAccount(db, row.seller_account_id, now);
  await ensurePointsAccount(db, row.buyer_account_id, now);
  const sellLedgerId = `sell:${newId()}`;
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE market_orders SET status = 'completed', completed_at = ?
            WHERE id = ? AND status IN ('settling', 'shipped')`,
        )
        .bind(now, orderId),
      // 卖出流水只允许一笔；本请求的 nonce 没写进去，后面的加分全部不执行（重复确认幂等）
      db
        .prepare(
          `INSERT OR IGNORE INTO points_ledger (id, account_id, delta, kind, ref_id, created_at)
           SELECT ?, ?, ?, 'sell', ?, ?
            WHERE EXISTS (
              SELECT 1 FROM market_orders
               WHERE id = ? AND status = 'completed' AND completed_at = ?
            )`,
        )
        .bind(sellLedgerId, row.seller_account_id, row.price, orderId, now, orderId, now),
      db
        .prepare(
          `UPDATE points_accounts SET available = available + ?, updated_at = ?
            WHERE account_id = ? AND EXISTS (SELECT 1 FROM points_ledger WHERE id = ?)`,
        )
        .bind(row.price, now, row.seller_account_id, sellLedgerId),
      db
        .prepare(
          `UPDATE points_accounts SET settling = settling - ?, updated_at = ?
            WHERE account_id = ? AND EXISTS (SELECT 1 FROM points_ledger WHERE id = ?)`,
        )
        .bind(row.price, now, row.buyer_account_id, sellLedgerId),
      db
        .prepare(
          `UPDATE market_listings SET status = 'sold', updated_at = ?
            WHERE id = ? AND EXISTS (SELECT 1 FROM points_ledger WHERE id = ?)`,
        )
        .bind(now, row.listing_id, sellLedgerId),
    ]);
  } catch (error) {
    if (/CHECK constraint failed/i.test(String(error))) {
      throw new MarketError('INCONSISTENT_BALANCE', '积分账户数据异常，请联系管理员');
    }
    throw error;
  }
  const finalRow = await readOrderRow(db, orderId);
  if (!finalRow || finalRow.status !== 'completed') {
    if (finalRow?.status === 'cancelled') throw new MarketError('ORDER_CANCELLED', '订单已取消');
    throw new MarketError('ORDER_NOT_SHIPPABLE', '订单状态已变化，请刷新后重试');
  }
  return {
    order: toOrder(finalRow, accountId),
    points: await readPoints(db, accountId, now),
  };
}

export async function cancelOrder(
  db: D1Database,
  accountId: string,
  orderId: string,
  now = Date.now(),
): Promise<ConfirmOrderResult> {
  const row = await readOrderRow(db, orderId);
  if (!row) throw new MarketError('ORDER_NOT_FOUND', '订单不存在');
  // 幂等：重复撤单返回当前状态，不再退款
  if (row.status === 'cancelled') {
    return { order: toOrder(row, accountId), points: await readPoints(db, accountId, now) };
  }
  if (row.status === 'completed') throw new MarketError('ORDER_COMPLETED', '订单已完成，不能撤单');

  const isBuyer = row.buyer_account_id === accountId;
  const isSeller = row.seller_account_id === accountId;
  if (!isBuyer && !isSeller) throw new MarketError('NOT_ORDER_PARTY', '不是这笔订单的买卖双方');
  if (isBuyer && row.status === 'shipped') {
    throw new MarketError('CANCEL_NOT_ALLOWED', '卖家已发货，请确认收货；有异议需人工处理');
  }

  await ensurePointsAccount(db, row.buyer_account_id, now);
  const refundLedgerId = `refund:${newId()}`;
  const statusGuard = isBuyer ? "status = 'settling'" : "status IN ('settling', 'shipped')";
  const roleColumn = isBuyer ? 'buyer_account_id' : 'seller_account_id';
  await db.batch([
    db
      .prepare(
        `UPDATE market_orders SET status = 'cancelled', cancelled_at = ?
          WHERE id = ? AND ${statusGuard} AND ${roleColumn} = ?`,
      )
      .bind(now, orderId, accountId),
    db
      .prepare(
        `INSERT OR IGNORE INTO points_ledger (id, account_id, delta, kind, ref_id, created_at)
         SELECT ?, ?, ?, 'refund', ?, ?
          WHERE EXISTS (
            SELECT 1 FROM market_orders
             WHERE id = ? AND status = 'cancelled' AND cancelled_at = ?
          )`,
      )
      .bind(refundLedgerId, row.buyer_account_id, row.price, orderId, now, orderId, now),
    // 只有本请求的退款流水真的写进去了，才退回余额（重复撤单 / 并发撤单都不会重复退款）
    db
      .prepare(
        `UPDATE points_accounts
            SET available = available + ?, settling = settling - ?, updated_at = ?
          WHERE account_id = ? AND EXISTS (SELECT 1 FROM points_ledger WHERE id = ?)`,
      )
      .bind(row.price, row.price, now, row.buyer_account_id, refundLedgerId),
    db
      .prepare(
        `UPDATE market_listings SET status = 'active', updated_at = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM points_ledger WHERE id = ?)`,
      )
      .bind(now, row.listing_id, refundLedgerId),
  ]);
  const finalRow = await readOrderRow(db, orderId);
  if (!finalRow || finalRow.status !== 'cancelled') {
    if (finalRow?.status === 'completed') throw new MarketError('ORDER_COMPLETED', '订单已完成，不能撤单');
    throw new MarketError('CANCEL_NOT_ALLOWED', '订单状态已变化，请刷新后重试');
  }
  return {
    order: toOrder(finalRow, accountId),
    points: await readPoints(db, accountId, now),
  };
}
