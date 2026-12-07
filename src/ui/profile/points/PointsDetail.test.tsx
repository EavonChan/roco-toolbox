import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { emptyMarketData } from '../../market/marketModel';
import { marketStore, resetMarketStoreForTest } from '../../market/marketStore';
import { resetServerMarketForTest, seedServerMarketForTest } from '../../market/serverMarketStore';
import { PointsDetail } from './PointsDetail';

/** 积分明细页（2026-12-07）：可用 / 结算中 / 流水 / 签到记录四块都要出现。 */
const NOW = Date.now();
const DAY = 86_400_000;

beforeEach(() => {
  resetMarketStoreForTest();
  resetServerMarketForTest();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  resetServerMarketForTest();
});

function seed() {
  marketStore.set({
    ...emptyMarketData(),
    ledger: [
      { id: 'init', accountId: 'acc-1', delta: 100, reason: 'init', at: NOW - 3 * DAY },
      {
        id: 'sign-today',
        accountId: 'acc-1',
        delta: 50,
        reason: 'sign-in',
        at: NOW - 60_000,
      },
      { id: 'sign-yesterday', accountId: 'acc-1', delta: 50, reason: 'sign-in', at: NOW - DAY },
      { id: 'buy-1', accountId: 'acc-1', delta: -45, reason: 'hold', at: NOW - 2 * DAY },
      { id: 'sell-1', accountId: 'acc-1', delta: 30, reason: 'sell', at: NOW - 2 * DAY },
      { id: 'other', accountId: 'acc-2', delta: 999, reason: 'init', at: NOW },
    ],
    orders: [
      {
        id: 'o-1',
        listingId: 'l-1',
        eggId: 'e-1',
        sellerAccountId: 'seller',
        buyerAccountId: 'acc-1',
        price: 75,
        status: 'placed',
        createdAt: NOW,
      },
    ],
  });
}

describe('积分明细页', () => {
  test('顶部有可用 / 结算中，流水与签到记录按账号过滤', () => {
    seed();
    render(<PointsDetail accountId="acc-1" onBack={vi.fn()} />);

    expect(screen.getByTestId('profile-points-title')).toHaveTextContent('积分明细');
    expect(screen.getByTestId('points-available')).toHaveTextContent('185');
    expect(screen.getByTestId('points-settling')).toHaveTextContent('75');
    expect(screen.getByTestId('points-ledger')).toHaveTextContent('积分流水');
    expect(screen.getByTestId('points-ledger')).not.toHaveTextContent('流水列表');

    const rows = screen.getAllByTestId('points-ledger-row');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('签到');
    expect(rows[0]).toHaveTextContent('+50');
    expect(rows.some((row) => row.textContent?.includes('买蛋'))).toBe(true);
    expect(rows.some((row) => row.textContent?.includes('卖蛋'))).toBe(true);
    expect(rows.some((row) => row.textContent?.includes('初始积分'))).toBe(true);
    // 别人的积分不混进来
    expect(screen.getByTestId('points-ledger').textContent).not.toContain('999');

    const records = screen.getAllByTestId('signin-record-row');
    expect(records).toHaveLength(2);
    expect(records[0]).toHaveTextContent('+50');
  });

  test('没有流水 / 没有签到时写空态，不隐藏区块', () => {
    // 未登录用本机账本，不触发账号初始分，才能看到真正的空态
    render(<PointsDetail accountId={null} onBack={vi.fn()} />);

    expect(screen.getByTestId('points-ledger')).toHaveTextContent('还没有积分记录');
    expect(screen.getByTestId('signin-records')).toHaveTextContent('还没有签到记录');
  });

  test('返回按钮回「我的」', () => {
    const onBack = vi.fn();
    render(<PointsDetail accountId="acc-1" onBack={onBack} />);
    fireEvent.click(screen.getByTestId('profile-points-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('已登录：优先读服务端积分与流水（不再用本地账本）', () => {
    marketStore.set({ ...emptyMarketData(), ledger: [{ id: 'local', accountId: 'acc-1', delta: 1, reason: 'init', at: NOW }] });
    seedServerMarketForTest('acc-1', {
      points: { available: 321, settling: 45 },
      ledger: [
        { id: 's-init', delta: 100, kind: 'initial', refId: null, createdAt: NOW - 3 * DAY },
        { id: 's-sign', delta: 50, kind: 'signin', refId: null, createdAt: NOW - 60_000 },
      ],
      orders: [],
    });
    render(<PointsDetail accountId="acc-1" onBack={vi.fn()} />);
    expect(screen.getByTestId('points-available')).toHaveTextContent('321');
    expect(screen.getByTestId('points-settling')).toHaveTextContent('45');
    const rows = screen.getAllByTestId('points-ledger-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('签到');
    expect(screen.queryByText(/本地/)).toBeNull();
  });

  test('401 / 没有服务端数据：回退本地演示账本，页面不空', () => {
    marketStore.set({
      ...emptyMarketData(),
      ledger: [{ id: 'local', accountId: 'acc-1', delta: 88, reason: 'init', at: NOW }],
    });
    seedServerMarketForTest('acc-1', { status: 'unauthorized', points: { available: 0, settling: 0 } });
    render(<PointsDetail accountId="acc-1" onBack={vi.fn()} />);
    expect(screen.getByTestId('points-available')).toHaveTextContent('88');
    expect(screen.getByTestId('points-ledger-row')).toHaveTextContent('初始积分');
  });
});
