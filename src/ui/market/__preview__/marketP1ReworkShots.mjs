/**
 * 集市 P1 返工（T-20261220-23）浏览器证据脚本：
 * 单浏览器顺序跑 390×844 / 375×812：
 * - browse 比较卡（无蛋重、奖牌纯图标）截图 + 几何；
 * - 点开共享筛选面板（FilterPanel / FilterAccordion / NatureFilterPanel / FilterOptionRow）截图 + 摘要/重置实测；
 * - 蛋详情（奖牌与性格同行、亲本真头像）截图 + 几何 + 头像 src/加载状态。
 *
 * 用法（仓库根目录，先起 `npx vite --port 5173 --strictPort --host 127.0.0.1`）：
 *   node src/ui/market/__preview__/marketP1ReworkShots.mjs
 * 产物：docs/preview/market-p1-rework-2026-12-21/*.png + measure.txt
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = 'http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html';
const OUT = resolve('docs/preview/market-p1-rework-2026-12-21');
mkdirSync(OUT, { recursive: true });
const lines = [];
const log = (line) => {
  lines.push(line);
  console.log(line);
};

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];

async function waitImages(page) {
  await page
    .waitForFunction(
      () => {
        const imgs = [...document.querySelectorAll('img')];
        return imgs.every((img) => img.complete);
      },
      null,
      { timeout: 12000 },
    )
    .catch(() => {});
  await page.waitForTimeout(250);
}

const browser = await chromium.launch();
try {
  for (const viewport of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const tag = viewport.width;

    // 1) browse：2 列比较卡
    await page.goto(`${BASE}#browse`, { waitUntil: 'networkidle' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="compare-card"]');
    await waitImages(page);
    await page.screenshot({ path: resolve(OUT, `${tag}-browse.png`), fullPage: true });
    const browse = await page.evaluate(() => {
      const doc = document.documentElement;
      const cards = [...document.querySelectorAll('[data-testid="compare-card"]')];
      const stone = document.querySelector('[data-testid="compare-card"][data-species="布是石"]');
      const rectOf = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
      };
      const imgInfo = (sel) => {
        const img = stone?.querySelector(sel);
        return img
          ? {
              src: img.getAttribute('src'),
              alt: img.getAttribute('alt'),
              loaded: img.complete && img.naturalWidth > 0,
              rect: rectOf(img),
            }
          : null;
      };
      return {
        viewport: { w: doc.clientWidth, h: window.innerHeight },
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        cards: cards.length,
        cardTexts: cards.map((card) => (card.textContent ?? '').replace(/\s+/g, ' ').trim()),
        stoneRect: rectOf(stone),
        stoneBodyMedal: imgInfo('[data-testid="compare-card-medal-body"] img'),
        stoneVoiceMedal: imgInfo('[data-testid="compare-card-medal-voice"] img'),
        gridColumns: getComputedStyle(document.querySelector('[data-testid="market-grid"]')).gridTemplateColumns,
        summary: document.querySelector('[data-testid="market-result-summary"]')?.textContent?.trim(),
      };
    });
    log(`BROWSE ${tag}: ${JSON.stringify(browse)}`);

    // 2) 共享筛选：FilterPanel + NatureFilterPanel + FilterOptionRow
    await page.click('[data-testid="market-filter-toggle"]');
    await page.waitForSelector('[data-testid="market-filter-panel"]');
    await page.waitForTimeout(150);
    await page.screenshot({ path: resolve(OUT, `${tag}-filter-open.png`), fullPage: true });
    const filterOpen = await page.evaluate(() => {
      const doc = document.documentElement;
      const panel = document.querySelector('[data-testid="market-filter-panel"]');
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        panelClass: panel?.className,
        toggleText: document.querySelector('[data-testid="market-filter-toggle"]')?.textContent?.replace(/\s+/g, ' ').trim(),
        toggleExpanded: document.querySelector('[data-testid="market-filter-toggle"]')?.getAttribute('aria-expanded'),
        resetText: document.querySelector('[data-testid="market-filter-reset"]')?.textContent?.trim(),
        bodyRow: document.querySelector('[data-testid="filter-row-body"]')?.textContent?.replace(/\s+/g, ' ').trim(),
        voiceRow: document.querySelector('[data-testid="filter-row-voice"]')?.textContent?.replace(/\s+/g, ' ').trim(),
        bodyIcons: document.querySelectorAll('[data-testid="filter-row-body"] img').length,
        voiceIcons: document.querySelectorAll('[data-testid="filter-row-voice"] img').length,
        tiles: [...document.querySelectorAll('[data-testid^="filter-tile-"]')].map((el) => el.getAttribute('data-testid')),
      };
    });
    log(`FILTER-OPEN ${tag}: ${JSON.stringify(filterOpen)}`);

    // 展开性格手风琴 → 全部性格 → 点保守
    await page.click('[data-testid="filter-tile-nature"]');
    await page.waitForSelector('[data-testid="nature-filter-groups"]');
    await page.click('[data-testid="nature-show-all-toggle"]');
    await page.waitForSelector('[data-testid="filter-opt-nature-nature:保守"]');
    await page.click('[data-testid="filter-opt-nature-nature:保守"]');
    await page.waitForTimeout(120);
    await page.screenshot({ path: resolve(OUT, `${tag}-filter-nature.png`), fullPage: true });
    const filterSelected = await page.evaluate(() => {
      const doc = document.documentElement;
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        summary: document.querySelector('[data-testid="market-filters-selected"]')?.textContent?.replace(/\s+/g, ' ').trim(),
        toggleText: document.querySelector('[data-testid="market-filter-toggle"]')?.textContent?.replace(/\s+/g, ' ').trim(),
        resetText: document.querySelector('[data-testid="market-filter-reset"]')?.textContent?.trim(),
        cards: [...document.querySelectorAll('[data-testid="compare-card"]')].map((el) => el.getAttribute('data-species')),
        resultSummary: document.querySelector('[data-testid="market-result-summary"]')?.textContent?.trim(),
        natureSelected: document.querySelector('[data-testid="filter-opt-nature-nature:保守"]')?.getAttribute('aria-pressed'),
      };
    });
    log(`FILTER-SELECTED ${tag}: ${JSON.stringify(filterSelected)}`);

    // 3) 蛋详情：蛋信息奖牌同行 + 亲本真头像
    await page.goto(`${BASE}#detail`, { waitUntil: 'networkidle' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="detail-dialog"]');
    await waitImages(page);
    await page.screenshot({ path: resolve(OUT, `${tag}-detail.png`) });
    const detail = await page.evaluate(() => {
      const doc = document.documentElement;
      const dlg = document.querySelector('[data-testid="detail-dialog"]');
      const info = dlg?.querySelector('[data-testid="egg-info"]');
      const chips = info?.querySelector('.mp1-hero-chips');
      const rectOf = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 };
      };
      const children = chips ? [...chips.children] : [];
      const cards = [...(dlg?.querySelectorAll('[data-testid="pairing-pet-card"]') ?? [])];
      const avatars = [...(dlg?.querySelectorAll('[data-testid="pet-avatar"]') ?? [])];
      const sheetBody = dlg?.querySelector('[data-testid="sheet-body"]');
      return {
        viewport: { w: doc.clientWidth, h: window.innerHeight },
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        dialogs: document.querySelectorAll('[role="dialog"]').length,
        oldHeroMedals: dlg?.querySelectorAll('.mp1-hero-medals').length ?? 0,
        chipsRect: rectOf(chips),
        chipsChildren: children.map((el) => ({
          testid: el.getAttribute('data-testid'),
          text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
          hasImg: Boolean(el.querySelector('img')),
          rect: rectOf(el),
        })),
        heroOverflow: chips ? chips.scrollWidth > chips.clientWidth + 1 : null,
        parentCards: cards.length,
        parentCardRects: cards.map(rectOf),
        avatars: avatars.map((img) => ({
          src: img.getAttribute('src'),
          loaded: img.complete && img.naturalWidth > 0,
          naturalWidth: img.naturalWidth,
          rect: rectOf(img),
          inCard: Boolean(img.closest('[data-testid="pairing-pet-card"]')),
        })),
        avatarFallbacks: dlg?.querySelectorAll('[data-testid="pet-avatar-fallback"]').length ?? 0,
        oldAvatarDivs: dlg?.querySelectorAll('.mp1-pc-avatar').length ?? 0,
        sheetBody: sheetBody ? { scrollHeight: sheetBody.scrollHeight, clientHeight: sheetBody.clientHeight } : null,
      };
    });
    log(`DETAIL ${tag}: ${JSON.stringify(detail)}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
writeFileSync(resolve(OUT, 'measure.txt'), lines.join('\n') + '\n', 'utf8');
console.log(`written ${OUT}/measure.txt`);
