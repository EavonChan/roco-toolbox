#!/usr/bin/env node
/**
 * S30 合并 PR85 后「收集 → 精灵背包」竖屏 / 横屏证据（2026-12-09）。
 * 前置：npm run dev -- --port 5237 --strictPort
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.S30_BASE ?? 'http://localhost:5237/';
const OUT = 'docs/preview/s30-micropatch-2026-12-10';
mkdirSync(OUT, { recursive: true });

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

const browser = await chromium.launch();
const errors = [];
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.addInitScript(() => {
  localStorage.setItem('roco.myPetsFilter', JSON.stringify({ selected: ['nature:开朗'] }));
});
page.on('pageerror', (error) => errors.push(error.message));
try {
  await page.goto(`${BASE}?mock=group`, { waitUntil: 'load' });
  await page.waitForSelector('nav[data-tour="tab-nav"]', { timeout: 15_000 });
  await dismissOverlays(page);
  await page.locator('nav[data-tour="tab-nav"]').getByText('收集', { exact: true }).click();
  await page.waitForSelector('[data-testid="collection-kind-inventory"]');
  await page.getByTestId('collection-kind-inventory').click();
  await page.waitForTimeout(500);
  await dismissOverlays(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/390-collection-inventory.png` });
  await page.getByTestId('filter-tile-nature').click();
  await page.waitForSelector('[data-testid="filter-panel-nature"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/390-filter-migrated-old-key.png` });
  const verticalMetrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  console.log('vertical filter metrics', JSON.stringify(verticalMetrics));
  await page.screenshot({ path: `${OUT}/390-collection-nature.png` });
  await page.getByTestId('filter-tile-nature').click();

  await page.setViewportSize({ width: 887, height: 361 });
  await page.waitForTimeout(500);
  const layoutMetrics = await page.evaluate(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height), left: Math.round(r.left) };
    };
    const layout = document.querySelector('.collection-layout');
    return {
      layoutColumns: layout ? getComputedStyle(layout).gridTemplateColumns : null,
      accountButton: rect('[data-testid="sim-account-switch-btn"]'),
      rail: rect('.collection-rail'),
      cardCount: document.querySelectorAll('[data-testid="pet-list-items"] > li').length,
      firstCard: rect('[data-testid="pet-list-items"] > li'),
    };
  });
  console.log('landscape layout metrics', JSON.stringify(layoutMetrics));
  await page.screenshot({ path: `${OUT}/887x361-collection-inventory.png` });
  await page.getByTestId('collection-sim-backpack').click();
  await page.waitForSelector('[data-testid="sim-shell"]');
  await page.waitForTimeout(500);
  const simMetrics = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="sim-account-switch-btn"]');
    const r = el?.getBoundingClientRect();
    return {
      accountButton: r ? { width: Math.round(r.width), height: Math.round(r.height) } : null,
      simShell: Boolean(document.querySelector('[data-testid="sim-shell"]')),
    };
  });
  console.log('sim backpack metrics', JSON.stringify(simMetrics));
  await page.screenshot({ path: `${OUT}/887x361-collection-sim-backpack.png` });
  console.log(`screenshots: ${OUT}, pageerrors: ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
} finally {
  await browser.close();
}
