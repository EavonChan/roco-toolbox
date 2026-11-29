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
  'profile-group-card',
  'profile-collect-card',
  'profile-nearby-card',
] as const;

test('AC-30 蛋仓卡与小组卡：顶边、高度一致（同一行、等高）', async ({ page }) => {
  await openProfileWithData(page);

  const eggCard = page.getByTestId('profile-egg-card');
  const groupCard = page.getByTestId('profile-group-card');
  await expect(eggCard).toBeVisible();
  await expect(groupCard).toBeVisible();

  const egg = await box(eggCard);
  const group = await box(groupCard);

  expect(near(egg.y, group.y), `顶边不一致：蛋仓 ${egg.y} / 小组 ${group.y}`).toBe(true);
  expect(near(egg.height, group.height), `高度不一致：蛋仓 ${egg.height} / 小组 ${group.height}`).toBe(true);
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

test('AC-32 卡片样式：白底、1px #e2e8f0 边框、12px 圆角、0 1px 2px rgba(15,23,42,.06) 阴影', async ({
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
    expect(card.radius, `${card.id} 圆角应为 12px`).toBe('12px');
    expect(card.boxShadow, `${card.id} 阴影应含 rgba(15,23,42,.06)`).toMatch(
      /rgba?\(\s*15,\s*23,\s*42,\s*0?\.06\s*\)/,
    );
    expect(card.boxShadow, `${card.id} 阴影偏移应为 0 1px 2px`).toContain('1px 2px');
  }
});

test('AC-33 页面背景为 #eef2f7', async ({ page }) => {
  await openProfileWithData(page);

  // 页面背景 = 「我的」首页所在的最内层非透明祖先背景（与原型 body 背景一致）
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
    // 全链路透明 = 浏览器默认画布白，不是 #eef2f7
    const body = getComputedStyle(document.body).backgroundColor;
    return body && !transparent.has(body) ? body : 'rgb(255, 255, 255)';
  });

  expect(background, '页面背景应为 #eef2f7（rgb(238, 242, 247)）').toBe('rgb(238, 242, 247)');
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
