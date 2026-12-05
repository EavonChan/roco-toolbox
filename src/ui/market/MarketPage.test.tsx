import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, test } from 'vitest';
import { placeOrder } from '../../domain/market';
import { MarketPage } from './MarketPage';
import { ensureAccountInit, listEgg } from './marketActions';
import { emptyMarketData, type MarketData } from './marketModel';

/**
 * 集市页级测试（2026-12-06，第 2 段）：渲染整页（三 tab + 顶部积分 + 弹层），
 * 至少覆盖 S0（无挂单）与 S1（有挂单 / 有订单）两种数据状态。
 */
const T = Date.parse('2026-12-06T02:00:00Z'); // 北京时间 10:00

function Harness({ initial, me = 'me' }: { initial: MarketData; me?: string }) {
  const [data, setData] = useState(initial);
  return <MarketPage data={data} me={me} now={T} onChange={setData} />;
}

const eggOf = (eggId: string, eggGameId: number, nature = '平和') => ({
  eggId,
  eggGameId,
  nature,
  body: '大块头',
  voice: '婉转声',
});

const listingId = (eggId: string, step: number): string => `l-${eggId}-${T + step}`;

function s0(): MarketData {
  return ensureAccountInit(emptyMarketData(), 'me', T);
}

/** S1：别人 4 条在售 + 我的 2 条挂单（其中 1 条已被下单）+ 我买下的 1 单。 */
function s1(): MarketData {
  let data: MarketData = {
    ...ensureAccountInit(emptyMarketData(), 'me', T),
    sellerNames: { a: '阿甲', b: '阿乙' },
  };
  data = ensureAccountInit(data, 'a', T);
  data = ensureAccountInit(data, 'b', T);
  const add = (eggId: string, eggGameId: number, price: number, seller: string, step: number, nature = '平和') => {
    data = listEgg(data, { egg: eggOf(eggId, eggGameId, nature), price }, seller, T + step);
  };
  add('l1', 3227, 30, 'a', 1);
  add('l2', 3227, 45, 'b', 2);
  add('l3', 3436, 45, 'a', 3);
  add('l4', 3227, 30, 'me', 4);
  add('l5', 3436, 45, 'me', 5);
  add('l6', 3227, 60, 'b', 6);
  // 我的 l5 被别人下单；b 的 l6 被我下单（我的订单里可撤单）
  data = placeOrder(data, { listingId: listingId('l5', 5), buyerAccountId: 'b', at: T + 50 });
  data = placeOrder(data, { listingId: listingId('l6', 6), buyerAccountId: 'me', at: T + 51 });
  return data;
}

const groupCard = (container: HTMLElement, groupKey: string): HTMLElement => {
  const card = container.querySelector(`[data-group-key="${groupKey}"]`);
  if (!(card instanceof HTMLElement)) throw new Error(`找不到聚合卡 ${groupKey}`);
  return card;
};

