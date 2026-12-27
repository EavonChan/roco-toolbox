import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fetchMarketPriceStats, type MarketListing } from '../../api/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { emptyMarketData, type MarketData } from './marketModel';
import { activePriceRangeText, priceReferenceText } from './marketUpgradeModel';
import { ShelfV4 } from './ShelfV4';

vi.mock('../../api/market', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/market')>();
  return {
    ...actual,
    fetchMarketPriceStats: vi.fn(async () => []),
  };
});

/**
 * M3（T-20261223-03）：货架 v4 批量/单颗填价弹层的成交参考 + 当前在售最低/区间。
 * 只读参考；绝不自动覆盖用户输入；无卖家/买家身份。
 */

const T = Date.parse('2026-12-23T12:00:00+08:00');
const ME = 'A';

const mother = {
  id: 'mother-1',
  gameId: 3103,
  name: '布是石',
  nature: '固执',
  body: '大块头',
  voice: '婉转声',
};
const father = {
  id: 'father-1',
  gameId: 3754,
  name: '火豆丁',
  nature: '胆小',
  body: '小不点',
  voice: '粗嗓门',
};

const makeEgg = (id: string, gameId: number, listed: boolean): WorkflowEgg => ({
  id,
  accountId: ME,
  gameAccountKey: 'uid:1001',
  accountName: '甲',
  eggGameId: gameId,
  nature: '固执',
  body: '大块头',
  voice: '婉转声',
  provenance: 'self-bred',
  confidence: 'manual',
  labelSource: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed,
  location: 'bag',
  greenNest: false,
  heightCm: 40,
  weightGrams: 18000,
  obtainedAt: '2026-12-22T21:08:00+08:00',
  lastConfirmedAt: T,
  parents: { mother, fathers: [father] },
});

const EGGS: WorkflowEgg[] = [
  makeEgg('w1', 3103, false),
  makeEgg('w2', 3754, false),
  makeEgg('s1', 3754, true),
  makeEgg('s3', 3754, true),
];

const eggOf = (id: string): WorkflowEgg => {
  const egg = EGGS.find((item) => item.id === id);
  if (!egg) throw new Error(`missing egg ${id}`);
  return egg;
};

const STATS = {
  eggGameId: 3754,
  sampleCount: 6,
  minPrice: 40,
  maxPrice: 70,
  medianPrice: 55,
  lowSample: false,
  windowDays: 30,
};

const listing = (over: Partial<MarketListing> & { id: string; eggKey: string }): MarketListing => ({
  accountId: ME,
  eggSnapshot: eggOf(over.eggKey),
  price: 0,
  status: 'active',
  createdAt: T - 5000,
  updatedAt: T - 5000,
  sellerName: '神秘卖家甲',
  kind: 'points',
  ...over,
});

function fixture(): MarketData {
  return {
    ...emptyMarketData(),
    prices: {},
    listings: [
      listing({ id: 'l-s1', eggKey: 's1', price: 45, kind: 'points', priceStats: STATS }),
      listing({ id: 'l-s2', eggKey: 's1', price: 0, kind: 'free', accountId: 'B', sellerName: '免费卖家' }),
      listing({ id: 'l-s3', eggKey: 's3', price: 60, kind: 'points', accountId: 'B', sellerName: '别的卖家乙' }),
      listing({
        id: 'l-low',
        eggKey: 's1',
        price: 40,
        kind: 'points',
        accountId: 'C',
        sellerName: '最低卖家丙',
        eggSnapshot: { ...eggOf('s1'), eggGameId: 3754 },
      }),
      listing({ id: 'l-cancelled', eggKey: 's3', price: 20, kind: 'points', status: 'cancelled', accountId: 'D' }),
      listing({ id: 'l-ordered', eggKey: 's3', price: 22, kind: 'points', status: 'ordered', accountId: 'D' }),
      listing({ id: 'l-sold', eggKey: 's3', price: 23, kind: 'points', status: 'sold', accountId: 'D' }),
      listing({
        id: 'l-other-species',
        eggKey: 's1',
        price: 5,
        kind: 'points',
        accountId: 'E',
        eggSnapshot: { ...eggOf('s1'), eggGameId: 3999 },
      }),
    ],
  };
}

