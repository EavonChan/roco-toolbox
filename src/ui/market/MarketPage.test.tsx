import { fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { placeOrder } from '../../domain/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { MarketPage } from './MarketPage';
import { ensureAccountInit } from './marketActions';
import {
  emptyMarketData,
  listingIdOf,
  stateWithListings,
  type MarketData,
} from './marketModel';

/**
 * 集市页级测试（2026-12-06 第 2 段返工）：蛋来自蛋仓（真实 `WorkflowEgg`），
 * 本地只存价格 / 订单 / 积分。覆盖 S0、蛋仓挂出→集市、补价→可买、筛选、排序、撤单、签到。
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
  lastConfirmedAt: 1,
  ...patch,
});

const otherEgg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg =>
  egg(id, { accountId: 'a', gameAccountKey: 'uid:a', accountName: '阿甲', ...patch });

const s0 = (): MarketData => ensureAccountInit(emptyMarketData(), 'me', T);

/** S1：我的 4 颗挂出（含 1 颗待定价、1 颗已被下单），阿甲 3 颗（含 1 颗特殊蛋），另有 1 颗我没挂出。 */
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
  let data: MarketData = { ...emptyMarketData(), prices };
  data = ensureAccountInit(data, 'me', T);
  data = ensureAccountInit(data, 'a', T);
  // e4（阿甲）被我下单；e8（我的）被阿甲下单（依次走领域层，账本与冻结自洽）
  const order4 = placeOrder(stateWithListings(data, eggs), {
    listingId: listingIdOf('e4'),
    buyerAccountId: 'me',
    at: T + 10,
  });
  data = { ...data, orders: order4.orders, ledger: order4.ledger };
  const order8 = placeOrder(stateWithListings(data, eggs), {
    listingId: listingIdOf('e8'),
    buyerAccountId: 'a',
    at: T + 11,
  });
  data = { ...data, orders: order8.orders, ledger: order8.ledger };
  return { data, eggs };
}

function Harness({
  initial,
  eggs,
  me = 'me',
  embedded = false,
  onToggleListed = async () => undefined,
}: {
  initial: MarketData;
  eggs: readonly WorkflowEgg[];
  me?: string;
  embedded?: boolean;
  onToggleListed?: (eggId: string, listed: boolean) => Promise<void>;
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
      onChange={setData}
      onToggleListed={onToggleListed}
    />
  );
}

const groupCard = (container: HTMLElement, groupKey: string): HTMLElement => {
  const card = container.querySelector(`[data-group-key="${groupKey}"]`);
  if (!(card instanceof HTMLElement)) throw new Error(`找不到聚合卡 ${groupKey}`);
  return card;
};

const rowOf = (container: HTMLElement, eggId: string): HTMLElement | null => {
  const row = container.querySelector(`[data-testid="market-row"][data-egg-id="${eggId}"]`);
  return row instanceof HTMLElement ? row : null;
};

