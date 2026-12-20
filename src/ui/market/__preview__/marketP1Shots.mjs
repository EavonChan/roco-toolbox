/**
 * 集市买方体验 P1（T-20261220-18）浏览器证据脚本：
 * 单浏览器顺序跑 390×844 / 375×812 两视口关键态截图 + 几何/溢出/弹层计数实测，
 * 再在 390 视口走一遍真实点击流程（比较卡 → 详情 → 确认 → 成功 → 继续逛 → 余额/起价联动）。
 *
 * 用法（仓库根目录，先起 `npx vite --port 5173`）：
 *   node src/ui/market/__preview__/marketP1Shots.mjs
 * 产物：docs/preview/market-p1-impl-shots/*.png + measure.txt
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = 'http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html';
const OUT = resolve('docs/preview/market-p1-impl-shots');
mkdirSync(OUT, { recursive: true });
const lines = [];
const log = (line) => {
  lines.push(line);
  console.log(line);
};

const STATES = [
  'browse',
  'collapsed',
  'detail',
  'confirm',
  'success',
  'insufficient',
  'own',
  'ordered',
  'filter-empty',
  'empty-market',
];
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];

const browser = await chromium.launch();
try {
  for (const viewport of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const state of STATES) {
      await page.goto(`${BASE}#${state}`, { waitUntil: 'networkidle' });
      // hash-only 变更不会重新加载文档；预览夹具的状态只在挂载时读取一次，强制刷新。
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="market-p1"]');
      await page.waitForTimeout(250);
      const file = `${viewport.width}-${state}.png`;
      await page.screenshot({ path: resolve(OUT, file) });
      const m = await page.evaluate(() => {
        const doc = document.documentElement;
        const sheet = document.querySelector('[data-testid="detail-dialog"]');
        const body = document.querySelector('[data-testid="sheet-body"]');
        const rect = sheet ? sheet.getBoundingClientRect() : null;
        return {
          sw: doc.scrollWidth,
          cw: doc.clientWidth,
          cards: document.querySelectorAll('[data-testid="compare-card"]').length,
          dialogs: document.querySelectorAll('[role="dialog"]').length,
          mode: sheet ? sheet.getAttribute('data-mode') : '',
          sheetW: rect ? Math.round(rect.width * 10) / 10 : 0,
          sheetH: rect ? Math.round(rect.height * 10) / 10 : 0,
          bodyScrollH: body ? body.scrollHeight : 0,
          bodyClientH: body ? body.clientHeight : 0,
          summary: document.querySelector('[data-testid="market-result-summary"]')?.textContent?.trim() ?? '',
          wallet: document.querySelector('[data-testid="market-balance"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        };
      });
      log(
        `${viewport.width}x${viewport.height} ${state}: ${JSON.stringify(m)} -> ${file}`,
      );
    }
    await ctx.close();
  }

  // 390×844：真实点击全流程（browse → detail → confirm → success → close → reopen）
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}#browse`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="compare-card"]');
  await page.click('[data-testid="compare-card"][data-species="布是石"]');
  await page.waitForSelector('[data-testid="detail-dialog"]');
  const detailMode = await page.getAttribute('[data-testid="detail-dialog"]', 'data-mode');
  const detailDialog = await page.locator('[role="dialog"]').count();
  const parentCards = await page.locator('[data-testid="pairing-pet-card"]').count();
  await page.click('[data-testid="detail-buy"]');
  const confirmMode = await page.getAttribute('[data-testid="detail-dialog"]', 'data-mode');
  const confirmDialog = await page.locator('[role="dialog"]').count();
  await page.click('[data-testid="confirm-buy"]');
  await page.waitForSelector('[data-testid="detail-dialog"][data-mode="success"]');
  const successDialog = await page.locator('[role="dialog"]').count();
  const successText = (await page.locator('[data-testid="detail-dialog"]').innerText()).replace(/\s+/g, ' ').slice(0, 260);
  await page.screenshot({ path: resolve(OUT, '390-success-after-click.png') });
  await page.click('[data-testid="success-close"]');
  await page.waitForSelector('[data-testid="detail-dialog"]', { state: 'detached' });
  const afterWallet = (await page.locator('[data-testid="market-balance"]').innerText()).replace(/\s+/g, ' ').trim();
  const stoneText = (await page.locator('[data-testid="compare-card"][data-species="布是石"]').innerText()).replace(/\s+/g, ' ').trim();
  await page.screenshot({ path: resolve(OUT, '390-after-buy.png') });
  await page.click('[data-testid="compare-card"][data-species="布是石"]');
  await page.waitForSelector('[data-testid="detail-dialog"]');
  const reopenBuy = (await page.locator('[data-testid="detail-buy"]').innerText()).trim();
  const reopenFoot = (await page.locator('[data-testid="sheet-foot"]').innerText()).replace(/\s+/g, ' ').trim();
  log('FLOW 390: ' + JSON.stringify({
    detailMode, detailDialog, parentCards, confirmMode, confirmDialog, successDialog,
    successText, afterWallet, stoneText, reopenBuy, reopenFoot,
  }));
  await ctx.close();

  // 375×812：积分不足 → 去签到 → 变可买（真实点击）
  const ctx2 = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
  const page2 = await ctx2.newPage();
  await page2.goto(`${BASE}#insufficient`, { waitUntil: 'networkidle' });
  await page2.waitForSelector('[data-testid="reason-insufficient"]');
  const beforeReason = (await page2.locator('[data-testid="reason-insufficient"]').innerText()).replace(/\s+/g, ' ').trim();
  await page2.click('[data-testid="detail-signin"]');
  await page2.waitForSelector('[data-testid="detail-buy"]');
  const afterBuy = (await page2.locator('[data-testid="detail-buy"]').innerText()).trim();
  const afterFoot = (await page2.locator('[data-testid="sheet-foot"]').innerText()).replace(/\s+/g, ' ').trim();
  const afterWallet2 = (await page2.locator('[data-testid="market-balance"]').innerText()).replace(/\s+/g, ' ').trim();
  log('FLOW 375 signin: ' + JSON.stringify({ beforeReason, afterBuy, afterFoot, afterWallet2 }));
  await ctx2.close();
} finally {
  await browser.close();
}
writeFileSync(resolve(OUT, 'measure.txt'), lines.join('\n') + '\n', 'utf8');
console.log(`written ${OUT}/measure.txt`);