describe('集市页', () => {
  test('S0 无挂单：三 tab 都能进，空态不白屏、可用 100 / 冻结 0', () => {
    render(<Harness initial={s0()} />);
    expect(screen.getByTestId('market-page')).toBeInTheDocument();
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 100 · 冻结 0');
    expect(screen.getByTestId('market-empty-browse')).toHaveTextContent('集市还没有挂单');

    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getByTestId('market-empty-mine')).toHaveTextContent('你还没有挂单');

    fireEvent.click(screen.getByTestId('market-tab-orders'));
    expect(screen.getByTestId('market-empty-orders')).toHaveTextContent('还没有订单');
  });

  test('S1 集市：同物种折叠 ×N，展开行有价格 / 卖家，买下后余额与冻结变化', () => {
    const { container } = render(<Harness initial={s1()} />);
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 40 · 冻结 60');
    // 菊花梨 3 颗在售（我的挂单不进集市）、柴渣虫 1 颗
    expect(screen.getByText('3 颗在售')).toBeInTheDocument();
    expect(screen.getByText('1 颗在售')).toBeInTheDocument();

    fireEvent.click(groupCard(container, 'species:3227'));
    expect(screen.getByTestId('market-group-expanded')).toBeInTheDocument();
    const rows = screen.getAllByTestId('market-row');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('30')).toBeInTheDocument();
    expect(within(rows[0]).getByText(/阿甲/)).toBeInTheDocument();
    expect(within(rows[1]).getByText(/阿乙/)).toBeInTheDocument();

    // 余额 40：45 分那颗点「买」直接提示积分不足，不弹确认
    fireEvent.click(within(rows[1]).getByTestId('market-buy'));
    expect(screen.getByRole('alert')).toHaveTextContent('积分不足');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(within(rows[0]).getByTestId('market-buy'));
    expect(screen.getByRole('dialog', { name: '确认购买' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('market-sheet-ok'));
    expect(screen.getByRole('status')).toHaveTextContent('已下单：冻结 30 分');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 10 · 冻结 90');
  });

  test('S1 我的挂单：已有订单的两个按钮都禁用；改价 / 下架 / 重新上架走通', () => {
    const { container } = render(<Harness initial={s1()} />);
    fireEvent.click(screen.getByTestId('market-tab-mine'));
    expect(screen.getAllByTestId('market-my-listing')).toHaveLength(2);

    const ordered = container.querySelector(`[data-listing-id="${listingId('l5', 5)}"]`);
    if (!(ordered instanceof HTMLElement)) throw new Error('缺少已被下单的挂单行');
    expect(ordered).toHaveAttribute('data-ordered', 'true');
    expect(within(ordered).getByTestId('market-reprice')).toBeDisabled();
    expect(within(ordered).getByTestId('market-unlist')).toBeDisabled();
    expect(within(ordered).getByTestId('market-reprice')).toHaveAttribute('title', '已有订单，需先撤单');

    // 在售那条：改价 → 50
    const editable = container.querySelector(`[data-listing-id="${listingId('l4', 4)}"]`);
    if (!(editable instanceof HTMLElement)) throw new Error('缺少在售挂单行');
    fireEvent.click(within(editable).getByTestId('market-reprice'));
    fireEvent.change(screen.getByTestId('market-price-input'), { target: { value: '50' } });
    fireEvent.click(screen.getByTestId('market-sheet-ok'));
    expect(screen.getByRole('status')).toHaveTextContent('已改价：50 分');
    expect(editable).toHaveTextContent('50');

    // 下架 → 回上架池；再上架
    fireEvent.click(within(editable).getByTestId('market-unlist'));
    expect(screen.getAllByTestId('market-my-listing')).toHaveLength(1);
    const shelf = screen.getByTestId('market-shelf-egg');
    expect(shelf).toHaveTextContent('未上架');
    fireEvent.click(within(shelf).getByTestId('market-list'));
    fireEvent.click(screen.getByTestId('market-sheet-ok'));
    expect(screen.queryByTestId('market-shelf-egg')).toBeNull();
    expect(screen.getAllByTestId('market-my-listing')).toHaveLength(2);
  });

  test('S1 我的订单：交付前撤单，冻结全额退回', () => {
    render(<Harness initial={s1()} />);
    fireEvent.click(screen.getByTestId('market-tab-orders'));
    const order = screen.getByTestId('market-my-order');
    expect(order).toHaveAttribute('data-status', 'placed');
    expect(order).toHaveTextContent('阿乙');
    fireEvent.click(within(order).getByTestId('market-cancel-order'));
    expect(screen.getByRole('status')).toHaveTextContent('已撤单：60 分退回');
    expect(screen.getByTestId('market-my-order')).toHaveAttribute('data-status', 'cancelled');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 100 · 冻结 0');
  });

  test('签到：+50 后按钮变「今日已签」并置灰', () => {
    render(<Harness initial={s0()} />);
    fireEvent.click(screen.getByTestId('market-signin'));
    expect(screen.getByRole('status')).toHaveTextContent('已签到：+50 分');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 150 · 冻结 0');
    expect(screen.getByTestId('market-signin')).toHaveTextContent('今日已签');
    expect(screen.getByTestId('market-signin')).toBeDisabled();
  });
});
