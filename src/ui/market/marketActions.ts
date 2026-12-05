import {
  cancelByBuyer,
  changePrice,
  createListing,
  initPoints,
  placeOrder,
  signIn,
  unlist,
} from '../../domain/market';
import type { MarketData, MarketEgg } from './marketModel';

/**
 * 集市页的状态迁移（2026-12-06，第 2 段：本地状态）。
 *
 * 页面只拿 `MarketData` + 当前账号 + 时间，调这里得到下一份状态；
 * 钱与单据的规则全部在 `src/domain/market.ts`，这里只补「蛋资料 / 上架池」这些展示字段。
 * 抛错沿用领域层文案（页面直接展示）。
 */
export function ensureAccountInit(data: MarketData, accountId: string, at: number): MarketData {
  if (data.ledger.some((entry) => entry.accountId === accountId && entry.reason === 'init')) {
    return data;
  }
  return initPoints(data, accountId, at);
}

/** 上架：挂单进集市，蛋从上架池移除。 */
export function listEgg(
  data: MarketData,
  input: { egg: MarketEgg; price: number },
  me: string,
  at: number,
): MarketData {
  const next = createListing(data, {
    eggId: input.egg.eggId,
    sellerAccountId: me,
    price: input.price,
    at,
  });
  return {
    ...next,
    eggs: { ...data.eggs, [input.egg.eggId]: input.egg },
    shelf: data.shelf.filter((egg) => egg.eggId !== input.egg.eggId),
  };
}

export function reprice(data: MarketData, listingId: string, price: number, at: number): MarketData {
  return changePrice(data, listingId, price, at);
}

/** 下架：挂单变 unlisted，蛋回到上架池，可以重新定价上架。 */
export function unlistMine(data: MarketData, listingId: string, at: number): MarketData {
  const listing = data.listings.find((item) => item.id === listingId);
  const next = unlist(data, listingId, at);
  const egg = listing ? data.eggs[listing.eggId] : undefined;
  if (!egg || data.shelf.some((item) => item.eggId === egg.eggId)) return next;
  return { ...next, shelf: [...data.shelf, egg] };
}

/**
 * 下单：冻结买家积分。
 * 领域层只在「不能买自己 / 已被下单 / 积分不足」时抛错，页面负责把文案显示出来。
 */
export function buy(data: MarketData, listingId: string, me: string, at: number): MarketData {
  return placeOrder(data, { listingId, buyerAccountId: me, at });
}

/** 买家撤单：交付前全额退回，挂单恢复在售。 */
export function cancelMine(data: MarketData, orderId: string, at: number): MarketData {
  return cancelByBuyer(data, orderId, at);
}

/** 签到：+50 / 日（重复签到抛「今天已签到」）。 */
export function signInToday(data: MarketData, me: string, at: number): MarketData {
  return signIn(data, me, at);
}
