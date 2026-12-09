import { fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { MarketOrder } from '../../domain/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { MarketPage } from './MarketPage';
import { countOnShelf, countTradable, isTradableEgg, pricedEggIdsOf } from './tradable';
import { QuickEntriesSection } from '../profile/sections/QuickEntriesSection';
import { makeCtx } from '../profile/testContext';
import { MARKET_DEMO_DETAILS, marketDemoEggs, marketDemoMarketData } from './marketDemo';
import {
  emptyMarketData,
  nameOf,
  type MarketData,
  type MarketEggDetail,
} from './marketModel';

/**
 * 集市页级测试（2026-12-06，2026-12-08 改为「积分只读服务端」）：
 * 蛋来自蛋仓（真实 `WorkflowEgg`），价格 / 订单仍可用本地演示数据；
 * 积分只认 `data.points`（服务端），没有就写「—」，购买 / 签到 / 撤单必须先登录。
 */
const T = Date.parse('2026-12-06T02:00:00Z'); // 北京时间 10:00

afterEach(cleanup);

const egg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'me',
  gameAccountKey: 'uid:me',
  accountName: '我',
  eggGameId: 3227,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'system',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  labelSource: 'system',
  lastConfirmedAt: 1,
  ...patch,
});

const otherEgg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg =>
  egg(id, { accountId: 'a', gameAccountKey: 'uid:a', accountName: '阿甲', ...patch });

const s0 = (): MarketData => emptyMarketData();

const orderOf = (
  listingId: string,
  eggId: string,
  sellerAccountId: string,
  buyerAccountId: string,
  price: number,
  at: number,
): MarketOrder => ({
  id: `o-${listingId}`,
  listingId,
  eggId,
  sellerAccountId,
  buyerAccountId,
  price,
  status: 'placed',
  createdAt: at,
});

/** S1：我的 4 颗在货架上（含 1 颗未上架、1 颗已被下单），阿甲 3 颗（含 1 颗特殊蛋），另有 1 颗我没挂出。 */
function s1States(): { data: MarketData; eggs: WorkflowEgg[] } {
  const eggs: WorkflowEgg[] = [
    egg('e1'),
    egg('e2', { nature: '冷静', body: '小不点', voice: '粗嗓门' }),
    egg('e5', { eggGameId: 3436, nature: '勇敢', body: '小不点' }),
    egg('e6', { nature: '冷静', listed: false }),
    egg('e8', { eggGameId: 3436, nature: '平和' }),
    otherEgg('e3', { eggGameId: 3436 }),
    otherEgg('e4', { voice: '粗嗓门' }),
    otherEgg('e7', { eggGameId: 3198, nature: '任性', body: '小不点', kind: 'special' }),
  ];
  const prices: MarketData['prices'] = {
    e1: { price: 30, at: T + 1 },
    e2: { price: 45, at: T + 2 },
    e3: { price: 30, at: T + 3 },
    e4: { price: 60, at: T + 4 },
    e7: { price: 42, at: T + 5 },
    e8: { price: 35, at: T + 6 },
  };
  // 订单只是展示数据（谁的上架被下单）；积分不从这里算。
  const orders = [
    orderOf('l-e4', 'e4', 'a', 'me', 60, T + 10),
    orderOf('l-e8', 'e8', 'me', 'a', 35, T + 11),
  ];
  return { data: { ...emptyMarketData(), prices, orders }, eggs };
}

function Harness({
  initial,
  eggs,
  me = 'me',
  embedded = false,
  eggDetails,
  onToggleListed = async () => undefined,
  onOpenEggDetail,
}: {
  initial: MarketData;
  eggs: readonly WorkflowEgg[];
  me?: string;
  embedded?: boolean;
  eggDetails?: Record<string, MarketEggDetail>;
  onToggleListed?: (eggId: string, listed: boolean) => Promise<void>;
  onOpenEggDetail?: (egg: WorkflowEgg) => void;
}) {
  const [data, setData] = useState(initial);
  return (
    <MarketPage
      data={data}
      eggs={eggs}
      me={me}
      now={T}
      busy={false}
      embedded={embedded}
      eggDetails={eggDetails}
      onChange={setData}
      onToggleListed={onToggleListed}
      onOpenEggDetail={onOpenEggDetail}
    />
  );
}