describe('集市页（吃蛋仓真实蛋）', () => {
  test('S0 无蛋：三 tab 都能进，空态不白屏、可用 100 / 冻结 0', () => {
    render(<Harness initial={s0()} eggs={[]} />);
    expect(screen.getByTestId('market-page')).toBeInTheDocument();
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 100 · 冻结 0');
    expect(screen.getByTestId('market-empty-browse')).toHaveTextContent('集市还没有挂单');

    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getByTestId('market-empty-mine')).toHaveTextContent('你还没有挂出蛋');

    fireEvent.click(screen.getByTestId('market-tab-orders'));
    expect(screen.getByTestId('market-empty-orders')).toHaveTextContent('还没有订单');
  });

  test('嵌在换蛋页：不重复大标题和二级 tab，只留筛选 + 蛋卡 + 挂单/订单入口', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} embedded />);
    expect(screen.queryByRole('heading', { name: '集市' })).toBeNull();
    expect(screen.queryByTestId('market-tab-browse')).toBeNull();
    expect(screen.getByTestId('market-balance')).toBeInTheDocument();
    expect(screen.getByTestId('market-search')).toBeInTheDocument();
    expect(screen.getByTestId('market-grid')).toBeInTheDocument();
    expect(screen.getByTestId('market-entry-mine')).toBeInTheDocument();
    expect(screen.getByTestId('market-entry-orders')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('market-entry-mine'));
    expect(screen.getByTestId('market-back-browse')).toBeInTheDocument();
    expect(screen.getByText('我的挂单')).toBeInTheDocument();
  });

  test('蛋仓挂出后集市才出现；没挂出的蛋不出现', () => {
    const hidden = egg('e6', { listed: false });
    const { container, rerender } = render(<Harness initial={s0()} eggs={[hidden]} />);
    expect(container.querySelector('[data-egg-id="e6"]')).toBeNull();

    rerender(<Harness initial={s0()} eggs={[{ ...hidden, listed: true }]} />);
    fireEvent.click(groupCard(container, 'species:3227'));
    expect(rowOf(container, 'e6')).not.toBeNull();
    expect(rowOf(container, 'e6')).toHaveAttribute('data-price', '');
    expect(within(rowOf(container, 'e6')!).getByText('待定价')).toBeInTheDocument();
  });

  test('补价后从「待定价」变成可买（换买家视角点「买」）', async () => {
    const { data, eggs } = s1States();
    const view = render(<Harness initial={data} eggs={eggs} />);
    const container = view.container;
    fireEvent.click(groupCard(container, 'species:3436'));
    const unpriced = rowOf(container, 'e5');
    expect(unpriced).toHaveAttribute('data-price', '');
    fireEvent.click(within(unpriced!).getByTestId('market-set-price'));
    fireEvent.change(screen.getByTestId('market-price-input'), { target: { value: '70' } });
    fireEvent.click(screen.getByTestId('market-sheet-ok'));
    expect(screen.getByRole('status')).toHaveTextContent('已定价 70 分');
    expect(rowOf(container, 'e5')).toHaveAttribute('data-price', '70');

    // 换买家看同一份状态：这颗蛋的「买」可用
    view.rerender(<Harness initial={data} eggs={eggs} me="buyer" />);
    const buyerRow = rowOf(container, 'e5');
    expect(within(buyerRow!).getByTestId('market-buy')).toBeEnabled();
  });

  test('S1 集市：×N 聚合、展开行价格/卖家、买下后余额与冻结变化', () => {
    const { data, eggs } = s1States();
    const { container } = render(<Harness initial={data} eggs={eggs} />);
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 40 · 冻结 60');
    expect(container.querySelectorAll('[data-testid="stock-group-card"]')).toHaveLength(3);
    expect(screen.getByText('3 颗在售')).toBeInTheDocument();
    expect(screen.getByText('2 在售 · 1 待定价')).toBeInTheDocument();
    fireEvent.click(groupCard(container, 'species:3227'));
    const rows = screen.getAllByTestId('market-row');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('30')).toBeInTheDocument();
    expect(within(rows[0]).getByText(/我/)).toBeInTheDocument();
    expect(within(rowOf(container, 'e4')!).getByText(/阿甲/)).toBeInTheDocument();

    // 阿甲的柴渣虫 30 分：余额 40 可买
    fireEvent.click(groupCard(container, 'species:3436'));
    const otherRow = rowOf(container, 'e3');
    fireEvent.click(within(otherRow!).getByTestId('market-buy'));
    expect(screen.getByRole('dialog', { name: '确认购买' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('market-sheet-ok'));
    expect(screen.getByRole('status')).toHaveTextContent('已下单：冻结 30 分');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 10 · 冻结 90');
  });

  test('筛选：性格 / 价格区间作用在展开行上，×N 显示命中数；无关维度不出现', () => {
    const { data, eggs } = s1States();
    const { container } = render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(groupCard(container, 'species:3227'));
    expect(screen.getAllByTestId('market-row')).toHaveLength(3);
    fireEvent.click(screen.getByTestId('market-filters-toggle'));

    // 性格：只留平和（e1/e4）
    fireEvent.click(screen.getByTestId('market-nature-平和'));
    expect(screen.getAllByTestId('market-row')).toHaveLength(2);
    expect(rowOf(container, 'e2')).toBeNull();
    expect(groupCard(container, 'species:3227')).toHaveAttribute('data-egg-count', '2');
    expect(within(groupCard(container, 'species:3227')).getByText(/×2\/3/)).toBeInTheDocument();

    // 价格区间 44~46：只剩 45 分的 e2
    fireEvent.click(screen.getByTestId('market-nature-平和'));
    fireEvent.change(screen.getByTestId('market-price-min'), { target: { value: '44' } });
    fireEvent.change(screen.getByTestId('market-price-max'), { target: { value: '46' } });
    expect(screen.getAllByTestId('market-row')).toHaveLength(1);
    expect(rowOf(container, 'e2')).not.toBeNull();
    expect(within(groupCard(container, 'species:3227')).getByText(/×1\/3/)).toBeInTheDocument();

    // 跟蛋无关的筛选不再出现
    for (const text of ['公母', '炫彩', '异色', '身高', '体重', '月龄', '亲密度']) {
      expect(screen.queryByText(text)).toBeNull();
    }
  });

  test('排序：上架时间让最新定价的行排到前面', () => {
    const { data, eggs } = s1States();
    const { container } = render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(groupCard(container, 'species:3227'));
    const first = () => screen.getAllByTestId('market-row')[0];
    expect(first()).toHaveAttribute('data-egg-id', 'e1');

    fireEvent.click(screen.getByTestId('market-sort-listed'));
    expect(first()).toHaveAttribute('data-egg-id', 'e4');
  });

  test('我的挂单：待定价可补价；已有订单的改价/下架都禁用；下架走蛋仓 action', async () => {
    const { data, eggs } = s1States();
    const onToggleListed = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <Harness initial={data} eggs={eggs} onToggleListed={onToggleListed} />,
    );
    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getAllByTestId('market-my-listing')).toHaveLength(4);

    const pending = container.querySelector('[data-testid="market-my-listing"][data-egg-id="e5"]');
    expect(pending).toHaveTextContent('待定价');
    expect(within(pending as HTMLElement).getByTestId('market-set-price')).toBeInTheDocument();
    expect(within(pending as HTMLElement).getByTestId('market-unlist')).toBeInTheDocument();

    const ordered = container.querySelector('[data-testid="market-my-listing"][data-egg-id="e8"]');
    expect(ordered).toHaveAttribute('data-ordered', 'true');
    expect(within(ordered as HTMLElement).getByTestId('market-reprice')).toBeDisabled();
    expect(within(ordered as HTMLElement).getByTestId('market-unlist')).toBeDisabled();
    expect(within(ordered as HTMLElement).getByTestId('market-reprice')).toHaveAttribute(
      'title',
      '已有订单，需先撤单',
    );

    const editable = container.querySelector('[data-testid="market-my-listing"][data-egg-id="e1"]');
    fireEvent.click(within(editable as HTMLElement).getByTestId('market-unlist'));
    await waitFor(() => expect(onToggleListed).toHaveBeenCalledWith('e1', false));
    expect(screen.getByRole('status')).toHaveTextContent('已下架');
  });

  test('我的订单：交付前撤单，冻结全额退回', () => {
    const { data, eggs } = s1States();
    render(<Harness initial={data} eggs={eggs} />);
    fireEvent.click(screen.getByTestId('market-tab-orders'));
    const order = screen.getByTestId('market-my-order');
    expect(order).toHaveAttribute('data-status', 'placed');
    expect(order).toHaveTextContent('阿甲');
    fireEvent.click(within(order).getByTestId('market-cancel-order'));
    expect(screen.getByRole('status')).toHaveTextContent('已撤单：60 分退回');
    expect(screen.getByTestId('market-my-order')).toHaveAttribute('data-status', 'cancelled');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 100 · 冻结 0');
  });

  test('签到：+50 后按钮变「今日已签」并置灰', () => {
    render(<Harness initial={s0()} eggs={[]} />);
    fireEvent.click(screen.getByTestId('market-signin'));
    expect(screen.getByRole('status')).toHaveTextContent('已签到：+50 分');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 150 · 冻结 0');
    expect(screen.getByTestId('market-signin')).toHaveTextContent('今日已签');
    expect(screen.getByTestId('market-signin')).toBeDisabled();
  });
});