function renderShelf(data: MarketData = fixture()) {
  const actions = {
    list: vi.fn(async () => undefined),
    reprice: vi.fn(async () => undefined),
    unlist: vi.fn(async () => undefined),
    buy: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    ship: vi.fn(async () => undefined),
    confirm: vi.fn(async () => undefined),
    signIn: vi.fn(async () => undefined),
  };
  render(
    <ShelfV4
      data={data}
      eggs={EGGS}
      me={ME}
      now={T}
      busy={false}
      actions={actions}
      onChange={vi.fn()}
      onToggleListed={vi.fn(async () => undefined)}
    />,
  );
  return actions;
}

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(fetchMarketPriceStats).mockReset();
  vi.mocked(fetchMarketPriceStats).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('activePriceRangeText（纯函数）', () => {
  test('只算同物种 active 积分挂单：最低 + 区间；免费 / 取消 / 已下单 / 售出 / 异种不计', () => {
    const listings = fixture().listings ?? [];
    expect(activePriceRangeText(listings, 3754)).toBe('当前在售 3 条 · 最低 40 分（40–60 分）');
    expect(activePriceRangeText(listings, 3103)).toBeNull();
    expect(activePriceRangeText([], 3754)).toBeNull();
    expect(activePriceRangeText(undefined, 3754)).toBeNull();
  });

  test('只有一条在售：显示最低价；非法价格不计', () => {
    const only = [listing({ id: 'l-one', eggKey: 's1', price: 77, kind: 'points' })];
    expect(activePriceRangeText(only, 3754)).toBe('当前在售 1 条 · 最低 77 分');
    const bad = [
      listing({ id: 'l-bad', eggKey: 's1', price: 1000, kind: 'points' }),
      listing({ id: 'l-zero', eggKey: 's1', price: 0, kind: 'points' }),
    ];
    expect(activePriceRangeText(bad, 3754)).toBeNull();
  });
});

