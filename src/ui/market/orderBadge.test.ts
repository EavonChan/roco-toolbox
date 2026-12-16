import { expect, test } from 'vitest';
import type { MarketOrder } from '../../domain/market';
import { orderBadgeOf } from './orderBadge';

/** AC-K6：红点数 = 待发货 + 待确认收货，不统计组内待办。 */

const order = (id: string, status: MarketOrder['status'], seller: string, buyer: string): MarketOrder => ({
  id,
  listingId: `l-${id}`,
  eggId: `e-${id}`,
  sellerAccountId: seller,
  buyerAccountId: buyer,
  price: 10,
  status,
  createdAt: 1,
});

test('待发货 = 我是卖家且 settling；待确认收货 = 我是买家且 settling / shipped', () => {
  const orders = [
    order('a', 'placed', 'me', 'other'),
    order('b', 'placed', 'other', 'me'),
    order('c', 'delivered', 'other', 'me'),
    order('d', 'done', 'me', 'other'),
    order('e', 'cancelled', 'me', 'other'),
  ];
  expect(orderBadgeOf(orders, 'me')).toEqual({ toDeliver: 1, toConfirm: 2, total: 3 });
});

test('没有账号 / 没有订单时红点为 0', () => {
  expect(orderBadgeOf([], 'me')).toEqual({ toDeliver: 0, toConfirm: 0, total: 0 });
  expect(orderBadgeOf([order('a', 'placed', 'me', 'other')], '')).toEqual({ toDeliver: 0, toConfirm: 0, total: 0 });
});

test('同一笔订单不会既算待发货又算待确认：按状态与角色各归一边', () => {
  // 自己是卖家、已交付给买家 → 不属于我的任一红点
  expect(orderBadgeOf([order('a', 'delivered', 'me', 'other')], 'me')).toEqual({ toDeliver: 0, toConfirm: 0, total: 0 });
  // 自己是买家、结算中 → 待确认收货（买家可不等发货直接确认）
  expect(orderBadgeOf([order('b', 'placed', 'other', 'me')], 'me')).toEqual({ toDeliver: 0, toConfirm: 1, total: 1 });
});
