import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterGroup, loginAs, mockMotherGroups } from './helpers/motherGroupsMock';

/**
 * S30 蛋仓三页（2026-12-07）：真页面 390 截图 + 320/375/390 不横滚。
 *
 * 只 mock collection-groups（换蛋 / 蛋仓的服务端作用域，不是小组界面）与 egg-matching 两个接口；页面里读的是真实的 `EggStockView` /
 * `EggStorePage`。截图落在 `docs/preview/蛋仓三页-2026-12-07/`。
 */
const OUT = 'docs/preview/蛋仓三页-2026-12-07';
const GROUP = 'g1';
const ACCOUNT = 'A';

const parent = (id: string, gameId: number, nature: string, body = '大块头') => ({
  id, gameId, name: id, nature, body, voice: '婉转声',
});

const egg = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  accountId: ACCOUNT,
  gameAccountKey: 'uid:1001',
  accountName: '甲的大号',
  eggGameId: 3003,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'self-bred',
  confidence: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'manual',
  heightCm: 31,
  weightGrams: 18_800,
  ...overrides,
});

const birth = (id: string, gameGameId: number, mother: ReturnType<typeof parent>, father: ReturnType<typeof parent>, overrides: Record<string, unknown> = {}) => ({
  id,
  accountId: ACCOUNT,
  gameAccountKey: 'uid:1001',
  eggGameId: gameGameId,
  nestKey: `nest-${id}`,
  parents: { mother, fathers: [father] },
  greenNest: false,
  firstSeenAt: Date.UTC(2026, 11, 6, 6, 30),
  lastConfirmedAt: Date.UTC(2026, 11, 6, 7, 0),
  takenAt: Date.UTC(2026, 11, 6, 7, 0),
  takenAtSource: 'patrol',
  takenAtApprox: true,
  ...overrides,
});

function eggState() {
  return {
    demands: [],
    eggs: [
      egg('e-annotated', { greenNest: true }),
      egg('e-unlabeled', { nature: '', voice: 'unknown', heightCm: 29, weightGrams: 16_500, labelSource: 'unknown', confidence: 'unknown' }),
      egg('e-pending', { eggGameId: 3003, nature: '', voice: 'unknown', heightCm: 33, weightGrams: 20_100, labelSource: 'unknown', confidence: 'unknown' }),
      egg('e-chuanwo', {
        eggGameId: 3002, nature: '平和', body: '大块头', voice: '婉转声',
        provenance: 'external', chuanwo: true,
      }),
    ],
    trades: [],
    watermarks: {},
    orders: {},
    birthLog: [
      birth('b1', 3003, parent('火花母', 3003, '平和'), parent('火神父', 3006, '平和'), {
        firstSeenAt: Date.UTC(2026, 11, 6, 6, 30),
        takenAt: Date.UTC(2026, 11, 6, 7, 0),
      }),
      birth('b2', 3003, parent('火花母2', 3003, '固执'), parent('火神父2', 3006, '固执'), {
        firstSeenAt: Date.UTC(2026, 11, 6, 6, 40),
        takenAt: Date.UTC(2026, 11, 6, 8, 19),
        takenAtSource: 'capture',
        takenAtApprox: false,
      }),
      birth('b3', 3002, parent('水蓝蓝母', 3002, '冷静'), parent('水灵父', 3005, '冷静'), {
        firstSeenAt: Date.UTC(2026, 11, 6, 5, 10),
        takenAt: Date.UTC(2026, 11, 6, 5, 40),
        greenNest: true,
      }),
    ],
  };
}

async function mockEggMatching(page: Page): Promise<void> {
  const state = eggState();
  await page.route('**/api/mother-groups**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/mother-groups') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ groups: [{ id: GROUP, name: '周末互换', ownerAccountId: ACCOUNT, memberCount: 1 }] }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({
        group: { id: GROUP, name: '周末互换', ownerAccountId: ACCOUNT, createdAt: 1 },
        members: [{ accountId: ACCOUNT, displayName: '甲', joinedAt: 1, resourceRevision: 0, resource: null }],
      }),
    });
  });
  await page.route('**/api/collection-groups/g1/egg-matching**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify({ version: 3, state }),
  }));
}

test.beforeEach(async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await loginAs(page, ACCOUNT);
  await enterGroup(page, ACCOUNT);
  await mockMotherGroups(page);
  await mockEggMatching(page);
  await page.addInitScript(() => {
    window.localStorage.setItem('roco.lastTab', 'home');
    window.localStorage.setItem('roco.homeView', 'stock');
  });
});

test('390 三页截图 + 反向词', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('egg-stock-card').first()).toBeVisible();
  await page.screenshot({ path: `${OUT}/390-蛋仓.png`, fullPage: true });

  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/已换出|换蛋中|待认领|家园蛋/);

  await page.getByTestId('egg-store-tab-birth').click();
  await expect(page.getByTestId('birth-record').first()).toBeVisible();
  await page.screenshot({ path: `${OUT}/390-生蛋记录.png`, fullPage: true });
  expect(await page.locator('body').innerText()).not.toMatch(/已换出|换蛋中|待认领|家园蛋/);

  await page.getByTestId('egg-store-tab-pending').click();
  await expect(page.getByTestId('pending-pair').first()).toBeVisible();
  await page.screenshot({ path: `${OUT}/390-待标注.png`, fullPage: true });
  expect(await page.locator('body').innerText()).not.toMatch(/已换出|换蛋中|待认领|家园蛋/);
});

test('320 / 375 / 390 三页都不横滚', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('egg-stock-card').first()).toBeVisible();
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of ['stock', 'birth', 'pending']) {
      await page.getByTestId(`egg-store-tab-${tab}`).click();
      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return Math.max(doc.scrollWidth - doc.clientWidth, document.body.scrollWidth - document.body.clientWidth);
      });
      expect(overflow, `${width}px ${tab} 横向溢出 ${overflow}px`).toBeLessThanOrEqual(0);
    }
  }
});
