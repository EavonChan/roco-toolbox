import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  fetchMarketLedger,
  fetchMarketListings,
  fetchMarketOrders,
  fetchMarketPoints,
  type MarketListing,
} from '../../api/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { MarketPane } from './MarketPane';
import { resetServerMarketForTest, seedServerMarketForTest } from './serverMarketStore';

/** C3 回归：上架成功后，刷新共享服务端快照，货架必须立刻出现这颗蛋。 */
const egg: WorkflowEgg = {
  id: 'egg-new',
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
  listed: false,
  location: 'bag',
  labelSource: 'manual',
  heightCm: 31,
  weightGrams: 18_800,
};

const state = vi.hoisted(() => ({ listings: [] as MarketListing[] }));
const createMarketListing = vi.hoisted(() => vi.fn());

vi.mock('../../api/market', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/market')>();
  return {
    ...actual,
    createMarketListing,
    fetchMarketListings: vi.fn(async () => state.listings),
    fetchMarketOrders: vi.fn(async () => []),
    fetchMarketPoints: vi.fn(async () => ({ available: 100, settling: 0 })),
    fetchMarketLedger: vi.fn(async () => []),
    fetchMarketPriceStats: vi.fn(async () => []),
  };
});

beforeEach(() => {
  state.listings = [];
  createMarketListing.mockReset();
  createMarketListing.mockImplementation(async (input: { eggKey: string; eggSnapshot: WorkflowEgg; price: number }) => {
    state.listings = [{
      id: 'listing-new',
      accountId: 'me',
      eggKey: input.eggKey,
      eggSnapshot: input.eggSnapshot,
      price: input.price,
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sellerName: '我',
    }];
    return state.listings[0];
  });
  resetServerMarketForTest();
  seedServerMarketForTest('me', { listings: [], orders: [], points: { available: 100, settling: 0 } });
});
afterEach(() => {
  resetServerMarketForTest();
  vi.clearAllMocks();
});

test('上架成功后，货架立即出现刚上架的蛋', async () => {
  render(<MarketPane eggs={[egg]} me="me" busy={false} initialTab="mine" onToggleListed={vi.fn()} />);
  fireEvent.click(screen.getByTestId('market-my-listing'));
  fireEvent.change(screen.getByTestId('market-price-input'), { target: { value: '45' } });
  fireEvent.click(screen.getByTestId('market-sheet-ok'));

  await waitFor(() => {
    const card = document.querySelector('[data-testid="market-my-listing"][data-egg-id="egg-new"]');
    expect(card).not.toBeNull();
    expect(card).toHaveAttribute('data-price', '45');
  });
});

test('批量上架 10 颗：10 次写入 + 整批结束一次刷新共 14 个请求，不逐颗刷新', async () => {
  const batchEggs: WorkflowEgg[] = Array.from({ length: 10 }, (_, index) => ({
    ...egg,
    id: `egg-batch-${index}`,
    parents: {
      mother: { id: 'mother-1', gameId: 3103, name: '布是石', nature: '固执', body: '大块头', voice: '婉转声' },
      fathers: [{ id: 'father-1', gameId: 3754, name: '火豆丁', nature: '胆小', body: '小不点', voice: '粗嗓门' }],
    },
  }));
  createMarketListing.mockImplementation(async (input: { eggKey: string; eggSnapshot: WorkflowEgg; price: number }) => {
    const listing: MarketListing = {
      id: `listing-${input.eggKey}`,
      accountId: 'me',
      eggKey: input.eggKey,
      eggSnapshot: input.eggSnapshot,
      price: input.price,
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sellerName: '我',
    };
    state.listings = [...state.listings, listing];
    return listing;
  });
  render(
    <MarketPane
      eggs={batchEggs}
      me="me"
      busy={false}
      initialTab="mine"
      shelfV4
      onToggleListed={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
  fireEvent.click(screen.getByTestId('warehouse-all-list'));
  fireEvent.click(screen.getByTestId('price-quick-45'));
  fireEvent.click(screen.getByTestId('price-confirm'));
  await waitFor(() => expect(screen.queryByTestId('price-sheet')).toBeNull());

  expect(createMarketListing).toHaveBeenCalledTimes(10);
  expect(vi.mocked(fetchMarketListings)).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetchMarketOrders)).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetchMarketPoints)).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetchMarketLedger)).toHaveBeenCalledTimes(1);
});

test('服务端已接受的上架即使本机判定更严，货架也不能隐身', () => {
  const unknown: WorkflowEgg = { ...egg, id: 'egg-unknown', labelSource: 'unknown' };
  const listing: MarketListing = {
    id: 'listing-unknown',
    accountId: 'me',
    eggKey: unknown.id,
    eggSnapshot: unknown,
    price: 50,
    status: 'active',
    createdAt: 1,
    updatedAt: 1,
    sellerName: '我',
  };
  state.listings = [listing];
  seedServerMarketForTest('me', { listings: [listing], orders: [], points: { available: 100, settling: 0 } });
  render(<MarketPane eggs={[unknown]} me="me" busy={false} initialTab="mine" onToggleListed={vi.fn()} />);
  expect(document.querySelector('[data-testid="market-my-listing"][data-egg-id="egg-unknown"]')).not.toBeNull();
});
