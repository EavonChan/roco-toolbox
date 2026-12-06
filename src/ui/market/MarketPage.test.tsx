import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, test } from 'vitest';
import { placeOrder } from '../../domain/market';
import { MarketPage } from './MarketPage';
import { ensureAccountInit, listEgg } from './marketActions';
import { emptyMarketData, type MarketData, type MarketEgg } from './marketModel';
import { EGG_CARD_COLUMN_WIDTH, EGG_CARD_OFFSETS, MarketEggCard } from './MarketEggCard';

/**
 * 集市页级测试（2026-12-06，第 2 段）：渲染整页（三 tab + 顶部积分 + 弹层），
 * 至少覆盖 S0（无挂单）与 S1（有挂单 / 有订单）两种数据状态。
 *
 * 第三段（2026-12-06）：点组卡改成**居中悬浮窗**（ModalSurface placement=dialog）。
 *
 * 第四段（2026-12-06，蛋卡片·市集版）：卡面照 `原型/蛋卡片-市集编辑器-2026-12-06.html`
 * 的真实数据版式，一行两张；覆盖八项卡面、缺数据「—」、无亲本不渲染按钮、
 * 查看亲本弹窗、购买仍走确认层。
 */
const T = Date.parse('2026-12-06T02:00:00Z'); // 北京时间 10:00

function Harness({ initial, me = 'me' }: { initial: MarketData; me?: string }) {
  const [data, setData] = useState(initial);
  return <MarketPage data={data} me={me} now={T} onChange={setData} />;
}

