/**
 * 集市·积分账本与订单（2026-12-05，一期：全服市场、上架定价/改价/下架、购买/撤单）。
 *
 * 纯函数、无副作用：所有状态迁移都在这里判定，UI 与服务端只负责存取。
 * 口径来源 `docs/方案/积分制买蛋与集市-2026-12-05.md`：
 * - 积分按**账号**记；余额 = 账本求和（`hold` 为负、`release` 为正），冻结 = 未结订单的 hold 之和；
 * - 已有人下单的挂单**不能改价、不能下架**（用户 2026-12-05 口径）；
 * - 买家在卖家交付前可撤单，冻结分全额退回。
 */

export type PointsReason = 'init' | 'hold' | 'release' | 'sell' | 'buy' | 'refund';

export interface PointsEntry {
  id: string;
  accountId: string;
  /** 正负皆可；hold 为负、release/refund/sell 为正。 */
  delta: number;
  reason: PointsReason;
  orderId?: string;
  at: number;
}

export type ListingStatus = 'active' | 'sold' | 'unlisted';

export interface MarketListing {
  id: string;
  eggId: string;
  sellerAccountId: string;
  price: number;
  status: ListingStatus;
  createdAt: number;
  updatedAt: number;
}

export type OrderStatus = 'placed' | 'delivered' | 'done' | 'cancelled';

export interface MarketOrder {
  id: string;
  listingId: string;
  eggId: string;
  sellerAccountId: string;
  buyerAccountId: string;
  price: number;
  status: OrderStatus;
  createdAt: number;
  deliveredAt?: number;
  confirmedAt?: number;
  cancelledAt?: number;
}

export interface MarketState {
  listings: MarketListing[];
  orders: MarketOrder[];
  ledger: PointsEntry[];
}

export const PRICE_MIN = 1;
export const PRICE_MAX = 999;

const fail = (message: string): never => {
  throw new Error(message);
};

export const accountBalance = (state: MarketState, accountId: string): number =>
  state.ledger.filter((e) => e.accountId === accountId).reduce((sum, e) => sum + e.delta, 0);

/** 冻结分 = 还在途（placed / delivered）订单的价格之和。 */
export const frozenBalance = (state: MarketState, accountId: string): number =>
  state.orders
    .filter((o) => o.buyerAccountId === accountId && (o.status === 'placed' || o.status === 'delivered'))
    .reduce((sum, o) => sum + o.price, 0);

/** 可用余额：hold 下单时已从账本扣掉，所以账本和就是可用；冻结额单独展示。 */
export const availableBalance = (state: MarketState, accountId: string): number =>
  accountBalance(state, accountId);

const entry = (accountId: string, delta: number, reason: PointsReason, at: number, orderId?: string): PointsEntry => ({
  id: `${reason}-${accountId}-${at}-${Math.random().toString(36).slice(2, 8)}`,
  accountId,
  delta,
  reason,
  orderId,
  at,
});

export function initPoints(state: MarketState, accountId: string, at: number, amount = 100): MarketState {
  if (state.ledger.some((e) => e.accountId === accountId && e.reason === 'init')) {
    fail('该账号已经领过初始积分');
  }
  return { ...state, ledger: [...state.ledger, entry(accountId, amount, 'init', at)] };
}

