import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MarketOrderView } from '../../../api/market';
import { resetMarketStoreForTest } from '../../market/marketStore';
import { resetServerMarketForTest, seedServerMarketForTest } from '../../market/serverMarketStore';
import { QuickEntriesSection } from './QuickEntriesSection';
import { makeCtx, sampleTodos } from '../testContext';

vi.mock('../../../api/botPoints', () => ({
  fetchBotPointsBinding: vi.fn(() => new Promise(() => undefined)),
  createBotPointsBindCode: vi.fn(),
  unbindBotPoints: vi.fn(),
}));

/**
 * 四入口（2026-12-07）：蛋仓 / 积分 / 货架 / 订单，2×2、无数据也常驻。
 *
 * 2026-12-08 用户口径「积分只存服务端」：积分卡只读 `serverMarketStore` 快照；
 * 未登录写「登录后查看」，不再用本地账本。反向用例：「我的小组」整卡必须不存在。
 */
const NOW = Date.now();

const serverOrder = (
  id: string,
  overrides: Partial<MarketOrderView> = {},
): MarketOrderView => ({
  id,
  listingId: `l-${id}`,
  buyerAccountId: 'buyer',
  sellerAccountId: 'seller',
  price: 10,
  status: 'settling',
  createdAt: NOW,
  shippedAt: null,
  remindCount: 0,
  completedAt: null,
  cancelledAt: null,
  eggKey: `e-${id}`,
  eggSnapshot: null,
  listingStatus: 'ordered',
  buyerName: null,
  sellerName: null,
  side: 'buy',
  ...overrides,
});

function seedServerPoints(accountId: string, amount: number, orders: MarketOrderView[] = []) {
  seedServerMarketForTest(accountId, {
    points: { available: amount, settling: 0 },
    ledger: [{ id: 'init-1', delta: amount, kind: 'initial', refId: null, createdAt: NOW }],
    orders,
  });
}

beforeEach(() => {
  resetMarketStoreForTest();
  resetServerMarketForTest();
  window.localStorage.clear();
});

afterEach(cleanup);

