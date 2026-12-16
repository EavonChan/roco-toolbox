import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterGroup, loginAs, mockMotherGroups } from './helpers/motherGroupsMock';

/**
 * 2026-12-07 真页面标注 1–5（我的页 + 集市入口计数）。
 *
 * 只做「用户在真页面上看到的那几件事」：
 * 1. 积分明细不出现更新卡；
 * 2. 「流水列表」变「积分流水」；
 * 3. 我的货架数字切页回来不归零（同一份稳定快照）；
 * 4. 设置第一行是「外观画风」；
 * 5. 集市「我的货架」入口 = 我的页货架卡在售数。
 *
 * 截图落在 `docs/preview/我的页真页面标注-2026-12-07/`，390 宽。
 */
const OUT = 'docs/preview/我的页真页面标注-2026-12-07';
const ACCOUNT = 'A';
const GROUP = 'g1';
const NOW = Date.UTC(2026, 11, 7, 2, 0);
const SHELF_COUNT = 9;

const egg = (id: string) => ({
  id,
  accountId: ACCOUNT,
  gameAccountKey: 'uid:1001',
  accountName: '甲的大号',
  eggGameId: 3001,
  nature: '开朗',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'manual',
  labelSource: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
});

async function seedMarket(page: Page): Promise<void> {
  await page.addInitScript(
    ({ account, now, count }) => {
      const eggs = Array.from({ length: count }, (_, index) => `egg-${index + 1}`);
      const prices = Object.fromEntries(eggs.map((id) => [id, { price: 50, at: now }]));
      window.localStorage.setItem(
        'roco.market.v2',
        JSON.stringify({ prices, orders: [], ledger: [], version: 1, syncedAt: null }),
      );
      window.localStorage.setItem(
        `roco.collectionGroupCache:${account}`,
        JSON.stringify({
          schemaVersion: 3,
          savedAt: now,
          groups: [
            {
              id: 'g1',
              name: '周末互换',
              ownerAccountId: account,
              memberCount: 1,
              groupType: 'mother',
              targetRevision: 1,
            },
          ],
        }),
      );
      (window as unknown as { RocoUpdate?: { check: () => void; version: () => string } }).RocoUpdate = {
        check: () => undefined,
        version: () => '1.3.6',
      };
    },
    { account: ACCOUNT, now: NOW, count: SHELF_COUNT },
  );
}

async function mockEggs(page: Page): Promise<void> {
  const eggs = Array.from({ length: SHELF_COUNT }, (_, index) => egg(`egg-${index + 1}`));
  const state = {
    demands: [],
    eggs,
    trades: [],
    lines: [],
    orders: {},
    watermarks: {},
  };
  await page.route('**/api/collection-groups/*/egg-matching', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ version: 1, state }),
    }),
  );
  await page.route('**/api/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ ok: true, accountId: ACCOUNT, createdAt: 1, username: '阿甲', snapshot: null }),
    }),
  );
}

async function openProfile(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await page.getByTestId('profile-home').waitFor();
  await page.getByTestId('profile-shelf-card').waitFor();
}

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

test.beforeEach(async ({ page }) => {
  await loginAs(page, ACCOUNT, 'mock-token');
  await enterGroup(page, ACCOUNT);
  await seedMarket(page);
  await mockMotherGroups(page);
  await mockEggs(page);
});

test('标注 3/5：我的货架卡与集市入口读同一个在售数；切页回来不归零', async ({ page }) => {
  await openProfile(page);
  const badge = page.getByTestId('profile-shelf-badge');
  await expect(badge).toHaveText(String(SHELF_COUNT));
  await expect(page.getByTestId('profile-shelf-sub')).toHaveText(`在售 ${SHELF_COUNT} 颗`);
  await page.screenshot({ path: `${OUT}/profile-shelf-390.png`, fullPage: true });

  // 切走再回来：数字仍是 9（不先归零）
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await expect(page.getByTestId('profile-shelf-badge')).toHaveText(String(SHELF_COUNT));

  // 集市入口同一数
  await page.getByRole('button', { name: '换蛋', exact: true }).click();
  await page.getByTestId('egg-hub-tab-market').click();
  await expect(page.getByTestId('market-entry-mine')).toHaveText(`我的货架${SHELF_COUNT}`);
  await page.screenshot({ path: `${OUT}/market-shelf-entry-390.png`, fullPage: true });
});

test('标注 1/2：积分明细无更新卡、标题是「积分流水」', async ({ page }) => {
  await openProfile(page);
  // 主页有更新卡
  await expect(page.getByTestId('app-update-card')).toBeVisible();
  await page.getByTestId('profile-entry-points-title').click();
  await expect(page.getByTestId('profile-points-detail')).toBeVisible();
  await expect(page.getByTestId('app-update-card')).toHaveCount(0);
  await expect(page.getByTestId('points-ledger')).toContainText('积分流水');
  await page.screenshot({ path: `${OUT}/points-detail-390.png`, fullPage: true });
});

test('标注 4：设置第一行是外观画风', async ({ page }) => {
  await openProfile(page);
  const list = page.getByTestId('profile-settings-list');
  await expect(list.locator(':scope > *').first()).toHaveAttribute(
    'data-testid',
    'profile-settings-theme',
  );
  await expect(page.getByTestId('profile-settings-theme')).toContainText('外观画风');
  await page.screenshot({ path: `${OUT}/settings-theme-first-390.png`, fullPage: true });
});