describe('ShelfV4 批量上架弹层 · 成交参考 + 当前在售（只读）', () => {
  test('批量两颗不同物种：各自显示成交参考/低样本或无数据 + 在售最低区间；不泄露身份', () => {
    renderShelf();
    fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
    fireEvent.click(screen.getByTestId('warehouse-check-w1'));
    fireEvent.click(screen.getByTestId('warehouse-check-w2'));
    fireEvent.click(screen.getByTestId('warehouse-batch-button'));
    expect(screen.getByTestId('price-sheet-title')).toHaveTextContent('批量上架 2 颗');

    const ref = screen.getByTestId('price-reference');
    expect(within(ref).getByTestId('price-reference-3103')).toHaveTextContent('暂无成交');
    expect(within(ref).getByTestId('price-active-3103')).toHaveTextContent('当前暂无在售');
    const speciesRow = within(ref).getByTestId('price-reference-3754');
    expect(speciesRow).toHaveTextContent(priceReferenceText(STATS) as string);
    expect(within(ref).getByTestId('price-active-3754')).toHaveTextContent('当前在售 3 条 · 最低 40 分（40–60 分）');
    // 不泄露卖家 / 买家身份
    expect(ref).not.toHaveTextContent('神秘卖家甲');
    expect(ref).not.toHaveTextContent('别的卖家乙');
    expect(ref).not.toHaveTextContent('最低卖家丙');
    expect(ref).not.toHaveTextContent('免费卖家');
  });

  test('参考只读：打开批量弹层不自动填价/覆盖用户输入；输入 55 后保持不变', async () => {
    const actions = renderShelf();
    fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
    fireEvent.click(screen.getByTestId('warehouse-check-w2'));
    fireEvent.click(screen.getByTestId('warehouse-batch-button'));
    const input = screen.getByTestId('price-input');
    expect(input).toHaveValue(null);
    expect(screen.getByTestId('price-reference')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '55' } });
    expect(input).toHaveValue(55);
    // 切到免费再切回付费：价格输入值仍在（参考不会自动改价）
    fireEvent.click(screen.getByTestId('sheet-kind-free'));
    expect(screen.queryByTestId('price-reference')).toBeNull();
    fireEvent.click(screen.getByTestId('sheet-kind-points'));
    expect(screen.getByTestId('price-input')).toHaveValue(55);
    fireEvent.click(screen.getByTestId('price-confirm'));
    await waitFor(() => expect(actions.list).toHaveBeenCalledTimes(1));
    expect(actions.list).toHaveBeenCalledWith(eggOf('w2'), 55, { kind: 'points', note: '', skipRefresh: true });
  });

  test('样本 <3：显示「近期成交少，仅供参考」；无数据仍显示「暂无成交」', () => {
    const data = fixture();
    data.listings = (data.listings ?? []).map((item) =>
      item.priceStats
        ? { ...item, priceStats: { ...item.priceStats, sampleCount: 2, lowSample: true } }
        : item,
    );
    renderShelf(data);
    fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
    fireEvent.click(screen.getByTestId('warehouse-check-w1'));
    fireEvent.click(screen.getByTestId('warehouse-check-w2'));
    fireEvent.click(screen.getByTestId('warehouse-batch-button'));
    const speciesRow = screen.getByTestId('price-reference-3754');
    expect(speciesRow).toHaveTextContent('近期成交少，仅供参考');
    expect(speciesRow).not.toHaveTextContent('暂无成交');
    expect(screen.getByTestId('price-reference-3103')).toHaveTextContent('暂无成交');
  });

  test('RV-152 无在售挂单但有历史成交：按需补拉 price-stats 后显示参考价', async () => {
    const history = {
      eggGameId: 3103,
      sampleCount: 4,
      minPrice: 20,
      maxPrice: 40,
      medianPrice: 30,
      lowSample: false,
      windowDays: 30,
    };
    vi.mocked(fetchMarketPriceStats).mockResolvedValue([history]);
    const data = fixture();
    data.listings = (data.listings ?? []).filter((item) => {
      const snapshot = item.eggSnapshot as { eggGameId?: number } | null;
      return snapshot?.eggGameId !== 3103 && item.priceStats?.eggGameId !== 3103;
    });
    renderShelf(data);
    fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
    fireEvent.click(screen.getByTestId('warehouse-check-w1'));
    fireEvent.click(screen.getByTestId('warehouse-batch-button'));

    const row = screen.getByTestId('price-reference-3103');
    expect(row).toHaveTextContent('暂无成交');
    await waitFor(() => expect(row).toHaveTextContent(priceReferenceText(history) as string));
    expect(row).not.toHaveTextContent('暂无成交');
    expect(screen.getByTestId('price-active-3103')).toHaveTextContent('当前暂无在售');
    expect(fetchMarketPriceStats).toHaveBeenCalledTimes(1);
  });

  test('单颗上架弹层复用同一份参考：展示成交参考 + 在售最低，不自动改价', () => {
    renderShelf();
    fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
    fireEvent.click(screen.getByTestId('warehouse-list-w2'));
    expect(screen.getByTestId('price-input')).toHaveValue(null);
    expect(screen.getByTestId('price-reference-3754')).toHaveTextContent(priceReferenceText(STATS) as string);
    expect(screen.getByTestId('price-active-3754')).toHaveTextContent('当前在售 3 条 · 最低 40 分（40–60 分）');
    fireEvent.change(screen.getByTestId('price-input'), { target: { value: '65' } });
    expect(screen.getByTestId('price-input')).toHaveValue(65);
  });
});
