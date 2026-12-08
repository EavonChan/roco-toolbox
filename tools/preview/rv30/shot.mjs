#!/usr/bin/env node
/**
 * RV-30 四块 UI 的 390 真页面证据（2026-12-08）。
 *
 * 前置：`npm run dev -- --port 5237 --strictPort`
 * 运行：`node tools/preview/rv30/shot.mjs`
 *
 * 走 `?mock=group` 的真页面（mock 账号已登录、已导入两份假快照）；
 * 集市接口在预览模式没有实现，脚本在页面加载后包一层 fetch 返回固定市场数据，
 * 仅用于截图，不改产品代码。
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.RV30_BASE ?? 'http://localhost:5237/';
const OUT = 'docs/preview/rv30-2026-12-08';
mkdirSync(OUT, { recursive: true });

const eggSnapshot = (accountId, name, eggGameId, nature = '平和') => ({
  id: `${accountId}-egg`,
  accountId,
  gameAccountKey: `uid:${accountId}`,
  accountName: name,
  eggGameId,
  nature,
  body: '大块头',
  voice: '婉转声',
  provenance: 'self-bred',
  confidence: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  labelSource: 'manual',
  heightCm: 31,
  weightGrams: 18_800,
});

const now = Date.now();
const ownEgg = eggSnapshot('mock-me', '阿岚', 3003);
const otherEgg = eggSnapshot('mock-lin', '阿林', 3003, '冷静');
const listings = [
  {
    id: 'rv30-l-own', accountId: 'mock-me', eggKey: ownEgg.id, eggSnapshot: ownEgg,
    price: 45, status: 'active', createdAt: now - 60_000, updatedAt: now - 60_000, sellerName: '阿岚',
  },
  {
    id: 'rv30-l-other', accountId: 'mock-lin', eggKey: otherEgg.id, eggSnapshot: otherEgg,
    price: 60, status: 'active', createdAt: now - 30_000, updatedAt: now - 30_000, sellerName: '阿林',
  },
];
const order = {
  id: 'rv30-o-1', listingId: 'rv30-l-other', buyerAccountId: 'mock-me', sellerAccountId: 'mock-lin',
  price: 60, status: 'shipped', createdAt: now - 20_000, shippedAt: now - 10_000, remindCount: 0,
  completedAt: null, cancelledAt: null, eggKey: otherEgg.id, eggSnapshot: otherEgg,
  listingStatus: 'ordered', buyerName: '阿岚', sellerName: '阿林', side: 'buy',
};
const marketPayload = {
  listings,
  orders: [order],
  points: { available: 120, settling: 60 },
  ledger: [],
};

async function dismissOverlays(page) {
  const changelogOk = page.locator('[data-testid="changelog-ok"]');
  if (await changelogOk.count()) await changelogOk.first().click().catch(() => {});
  for (let i = 0; i < 12; i++) {
    if (!(await page.locator('[data-testid="tour-root"]').count())) return;
    const done = page.locator('[data-testid="tour-done"]');
    const skip = page.locator('[data-testid="tour-skip"]');
    if (await done.count()) await done.first().click().catch(() => {});
    else if (await skip.count()) await skip.first().click().catch(() => {});
    else return;
    await page.waitForTimeout(100);
  }
}

async function installMarketMock(page) {
  await page.evaluate((payload) => {
    const original = window.fetch.bind(window);
    const json = (body) => Promise.resolve(new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    window.fetch = (input, init) => {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, window.location.href);
      if (url.pathname === '/api/market/listings') return json({ ok: true, listings: payload.listings });
      if (url.pathname === '/api/market/orders') return json({ ok: true, orders: payload.orders });
      if (url.pathname === '/api/points') return json({ ok: true, points: payload.points });
      if (url.pathname === '/api/points/ledger') return json({ ok: true, ledger: payload.ledger });
      return original(input, init);
    };
  }, marketPayload);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
try {
  await page.goto(`${BASE}?mock=group`, { waitUntil: 'load' });
  await page.waitForSelector('nav[data-tour="tab-nav"]', { timeout: 15_000 });
  await dismissOverlays(page);
  await page.waitForTimeout(500);

  // 1. 蛋仓卡
  await page.getByTestId('egg-hub-entry-stock').click();
  await page.waitForSelector('[data-testid="egg-store-page"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/390-01-蛋仓卡.png` });

  // 集市接口只在截图中补；先回计划收集，再进集市。
  await page.getByTestId('egg-hub-tab-mine').click();
  await installMarketMock(page);
  await page.getByTestId('egg-hub-tab-market').click();
  await page.waitForSelector('[data-testid="market-page"]');
  await page.waitForTimeout(600);
  await page.getByTestId('market-filters-toggle').click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/390-02-集市筛选.png` });

  // 3. 我的货架（自己已上架 + 订单入口计数）
  await page.getByTestId('egg-hub-entry-shelf').click();
  await page.waitForSelector('[data-testid="market-my-listing"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/390-03-货架卡.png` });

  // 4. 我的订单卡
  await page.getByTestId('egg-hub-entry-orders').click();
  await page.waitForSelector('[data-testid="market-my-order"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/390-04-订单卡.png` });

  // 5. 需求详情 → 调整需求（PR82/S35 后点需求卡直接进编辑弹窗）
  await page.getByTestId('egg-hub-tab-mine').click();
  await page.locator('[data-demand-id]').first().click();
  await page.waitForSelector('input, textarea');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/390-05-需求详情内联编辑.png` });

  console.log(`screenshots: ${OUT}`);
  console.log(`pageerrors: ${errors.length ? errors.join(' | ') : '0'}`);
} finally {
  await browser.close();
}