describe('四入口', () => {
  test('四张卡都在，顺序为蛋仓 / 积分 / 货架 / 订单，且没有「我的小组」', () => {
    seedServerPoints('acc-1', 1240, [
      serverOrder('selling-1', { sellerAccountId: 'acc-1', buyerAccountId: 'buyer', status: 'settling' }),
      serverOrder('delivered-1', { sellerAccountId: 'seller', buyerAccountId: 'acc-1', status: 'shipped' }),
      serverOrder('delivered-2', { sellerAccountId: 'seller', buyerAccountId: 'acc-1', status: 'shipped', id: 'delivered-2' }),
    ]);
    render(
      <QuickEntriesSection
        ctx={makeCtx({
          todos: { ...sampleTodos, eggPending: 5, eggListed: 2, eggTotal: 12 },
        })}
      />,
    );

    const grid = screen.getByTestId('profile-quick-entries');
    const cards = [
      screen.getByTestId('profile-egg-card'),
      screen.getByTestId('profile-entry-points'),
      screen.getByTestId('profile-shelf-card'),
      screen.getByTestId('profile-order-card'),
    ];
    for (const card of cards) expect(grid.contains(card)).toBe(true);

    expect(cards[0]).toHaveTextContent('我的蛋仓');
    expect(screen.getByTestId('profile-entry-egg-stock')).toHaveTextContent(/^我的蛋仓$/);
    const badge = screen.getByTestId('profile-egg-badge');
    expect(badge).toHaveTextContent(/^5$/);
    expect(badge).not.toHaveTextContent('待标注');
    expect(badge.className).toBe(screen.getByTestId('profile-shelf-badge').className);
    expect(screen.getByTestId('profile-egg-sub')).toHaveTextContent('共有 12 · 待标注 5');
    expect(cards[0]).not.toHaveTextContent('采集覆盖 · 标注');
    expect(cards[1]).toHaveTextContent('我的积分');
    expect(cards[1]).toHaveTextContent('1,240');
    expect(cards[1]).toHaveTextContent('分');
    expect(cards[1]).toHaveTextContent('绑定小阿布');
    expect(cards[1]).not.toHaveTextContent('QQ 群用积分');
    expect(cards[1]).not.toHaveTextContent('生成绑定码');
    expect(cards[2]).toHaveTextContent('我的货架');
    expect(cards[2]).toHaveTextContent('在售 2');
    expect(cards[2]).toHaveTextContent('在售 2 颗');
    expect(cards[3]).toHaveTextContent('我的订单');
    expect(cards[3]).toHaveTextContent('待发货 1 · 待确认 2');

    // 反向：小组入口和文案都不存在
    expect(screen.queryByTestId('profile-section-groups')).toBeNull();
    expect(screen.queryByTestId('profile-group-card')).toBeNull();
    expect(screen.queryByText('我的小组')).toBeNull();
    expect(screen.queryByTestId('profile-group-badge')).toBeNull();
  });

  test('点蛋仓 / 货架 / 订单卡走各自导航', () => {
    seedServerPoints('acc-1', 100);
    const onGoEggStock = vi.fn();
    const onGoShelf = vi.fn();
    const onGoOrders = vi.fn();
    render(<QuickEntriesSection ctx={makeCtx({ onGoEggStock, onGoShelf, onGoOrders })} />);

    fireEvent.click(screen.getByTestId('profile-entry-egg-stock'));
    expect(onGoEggStock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('profile-entry-shelf'));
    expect(onGoShelf).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('profile-entry-orders'));
    expect(onGoOrders).toHaveBeenCalledTimes(1);
  });

  test('积分卡显示服务端余额；签到按钮可用，但页面不再写本地账本', () => {
    seedServerPoints('acc-1', 1240);
    const onGoPoints = vi.fn();
    render(<QuickEntriesSection ctx={makeCtx({ onGoPoints })} />);

    expect(screen.getByTestId('profile-entry-points-value')).toHaveTextContent('1,240');
    const button = screen.getByTestId('profile-entry-points-signin');
    expect(button).toBeEnabled();
    // 只点卡身才进积分明细（按钮 stopPropagation）。
    fireEvent.click(screen.getByTestId('profile-entry-points-title'));
    expect(onGoPoints).toHaveBeenCalledTimes(1);
  });

  test('点积分卡本体（不是签到按钮）才进积分明细', () => {
    seedServerPoints('acc-1', 100);
    const onGoPoints = vi.fn();
    render(<QuickEntriesSection ctx={makeCtx({ onGoPoints })} />);

    fireEvent.click(screen.getByTestId('profile-entry-points-title'));
    expect(onGoPoints).toHaveBeenCalledTimes(1);
  });

  test('未登录：积分写「登录后查看」、签到禁用，不显示本地账本数字', () => {
    render(
      <QuickEntriesSection
        ctx={makeCtx({
          accountId: null,
          snapshots: [],
          todos: { ...sampleTodos, eggPending: 0, eggListed: 0, claims: 0, confirm: 0 },
        })}
      />,
    );
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('共有 0 · 待标注 0');
    expect(screen.getByTestId('profile-entry-points-value')).toHaveTextContent('登录后查看');
    expect(screen.getByTestId('profile-entry-points-signin')).toBeDisabled();
    expect(screen.getByTestId('profile-shelf-card')).toHaveTextContent('在售 0');
    expect(screen.getByTestId('profile-order-card')).toHaveTextContent('待发货 0 · 待确认 0');
    expect(screen.queryByText('暂无待处理')).toBeNull();
  });

  test('三个蛋仓数字取不到（null）时按 0 写：徽标只写 0，第二行完整', () => {
    seedServerPoints('acc-1', 100);
    render(
      <QuickEntriesSection
        ctx={makeCtx({ todos: { ...sampleTodos, eggPending: null, eggListed: null, eggTotal: null } })}
      />,
    );
    expect(screen.getByTestId('profile-egg-badge')).toHaveTextContent(/^0$/);
    expect(screen.getByTestId('profile-egg-sub')).toHaveTextContent('共有 0 · 待标注 0');
    expect(screen.getByTestId('profile-shelf-card')).toHaveTextContent('在售 0');
  });

  test('旧上下文没有 eggTotal 时第二行按共有 0 写', () => {
    seedServerPoints('acc-1', 100);
    const todos = { ...sampleTodos, eggPending: 3, eggListed: 1 };
    delete (todos as Partial<typeof sampleTodos>).eggTotal;
    render(<QuickEntriesSection ctx={makeCtx({ todos })} />);
    expect(screen.getByTestId('profile-egg-badge')).toHaveTextContent(/^3$/);
    expect(screen.getByTestId('profile-egg-sub')).toHaveTextContent('共有 0 · 待标注 3');
  });
});
