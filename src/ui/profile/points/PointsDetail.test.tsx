import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MarketLedgerEntry } from '../../../api/market';
import { emptyMarketData } from '../../market/marketModel';
import { marketStore, resetMarketStoreForTest } from '../../market/marketStore';
import { resetServerMarketForTest, seedServerMarketForTest } from '../../market/serverMarketStore';
import { PointsDetail } from './PointsDetail';

/**
 * 积分明细页（2026-12-07；2026-12-08 改为只读服务端）：
 * 可用 / 结算中 / 流水 / 签到记录四块都要出现；未登录只写「登录后查看」，不读本地账本。
 */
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

const ledgerEntry = (
  id: string,
  delta: number,
  kind: MarketLedgerEntry['kind'],
  createdAt: number,
  label?: string,
): MarketLedgerEntry => ({ id, delta, kind, refId: null, createdAt, ...(label ? { label } : {}) });

function seedServer() {
  seedServerMarketForTest('acc-1', {
    points: { available: 185, settling: 75 },
    ledger: [
      ledgerEntry('s-sign-today', 50, 'signin', NOW - 60_000),
      ledgerEntry('s-sign-yesterday', 50, 'signin', NOW - DAY),
      ledgerEntry('s-buy', -45, 'buy', NOW - 2 * DAY),
      ledgerEntry('s-sell', 30, 'sell', NOW - 2 * DAY),
      ledgerEntry('s-init', 100, 'initial', NOW - 3 * DAY),
    ],
    orders: [],
  });
}

describe('积分明细页', () => {
  test('顶部有可用 / 结算中，流水与签到记录都来自服务端快照', () => {
    seedServer();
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

    const records = screen.getAllByTestId('signin-record-row');
    expect(records).toHaveLength(2);
    expect(records[0]).toHaveTextContent('+50');
  });

  test('未登录：写「登录后查看」，流水 / 签到是空态，不显示本地账本数字', () => {
    marketStore.set({
      ...emptyMarketData(),
      ledger: [{ id: 'local', accountId: 'local', delta: 88, reason: 'init', at: NOW }],
    });
    render(<PointsDetail accountId={null} onBack={vi.fn()} />);

    expect(screen.getByTestId('points-login-hint')).toHaveTextContent('登录后查看积分与流水');
    expect(screen.getByTestId('points-available')).toHaveTextContent('登录后查看');
    expect(screen.getByTestId('points-settling')).toHaveTextContent('—');
    expect(screen.getByTestId('points-ledger')).toHaveTextContent('还没有积分记录');
    expect(screen.getByTestId('signin-records')).toHaveTextContent('还没有签到记录');
    expect(screen.queryByText('88')).toBeNull();
  });

  test('返回按钮回「我的」', () => {
    const onBack = vi.fn();
    render(<PointsDetail accountId="acc-1" onBack={onBack} />);
    fireEvent.click(screen.getByTestId('profile-points-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('已登录：只读服务端积分与流水（本地账本不参与）', () => {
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

  test('小阿布扣分 / 退分流水：显示服务端 label 与正负变化，不显示成未知类型', () => {
    seedServerMarketForTest('acc-1', {
      points: { available: 100, settling: 0 },
      ledger: [
        ledgerEntry('bot:req-1:charge', -5, 'bot', NOW, '小阿布 · 生蛋了吗'),
        ledgerEntry('bot:req-1:refund', 5, 'bot', NOW - 10_000, '小阿布 · 退回'),
      ],
      orders: [],
    });
    render(<PointsDetail accountId="acc-1" onBack={vi.fn()} />);

    const rows = screen.getAllByTestId('points-ledger-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('小阿布 · 生蛋了吗');
    expect(rows[0]).toHaveTextContent('-5');
    expect(rows[0]).not.toHaveTextContent('初始积分');
    expect(rows[1]).toHaveTextContent('小阿布 · 退回');
    expect(rows[1]).toHaveTextContent('+5');
  });

  test('401：写「登录后查看」，不回退本地演示账本', () => {
    marketStore.set({
      ...emptyMarketData(),
      ledger: [{ id: 'local', accountId: 'acc-1', delta: 88, reason: 'init', at: NOW }],
    });
    seedServerMarketForTest('acc-1', { status: 'unauthorized', points: { available: 0, settling: 0 } });
    render(<PointsDetail accountId="acc-1" onBack={vi.fn()} />);
    expect(screen.getByTestId('points-login-hint')).toBeInTheDocument();
    expect(screen.getByTestId('points-available')).toHaveTextContent('登录后查看');
    expect(screen.queryByText('88')).toBeNull();
  });
});