/** 组卡在普通文档里；蛋卡在弹层里（portal 到 body），两者都直接查 document。 */
const groupCard = (groupKey: string): HTMLElement => {
  const card = document.querySelector(`[data-group-key="${groupKey}"]`);
  if (!(card instanceof HTMLElement)) throw new Error(`找不到聚合卡 ${groupKey}`);
  return card;
};

const cardOf = (eggId: string): HTMLElement | null => {
  const card = document.querySelector(`[data-testid="market-egg-card"][data-egg-id="${eggId}"]`);
  return card instanceof HTMLElement ? card : null;
};

const openedCards = (): HTMLElement[] =>
  within(screen.getByTestId('market-egg-grid')).getAllByTestId('market-egg-card');

/** 「查看亲本」是卡面上的按钮（外层 wrapper 只做定位）。 */
const parentsButton = (eggId: string): HTMLElement =>
  within(cardOf(eggId)!).getByRole('button', { name: '查看亲本' });

const demoScene = () => (
  <Harness initial={marketDemoMarketData()} eggs={marketDemoEggs()} eggDetails={MARKET_DEMO_DETAILS} />
);

describe('集市页（吃蛋仓真实蛋）', () => {
  test('S0 无蛋：三 tab 都能进，空态不白屏；没有服务端积分就写「—」', () => {
    render(<Harness initial={s0()} eggs={[]} />);
    expect(screen.getByTestId('market-page')).toBeInTheDocument();
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 — · 结算中 —');
    expect(screen.getByTestId('market-signin')).toBeDisabled();
    expect(screen.getByTestId('market-empty-browse')).toHaveTextContent('集市还没有上架的蛋');

    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getByTestId('market-empty-mine')).toHaveTextContent('你的货架还空着');

    fireEvent.click(screen.getByTestId('market-tab-orders'));
    expect(screen.getByTestId('market-empty-orders')).toHaveTextContent('还没有订单');
  });

  test('嵌在换蛋页：不重复大标题和二级 tab，也不再有二级入口 / 返回', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} embedded />);
    expect(screen.queryByRole('heading', { name: '集市' })).toBeNull();
    expect(screen.queryByTestId('market-tab-browse')).toBeNull();
    expect(screen.getByTestId('market-balance')).toBeInTheDocument();
    expect(screen.getByTestId('market-search')).toBeInTheDocument();
    expect(screen.getByTestId('market-grid')).toBeInTheDocument();
    // 2026-12-08 标注：入口与「‹ 集市」返回移除，切页交给换蛋页顶部一行
    expect(screen.queryByTestId('market-entry-mine')).toBeNull();
    expect(screen.queryByTestId('market-entry-orders')).toBeNull();
    expect(screen.queryByTestId('market-back-browse')).toBeNull();
  });

  test('蛋仓挂出只是标记；填价上架后才出现在集市', async () => {
    const marked = egg('e6', { listed: true });
    render(<Harness initial={s0()} eggs={[marked]} />);
    // 只有标记、没有价格：集市里不显示
    expect(document.querySelector('[data-egg-id="e6"]')).toBeNull();

    // 到我的货架补价上架
    fireEvent.click(screen.getByTestId('market-tab-mine'));
    const row = document.querySelector('[data-testid="market-my-listing"][data-egg-id="e6"]');
    expect(row).toHaveTextContent('未上架');
    fireEvent.click(row as HTMLElement);
    fireEvent.change(screen.getByTestId('market-price-input'), { target: { value: '70' } });
    fireEvent.click(screen.getByTestId('market-sheet-ok'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('已上架：70 分'));
    fireEvent.click(screen.getByTestId('market-tab-browse'));
    fireEvent.click(groupCard('species:3227'));
    expect(cardOf('e6')).toHaveAttribute('data-price', '70');
  });

  test('上架必须带价：只写价格才上架，买家才看得到「买」', async () => {
    const { data, eggs } = s1States();
    const onToggleListed = vi.fn().mockResolvedValue(undefined);
    const view = render(<Harness initial={data} eggs={eggs} onToggleListed={onToggleListed} />);

    fireEvent.click(screen.getByTestId('market-tab-mine'));
    const pending = document.querySelector('[data-testid="market-my-listing"][data-egg-id="e5"]');
    expect(pending).toHaveTextContent('未上架');
    fireEvent.click(pending as HTMLElement);
    fireEvent.change(screen.getByTestId('market-price-input'), { target: { value: '70' } });
    fireEvent.click(screen.getByTestId('market-sheet-ok'));

    await waitFor(() => expect(onToggleListed).toHaveBeenCalledWith('e5', true));
    expect(screen.getByRole('status')).toHaveTextContent('已上架：70 分');

    // 换买家看同一份状态：这颗蛋的「买」可用
    view.rerender(<Harness initial={data} eggs={eggs} me="buyer" />);
    fireEvent.click(screen.getByTestId('market-tab-browse'));
    fireEvent.click(groupCard('species:3436'));
    expect(within(cardOf('e5')!).getByTestId('market-buy')).toBeEnabled();
  });

  test('S1 集市：×N 聚合、悬浮窗两列卡；未登录买不了、不显示本地积分', () => {
    const { data, eggs } = s1States();
    const { container } = render(<Harness initial={data} eggs={eggs} />);
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 — · 结算中 —');
    // e7 是特殊蛋（不可交易）：不再出现在集市，只剩 3227 / 3436 两组。
    expect(container.querySelectorAll('[data-testid="stock-group-card"]')).toHaveLength(2);
    expect(screen.getByText('2 颗在售')).toBeInTheDocument();
    expect(screen.queryByText('未上架')).toBeNull();
    // 不再有行内展开块
    expect(screen.queryByTestId('market-group-expanded')).toBeNull();

    fireEvent.click(groupCard('species:3227'));
    expect(screen.getByRole('dialog', { name: `集市 · ${nameOf(3227)}` })).toBeInTheDocument();
    expect(screen.getByTestId('market-egg-grid')).toHaveClass('grid', 'grid-cols-2');
    const cards = openedCards();
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText('30')).toBeInTheDocument();
    expect(within(cards[0]).getByText(/我/)).toBeInTheDocument();

    // 未登录：点购买只提示登录，不开确认弹层、不动余额
    fireEvent.click(groupCard('species:3436'));
    expect(within(cardOf('e3')!).getByTestId('market-buy')).toHaveAttribute('title', '登录后购买');
    fireEvent.click(within(cardOf('e3')!).getByTestId('market-buy'));
    expect(screen.queryByRole('dialog', { name: '确认购买' })).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('登录后才能购买');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 — · 结算中 —');
  });

  test('不可交易的蛋不进集市：串窝 / 缺声音奖牌 / 异色 / 特殊；页面张数与 selector 一致', () => {
    const eggs = [
      egg('e-ok'),
      egg('e-chuanwo', { chuanwo: true }),
      egg('e-no-voice', { voice: 'unknown' }),
      egg('e-shiny', { kind: 'shiny' }),
      egg('e-special', { kind: 'special' }),
    ];
    const prices = Object.fromEntries(eggs.map((item) => [item.id, { price: 30, at: T }]));
    render(<Harness initial={{ ...emptyMarketData(), prices }} eggs={eggs} me="buyer" />);

    // 只剩 e-ok 一张聚合卡；selector 数出来的可交易颗数与页面一致。
    expect(countTradable(eggs)).toBe(1);
    expect(document.querySelectorAll('[data-testid="stock-group-card"]')).toHaveLength(countTradable(eggs));
    fireEvent.click(groupCard('species:3227'));
    const shown = openedCards().map((card) => card.getAttribute('data-egg-id'));
    expect(shown).toEqual(eggs.filter(isTradableEgg).map((item) => item.id));
    expect(shown).toEqual(['e-ok']);
  });

  test('我的货架：不可交易的蛋不进候选；可交易的上架 / 未上架才显示', () => {
    const eggs = [
      egg('e-ok'),
      egg('e-shiny', { kind: 'shiny' }),
      egg('e-chuanwo', { chuanwo: true }),
      egg('e-no-voice', { voice: 'unknown' }),
      egg('e-unlabeled', { labelSource: 'unknown' }),
    ];
    const prices = { 'e-ok': { price: 30, at: T }, 'e-shiny': { price: 10, at: T } };
    render(<Harness initial={{ ...emptyMarketData(), prices }} eggs={eggs} />);
    fireEvent.click(screen.getByTestId('market-tab-mine'));

    const rows = [...document.querySelectorAll('[data-testid="market-my-listing"]')];
    expect(rows.map((row) => row.getAttribute('data-egg-id'))).toEqual(
      eggs.filter(isTradableEgg).map((item) => item.id),
    );
    expect(rows.map((row) => row.getAttribute('data-egg-id'))).toEqual(['e-ok']);
    // 异色蛋有价也仍不显示（不冒充电架在售）
    expect(screen.getByTestId('market-page')).not.toHaveTextContent('不可交易');
  });

  test('集市「我的货架」入口已上移到换蛋页一行（market 内不再重复）', () => {
    const { data, eggs } = s1States();
    const count = countOnShelf(eggs, pricedEggIdsOf(data.prices), 'me');
    expect(count).toBe(3);

    const market = render(<Harness initial={data} eggs={eggs} embedded />);
    expect(screen.queryByTestId('market-entry-mine')).toBeNull();
    expect(screen.queryByTestId('market-entry-orders')).toBeNull();
    market.unmount();

    render(
      <QuickEntriesSection
        ctx={makeCtx({
          accountId: 'me',
          todos: { ...makeCtx().todos, eggPending: 0, eggListed: count },
        })}
      />,
    );
    expect(screen.getByTestId('profile-shelf-badge')).toHaveTextContent(String(count));
    expect(screen.getByTestId('profile-shelf-sub')).toHaveTextContent(`在售 ${count} 颗`);
  });

  test('筛选：性格 / 价格区间作用在悬浮窗卡上，×N 显示命中数；无关维度不出现', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(groupCard('species:3227'));
    expect(openedCards()).toHaveLength(2);
    fireEvent.click(screen.getByTestId('market-filters-toggle'));
    fireEvent.click(screen.getByTestId('filter-tile-nature'));

    // 性格：只留平和（e1；e4 已被下单，不在集市）
    fireEvent.click(screen.getByTestId('market-nature-平和'));
    expect(openedCards()).toHaveLength(1);
    expect(cardOf('e2')).toBeNull();
    expect(groupCard('species:3227')).toHaveAttribute('data-egg-count', '1');

    // 价格区间 44~46：只剩 45 分的 e2
    fireEvent.click(screen.getByTestId('market-nature-平和'));
    fireEvent.change(screen.getByTestId('market-price-min'), { target: { value: '44' } });
    fireEvent.change(screen.getByTestId('market-price-max'), { target: { value: '46' } });
    expect(openedCards()).toHaveLength(1);
    expect(cardOf('e2')).not.toBeNull();

    // 跟蛋无关的筛选不再出现（卡面的「尺寸 / 重量 / 声音」是蛋的数据列，不算筛选维度）
    for (const text of ['公母', '炫彩', '异色', '身高', '体重', '月龄', '亲密度']) {
      expect(screen.queryByText(text)).toBeNull();
    }
  });

  test('筛选面板复用背包手风琴：计数、摘要、0 不禁用、重置清搜索', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(screen.getByTestId('market-filters-toggle'));

    // 体型/声音始终可见；集市是过滤器，0 命中的选项也要能选（A3）
    expect(screen.getByTestId('filter-row-body')).toBeInTheDocument();
    expect(screen.getByTestId('filter-row-voice')).toBeInTheDocument();
    expect(screen.getByTestId('market-body-满体重')).not.toBeDisabled();
    expect(screen.getByTestId('market-voice-+100')).not.toBeDisabled();
    expect(screen.queryByTestId('filter-tile-species')).toBeNull();
    // A1：筛选浮层横向铺满，不再固定 21rem 偏窄
    const panel = screen.getByTestId('market-filters');
    expect(panel.className).toContain('left-0');
    expect(panel.className).toContain('right-0');
    expect(panel.className).toContain('max-w-none');

    // 同一时刻只开一个维度：先开性格，再开蛋组，性格面板收起
    fireEvent.click(screen.getByTestId('filter-tile-nature'));
    expect(screen.getByTestId('filter-panel-nature')).toBeInTheDocument();
    expect(screen.getByTestId('market-nature-target-toggle')).toHaveTextContent('八大性格');
    expect(screen.getByTestId('market-nature-show-all')).toHaveTextContent('全部性格');
    expect(screen.getByTestId('market-nature-select-all')).toHaveTextContent('全选');
    expect(screen.getByTestId('market-nature-clear')).toHaveTextContent('清除');
    expect(screen.getByTestId('market-nature-平和')).toHaveTextContent('(2)');
    fireEvent.click(screen.getByTestId('market-nature-show-all'));
    expect(screen.getByTestId('market-nature-group-物攻')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('filter-tile-eggGroup'));
    expect(screen.queryByTestId('filter-panel-nature')).toBeNull();
    expect(screen.getByTestId('filter-panel-eggGroup')).toBeInTheDocument();
    expect(screen.getByTestId('market-eggGroup-mode-multi')).toHaveTextContent('多选');
    expect(screen.getByTestId('market-eggGroup-mode-dual')).toHaveTextContent('双组');
    expect(screen.getByTestId('market-eggGroup-clear')).toHaveTextContent('清除');
    expect(screen.getByTestId('filter-panel-eggGroup').querySelector('.grid-cols-4')).not.toBeNull();
    expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);

    fireEvent.click(screen.getByTestId('filter-tile-nature'));
    fireEvent.click(screen.getByTestId('market-nature-平和'));
    expect(screen.getByTestId('market-filters-selected')).toHaveTextContent('已选：平和');
    expect(screen.getByTestId('market-filters-toggle')).toHaveTextContent('筛选（1）');

    // 重置清筛选和搜索框
    fireEvent.change(screen.getByTestId('market-search'), { target: { value: '火' } });
    fireEvent.click(screen.getByTestId('market-filters-reset'));
    expect(screen.getByTestId('market-filters-toggle')).toHaveTextContent('筛选');
    expect(screen.queryByTestId('market-filters-selected')).toBeNull();
    expect(screen.getByTestId('market-search')).toHaveValue('');
  });

  test('排序：上架时间让最新定价的卡排到前面', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(groupCard('species:3227'));
    const first = () => openedCards()[0];
    expect(first()).toHaveAttribute('data-egg-id', 'e1');

    fireEvent.click(screen.getByTestId('market-sort-listed'));
    expect(first()).toHaveAttribute('data-egg-id', 'e2');
  });

  test('排序：最右可切正序倒序', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    const keys = () => [...document.querySelectorAll('[data-group-key]')].map((el) => el.getAttribute('data-group-key'));

    expect(screen.queryByTestId('market-sort-number')).toBeNull();
    expect(screen.queryByTestId('market-sort-group')).toBeNull();
    expect(screen.getByTestId('market-sort-asc')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('market-sort-species'));
    const asc = keys();
    fireEvent.click(screen.getByTestId('market-sort-desc'));
    expect(screen.getByTestId('market-sort-desc')).toHaveAttribute('aria-pressed', 'true');
    expect(keys()).toEqual([...asc].reverse());
  });

  test('D2：货架筛选只有全部 / 在售 / 未上架，且各自集合正确', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getByTestId('shelf-filter-all')).toBeInTheDocument();
    expect(screen.getByTestId('shelf-filter-on')).toHaveTextContent('在售');
    expect(screen.getByTestId('shelf-filter-unlisted')).toHaveTextContent('未上架');
    expect(screen.queryByTestId('shelf-filter-off')).toBeNull();
    expect(screen.queryByTestId('shelf-filter-pre')).toBeNull();
    expect(screen.queryByText(['预', '上架'].join(''))).toBeNull();
    expect(screen.queryByText('已成交')).toBeNull();

    fireEvent.click(screen.getByTestId('shelf-filter-on'));
    const onCards = screen.getAllByTestId('market-my-listing');
    expect(onCards.length).toBeGreaterThan(0);
    expect(onCards.every((card) => (card.getAttribute('data-price') ?? '') !== '')).toBe(true);

    fireEvent.click(screen.getByTestId('shelf-filter-unlisted'));
    const unlistedCards = screen.getAllByTestId('market-my-listing');
    expect(unlistedCards.length).toBeGreaterThan(0);
    expect(unlistedCards.every((card) => !card.getAttribute('data-price'))).toBe(true);
    expect(unlistedCards.every((card) => !card.textContent?.includes('积分'))).toBe(true);

    fireEvent.click(screen.getByTestId('shelf-filter-all'));
    expect(screen.getByTestId('shelf-filter-all')).toHaveAttribute('aria-pressed', 'true');
  });

  test('改价弹窗显示蛋详情，并可打开标注', () => {
    const { data } = s1States();
    const eggWithInfo = egg('e1', {
      heightCm: 31, weightGrams: 18_800, parents: {
        mother: { id: 'm1', gameId: 3227, name: '母本', nature: '平和', body: '大块头', voice: '婉转声' },
        fathers: [{ id: 'f1', gameId: 3436, name: '父本', nature: '固执', body: '大块头', voice: '+100' }],
      },
    });
    const onOpenEggDetail = vi.fn();
    render(<Harness initial={data} eggs={[eggWithInfo]} onOpenEggDetail={onOpenEggDetail} />);
    fireEvent.click(screen.getByTestId('market-tab-mine'));
    fireEvent.click(document.querySelector('[data-testid="market-my-listing"]') as HTMLElement);
    expect(screen.getByTestId('market-sheet-detail')).toHaveTextContent('0.310 m');
    expect(screen.getByTestId('market-sheet-detail')).toHaveTextContent('18.800 kg');
    expect(screen.getByTestId('market-sheet-detail')).toHaveTextContent('平和');
    expect(screen.getByTestId('market-sheet-detail')).toHaveTextContent('大块头');
    expect(screen.getByTestId('market-sheet-detail')).toHaveTextContent('婉转声');
    fireEvent.click(screen.getByTestId('market-sheet-view-detail'));
    expect(onOpenEggDetail).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }));
  });

  test('我的货架：未上架可填价；已有订单的改价/下架都禁用；下架走蛋仓 action', async () => {
    const { data, eggs } = s1States();
    const onToggleListed = vi.fn().mockResolvedValue(undefined);
    render(<Harness initial={data} eggs={eggs} onToggleListed={onToggleListed} />);
    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getAllByTestId('market-my-listing')).toHaveLength(4);

    const pending = document.querySelector('[data-testid="market-my-listing"][data-egg-id="e5"]');
    expect(pending).toHaveTextContent('未上架');
    expect(pending).not.toHaveTextContent('未定价');
    expect(pending).not.toHaveTextContent('积分');
    expect(pending).not.toBeNull();
    // 2026-12-08：卡片上不再有改价/下架按钮，改价与下架都在点开的悬浮窗里
    expect(within(pending as HTMLElement).queryByTestId('market-reprice')).toBeNull();
    expect(within(pending as HTMLElement).queryByTestId('market-unlist')).toBeNull();

    const ordered = document.querySelector('[data-testid="market-my-listing"][data-egg-id="e8"]');
    expect(ordered).toHaveAttribute('data-ordered', 'true');

    const editable = document.querySelector('[data-testid="market-my-listing"][data-egg-id="e1"]');
    fireEvent.click(editable as HTMLElement);
    fireEvent.click(screen.getByTestId('market-unlist'));
    await waitFor(() => expect(onToggleListed).toHaveBeenCalledWith('e1', false));
    expect(screen.getByRole('status')).toHaveTextContent('已撤下');
    const after = document.querySelector('[data-testid="market-my-listing"][data-egg-id="e1"]');
    expect(after).toHaveAttribute('data-price', '');
    expect(after).toHaveTextContent('未上架');
    expect(after).not.toHaveTextContent('积分');
  });

  test('我的订单：未登录只读，不出现撤单 / 发货 / 确认按钮', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(screen.getByTestId('market-tab-orders'));
    const order = screen.getAllByTestId('market-my-order')
      .find((row) => row.getAttribute('data-side') === 'buy')!;
    expect(order).toHaveAttribute('data-status', 'placed');
    // 2026-12-08：可用/签到只在集市浏览页显示，订单子页不显示
    expect(screen.queryByTestId('market-balance')).toBeNull();
    expect(order).toHaveTextContent('阿甲');
    expect(within(order).queryByTestId('market-cancel-order')).toBeNull();
    expect(screen.queryByTestId('market-ship-order')).toBeNull();
    expect(screen.queryByTestId('market-confirm-order')).toBeNull();
  });

  test('签到：未登录按钮置灰，不写本地账本、不加分', () => {
    render(<Harness initial={s0()} eggs={[]} />);
    const button = screen.getByTestId('market-signin');
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 — · 结算中 —');
  });
});

