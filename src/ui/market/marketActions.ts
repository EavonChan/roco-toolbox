import {
  cancelByBuyer,
  initPoints,
  placeOrder,
  signIn,
  PRICE_MAX,
  PRICE_MIN,
  type MarketState,
} from '../../domain/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import {
  activeOrderForEgg,
  stateOf,
  stateWithListings,
  type MarketData,
} from './marketModel';

/**
 * 集市页的状态迁移（2026-12-06 第 2 段；同日下午改为吃蛋仓真实蛋）。
 *
 * 钱与单据的规则全部在 `src/domain/market.ts`（本文件不改它们，只做投影/合并）；
 * 这里只负责「价格」这份本地状态，以及把领域层返回的 orders / ledger 写回去。
 */
const merge = (data: MarketData, next: MarketState): MarketData => ({
  ...data,
  orders: next.orders,
  ledger: next.ledger,
});

const fail = (message: string): never => {
  throw new Error(message);
};

const assertPrice = (price: number): void => {
  if (!Number.isInteger(price) || price < PRICE_MIN || price > PRICE_MAX) {
    fail(`价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
  }
};

export function ensureAccountInit(data: MarketData, accountId: string, at: number): MarketData {
  if (data.ledger.some((entry) => entry.accountId === accountId && entry.reason === 'init')) {
    return data;
  }
  return merge(data, initPoints(stateOf(data), accountId, at));
}

/**
 * 补价 / 改价。蛋仓「挂出」只负责 `listed`，价格在这里补：
 * 未定价的蛋在集市显示「待定价」，补完价立即成为可买挂单。
 */
export function setPrice(
  data: MarketData,
  eggId: string,
  price: number,
  at: number,
): MarketData {
  assertPrice(price);
  if (activeOrderForEgg(data, eggId)) fail('已有订单，需先撤单或等单子结束');
  return { ...data, prices: { ...data.prices, [eggId]: { price, at } } };
}

/** 下单：冻结买家积分（领域层校验不能买自己 / 已被下单 / 积分不足）。 */
export function buy(
  data: MarketData,
  eggs: readonly WorkflowEgg[],
  listingId: string,
  me: string,
  at: number,
): MarketData {
  return merge(data, placeOrder(stateWithListings(data, eggs), { listingId, buyerAccountId: me, at }));
}

/** 买家撤单：交付前全额退回，挂单恢复在售。 */
export function cancelMine(data: MarketData, orderId: string, at: number): MarketData {
  return merge(data, cancelByBuyer(stateOf(data), orderId, at));
}

/** 签到：+50 / 日（重复签到抛「今天已签到」）。 */
export function signInToday(data: MarketData, me: string, at: number): MarketData {
  return merge(data, signIn(stateOf(data), me, at));
}
