import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { MarketListing } from '../../api/market';
import { emptyEggWorkflow, type WorkflowEgg } from '../../shared/eggWorkflow';
import { EggMatchingHub } from './EggMatchingHub';
import { resetMarketStoreForTest } from '../market/marketStore';
import { resetServerMarketForTest, seedServerMarketForTest } from '../market/serverMarketStore';

const ME = 'a';
const T = 1_700_000_000_000;
let state = emptyEggWorkflow();

vi.mock('./useEggMatching', () => ({
  useEggMatching: () => ({
    data: { version: 0, state },
    loading: false,
    busy: false,
    error: null,
    refresh: vi.fn(),
    mutate: vi.fn().mockResolvedValue(undefined),
  }),
}));

const props = {
  groupId: 'g',
  viewerAccountId: ME,
  species: [
    { gameId: 3103, eggGameId: 3103, name: '布是石', key: '3103', number: '027', eggGroups: [11, 2] },
  ],
  snapshots: [],
};

const makeEgg = (
  id: string,
  options: { accountId?: string; listed?: boolean; greenNest?: boolean; body?: WorkflowEgg['body'] } = {},
): WorkflowEgg => ({
  id,
  accountId: options.accountId ?? ME,
  gameAccountKey: 'uid:a',
  accountName: options.accountId === 'seller' ? '卖家' : '我',
  eggGameId: 3103,
  nature: '固执',
  body: options.body ?? '大块头',
  voice: '婉转声',
  kind: 'ordinary',
  status: 'available',
  listed: options.listed === true,
  location: 'bag',
  provenance: 'self-bred',
  confidence: 'manual',
  labelSource: 'manual',
  greenNest: options.greenNest === true,
  heightCm: 31,
  weightGrams: 18_800,
  obtainedAt: '2026-12-19T21:08:00+08:00',
  lastConfirmedAt: T,
  parents: {
    mother: { id: 'mother-1', gameId: 3103, name: '布是石', nature: '固执', body: '大块头', voice: '婉转声' },
    fathers: [{ id: 'father-1', gameId: 3754, name: '火豆丁', nature: '胆小', body: '小不点', voice: '粗嗓门' }],
  },
});

const listing = (egg: WorkflowEgg, price: number): MarketListing => ({
  id: `listing-${egg.id}`,
  accountId: 'seller',
  eggKey: egg.id,
  eggSnapshot: egg,
  price,
  kind: 'points',
  note: '',
  status: 'active',
  createdAt: T,
  updatedAt: T,
  sellerName: '卖家',
});

beforeEach(() => {
  window.localStorage.clear();
  resetServerMarketForTest();
  resetMarketStoreForTest();
  state = { ...emptyEggWorkflow(), eggs: [] };
});
afterEach(() => {
  cleanup();
  resetServerMarketForTest();
  resetMarketStoreForTest();
  window.localStorage.clear();
});

test('集市 ↔ 货架 ↔ 订单 来回切：MarketPane 不重建，集市搜索/筛选保留', async () => {
  const marketEgg = makeEgg('market-1', { accountId: 'seller' });
  seedServerMarketForTest(ME, {
    status: 'ready',
    listings: [listing(marketEgg, 45)],
    orders: [],
    points: { available: 100, settling: 0 },
  });
  render(<EggMatchingHub {...props} />);

  fireEvent.click(screen.getByTestId('egg-hub-tab-market'));
  const search = await screen.findByTestId('market-search');
  const marketPane = screen.getByTestId('market-page');
  fireEvent.change(search, { target: { value: '布' } });
  fireEvent.click(screen.getByTestId('market-filter-toggle'));
  fireEvent.click(screen.getByTestId('filter-opt-body-body:大块头'));
  expect(screen.getByTestId('market-filter-toggle')).toHaveTextContent('筛选（1）');

  fireEvent.click(screen.getByTestId('egg-hub-entry-shelf'));
  await screen.findByTestId('shelf-sub-tabs');
  expect(screen.queryByTestId('market-p1')).not.toBeNull();

  fireEvent.click(screen.getByTestId('egg-hub-entry-orders'));
  fireEvent.click(screen.getByTestId('egg-hub-tab-market'));
  expect(await screen.findByTestId('market-p1')).toBeInTheDocument();
  expect(screen.getByTestId('market-page')).toBe(marketPane);
  expect(screen.getByTestId('market-search')).toHaveValue('布');
  expect(screen.getByTestId('market-filter-toggle')).toHaveTextContent('筛选（1）');
  expect(screen.getByTestId('filter-opt-body-body:大块头')).toHaveAttribute('aria-pressed', 'true');
});

test('集市 ↔ 货架 ↔ 订单 来回切：货架 v4 仓库搜索/筛选保留', async () => {
  state = {
    ...emptyEggWorkflow(),
    eggs: [
      makeEgg('w1', { greenNest: true }),
      makeEgg('w2', { greenNest: false, body: '小不点' }),
    ],
  };
  render(<EggMatchingHub {...props} />);

  fireEvent.click(screen.getByTestId('egg-hub-entry-shelf'));
  await screen.findByTestId('shelf-sub-tabs');
  fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
  fireEvent.change(screen.getByTestId('warehouse-search'), { target: { value: '小不点' } });
  fireEvent.click(screen.getByTestId('warehouse-filter-self'));
  expect(screen.getByTestId('warehouse-filter-self')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('warehouse-search')).toHaveValue('小不点');

  fireEvent.click(screen.getByTestId('egg-hub-entry-orders'));
  fireEvent.click(screen.getByTestId('egg-hub-entry-shelf'));
  const shelfTabs = await screen.findByTestId('shelf-sub-tabs');
  expect(within(shelfTabs).getByTestId('shelf-tab-warehouse')).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByTestId('warehouse-search')).toHaveValue('小不点');
  expect(screen.getByTestId('warehouse-filter-self')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getAllByTestId(/warehouse-row-/)).toHaveLength(1);
});
