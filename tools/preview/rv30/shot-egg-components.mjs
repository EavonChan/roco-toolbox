#!/usr/bin/env node
/**
 * S30 待标注选亲本 + 换蛋页导航 390 证据（2026-12-11）。
 * 前置：npm run dev -- --port 5237 --strictPort
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.S30_BASE ?? 'http://localhost:5237/';
const WIDTH = Number(process.env.S30_WIDTH ?? 390);
const OUT = 'docs/preview/s30-egg-components-2026-12-11';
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
const page = await browser.newPage({ viewport: { width: WIDTH, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
try {
  await page.goto(`${BASE}?mock=group`, { waitUntil: 'load' });
  await page.waitForSelector('nav[data-tour="tab-nav"]', { timeout: 15_000 });
  await dismissOverlays(page);
  await page.addStyleTag({ content: '#ma-fabs,#ma-drawer,#ma-pins,#ma-toast{display:none!important}' });
  await page.waitForTimeout(400);
  await page.locator('nav[data-tour="tab-nav"]').getByRole('button', { name: /换蛋/ }).click();
  await page.waitForSelector('[data-testid="egg-hub-entry-stock"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${WIDTH}-egg-hub-nav.png` });

  await page.getByTestId('egg-hub-entry-stock').click();
  await page.waitForSelector('[data-testid="egg-store-page"]');
  await page.getByTestId('egg-store-tab-pending').click();
  await page.waitForSelector('[data-testid="pending-page"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${WIDTH}-pending.png` });

  const pendingId = await page.getByTestId('pending-egg').first().getAttribute('data-egg-id');
  await page.getByTestId('pending-egg').first().click();
  await page.waitForSelector('[data-testid="egg-detail"]');
  const pick = page.getByRole('button', { name: '选择亲本' });
  await pick.click();
  await page.waitForSelector('[data-testid="egg-parent-picker"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${WIDTH}-parent-picker-top.png` });
  await page.getByTestId('picker-mother-option').first().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${WIDTH}-parent-picker-fathers.png` });
  await page.getByTestId('picker-father-option').first().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${WIDTH}-parent-picker-pair.png` });
  await page.getByTestId('picker-confirm').click();
  await page.waitForSelector('[data-testid="egg-detail-parents"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${WIDTH}-parent-card.png` });
  console.log(`screenshots: ${OUT}, pageerrors: ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
} finally {
  await browser.close();
}
