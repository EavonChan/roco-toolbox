import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { MarketOrderView } from '../../api/market';
import { resetMarketStoreForTest } from '../market/marketStore';
import { resetServerMarketForTest, seedServerMarketForTest } from '../market/serverMarketStore';
import { ProfileHome } from './ProfileHome';
import { makeCtx, sampleSnapshot } from './testContext';
import type { ProfilePageContext } from './types';

/**
 * AC 层测试（2026-11-29 我的页 Phase 1 验收）。
 *
 * **期望只从两份材料派生，不看实现：**
 * - `docs/验收/我的页-验收用例-2026-11-29.md`（AC 表）
 * - `docs/preview/我的页-仿真v2-可标注-2026-11-29.html`（原型 = 唯一真相）
 *
 * 为什么**整份配方**渲染（`ProfileHome` 默认用 `PROFILE_ACTIVE`）：
 * 单个 section 单测会绕过配方门控（`when: hasData`），页面实际不渲染时组件测试仍然绿，
 * 这正是 Phase 1 漏掉 AC-12/13/14 的原因。所以这里不接受只渲染单个 section。
 *
 * 状态 fixture：
 * - S0 = 无数据（新装 / 清空后）：0 账号、0 角色、待办 0、附近 0；
 * - S1 = 1 账号 2 角色（`ctx.accountName` 是账号，`snapshots` 两条 = 两个角色），
 *   蛋仓待标注 5 / 在售 2、附近 3 只。
 *
 * AC-12 / AC-13 / AC-14 在修复前**必须是红的**：红了才说明这条用例真的在管页面。
 */
const NOW = Date.UTC(2026, 11, 7, 1, 30);

beforeEach(() => {
  resetMarketStoreForTest();
  resetServerMarketForTest();
  window.localStorage.clear();
});

afterEach(cleanup);

/** S1 的角色名（故意与账号名「测试甲」区分，避免文本断言撞车）。 */
const S1_ROLES = ['大号', '小号'];

/** S1 的服务端积分快照：可用 1,240、在途 1 待发货 + 2 待确认。 */
function seedMarketForS1(): void {
  const order = (id: string, overrides: Partial<MarketOrderView> = {}): MarketOrderView => ({
    id,
    listingId: `l-${id}`,
    buyerAccountId: 'acc-1',
    sellerAccountId: 'seller',
    price: 10,
    status: 'shipped',
    createdAt: NOW,
    shippedAt: NOW,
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
  seedServerMarketForTest('acc-1', {
    points: { available: 1240, settling: 0 },
    ledger: [{ id: 'init-1', delta: 1240, kind: 'initial', refId: null, createdAt: NOW }],
    orders: [
      // 我是卖家、settling → 待发货 1
      order('placed-1', { sellerAccountId: 'acc-1', buyerAccountId: 'buyer', status: 'settling', shippedAt: null }),
      // 我是买家、shipped → 待确认 2
      order('delivered-1'),
      order('delivered-2'),
    ],
  });
}

function s0(): ProfilePageContext {
  return makeCtx({
    loaded: true,
    snapshots: [],
    accountId: null,
    accountName: null,
    avatar: null,
    avatarNotice: null,
    todos: {
      loaded: true,
      known: true,
      claims: 0,
      confirm: 0,
      nearbyTargets: 0,
      eggPending: 0,
      eggListed: 0,
      eggTotal: 0,
      syncedAt: null,
    },
  });
}

function s1(): ProfilePageContext {
  seedMarketForS1();
  return makeCtx({
    snapshots: S1_ROLES.map((accountName, index) =>
      sampleSnapshot({ accountName, gameId: 1_000_001 + index }),
    ),
    accountId: 'acc-1',
    accountName: '测试甲',
    todos: {
      loaded: true,
      known: true,
      claims: 2,
      confirm: 1,
      nearbyTargets: 3,
      eggPending: 5,
      eggListed: 2,
      eggTotal: 12,
      syncedAt: Date.UTC(2026, 10, 28, 4, 30),
    },
  });
}

/** S1 的变体：超过 2 个角色，用来覆盖 AC-04 的「+N 账号 ▾」。 */
function s1ThreeRoles(): ProfilePageContext {
  seedMarketForS1();
  return makeCtx({
    snapshots: [...S1_ROLES, '三号'].map((accountName, index) =>
      sampleSnapshot({ accountName, gameId: 1_000_001 + index }),
    ),
    accountId: 'acc-1',
    accountName: '测试甲',
    todos: {
      loaded: true,
      known: true,
      claims: 2,
      confirm: 1,
      nearbyTargets: 3,
      eggPending: 5,
      eggListed: 2,
      eggTotal: 12,
      syncedAt: Date.UTC(2026, 10, 28, 4, 30),
    },
  });
}

/** 页面（整份配方）的可见文本；空白归一化，避免 DOM 换行影响断言。 */
function pageText(): string {
  return (screen.getByTestId('profile-home').textContent ?? '').replace(/\s+/g, ' ');
}

function expectText(pattern: RegExp): void {
  expect(pageText()).toMatch(pattern);
}

function expectNoText(pattern: RegExp): void {
  expect(pageText()).not.toMatch(pattern);
}

/** 取「文本匹配」的最深元素：判断锚点是不是某个具体元素，而不是整页沾了字。 */
function deepestWithText(pattern: RegExp): HTMLElement | null {
  const home = screen.getByTestId('profile-home');
  const matched = Array.from(home.querySelectorAll<HTMLElement>('*')).filter((element) =>
    pattern.test((element.textContent ?? '').replace(/\s+/g, ' ')),
  );
  matched.sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0));
  return matched[0] ?? null;
}