describe('集市蛋卡片（悬浮窗里的卡面）', () => {
  test('卡面元素顺序：头像→名字→亲本→奖牌→性格→尺寸→蛋重→声音→所有者→按钮→价格', () => {
    render(demoScene());
    fireEvent.click(groupCard('species:3227'));
    const parts = [...cardOf('demo:1')!.querySelectorAll('[data-part]')].map((element) =>
      element.getAttribute('data-testid'),
    );
    expect(parts).toEqual([
      'market-egg-avatar',
      'market-egg-name',
      'market-egg-parents',
      'market-egg-medals',
      'market-egg-nature',
      'market-egg-size',
      'market-egg-weight',
      'market-egg-voice',
      'market-egg-owner',
      'market-egg-acts',
      'market-egg-price',
    ]);
  });

  test('数据列：有数据写数值，缺数据写「—」', () => {
    render(demoScene());
    fireEvent.click(groupCard('species:3227'));

    const full = cardOf('demo:1')!;
    expect(within(full).getByTestId('market-egg-size')).toHaveTextContent('0.92m');
    expect(within(full).getByTestId('market-egg-weight')).toHaveTextContent('1.18kg');
    expect(within(full).getByTestId('market-egg-voice')).toHaveTextContent('+100dB');

    // demo:2 缺蛋重，但蛋高 / 分贝都有
    const partial = cardOf('demo:2')!;
    expect(within(partial).getByTestId('market-egg-size')).toHaveTextContent('0.41m');
    expect(within(partial).getByTestId('market-egg-weight')).toHaveTextContent('—');
    expect(within(partial).getByTestId('market-egg-voice')).toHaveTextContent('-45dB');

    // demo:3 蛋高 / 蛋重 / 分贝全缺：三列都是「—」
    expect(within(cardOf('demo:3')!).getAllByText('—')).toHaveLength(3);
  });

  test('没有亲本数据就不渲染「查看亲本」', () => {
    render(demoScene());
    fireEvent.click(groupCard('species:3227'));
    expect(within(cardOf('demo:3')!).queryByTestId('market-egg-parents')).toBeNull();
    expect(within(cardOf('demo:2')!).getByTestId('market-egg-parents')).toHaveTextContent('查看亲本');
    expect(within(cardOf('demo:1')!).getByTestId('market-egg-parents')).toBeInTheDocument();
  });

  test('亲本弹窗：标题「亲本 · 蛋名」，母 / 父各一行，缺项写「—」', () => {
    render(demoScene());
    fireEvent.click(groupCard('species:3227'));

    fireEvent.click(parentsButton('demo:1'));
    const full = screen.getByRole('dialog', { name: `亲本 · ${nameOf(3227)}` });
    expect(within(full).getByTestId('market-egg-parent-mother')).toHaveTextContent('阿花');
    expect(within(full).getByTestId('market-egg-parent-father')).toHaveTextContent('阿白');

    fireEvent.click(within(full).getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog', { name: `亲本 · ${nameOf(3227)}` })).toBeNull();

    fireEvent.click(parentsButton('demo:2'));
    const partial = screen.getByRole('dialog', { name: `亲本 · ${nameOf(3227)}` });
    expect(within(partial).getByTestId('market-egg-parent-mother')).toHaveTextContent('青叶');
    expect(within(partial).getByTestId('market-egg-parent-father')).toHaveTextContent('—');
  });

  test('加入购物车只给提示：不动积分、不建订单、按钮不变成已加入', () => {
    render(demoScene());
    fireEvent.click(groupCard('species:3227'));
    const balanceBefore = screen.getByTestId('market-balance').textContent;
    const cart = within(cardOf('demo:1')!).getByTestId('market-add-cart');
    expect(cart).toHaveTextContent('加入购物车');

    fireEvent.click(cart);
    expect(screen.getByRole('status')).toHaveTextContent('购物车暂未开放');
    expect(screen.getByTestId('market-balance').textContent).toBe(balanceBefore);
    expect(within(cardOf('demo:1')!).getByTestId('market-add-cart')).toHaveTextContent('加入购物车');
  });

  test('价格 / 积分 文案用黑色；体型声音选中只留描边、不再叠计数角标（2026-12-08 标注）', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(screen.getByTestId('market-filters-toggle'));

    const priceRow = screen.getByTestId('market-filter-price');
    const labels = [...priceRow.querySelectorAll('span')];
    expect(labels[0]).toHaveTextContent('价格');
    expect(labels[0]).toHaveClass('text-black');
    expect(labels[labels.length - 1]).toHaveTextContent('积分');
    expect(labels[labels.length - 1]).toHaveClass('text-black');

    // 奖牌 chip：没有右上角计数角标
    const bodyRow = screen.getByTestId('filter-row-body');
    expect(bodyRow.querySelectorAll('.rounded-full')).toHaveLength(0);
    const voiceRow = screen.getByTestId('filter-row-voice');
    expect(voiceRow.querySelectorAll('.rounded-full')).toHaveLength(0);

    // 选中态：只留深色描边，不再盖绿色底（挑一个带奖牌图标的 chip）
    const medalChip = within(bodyRow)
      .getAllByRole('button')
      .find((button) => button.querySelector('img') && !(button as HTMLButtonElement).disabled);
    expect(medalChip).toBeTruthy();
    fireEvent.click(medalChip as HTMLElement);
    expect(medalChip).toHaveAttribute('aria-pressed', 'true');
    expect((medalChip as HTMLElement).className).not.toContain('bg-emerald-100');
    expect((medalChip as HTMLElement).className).toContain('border-slate-800');
  });
});