const eggOf = (eggId: string, eggGameId: number, nature = '平和', extra: Partial<MarketEgg> = {}) => ({
  eggId,
  eggGameId,
  nature,
  body: '大块头',
  voice: '婉转声',
  ...extra,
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
  const add = (
    eggId: string,
    eggGameId: number,
    price: number,
    seller: string,
    step: number,
    nature = '平和',
    extra: Partial<MarketEgg> = {},
  ) => {
    data = listEgg(data, { egg: eggOf(eggId, eggGameId, nature, extra), price }, seller, T + step);
  };
  // l1：尺寸 + 重量 + 双亲都有；l2：只有尺寸 / 重量，无亲本；l6：三项全缺（卡面显示「—」）
  add('l1', 3227, 30, 'a', 1, '平和', {
    heightCm: 34,
    weightGrams: 2320,
    parents: { mother: '菊花梨 · 大块头', father: '柴渣虫 · 小不点' },
  });
  add('l2', 3227, 45, 'b', 2, '平和', { heightCm: 29, weightGrams: 1100 });
  add('l3', 3436, 45, 'a', 3);
  add('l4', 3227, 30, 'me', 4);
  add('l5', 3436, 45, 'me', 5);
  add('l6', 3227, 60, 'b', 6);
  // 我的 l5 被别人下单；b 的 l6 被我下单（我的订单里可撤单）
  data = placeOrder(data, { listingId: listingId('l5', 5), buyerAccountId: 'b', at: T + 50 });
  data = placeOrder(data, { listingId: listingId('l6', 6), buyerAccountId: 'me', at: T + 51 });
  return data;
}

/** S2：一颗没标性格的蛋（不渲染性格胶囊，分组标题写「性格未标注」）。 */
function s2(): MarketData {
  let data: MarketData = { ...ensureAccountInit(emptyMarketData(), 'me', T), sellerNames: { a: '阿甲' } };
  data = ensureAccountInit(data, 'a', T);
  return listEgg(data, { egg: eggOf('n1', 3227, ''), price: 20 }, 'a', T + 1);
}

/** S3：两个性格分组（胆小 2 颗 / 固执 1 颗），组内按价格升序。 */
function s3(): MarketData {
  let data: MarketData = { ...ensureAccountInit(emptyMarketData(), 'me', T), sellerNames: { a: '阿甲' } };
  data = ensureAccountInit(data, 'a', T);
  const add = (eggId: string, price: number, nature: string, step: number) => {
    data = listEgg(data, { egg: eggOf(eggId, 3227, nature), price }, 'a', T + step);
  };
  add('m1', 50, '固执', 1);
  add('m2', 20, '胆小', 2);
  add('m3', 30, '胆小', 3);
  return data;
}

/** S4：只有父本的一颗蛋（母亲项要显示「—」）。 */
function s4(): MarketData {
  let data: MarketData = { ...ensureAccountInit(emptyMarketData(), 'me', T), sellerNames: { a: '阿甲' } };
  data = ensureAccountInit(data, 'a', T);
  return listEgg(
    data,
    {
      egg: eggOf('p1', 3227, '平和', {
        heightCm: 36,
        weightGrams: 2410,
        parents: { father: '柴渣虫 · 小不点' },
      }),
      price: 22,
    },
    'a',
    T + 1,
  );
}

const groupCard = (container: HTMLElement, groupKey: string): HTMLElement => {
  const card = container.querySelector(`[data-group-key="${groupKey}"]`);
  if (!(card instanceof HTMLElement)) throw new Error(`找不到聚合卡 ${groupKey}`);
  return card;
};

/** 打开 3227（菊花梨）的悬浮窗，返回 dialog 与卡面。 */
const openDialog = (container: HTMLElement, title: string) => {
  fireEvent.click(groupCard(container, 'species:3227'));
  const dialog = screen.getByRole('dialog', { name: title });
  return { dialog, cards: within(dialog).getAllByTestId('market-egg-card') };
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

  test('S1 集市：点组卡开居中悬浮窗，一行两张；卡面八项按确认版式排开', () => {
    const { container } = render(<Harness initial={s1()} />);
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 40 · 冻结 60');
    // 菊花梨 3 颗在售（我的挂单不进集市）、柴渣虫 1 颗
    expect(screen.getByText('3 颗在售')).toBeInTheDocument();
    expect(screen.getByText('1 颗在售')).toBeInTheDocument();

    const card = groupCard(container, 'species:3227');
    expect(card).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(card);

    // 行内展开面板必须消失，换成居中悬浮窗
    expect(screen.queryByTestId('market-group-expanded')).toBeNull();
    const dialog = screen.getByRole('dialog', { name: '菊花梨 · 3 颗在售' });
    expect(card).toHaveAttribute('aria-expanded', 'true');

    // 一行两张：同性格组内是两列网格，间距 8（gap-2）
    const grids = within(dialog).getAllByTestId('market-egg-grid');
    expect(grids).toHaveLength(1);
    expect(grids[0]).toHaveAttribute('data-cols', '2');
    expect(grids[0].className).toContain('grid-cols-2');
    expect(grids[0].className).toContain('gap-2');

    const cards = within(dialog).getAllByTestId('market-egg-card');
    expect(cards).toHaveLength(3);
    const first = cards[0];

    // ① 蛋头像 48px、② 蛋名字 13px 加粗
    expect(within(first).getByRole('img', { name: '菊花梨的蛋' })).toHaveAttribute('width', '48');
    expect(within(first).getByTestId('market-egg-name')).toHaveTextContent('菊花梨');
    expect(within(first).getByTestId('market-egg-name').className).toContain('text-[13px]');
    // ③ 有亲本才渲染的「查看亲本」
    expect(within(first).getByTestId('market-egg-parents')).toHaveTextContent('查看亲本');
    // ④ 体型 / 声音奖牌（名字下方）、⑤ 性格绿胶囊
    expect(within(first).getByAltText('大块头')).toBeInTheDocument();
    expect(within(first).getByAltText('婉转声')).toBeInTheDocument();
    expect(within(first).getByTestId('market-egg-nature')).toHaveTextContent('平和');
    // ⑥ 三行数据：尺寸 cm / 重量 kg 保留 1 位 / 声音只写文字
    const stats = within(first).getByTestId('market-egg-stats');
    expect(stats.querySelectorAll('li')).toHaveLength(3);
    expect([...stats.querySelectorAll('li')].map((row) => row.getAttribute('data-part'))).toEqual([
      'size',
      'weight',
      'voice',
    ]);
    expect([...stats.querySelectorAll('li > span')].map((row) => row.textContent)).toEqual([
      '尺寸',
      '重量',
      '声音',
    ]);
    expect(within(first).getByTestId('market-egg-stat-size')).toHaveTextContent('34 cm');
    expect(within(first).getByTestId('market-egg-stat-weight')).toHaveTextContent('2.3 kg');
    expect(within(first).getByTestId('market-egg-stat-voice')).toHaveTextContent('婉转声');
    // ⑦ 所有者：卖家名，不带 @
    expect(within(first).getByTestId('market-egg-owner')).toHaveTextContent('所有者 阿甲');
    expect(within(first).getByTestId('market-egg-owner')).not.toHaveTextContent('@');
    // ⑧ 价格在卡底（原型 foot，15px）；「加入购物车」与「购买」并排
    expect(within(first).getByTestId('market-price')).toHaveTextContent('30积分');
    expect(within(first).getByTestId('market-price-value').className).toContain('text-[15px]');
    expect(within(first).getByTestId('market-cart')).toHaveTextContent('加入购物车');
    expect(within(first).getByTestId('market-buy')).toHaveTextContent('购买');

    // ⑨ 元素顺序逐项对齐原型（data-part 即原型 PARTS）：
    // 头像 → 名字 → 查看亲本 → 奖牌 → 性格 → 尺寸 / 重量 / 声音 → 所有者 → 按钮 → 价格
    expect([...first.querySelectorAll('[data-part]')].map((node) => node.getAttribute('data-part'))).toEqual([
      'avatar',
      'name',
      'parents',
      'medals',
      'nature',
      'size',
      'weight',
      'voice',
      'owner',
      'acts',
      'price',
    ]);

    // 文档流顺序也要对得上，光有元素不算
    const follows = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const avatar = first.querySelector('[data-part="avatar"]')!;
    const name = within(first).getByTestId('market-egg-name');
    const parentsBtn = within(first).getByTestId('market-egg-parents');
    const medals = within(first).getByAltText('大块头');
    const nature = within(first).getByTestId('market-egg-nature');
    const owner = within(first).getByTestId('market-egg-owner');
    const acts = first.querySelector('[data-part="acts"]')!;
    const price = within(first).getByTestId('market-price');
    expect(follows(avatar, name)).toBe(true);
    expect(follows(name, parentsBtn)).toBe(true);
    expect(follows(parentsBtn, medals)).toBe(true);
    expect(follows(medals, nature)).toBe(true);
    expect(follows(nature, stats)).toBe(true);
    expect(follows(stats, owner)).toBe(true);
    expect(follows(owner, acts)).toBe(true);
    expect(follows(acts, price)).toBe(true);
    // 两个按钮在 acts 里并排，购物车在左
    expect(follows(within(first).getByTestId('market-cart'), within(first).getByTestId('market-buy'))).toBe(
      true,
    );
  });

  test('S1 悬浮窗内：按性格分组、组内价格升序；已被下单的那颗「购买」禁用', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { dialog, cards } = openDialog(container, '菊花梨 · 3 颗在售');

    expect(within(dialog).getByText('平和 · 3')).toBeInTheDocument();
    const prices = cards.map((item) => within(item).getByTestId('market-price-value').textContent);
    expect(prices).toEqual(['30', '45', '60']);

    // 60 那颗已被我下单：「购买」禁用，鼠标悬停给原因
    const ordered = within(cards[2]).getByTestId('market-buy');
    expect(ordered).toBeDisabled();
    expect(ordered).toHaveAttribute('title', '已被下单');
  });

  test('S1 悬浮窗内：两个性格分组各自保留，组内价格升序', () => {
    const { container } = render(<Harness initial={s3()} />);
    fireEvent.click(groupCard(container, 'species:3227'));
    const dialog = screen.getByRole('dialog', { name: '菊花梨 · 3 颗在售' });

    expect(within(dialog).getByText('胆小 · 2')).toBeInTheDocument();
    expect(within(dialog).getByText('固执 · 1')).toBeInTheDocument();
    expect(within(dialog).getAllByTestId('market-price-value').map((node) => node.textContent)).toEqual(['20', '30', '50']);
    expect(within(dialog).getAllByTestId('market-egg-nature').map((node) => node.textContent)).toEqual([
      '胆小',
      '胆小',
      '固执',
    ]);
  });

  test('S1 悬浮窗内：积分不足仍是 alert、不弹确认层', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { cards } = openDialog(container, '菊花梨 · 3 颗在售');

    // 余额 40：45 分那颗点「买」直接提示积分不足
    fireEvent.click(within(cards[1]).getByTestId('market-buy'));
    expect(screen.getByRole('alert')).toHaveTextContent('积分不足');
    expect(screen.queryByRole('dialog', { name: '确认购买' })).toBeNull();
  });

  test('S1 悬浮窗内：买 → 确认层仍工作，下令后余额与卡面状态都跟着变', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { cards } = openDialog(container, '菊花梨 · 3 颗在售');

    fireEvent.click(within(cards[0]).getByTestId('market-buy'));
    expect(screen.getByRole('dialog', { name: '确认购买' })).toBeInTheDocument();
    expect(screen.getByTestId('market-price-input')).toHaveValue(30);

    fireEvent.click(screen.getByTestId('market-sheet-ok'));
    expect(screen.getByRole('status')).toHaveTextContent('已下单：冻结 30 分');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 10 · 冻结 90');
    // 下单后那颗仍挂在集市（挂单状态不变），卡上变成「已被下单」且按钮禁用
    const after = screen.getByRole('dialog', { name: '菊花梨 · 3 颗在售' });
    const afterCards = within(after).getAllByTestId('market-egg-card');
    expect(afterCards).toHaveLength(3);
    expect(within(afterCards[0]).getByTestId('market-buy')).toBeDisabled();
    expect(within(afterCards[0]).getByTestId('market-buy')).toHaveAttribute('title', '已被下单');
  });

  test('悬浮窗：关闭按钮 / Esc 都回到集市列表，数据不重置、焦点回到触发的组卡', () => {
    const { container } = render(<Harness initial={s1()} />);
    const card = groupCard(container, 'species:3227');

    card.focus(); // 真实浏览器里点按钮就会聚焦；jsdom 的 fireEvent.click 不聚焦
    fireEvent.click(card);
    expect(screen.getByRole('dialog', { name: '菊花梨 · 3 颗在售' })).toBeInTheDocument();

    const close = screen.getByTestId('market-group-close');
    close.focus();
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('market-grid')).toBeInTheDocument();
    expect(screen.getByText('3 颗在售')).toBeInTheDocument();
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 40 · 冻结 60');
    expect(document.activeElement).toBe(card);

    card.focus();
    fireEvent.click(card);
    expect(screen.getByRole('dialog', { name: '菊花梨 · 3 颗在售' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('3 颗在售')).toBeInTheDocument();
  });

  test('S2 没标性格的蛋：不渲染性格胶囊，分组标题写「性格未标注」', () => {
    const { container } = render(<Harness initial={s2()} />);
    fireEvent.click(groupCard(container, 'species:3227'));
    const dialog = screen.getByRole('dialog', { name: '菊花梨 · 1 颗在售' });

    expect(within(dialog).getByText('性格未标注 · 1')).toBeInTheDocument();
    expect(within(dialog).queryAllByTestId('market-egg-nature')).toHaveLength(0);
    expect(within(dialog).getAllByTestId('market-egg-card')).toHaveLength(1);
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

describe('蛋卡片·市集版（真实数据）', () => {
  test('缺数据一律「—」；无亲本不出「查看亲本」，不占位', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { cards } = openDialog(container, '菊花梨 · 3 颗在售');

    // l6（60 分，阿乙）：尺寸 / 重量 / 亲本全缺
    const bare = cards[2];
    expect(within(bare).queryByTestId('market-egg-parents')).toBeNull();
    expect(within(bare).getByTestId('market-egg-stat-size')).toHaveTextContent('—');
    expect(within(bare).getByTestId('market-egg-stat-weight')).toHaveTextContent('—');
    // 声音既有文字照旧，不造 dB
    expect(within(bare).getByTestId('market-egg-stat-voice')).toHaveTextContent('婉转声');
    expect(within(bare).getByTestId('market-egg-stat-voice')).not.toHaveTextContent('dB');

    // l2（45 分）：有尺寸 / 重量，没亲本 → 按钮不渲染，但卡面仍有数值
    const partial = cards[1];
    expect(within(partial).queryByTestId('market-egg-parents')).toBeNull();
    expect(within(partial).getByTestId('market-egg-stat-size')).toHaveTextContent('29 cm');
    expect(within(partial).getByTestId('market-egg-stat-weight')).toHaveTextContent('1.1 kg');
  });

  test('点「查看亲本」出小弹窗：母 / 父各一行，Esc 只关这一层', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { cards } = openDialog(container, '菊花梨 · 3 颗在售');

    fireEvent.click(within(cards[0]).getByTestId('market-egg-parents'));
    const parents = screen.getByRole('dialog', { name: '亲本 · 菊花梨' });
    expect(within(parents).getByTestId('market-parents-mother')).toHaveTextContent('母：菊花梨 · 大块头');
    expect(within(parents).getByTestId('market-parents-father')).toHaveTextContent('父：柴渣虫 · 小不点');

    // Esc 只关最上层：小弹窗消失，悬浮窗还在
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '亲本 · 菊花梨' })).toBeNull();
    expect(screen.getByRole('dialog', { name: '菊花梨 · 3 颗在售' })).toBeInTheDocument();

    // 关掉悬浮窗回到集市列表
    fireEvent.click(screen.getByTestId('market-group-close'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('market-grid')).toBeInTheDocument();
  });

  test('只有父本的蛋：母项写「—」', () => {
    const { container } = render(<Harness initial={s4()} />);
    fireEvent.click(groupCard(container, 'species:3227'));
    const dialog = screen.getByRole('dialog', { name: '菊花梨 · 1 颗在售' });
    fireEvent.click(within(dialog).getByTestId('market-egg-parents'));

    const parents = screen.getByRole('dialog', { name: '亲本 · 菊花梨' });
    expect(within(parents).getByTestId('market-parents-mother')).toHaveTextContent('母：—');
    expect(within(parents).getByTestId('market-parents-father')).toHaveTextContent('父：柴渣虫 · 小不点');
  });

  test('「购买」仍走原有确认层，确认后冻结积分', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { cards } = openDialog(container, '菊花梨 · 3 颗在售');

    fireEvent.click(within(cards[0]).getByTestId('market-buy'));
    const sheet = screen.getByRole('dialog', { name: '确认购买' });
    expect(within(sheet).getByTestId('market-price-input')).toHaveValue(30);
    fireEvent.click(within(sheet).getByTestId('market-sheet-ok'));
    expect(screen.getByRole('status')).toHaveTextContent('已下单：冻结 30 分');
  });

  test('「加入购物车」是占位：点了只给「购物车暂未开放」，不建购物车', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { dialog, cards } = openDialog(container, '菊花梨 · 3 颗在售');

    const cart = within(cards[0]).getByTestId('market-cart');
    expect(cart).toHaveTextContent('加入购物车');
    expect(cart).not.toBeDisabled();
    fireEvent.click(cart);

    expect(within(dialog).getByRole('status')).toHaveTextContent('购物车暂未开放');
    // 不建购物车：按钮文案不变、积分不变、也不弹确认层
    expect(within(cards[0]).getByTestId('market-cart')).toHaveTextContent('加入购物车');
    expect(screen.getByTestId('market-balance')).toHaveTextContent('可用 40 · 冻结 60');
    expect(screen.queryByRole('dialog', { name: '确认购买' })).toBeNull();
  });

  test('已被下单的蛋：购物车与购买一起禁用（原型 soldOut 口径）', () => {
    const { container } = render(<Harness initial={s1()} />);
    const { cards } = openDialog(container, '菊花梨 · 3 颗在售');
    expect(within(cards[2]).getByTestId('market-cart')).toBeDisabled();
    expect(within(cards[2]).getByTestId('market-buy')).toBeDisabled();
  });
});

