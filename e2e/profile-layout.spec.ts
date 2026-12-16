import { expect, test, type Locator, type Page } from '@playwright/test';
import { importFixtures } from './helpers/importFixture';

/**
 * AC-30 ~ AC-33：布局几何验收（2026-11-29「我的」页 Phase 1）。
 *
 * 期望只从两份材料派生：
 * - `docs/验收/我的页-验收用例-2026-11-29.md`
 * - `docs/preview/我的页-仿真v2-可标注-2026-11-29.html`（原型 = 唯一真相）
 *
 * 用真实 Chromium 的 `boundingBox()` / `getComputedStyle()` 量，**不做截图比对**。
 * jsdom 不排版，所以这几条只能在 Playwright 里跑；数据状态至少 S1（有数据），
 * 用 `e2e/helpers/importFixture.ts` 走壳内采集同一条路径播种。
 */

/** 切页签：导入进行中导航会被拦住（点了不动），所以点到页签真的选中为止。 */
async function openTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('button', { name, exact: true });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-current', 'page', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

/** S1：导入一份备份，然后进「我的」首页（整份配方由 ProfileHome 渲染）。 */
async function openProfileWithData(page: Page): Promise<void> {
  await page.goto('/');
  await importFixtures(page, ['src/domain/__fixtures__/backup-sample.json']);
  await openTab(page, '我的');
  await expect(page.getByTestId('profile-home')).toBeVisible();
}

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const result = await locator.boundingBox();
  if (!result) throw new Error(`拿不到元素几何（可能没渲染）：${String(locator)}`);
  return result;
}

const near = (a: number, b: number, tolerance = 1): boolean => Math.abs(a - b) <= tolerance;

const CARD_IDS = [
  'profile-egg-card',
  'profile-entry-points',
  'profile-shelf-card',
  'profile-order-card',
  'profile-collect-card',
  'profile-nearby-card',
] as const;

test('AC-30 四入口 2×2：同行等高、第二行与第一行同列对齐', async ({ page }) => {
  await openProfileWithData(page);

  const eggCard = page.getByTestId('profile-egg-card');
  const pointsCard = page.getByTestId('profile-entry-points');
  const shelfCard = page.getByTestId('profile-shelf-card');
  const orderCard = page.getByTestId('profile-order-card');
  for (const card of [eggCard, pointsCard, shelfCard, orderCard]) await expect(card).toBeVisible();

  const [egg, points, shelf, order] = await Promise.all(
    [eggCard, pointsCard, shelfCard, orderCard].map((card) => box(card)),
  );

  // 第一行：蛋仓 / 积分
  expect(near(egg.y, points.y), `第一行顶边不一致：蛋仓 ${egg.y} / 积分 ${points.y}`).toBe(true);
  expect(near(egg.height, points.height), `第一行高度不一致：蛋仓 ${egg.height} / 积分 ${points.height}`).toBe(
    true,
  );
  // 第二行：货架 / 订单
  expect(near(shelf.y, order.y), `第二行顶边不一致：货架 ${shelf.y} / 订单 ${order.y}`).toBe(true);
  expect(near(shelf.height, order.height), `第二行高度不一致：货架 ${shelf.height} / 订单 ${order.height}`).toBe(
    true,
  );
  // 同列对齐
  expect(near(egg.x, shelf.x), `左列没有对齐：蛋仓 ${egg.x} / 货架 ${shelf.x}`).toBe(true);
  expect(near(points.x, order.x), `右列没有对齐：积分 ${points.x} / 订单 ${order.x}`).toBe(true);
  // 反向：小组入口已下线，必须不存在
  await expect(page.getByTestId('profile-section-groups')).toHaveCount(0);
  await expect(page.getByTestId('profile-group-card')).toHaveCount(0);
});