const STATES = [
  { name: 'S0', build: s0 },
  { name: 'S1', build: s1 },
] as const;

describe.each(STATES)('「我的」页 AC · $name', ({ name, build }) => {
  test(`AC-01 [${name}] 身份卡出现${name === 'S0' ? '「本机模式 · 未登录」' : '账号名'}`, () => {
    render(<ProfileHome ctx={build()} />);

    if (name === 'S0') {
      // 原型 identity-name：未登录写「本机模式 · 未登录」
      expectText(/本机模式\s*·\s*未登录/);
    } else {
      // 原型 identity-name：登录后是账号名
      expectText(/测试甲/);
    }
  });

  if (name === 'S0') {
    test(`AC-02 [${name}] 身份卡有「注册」「登录」两个按钮`, () => {
      render(<ProfileHome ctx={build()} />);

      expect(screen.queryByRole('button', { name: /^注册$/ })).not.toBeNull();
      expect(screen.queryByRole('button', { name: /^登录$/ })).not.toBeNull();
    });
  }

  if (name === 'S1') {
    test(`AC-03 [${name}] 身份卡有「同步」「切换账号」两个按钮`, () => {
      render(<ProfileHome ctx={build()} />);

      expect(screen.queryByRole('button', { name: /^同步$/ })).not.toBeNull();
      expect(screen.queryByRole('button', { name: /^切换账号$/ })).not.toBeNull();
    });

    test(`AC-04 [${name}] 身份卡列出前 2 个角色 chips`, () => {
      render(<ProfileHome ctx={build()} />);

      for (const role of S1_ROLES) {
        expect(deepestWithText(new RegExp(role))).not.toBeNull();
      }
    });
  }

  test(`AC-05 [${name}] 身份卡不含「上次采集」chip`, () => {
    render(<ProfileHome ctx={build()} />);

    // 原型已删 identity-capture；「上次采集」只该作为采集卡里的「上次 xx:xx」出现
    expectNoText(/上次采集/);
  });

  test(`AC-06 [${name}] 身份卡不含「Lv.N · UID …」副行`, () => {
    render(<ProfileHome ctx={build()} />);

    expectNoText(/Lv\.\s*\d+\s*[·•]\s*UID/);
    expectNoText(/UID\s*[:：]?\s*\d{6,}/);
  });

  test(`AC-07 [${name}] 四入口 2×2 齐全，且没有「我的小组」${name === 'S0' ? '（S0 也写 0）' : ''}`, () => {
    render(<ProfileHome ctx={build()} />);

    for (const title of ['我的蛋仓', '我的积分', '我的货架', '我的订单']) {
      expectText(new RegExp(title));
    }
    // 反向：删掉的「我的小组」入口与文案不能回来
    expectNoText(/我的小组/);
    expect(screen.queryByTestId('profile-section-groups')).toBeNull();
    expect(screen.queryByTestId('profile-group-card')).toBeNull();

    if (name === 'S0') {
      // S0 也要渲染（共有 0 / 待标注 0 / 在售 0 / 订单 0），不能因为没数据就把卡片藏起来
      expectText(/共有\s*0\s*·\s*待标注\s*0/);
      expectText(/在售\s*0/);
      expectText(/待发货\s*0\s*·\s*待确认\s*0/);
    } else {
      expectText(/共有\s*12\s*·\s*待标注\s*5/);
      expectText(/1,240/);
      expectText(/在售\s*2/);
      expectText(/待发货\s*1\s*·\s*待确认\s*2/);
    }
  });

  test(`AC-08 [${name}] 采集卡与附近卡并存${name === 'S0' ? '且 S0 显示 0 只 / 稀有 0 · 目标 0 只' : ''}`, () => {
    render(<ProfileHome ctx={build()} />);

    // 采集卡的按钮、附近卡的标题与「完整列表」都要在（两张卡并存）
    expect(screen.queryByRole('button', { name: /单次采集/ })).not.toBeNull();
    expect(screen.queryByRole('button', { name: /持续采集/ })).not.toBeNull();
    expectText(/附近精灵/);
    if (name === 'S0') {
      // AC-08：S0 时也渲染（0 只 / 稀有 0 · 目标 0 只）
      expectText(/0\s*只/);
      expectText(/稀有\s*0\s*·\s*目标\s*0\s*只/);
    }
  });

  if (name === 'S1') {
    test(`AC-09 [${name}] 采集卡有「历史 N 条 ›」一行`, () => {
      render(<ProfileHome ctx={build()} />);

      expectText(/历史\s*\d+\s*条/);
    });
  }

  test(`AC-10 [${name}] 附近卡有「完整列表 ›」，且不是主按钮样式`, () => {
    render(<ProfileHome ctx={build()} />);

    const more = deepestWithText(/完整列表/);
    expect(more).not.toBeNull();
    expect((more?.textContent ?? '').replace(/\s+/g, ' ')).toMatch(/完整列表\s*›/);

    // L3（次要色）由 Playwright 真排版校验；这里做结构兜底：
    // 「完整列表」不能落在主按钮（primary / 实心强调）上。
    const host = more?.closest('button, a, [role="button"]') ?? more;
    const className =
      typeof host?.className === 'string' ? host.className : '';
    expect(className).not.toMatch(/primary|bg-(emerald|green|accent)/i);
  });

  test(`AC-11 [${name}] 设置区 4 行齐全`, () => {
    render(<ProfileHome ctx={build()} />);

    expectText(/新手引导/);
    expectText(/导出\s*[\/·]\s*数据来源/);
    expectText(/使用统计/);
    expectText(/清空本机数据/);
  });

  test(`AC-12 [${name}] 页面不含独立的「本机采集」卡`, () => {
    render(<ProfileHome ctx={build()} />);

    // 原型里没有「本机采集」这个块（旧 Phase 1 遗留）；采集入口只保留采集卡上的「单次采集」
    expectNoText(/本机采集/);
  });

  test(`AC-13 [${name}] 页面不含独立的「私有同步」卡`, () => {
    render(<ProfileHome ctx={build()} />);

    // 原型里没有「私有同步」这个块（旧 Phase 1 遗留）；同步入口只保留身份卡的「同步」按钮
    expectNoText(/私有同步/);
  });

  if (name === 'S0') {
    test(`AC-14 [${name}] 页面不含「还没有数据」大虚线块`, () => {
      render(<ProfileHome ctx={build()} />);

      // 原型：S0 直接渲染各卡片（0 待认领 / 0 只），没有独立的大虚线空态块
      expectNoText(/还没有数据/);
    });
  }
});

describe('「我的」页 AC · 角色数量边界', () => {
  test('AC-04 [S1] 角色超过 2 个时出现「+N 账号 ▾」', () => {
    render(<ProfileHome ctx={s1ThreeRoles()} />);

    // 原型：前 2 个角色 chip +（超过 2 个时）「+N 账号 ▾」，N = 角色数 - 2
    expectText(/\+1\s*账号/);
  });
});
