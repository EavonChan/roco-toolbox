import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as api from '../../api/market';
import { MarketApiError } from '../../api/market';
import {
  loadServerMarket,
  resetServerMarketForTest,
  seedServerMarketForTest,
} from './serverMarketStore';

vi.mock('../../api/market', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/market')>();
  return {
    ...actual,
    fetchMarketListings: vi.fn(),
    fetchMarketOrders: vi.fn(),
    fetchMarketPoints: vi.fn(),
    fetchMarketLedger: vi.fn(),
  };
});

const mocked = vi.mocked(api);

beforeEach(() => {
  resetServerMarketForTest();
  mocked.fetchMarketListings.mockResolvedValue([]);
  mocked.fetchMarketOrders.mockResolvedValue([]);
  mocked.fetchMarketPoints.mockResolvedValue({ available: 100, settling: 0 });
  mocked.fetchMarketLedger.mockResolvedValue([]);
});
afterEach(() => {
  resetServerMarketForTest();
  vi.clearAllMocks();
});

test('一次读取四份数据并共享：列表 / 订单 / 积分 / 流水', async () => {
  mocked.fetchMarketListings.mockResolvedValue([{ id: 'l1' } as never]);
  mocked.fetchMarketPoints.mockResolvedValue({ available: 150, settling: 20 });
  mocked.fetchMarketLedger.mockResolvedValue([{ id: 'p1', delta: 50, kind: 'signin', refId: null, createdAt: 1 }]);
  await loadServerMarket('A', true);
  const state = (await import('./serverMarketStore')).getServerMarketState('A');
  expect(state.status).toBe('ready');
  expect(state.loaded).toBe(true);
  expect(state.points).toEqual({ available: 150, settling: 20 });
  expect(state.listings).toHaveLength(1);
  expect(state.ledger).toHaveLength(1);
  expect(mocked.fetchMarketListings).toHaveBeenCalledTimes(1);
});

test('TTL 内复用，不重复请求；force 才重读', async () => {
  await loadServerMarket('A');
  await loadServerMarket('A');
  expect(mocked.fetchMarketListings).toHaveBeenCalledTimes(1);
  await loadServerMarket('A', true);
  expect(mocked.fetchMarketListings).toHaveBeenCalledTimes(2);
});

test('401：记 unauthorized，保留本地兜底资格', async () => {
  mocked.fetchMarketListings.mockRejectedValue(new MarketApiError(401, 'UNAUTHENTICATED', '未登录'));
  await loadServerMarket('A', true);
  const state = (await import('./serverMarketStore')).getServerMarketState('A');
  expect(state.status).toBe('unauthorized');
  expect(state.loaded).toBe(false);
});

test('网络失败：记 error；已有服务端数据时保留旧数据', async () => {
  seedServerMarketForTest('A', { points: { available: 77, settling: 0 } });
  mocked.fetchMarketPoints.mockRejectedValue(new MarketApiError(0, 'NETWORK', '网络连接失败，请重试'));
  await loadServerMarket('A', true);
  const state = (await import('./serverMarketStore')).getServerMarketState('A');
  expect(state.status).toBe('error');
  expect(state.error).toBe('网络连接失败，请重试');
  expect(state.points.available).toBe(77);
});
