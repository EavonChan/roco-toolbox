import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { emptyMarketData } from '../../market/marketModel';
import { marketStore, resetMarketStoreForTest } from '../../market/marketStore';
import { resetServerMarketForTest, seedServerMarketForTest, getServerMarketState } from '../../market/serverMarketStore';
import { useProfilePoints } from './useProfilePoints';

/**
 * 积分只读服务端（2026-12-08 用户口径）。
 *
 * 覆盖四种状态：
 * 1. 首次加载未回来（`loaded=false`）→ `null`，不显示本地假数字；
 * 2. 加载失败（网络 / 401）→ `null`；
 * 3. 未登录（没有 accountId）→ `null`，不请求服务端；
 * 4. 服务端 200 但 body 缺 points → 归一化后 0，不崩。
 * 另加一条：本地旧账本有 42 分也**不得**回退显示。
 */
vi.mock('../../../api/market', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/market')>();
  return {
    ...actual,
    fetchMarketListings: vi.fn().mockResolvedValue([]),
    fetchMarketOrders: vi.fn().mockResolvedValue([]),
    fetchMarketPoints: vi.fn(),
    fetchMarketLedger: vi.fn().mockResolvedValue([]),
  };
});

import * as api from '../../../api/market';

const mocked = vi.mocked(api);

const seedLocalLedger = () => {
  marketStore.set({
    ...emptyMarketData(),
    ledger: [{ id: 'init', accountId: 'acc-1', delta: 42, reason: 'init', at: 1 }],
  });
};

beforeEach(() => {
  resetMarketStoreForTest();
  resetServerMarketForTest();
  window.localStorage.clear();
  seedLocalLedger();
});

afterEach(() => {
  resetServerMarketForTest();
  vi.clearAllMocks();
});

test('首次加载未回来：显示 null，不回退本地 42', () => {
  mocked.fetchMarketPoints.mockReturnValue(new Promise(() => undefined));
  const { result } = renderHook(() => useProfilePoints('acc-1'));
  expect(result.current.available).toBeNull();
  expect(result.current.settling).toBeNull();
  expect(result.current.ledger).toEqual([]);
});

test('加载失败（status=error）：显示 null，不回退本地 42', () => {
  seedServerMarketForTest('acc-1', {
    status: 'error',
    error: '网络连接失败，请重试',
    points: undefined as never,
  });
  const { result } = renderHook(() => useProfilePoints('acc-1'));
  expect(result.current.available).toBeNull();
  expect(result.current.settling).toBeNull();
});

test('未登录：不请求服务端，也不显示本地账本', () => {
  marketStore.set({
    ...emptyMarketData(),
    ledger: [{ id: 'local', accountId: 'local', delta: 7, reason: 'init', at: 1 }],
  });
  const { result } = renderHook(() => useProfilePoints(null));
  expect(result.current.owner).toBe('local');
  expect(result.current.available).toBeNull();
  expect(result.current.settling).toBeNull();
  expect(result.current.ledger).toEqual([]);
  expect(mocked.fetchMarketPoints).not.toHaveBeenCalled();
});

test('server.loaded=true 但 points 为 undefined：归一化后显示 0，不崩', () => {
  seedServerMarketForTest('acc-1', { points: undefined as never });
  const state = getServerMarketState('acc-1');
  expect(state.loaded).toBe(true);
  expect(state.status).toBe('ready');
  const { result } = renderHook(() => useProfilePoints('acc-1'));
  expect(result.current.available).toBe(0);
  expect(result.current.settling).toBe(0);
});
