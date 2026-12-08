import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { MarketOrderView } from '../../api/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { MarketPane } from './MarketPane';
import { resetServerMarketForTest, seedServerMarketForTest } from './serverMarketStore';

/**
 * RV-27：用户可见错误文案统一说「上架」，不再出现旧词「挂单」。
 * 这里走真实 MarketPane：服务端快照里没有可下架的记录，看页面把 action 的报错原样显示成什么。
 */
const egg: WorkflowEgg = {
  id: 'e1',
  accountId: 'me',
  gameAccountKey: 'uid:1',
  accountName: '我',
  eggGameId: 3227,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'self-bred',
  confidence: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  labelSource: 'manual',
};

const cancelledOrder: MarketOrderView = {
  id: 'o1',
  listingId: 'l1',
  buyerAccountId: 'buyer',
  sellerAccountId: 'me',
  price: 30,
  status: 'cancelled',
  createdAt: 1,
  shippedAt: null,
  remindCount: 0,
  completedAt: null,
  cancelledAt: 2,
  eggKey: 'e1',
  eggSnapshot: egg,
  listingStatus: 'ordered',
  buyerName: '买家',
  sellerName: '我',
  side: 'sell',
};

beforeEach(() => {
  resetServerMarketForTest();
});
afterEach(() => {
  resetServerMarketForTest();
});

test('服务端没有可下架记录时，错误文案写「上架」不写「挂单」', async () => {
  // 价格来自已取消订单，但 /listings 为空：页面仍显示「下架」，action 找不到记录。
  seedServerMarketForTest('me', {
    orders: [cancelledOrder],
    points: { available: 0, settling: 0 },
  });
  render(<MarketPane eggs={[egg]} me="me" busy={false} initialTab="mine" onToggleListed={vi.fn()} />);
  // PR82 起卡片上不再有「下架」按钮：先点卡片开悬浮窗，再走弹窗里的下架。
  fireEvent.click(screen.getByTestId('market-my-listing'));
  fireEvent.click(await screen.findByTestId('market-unlist'));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('这个蛋还没有上架'));
  expect(screen.getByRole('alert')).not.toHaveTextContent('挂单');
});
