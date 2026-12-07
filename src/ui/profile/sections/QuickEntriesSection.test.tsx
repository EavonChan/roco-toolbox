import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { emptyMarketData } from '../../market/marketModel';
import { marketStore, resetMarketStoreForTest } from '../../market/marketStore';
import { QuickEntriesSection } from './QuickEntriesSection';
import { makeCtx, sampleTodos } from '../testContext';

/**
 * 四入口（2026-12-07）：蛋仓 / 积分 / 货架 / 订单，2×2、无数据也常驻。
 *
 * 反向用例：「我的小组」整卡与 `profile-section-groups` 必须不存在。
 */
const NOW = Date.UTC(2026, 11, 7, 1, 30);

function seedLedger(
  accountId: string,
  amount: number,
  extra: { placed?: number; delivered?: number; selling?: number } = {},
) {
  const base = emptyMarketData();
  const order = (id: string, status: 'placed' | 'delivered') => ({
    id,
    listingId: `l-${id}`,
    eggId: `e-${id}`,
    sellerAccountId: 'seller',
    buyerAccountId: accountId,
    price: 10,
    status,
    createdAt: NOW,
    ...(status === 'delivered' ? { deliveredAt: NOW } : {}),
  });
  const selling = (id: string) => ({
    ...order(id, 'placed'),
    sellerAccountId: accountId,
    buyerAccountId: 'buyer',
  });
  marketStore.set({
    ...base,
    ledger: [{ id: 'init-1', accountId, delta: amount, reason: 'init', at: NOW }],
    orders: [
      ...Array.from({ length: extra.placed ?? 0 }, (_, index) => order(`placed-${index}`, 'placed')),
      ...Array.from({ length: extra.delivered ?? 0 }, (_, index) => order(`delivered-${index}`, 'delivered')),
      ...Array.from({ length: extra.selling ?? 0 }, (_, index) => selling(`selling-${index}`)),
    ],
  });
}

beforeEach(() => {
  resetMarketStoreForTest();
  window.localStorage.clear();
});

afterEach(cleanup);

describe('四入口', () => {
  test('四张卡都在，顺序为蛋仓 / 积分 / 货架 / 订单，且没有「我的小组」', () => {
    seedLedger('acc-1', 1240, { selling: 1, delivered: 2 });
    render(
      <QuickEntriesSection
        ctx={makeCtx({
          todos: { ...sampleTodos, eggPending: 5, eggListed: 2 },
        })}
      />,
    );

    const grid = screen.getByTestId('profile-quick-entries');
    const cards = [
      screen.getByTestId('profile-egg-card'),
      screen.getByTestId('profile-entry-points'),
      screen.getByTestId('profile-shelf-card'),
      screen.getByTestId('profile-order-card'),
    ];
    for (const card of cards) expect(grid.contains(card)).toBe(true);

    expect(cards[0]).toHaveTextContent('我的蛋仓');
    expect(cards[0]).toHaveTextContent('待标注 5');
    expect(cards[0]).toHaveTextContent('采集覆盖 · 标注');
    expect(cards[1]).toHaveTextContent('我的积分');
    expect(cards[1]).toHaveTextContent('1,240');
    expect(cards[1]).toHaveTextContent('分');
    expect(cards[2]).toHaveTextContent('我的货架');
    expect(cards[2]).toHaveTextContent('在售 2');
    expect(cards[2]).toHaveTextContent('在售 2 颗');
    expect(cards[3]).toHaveTextContent('我的订单');
    expect(cards[3]).toHaveTextContent('待发货 1 · 待确认 2');

    // 反向：小组入口和文案都不存在
    expect(screen.queryByTestId('profile-section-groups')).toBeNull();
    expect(screen.queryByTestId('profile-group-card')).toBeNull();
    expect(screen.queryByText('我的小组')).toBeNull();
    expect(screen.queryByTestId('profile-group-badge')).toBeNull();
  });

  test('点蛋仓 / 货架 / 订单卡走各自导航', () => {
    seedLedger('acc-1', 100);
    const onGoEggStock = vi.fn();
    const onGoShelf = vi.fn();
    const onGoOrders = vi.fn();
    render(<QuickEntriesSection ctx={makeCtx({ onGoEggStock, onGoShelf, onGoOrders })} />);

    fireEvent.click(screen.getByTestId('profile-entry-egg-stock'));
    expect(onGoEggStock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('profile-entry-shelf'));
    expect(onGoShelf).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('profile-entry-orders'));
    expect(onGoOrders).toHaveBeenCalledTimes(1);
  });

  test('点签到：积分 +50、按钮变「已签」置灰、不跳积分明细；当日再点无效', () => {
    seedLedger('acc-1', 1240);
    const onGoPoints = vi.fn();
    render(<QuickEntriesSection ctx={makeCtx({ onGoPoints })} />);

    expect(screen.getByTestId('profile-entry-points-value')).toHaveTextContent('1,240');
    fireEvent.click(screen.getByTestId('profile-entry-points-signin'));

    expect(screen.getByTestId('profile-entry-points-value')).toHaveTextContent('1,290');
    const button = screen.getByTestId('profile-entry-points-signin');
    expect(button).toHaveTextContent('已签');
    expect(button).toBeDisabled();
    expect(onGoPoints).not.toHaveBeenCalled();

    // 已签当日再点：按钮 disabled，积分不再增长
    fireEvent.click(button);
    expect(screen.getByTestId('profile-entry-points-value')).toHaveTextContent('1,290');
  });

  test('点积分卡本体（不是签到按钮）才进积分明细', () => {
    seedLedger('acc-1', 100);
    const onGoPoints = vi.fn();
    render(<QuickEntriesSection ctx={makeCtx({ onGoPoints })} />);

    fireEvent.click(screen.getByTestId('profile-entry-points-title'));
    expect(onGoPoints).toHaveBeenCalledTimes(1);
  });

  test('没有数据也写 0（不藏卡、不写「暂无待处理」）', () => {
    render(
      <QuickEntriesSection
        ctx={makeCtx({
          accountId: null,
          snapshots: [],
          todos: { ...sampleTodos, eggPending: 0, eggListed: 0, claims: 0, confirm: 0 },
        })}
      />,
    );
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('待标注 0');
    expect(screen.getByTestId('profile-entry-points-value')).toHaveTextContent('0');
    expect(screen.getByTestId('profile-shelf-card')).toHaveTextContent('在售 0');
    expect(screen.getByTestId('profile-order-card')).toHaveTextContent('待发货 0 · 待确认 0');
    expect(screen.queryByText('暂无待处理')).toBeNull();
  });

  test('两个蛋仓数字取不到（null）时按 0 写', () => {
    render(
      <QuickEntriesSection
        ctx={makeCtx({ todos: { ...sampleTodos, eggPending: null, eggListed: null } })}
      />,
    );
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('待标注 0');
    expect(screen.getByTestId('profile-shelf-card')).toHaveTextContent('在售 0');
  });
});