const assertPrice = (price: number) => {
  if (!Number.isInteger(price) || price < PRICE_MIN || price > PRICE_MAX) {
    fail(`价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
  }
};

const activeOrderOf = (state: MarketState, listingId: string) =>
  state.orders.find((o) => o.listingId === listingId && (o.status === 'placed' || o.status === 'delivered'));

export function createListing(
  state: MarketState,
  input: { eggId: string; sellerAccountId: string; price: number; at: number },
): MarketState {
  assertPrice(input.price);
  if (state.listings.some((l) => l.eggId === input.eggId && l.status === 'active')) {
    fail('这颗蛋已经在售');
  }
  const listing: MarketListing = {
    id: `l-${input.eggId}-${input.at}`,
    eggId: input.eggId,
    sellerAccountId: input.sellerAccountId,
    price: input.price,
    status: 'active',
    createdAt: input.at,
    updatedAt: input.at,
  };
  return { ...state, listings: [...state.listings, listing] };
}

/** 改价：无人下单才能改（用户 2026-12-05 口径：买下后就不准改了）。 */
export function changePrice(state: MarketState, listingId: string, price: number, at: number): MarketState {
  assertPrice(price);
  const listing = state.listings.find((l) => l.id === listingId) ?? fail('挂单不存在');
  if (listing.status !== 'active') fail('只有在售的挂单可以改价');
  if (activeOrderOf(state, listingId)) fail('已有订单，需先撤单或等单子结束');
  return {
    ...state,
    listings: state.listings.map((l) => (l.id === listingId ? { ...l, price, updatedAt: at } : l)),
  };
}

export function unlist(state: MarketState, listingId: string, at: number): MarketState {
  const listing = state.listings.find((l) => l.id === listingId) ?? fail('挂单不存在');
  if (listing.status !== 'active') fail('只有在售的挂单可以下架');
  if (activeOrderOf(state, listingId)) fail('已有订单，需先撤单或等单子结束');
  return {
    ...state,
    listings: state.listings.map((l) => (l.id === listingId ? { ...l, status: 'unlisted', updatedAt: at } : l)),
  };
}

export function placeOrder(
  state: MarketState,
  input: { listingId: string; buyerAccountId: string; at: number },
): MarketState {
  const listing = state.listings.find((l) => l.id === input.listingId) ?? fail('挂单不存在');
  if (listing.status !== 'active') fail('这颗蛋已经不在售');
  if (listing.sellerAccountId === input.buyerAccountId) fail('不能买自己的挂单');
  if (activeOrderOf(state, listing.id)) fail('这颗蛋已经被下单');
  if (availableBalance(state, input.buyerAccountId) < listing.price) fail('积分不足');
  const order: MarketOrder = {
    id: `o-${listing.id}-${input.at}`,
    listingId: listing.id,
    eggId: listing.eggId,
    sellerAccountId: listing.sellerAccountId,
    buyerAccountId: input.buyerAccountId,
    price: listing.price,
    status: 'placed',
    createdAt: input.at,
  };
  return {
    ...state,
    orders: [...state.orders, order],
    ledger: [...state.ledger, entry(input.buyerAccountId, -listing.price, 'hold', input.at, order.id)],
  };
}

const moveOrder = (state: MarketState, orderId: string, patch: Partial<MarketOrder>): MarketState => ({
  ...state,
  orders: state.orders.map((o) => (o.id === orderId ? { ...o, ...patch } : o)),
});

export function markDelivered(state: MarketState, orderId: string, at: number): MarketState {
  const order = state.orders.find((o) => o.id === orderId) ?? fail('订单不存在');
  if (order.status !== 'placed') fail('只有待交付的订单可以标记已交付');
  return moveOrder(state, orderId, { status: 'delivered', deliveredAt: at });
}

/** 买家确认收到：把冻结的分正式转给卖家（hold 已在账上，这里只记一笔 sell 给卖家、一笔释放给买家）。 */
export function confirmOrder(state: MarketState, orderId: string, at: number): MarketState {
  const order = state.orders.find((o) => o.id === orderId) ?? fail('订单不存在');
  if (order.status !== 'delivered') fail('卖家还没标记已交付');
  return {
    ...moveOrder(state, orderId, { status: 'done', confirmedAt: at }),
    listings: state.listings.map((l) => (l.id === order.listingId ? { ...l, status: 'sold', updatedAt: at } : l)),
    /* 买家的分在下单时就以 hold 扣掉了，确认时只把钱记给卖家；
       再给买家记一笔 release 会变成凭空多出。 */
    ledger: [...state.ledger, entry(order.sellerAccountId, order.price, 'sell', at, order.id)],
  };
}

const cancel = (state: MarketState, orderId: string, at: number): MarketState => {
  const order = state.orders.find((o) => o.id === orderId) ?? fail('订单不存在');
  if (order.status !== 'placed' && order.status !== 'delivered') fail('只有进行中的订单可以取消');
  return {
    ...moveOrder(state, orderId, { status: 'cancelled', cancelledAt: at }),
    listings: state.listings.map((l) => (l.id === order.listingId ? { ...l, status: 'active', updatedAt: at } : l)),
    ledger: [...state.ledger, entry(order.buyerAccountId, order.price, 'refund', at, order.id)],
  };
};

/** 买家撤单：卖家交付前可用；交付后视为争议，走人工，不在本函数里自动处理。 */
export function cancelByBuyer(state: MarketState, orderId: string, at: number): MarketState {
  const order = state.orders.find((o) => o.id === orderId) ?? fail('订单不存在');
  if (order.status !== 'placed') fail('卖家已交付，撤单需人工处理');
  return cancel(state, orderId, at);
}

/** 卖家 48h 未交付：自动取消并全额退回。 */
export function expireUnDelivered(state: MarketState, now: number, hours = 48): MarketState {
  const deadline = now - hours * 3600_000;
  const due = state.orders.filter((o) => o.status === 'placed' && o.createdAt <= deadline);
  return due.reduce((acc, o) => cancel(acc, o.id, now), state);
}

/** 买家 72h 未确认：自动确认，分数归卖家。 */
export function autoConfirmDelivered(state: MarketState, now: number, hours = 72): MarketState {
  const deadline = now - hours * 3600_000;
  const due = state.orders.filter((o) => o.status === 'delivered' && (o.deliveredAt ?? 0) <= deadline);
  return due.reduce((acc, o) => confirmOrder(acc, o.id, now), state);
}
