/**
 * S46 收集页横屏卡标签（编号/蛋组 → 身高/体重）前后对比（2026-12-15）
 *
 * 前置 dev server：
 *   before = http://127.0.0.1:5401/（.wt-before-1215，origin/test）
 *   after  = http://127.0.0.1:5173/（friend/my-pets-metric-20261215）
 *
 * 横屏标签只在 usePhoneLandscape 命中时出现：
 *   (orientation: landscape) and (max-width: 1119px) and (min-aspect-ratio: 16/10)
 *
 * 产出 docs/pr/my-pets-metric-1215/{before,after}-*.png
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BEFORE = process.env.BEFORE_URL ?? 'http://127.0.0.1:5401/';
const AFTER = process.env.AFTER_URL ?? 'http://127.0.0.1:5173/';
const OUT = path.resolve('docs/pr/my-pets-metric-1215');
mkdirSync(OUT, { recursive: true });

async function dismissOverlays(page) {
  const changelogOk = page.locator('[data-testid="changelog-ok"]');
  if (await changelogOk.count()) await changelogOk.first().click().catch(() => {});
  for (let i = 0; i < 14; i += 1) {
    if (!(await page.locator('[data-testid="tour-root"]').count())) return;
    const done = page.locator('[data-testid="tour-done"]');
    const skip = page.locator('[data-testid="tour-skip"]');
    if (await done.count()) await done.first().click().catch(() => {});
    else if (await skip.count()) await skip.first().click().catch(() => {});
    else return;
    await page.waitForTimeout(100);
  }
}

async function openInventory(page, base) {
  await page.goto(`${base}?mock=group`, { waitUntil: 'load', timeout: 30_000 });
  await page.waitForSelector('nav[data-tour="tab-nav"]', { timeout: 20_000 });
  await dismissOverlays(page);
  await page.locator('nav[data-tour="tab-nav"] [data-tour="tab-collection"]').click();
  await page.waitForTimeout(500);
  const inv = page.getByTestId('collection-kind-inventory');
  await inv.waitFor({ timeout: 15_000 });
  await inv.click();
  await page.waitForTimeout(900);
  await dismissOverlays(page);
}

/** 第一张横屏卡的左列与详情行实际文字 + 是否存在蛋组 chip。 */
async function cardProbe(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.pet-card-inventory')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 20 && r.height > 20;
    });
    const first = cards[0];
    if (!first) return { error: 'no visible card' };
    const text = (sel) => {
      const el = first.querySelector(sel);
      return el ? (el.textContent || '').trim() : null;
    };
    return {
      header: text('[data-testid="pet-card-header"]'),
      eggGroups: text('[data-testid="pet-card-egg-groups"]'),
      sizes: text('[data-testid="pet-card-sizes"]'),
      footer: text('[data-testid="pet-card-footer"]'),
      toggleLabels: [...document.querySelectorAll('[data-testid="card-label-toggle"] button')].map(
        (b) => (b.textContent || '').trim(),
      ),
      toggleIds: [...document.querySelectorAll('[data-testid="card-label-toggle"] button')].map(
        (b) => b.getAttribute('data-testid'),
      ),
      cardSize: (() => {
        const r = first.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      })(),
    };
  });
}

const browser = await chromium.launch();
const report = {};

// 手机横屏 887×361（宽高比 2.46，命中 usePhoneLandscape）
for (const [tag, base] of [['before', BEFORE], ['after', AFTER]]) {
  const page = await browser.newPage({ viewport: { width: 887, height: 361 }, deviceScaleFactor: 2 });
  await openInventory(page, base);
  await page.screenshot({ path: `${OUT}/${tag}-887-landscape.png` });
  report[`${tag}-887`] = await cardProbe(page).catch((e) => ({ error: e.message }));
  await page.close();
}

// 宽横屏 1180×820（≥1120，标签不出现，用于证明宽屏未受影响）
for (const [tag, base] of [['before', BEFORE], ['after', AFTER]]) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 });
  await openInventory(page, base);
  await page.screenshot({ path: `${OUT}/${tag}-1180-wide.png` });
  report[`${tag}-1180`] = await cardProbe(page).catch((e) => ({ error: e.message }));
  await page.close();
}

// 竖屏 390×844（竖屏保持原样）
for (const [tag, base] of [['before', BEFORE], ['after', AFTER]]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await openInventory(page, base);
  await page.screenshot({ path: `${OUT}/${tag}-390-portrait.png` });
  report[`${tag}-390`] = await cardProbe(page).catch((e) => ({ error: e.message }));
  await page.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