test('四入口在 375 / 390 不横滚、320 不溢出', async ({ page }) => {
  for (const width of [390, 375, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await openProfileWithData(page);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      cards: Array.from(
        document.querySelectorAll<HTMLElement>(
          '[data-testid="profile-egg-card"],[data-testid="profile-entry-points"],[data-testid="profile-shelf-card"],[data-testid="profile-order-card"]',
        ),
      ).map((card) => {
        const rect = card.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }),
    }));

    expect(overflow.scrollWidth, `${width}px 出现横向滚动`).toBeLessThanOrEqual(overflow.clientWidth);
    for (const card of overflow.cards) {
      expect(card.left, `${width}px 卡片左溢出`).toBeGreaterThanOrEqual(0);
      expect(card.right, `${width}px 卡片右溢出`).toBeLessThanOrEqual(width + 0.5);
    }
  }
});

test('AC-31 采集卡与附近卡：顶边、高度一致；两卡底部按钮同一水平线', async ({ page }) => {
  await openProfileWithData(page);

  const collectCard = page.getByTestId('profile-collect-card');
  const nearbyCard = page.getByTestId('profile-nearby-card');
  await expect(collectCard).toBeVisible();
  await expect(nearbyCard).toBeVisible();

  const collect = await box(collectCard);
  const nearby = await box(nearbyCard);
  expect(near(collect.y, nearby.y), `顶边不一致：采集 ${collect.y} / 附近 ${nearby.y}`).toBe(true);
  expect(near(collect.height, nearby.height), `高度不一致：采集 ${collect.height} / 附近 ${nearby.height}`).toBe(
    true,
  );

  // 底部按钮：单次采集（左卡）/ 持续采集（右卡），原型要求同一水平线
  const single = collectCard.getByRole('button', { name: '单次采集' });
  const continuous = nearbyCard.getByRole('button', { name: '持续采集' });
  await expect(single).toBeVisible();
  await expect(continuous).toBeVisible();

  const singleBox = await box(single);
  const continuousBox = await box(continuous);
  const singleBottom = singleBox.y + singleBox.height;
  const continuousBottom = continuousBox.y + continuousBox.height;
  expect(
    near(singleBottom, continuousBottom),
    `底部按钮不在同一水平线：单次采集底边 ${singleBottom} / 持续采集底边 ${continuousBottom}`,
  ).toBe(true);
});

test('AC-32 卡片样式：白底、1px #e2e8f0 边框、圆角走 --radius-lg、0 1px 2px rgba(15,23,42,.06) 阴影', async ({
  page,
}) => {
  await openProfileWithData(page);

  const metrics = await page.evaluate((ids: readonly string[]) => {
    return ids.map((id) => {
      const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!element) return { id, missing: true as const };
      const style = getComputedStyle(element);
      return {
        id,
        missing: false as const,
        background: style.backgroundColor,
        borderWidth: style.borderTopWidth,
        borderStyle: style.borderTopStyle,
        borderColor: style.borderTopColor,
        radius: style.borderTopLeftRadius,
        boxShadow: style.boxShadow,
      };
    });
  }, CARD_IDS);

  for (const card of metrics) {
    expect(card.missing, `找不到卡片 ${card.id}（data-testid 不存在或没渲染）`).toBe(false);
    if (card.missing) continue;
    expect(card.background, `${card.id} 背景应为白底`).toBe('rgb(255, 255, 255)');
    expect(card.borderWidth, `${card.id} 边框宽度应为 1px`).toBe('1px');
    expect(card.borderStyle, `${card.id} 边框样式应为实线`).toBe('solid');
    expect(card.borderColor, `${card.id} 边框颜色应为 #e2e8f0`).toBe('rgb(226, 232, 240)');
    // 卡片圆角走 `--radius-lg`：原生画风下是 1rem（16px），不再写死旧的 12px。
    expect(card.radius, `${card.id} 圆角应为当前画风的 --radius-lg`).toBe('16px');
    expect(card.boxShadow, `${card.id} 阴影应含 rgba(15,23,42,.06)`).toMatch(
      /rgba?\(\s*15,\s*23,\s*42,\s*0?\.06\s*\)/,
    );
    expect(card.boxShadow, `${card.id} 阴影偏移应为 0 1px 2px`).toContain('1px 2px');
  }
});