/** 组件级用例的手边数据：一颗数据齐全的蛋（尺寸 / 重量 / 双亲都有）。 */
const cardBase = {
  listingId: 'l1',
  eggGameId: 3227,
  name: '菊花梨',
  body: '大块头',
  voice: '婉转声',
  nature: '平和',
  special: false,
  price: 30,
  sellerName: '阿甲',
  heightCm: 34,
  weightGrams: 2320,
  parents: { mother: '菊花梨 · 大块头', father: '柴渣虫 · 小不点' },
  ordered: false,
  poor: false,
  onBuy: () => {},
  onCart: () => {},
  onOpenParents: () => {},
};

describe('蛋卡片·市集版（组件）：位移与声音口径', () => {
  test('位移与数据列宽逐字照原型 SEED_OFF / SEED_BOX', () => {
    // 原值见 `原型/蛋卡片-市集编辑器-2026-12-06.html` 244-250 行
    expect(EGG_CARD_OFFSETS).toEqual({
      avatar: { x: -61, y: 3, s: 1 },
      name: { x: -56, y: 0, s: 1 },
      medals: { x: -26, y: -41, s: 1 },
      nature: { x: -25, y: -80, s: 1 },
      size: { x: 58, y: -97, s: 1 },
      weight: { x: 58, y: -96, s: 1 },
      voice: { x: 58, y: -94, s: 1 },
      owner: { x: 28, y: -93, s: 1 },
      price: { x: 56, y: -128, s: 1 },
      acts: { x: 14, y: -68, s: 1 },
      parents: { x: -56, y: 17, s: 1 },
    });
    expect(EGG_CARD_COLUMN_WIDTH).toBe(30);
  });

  test('位移落到元素 style：头像 / 尺寸列 / 价格', () => {
    // jsdom 序列化会动空格，比较前先去掉空白
    const compact = (value: string) => value.replace(/\s+/g, '');
    const { container } = render(<MarketEggCard {...cardBase} />);
    const avatar = container.querySelector('[data-part="avatar"]');
    expect(avatar).not.toBeNull();
    expect(compact((avatar as HTMLElement).style.transform)).toBe('translate(-61px,3px)scale(1)');

    const size = screen.getByTestId('market-egg-stat-size');
    expect(size.style.width).toBe('30px');
    expect(compact(size.style.transform)).toBe('translate(58px,-97px)scale(1)');
    expect(compact(screen.getByTestId('market-price').style.transform)).toBe(
      'translate(56px,-128px)scale(1)',
    );
  });

  test('声音：有数值写 +100 dB，没数值只写文字（不编数）', () => {
    const { rerender } = render(<MarketEggCard {...cardBase} />);
    expect(screen.getByTestId('market-egg-stat-voice')).toHaveTextContent('婉转声');
    expect(screen.getByTestId('market-egg-stat-voice')).not.toHaveTextContent('dB');

    rerender(<MarketEggCard {...cardBase} voiceDb={100} />);
    expect(screen.getByTestId('market-egg-stat-voice')).toHaveTextContent('+100 dB');

    rerender(<MarketEggCard {...cardBase} voice="粗嗓门" voiceDb={-100} />);
    expect(screen.getByTestId('market-egg-stat-voice')).toHaveTextContent('-100 dB');

    rerender(<MarketEggCard {...cardBase} voiceDb={0} />);
    expect(screen.getByTestId('market-egg-stat-voice')).toHaveTextContent('0 dB');

    // 文字和数值都没有：不编数字，写「—」
    rerender(<MarketEggCard {...cardBase} voice="" />);
    expect(screen.getByTestId('market-egg-stat-voice')).toHaveTextContent('—');
  });

  test('只有数值时奖牌按 ±100 反推（婉转声 / 粗嗓门），中间值不出奖牌', () => {
    const { rerender } = render(<MarketEggCard {...cardBase} voice="" voiceDb={100} />);
    expect(screen.getByAltText('婉转声')).toBeInTheDocument();

    rerender(<MarketEggCard {...cardBase} voice="" voiceDb={-100} />);
    expect(screen.getByAltText('粗嗓门')).toBeInTheDocument();

    // 中间值：不出奖牌，但声音照样显示数值
    rerender(<MarketEggCard {...cardBase} voice="" voiceDb={64} />);
    expect(screen.queryByAltText('婉转声')).toBeNull();
    expect(screen.queryByAltText('粗嗓门')).toBeNull();
    expect(screen.getByTestId('market-egg-stat-voice')).toHaveTextContent('+64 dB');
  });

  test('缺数据全部「—」；无亲本不渲染「查看亲本」', () => {
    render(
      <MarketEggCard
        {...cardBase}
        heightCm={undefined}
        weightGrams={undefined}
        parents={undefined}
      />,
    );
    expect(screen.getByTestId('market-egg-stat-size')).toHaveTextContent('—');
    expect(screen.getByTestId('market-egg-stat-weight')).toHaveTextContent('—');
    expect(screen.queryByTestId('market-egg-parents')).toBeNull();
    expect(screen.getByTestId('market-egg-owner')).toHaveTextContent('所有者 阿甲');
  });

  test('「加入购物车」点击回调交给页面（占位逻辑在页面里）', () => {
    let clicked = 0;
    render(<MarketEggCard {...cardBase} onCart={() => (clicked += 1)} />);
    fireEvent.click(screen.getByTestId('market-cart'));
    expect(clicked).toBe(1);
  });
});
