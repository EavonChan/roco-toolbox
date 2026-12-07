import { useMemo } from 'react';
import type { MarketOrder } from '../../domain/market';
import { serverOrderBadgeOf } from './marketServerModel';
import { marketStore } from './marketStore';
import { useServerMarket } from './serverMarketStore';

/**
 * 订单红点（2026-12-07，2026-12-08 接服务端）。
 *
 * 口径：红点 = 待发货 + 待确认收货，不再统计组内待办。
 * - 待发货：我是卖家、订单 settling；
 * - 待确认收货：我是买家、订单 settling 或 shipped（买家可不等发货直接确认）。
 *
 * 已登录读 `/api/market/orders` 的同一份服务端快照；未登录 / 401 / 网络失败
 * 回退本地 `marketStore`，页面不会突然没有数字。
 */
export interface OrderBadge {
  toDeliver: number;
  toConfirm: number;
  total: number;
}

export const EMPTY_ORDER_BADGE: OrderBadge = { toDeliver: 0, toConfirm: 0, total: 0 };

/** 本地订单（未登录演示账本）的红点口径。 */
export function orderBadgeOf(orders: readonly MarketOrder[], accountId: string): OrderBadge {
  if (!accountId) return EMPTY_ORDER_BADGE;
  let toDeliver = 0;
  let toConfirm = 0;
  for (const order of orders) {
    if (order.sellerAccountId === accountId && order.status === 'placed') toDeliver += 1;
    else if (order.buyerAccountId === accountId &&
      (order.status === 'placed' || order.status === 'delivered')) toConfirm += 1;
  }
  return { toDeliver, toConfirm, total: toDeliver + toConfirm };
}

/** 服务端订单接口位（保留给非 hook 调用方；当前 hook 直接读共享快照）。 */
export interface OrderBadgeSource {
  load(accountId: string): Promise<OrderBadge>;
}

export function useOrderBadge(accountId: string | null): OrderBadge {
  const server = useServerMarket(accountId);
  const local = marketStore.use();
  return useMemo(() => {
    if (accountId && server.loaded && server.status !== 'unauthorized') {
      return serverOrderBadgeOf(server.orders ?? [], accountId);
    }
    return orderBadgeOf(local.orders, accountId ?? '');
  }, [accountId, server.loaded, server.orders, local.orders]);
}