test('AC-33 页面背景为白色（2026-11-29 用户改：不要灰底）', async ({ page }) => {
  await openProfileWithData(page);

  const background = await page.evaluate(() => {
    const transparent = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
    let element: HTMLElement | null = document.querySelector<HTMLElement>(
      '[data-testid="profile-home"]',
    );
    while (element) {
      const color = getComputedStyle(element).backgroundColor;
      if (color && !transparent.has(color)) return color;
      element = element.parentElement;
    }
    const body = getComputedStyle(document.body).backgroundColor;
    return body && !transparent.has(body) ? body : 'rgb(255, 255, 255)';
  });

  expect(background, '页面背景应为 #ffffff（用户 2026-11-29 要求全站白底）').toBe(
    'rgb(255, 255, 255)',
  );
});

test('AC-45 区块间距 10px（四张卡之间、卡片与设置块之间都不贴死）', async ({ page }) => {
  await openProfileWithData(page);

  const gaps = await page.evaluate(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid="profile-home"] [data-section]'),
    );
    const boxes = sections
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0)
      .sort((a, b) => a.top - b.top);
    const out: number[] = [];
    for (let i = 1; i < boxes.length; i += 1) out.push(Math.round(boxes[i].top - boxes[i - 1].bottom));
    return out;
  });

  expect(gaps.length).toBeGreaterThan(0);
  for (const gap of gaps) {
    expect(gap, `相邻区块间距应为 10px，实际 ${gap}px`).toBeGreaterThanOrEqual(8);
    expect(gap, `相邻区块间距应为 10px，实际 ${gap}px`).toBeLessThanOrEqual(14);
  }
});

test('AC-46 同步 / 切换账号 两个面板高度一致（来回点不跳）', async ({ page }) => {
  // 登录态：清空 localStorage 时是「未登录」，身份卡只有注册/登录，不存在同步/切换按钮。
  // 用 e2e 既有账号键（roco.accountId + roco.deviceToken）建登录态，再播种数据。
  await page.addInitScript(() => {
    window.localStorage.setItem('roco.accountId', 'acc-1');
    window.localStorage.setItem('roco.deviceToken', 'e2e-token');
  });
  await openProfileWithData(page);

  const sync = page.getByRole('button', { name: /^同步$/ }).first();
  await sync.click();
  const syncBox = await page
    .locator('[data-testid="profile-identity-panel"]')
    .first()
    .boundingBox();
  await sync.click(); // 收起

  const sw = page.getByRole('button', { name: /^切换账号$/ }).first();
  await sw.click();
  const switchBox = await page
    .locator('[data-testid="profile-identity-panel"]')
    .first()
    .boundingBox();

  expect(syncBox).not.toBeNull();
  expect(switchBox).not.toBeNull();
  const diff = Math.abs((syncBox?.height ?? 0) - (switchBox?.height ?? 0));
  expect(diff, `同步面板高 ${syncBox?.height}、切换面板高 ${switchBox?.height}`).toBeLessThanOrEqual(4);
});

test('AC-47 身份卡头像容器 48×48（资源图放大裁白边后视觉等大）', async ({ page }) => {
  await openProfileWithData(page);

  const avatar = await page
    .locator('[data-testid="profile-header-avatar"]')
    .first()
    .boundingBox();
  expect(avatar).not.toBeNull();
  expect(Math.round(avatar?.width ?? 0)).toBe(48);
  expect(Math.round(avatar?.height ?? 0)).toBe(48);
});

test('AC-10 附近卡「完整列表 ›」是次要样式，不是主按钮', async ({ page }) => {
  await openProfileWithData(page);

  const more = page.getByText(/完整列表\s*›/).first();
  await expect(more).toBeVisible();

  // 次要色 = 文字不是白字；这里做「不像主按钮」的兜底（完整色值仍以 proto-diff / 人工对照为准）
  const isPrimary = await more.evaluate((element) => {
    const host =
      (element.closest('button, a, [role="button"]') as HTMLElement | null) ??
      (element as HTMLElement);
    const style = getComputedStyle(host);
    const transparent = ['rgba(0, 0, 0, 0)', 'transparent', 'rgb(255, 255, 255)'];
    return style.color === 'rgb(255, 255, 255)' && !transparent.includes(style.backgroundColor);
  });
  expect(isPrimary, '「完整列表 ›」被渲染成了实心主按钮（原型要求次要样式）').toBe(false);
});
