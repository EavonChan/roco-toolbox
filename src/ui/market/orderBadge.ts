import { useMemo } from 'react';
import type { MarketOrder } from '../../domain/market';
import { marketStore } from './marketStore';

/**
 * 订单红点（2026-12-07，S30 / AC-K6）。
 *
 * 口径：红点 = 待发货 + 待确认收货，不再统计组内待办。
 * - 待发货：我是卖家、订单已下单（placed）；
 * - 待确认收货：我是买家、卖家已交付（delivered）。
 *
 * 订单服务端表还没上线（S29 / market-listings 那组），这里先用本地 `marketStore`
 * 的订单兜底；`serverOrderBadgeSource` 是接服务端的接口位，接上后把 `useOrderBadge`
 * 的数据源换掉即可，页面与计数口径不用改。
 */
export interface OrderBadge {
  toDeliver: number;
  toConfirm: number;
  total: number;
}

export const EMPTY_ORDER_BADGE: OrderBadge = { toDeliver: 0, toConfirm: 0, total: 0 };

export function orderBadgeOf(orders: readonly MarketOrder[], accountId: string): OrderBadge {
  if (!accountId) return EMPTY_ORDER_BADGE;
  let toDeliver = 0;
  let toConfirm = 0;
  for (const order of orders) {
    if (order.sellerAccountId === accountId && order.status === 'placed') toDeliver += 1;
    else if (order.buyerAccountId === accountId && order.status === 'delivered') toConfirm += 1;
  }
  return { toDeliver, toConfirm, total: toDeliver + toConfirm };
}

/** 服务端订单接口位：S29 上线后实现 `load`，`useOrderBadge` 优先用它。 */
export interface OrderBadgeSource {
  load(accountId: string): Promise<OrderBadge>;
}

export const serverOrderBadgeSource: OrderBadgeSource | null = null;

/** 页面用：先吃本地订单，服务端接口位接上后可以无痛替换。 */
export function useOrderBadge(accountId: string): OrderBadge {
  const data = marketStore.use();
  return useMemo(() => orderBadgeOf(data.orders, accountId), [data.orders, accountId]);
}
