import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { MarketOrderView } from '../api/market';
import { TabNav } from './TabNav';
import { resetServerMarketForTest, seedServerMarketForTest } from './market/serverMarketStore';

const order = (id: string, status: MarketOrderView['status']): MarketOrderView => ({
  id,
  listingId: `l-${id}`,
  buyerAccountId: 'buyer',
  sellerAccountId: 'A',
  price: 10,
  status,
  createdAt: 1,
  shippedAt: null,
  remindCount: 0,
  completedAt: null,
  cancelledAt: null,
  eggKey: `e-${id}`,
  eggSnapshot: {},
  listingStatus: 'ordered',
  buyerName: '买家',
  sellerName: '我',
  side: 'sell',
});

beforeEach(() => {
  window.localStorage.clear();
  resetServerMarketForTest();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetServerMarketForTest();
});

test('底部恢复 5 个页签：看板 / 家园 / 收集 / 换蛋 / 我的', () => {
  render(<TabNav active="groups" onChange={() => undefined} />);
  const nav = screen.getByRole('navigation');
  expect(within(nav).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
    '看板',
    '家园',
    '收集',
    '换蛋',
    '我的',
  ]);
  expect(screen.queryByRole('button', { name: '集市' })).toBeNull();
});

test('换蛋的红点 = 待发货 + 待确认收货；与标签同一行、徽标不压缩', () => {
  window.localStorage.setItem('roco.accountId', 'A');
  seedServerMarketForTest('A', {
    orders: [
      order('o1', 'settling'),
      { ...order('o2', 'shipped'), buyerAccountId: 'A', sellerAccountId: 'B', side: 'buy' },
      order('o3', 'settling'),
    ],
    points: { available: 100, settling: 20 },
  });
  render(<TabNav active="groups" onChange={() => undefined} />);
  const button = screen.getByRole('button', { name: /换蛋/ });
  expect(button).toHaveClass('whitespace-nowrap');
  const badge = within(button).getByTestId('tab-badge-groups');
  expect(badge).toHaveTextContent('3');
  expect(badge).toHaveClass('shrink-0');
  const row = button.querySelector('span.flex');
  expect(row).not.toBeNull();
  expect(row).toContainElement(badge);
  expect(row).toHaveTextContent(/换蛋\s*3/);
});

test('没有登录 / 没有订单：不显示红点', () => {
  render(<TabNav active="groups" onChange={() => undefined} />);
  expect(screen.queryByTestId('tab-badge-groups')).toBeNull();
});
