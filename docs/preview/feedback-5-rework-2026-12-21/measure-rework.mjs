// T-20261220-22 反馈#5 返工量测脚本（可复跑）：真实 Chromium，导入 fixture 后进看板，
// 依次记录：初进 scrollY=0 / 停 1s / 滚到中途 / 停 1s / 拉到底 / 向上离开底部 / 再拉到底，
// 每张 breed-suggestion 的 rect、data-sc-role / active / transform。
//
// 用法：node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs [label] [width] [height]
// 环境变量：FIXTURE（默认多卡 fixture）、TAB=low（种公推荐里切到「低概率」→ 4 张卡）
// 先起 preview：npx vite build && npx vite preview --port 4181 --strictPort
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const label = process.argv[2] ?? 'run';
const width = Number(process.argv[3] ?? 390);
const height = Number(process.argv[4] ?? 844);
const base = process.env.PREVIEW_URL ?? 'http://localhost:4181';
const fixture = process.env.FIXTURE ?? 'docs/preview/feedback-5-rework-2026-12-21/fixture-many-pairings.json';

const changelog = JSON.parse(readFileSync(join(root, 'src/data/changelog.json'), 'utf8'));
const firstId = changelog.entries[0]?.id ?? '';
const tourKeys = ['start', 'dashboard', 'collection', 'groups', 'home', 'profile'];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height } });
await context.addInitScript(
  ({ firstId, tourKeys }) => {
    localStorage.setItem('roco.changelogSeen', firstId);
    for (const k of tourKeys) localStorage.setItem(`roco.tourSeen.${k}`, '8');
  },
  { firstId, tourKeys },
);
const page = await context.newPage();
await page.goto(base + '/');
await page.waitForTimeout(400);

const body = readFileSync(join(root, fixture));
const captureUrl = `https://roco-share.invalid/rework/${Date.now()}.json`;
await page.route(captureUrl, (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/octet-stream',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body,
  }),
);
await page.evaluate(
  ({ url }) => {
    window.__rocoPendingShare = { kind: 'capture', name: 'rework.json', url };
    window.dispatchEvent(new Event('roco-share'));
  },
  { url: captureUrl },
);
await page.locator('[data-testid="import-outcome"]').filter({ hasText: '已保存到本机' }).waitFor({ timeout: 30000 });
await page.waitForTimeout(200);

await page.getByRole('button', { name: '看板', exact: true }).click();
await page.locator('[data-testid="breed-list"]').waitFor({ timeout: 15000 });
await page.waitForTimeout(600);
if (process.env.TAB === 'low') {
  await page.getByTestId('stud-tab-low').click();
  await page.waitForTimeout(600);
}

const measure = () =>
  page.evaluate(() => {
    const round = (n) => Math.round(n * 10) / 10;
    const items = [...document.querySelectorAll('[data-testid="breed-suggestion"]')];
    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        top: round(r.top),
        bottom: round(r.bottom),
        width: round(r.width),
        height: round(r.height),
        offsetHeight: el.offsetHeight,
        transform: cs.transform,
        position: cs.position,
        topStyle: el.style.top || cs.top,
        zIndex: cs.zIndex,
        role: el.getAttribute('data-sc-role'),
        active: el.getAttribute('data-sc-active'),
        next: el.getAttribute('data-sc-next'),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24),
      };
    });
    const overlaps = [];
    for (let i = 1; i < rects.length; i += 1) {
      const a = rects[i - 1];
      const b = rects[i];
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const overlapX = Math.min(a.top === undefined ? 0 : a.width, b.width);
      if (overlapY > 0 && overlapX > 0) {
        overlaps.push({ pair: [i - 1, i], overlapY: round(overlapY), gap: round(b.top - a.bottom) });
      }
    }
    const doc = document.documentElement;
    const last = rects[rects.length - 1];
    return {
      scrollY: round(window.scrollY),
      innerHeight: window.innerHeight,
      docHeight: doc.scrollHeight,
      maxScroll: Math.max(0, doc.scrollHeight - window.innerHeight),
      listCount: items.length,
      roles: rects.map((c) => c.role).join(','),
      transforms: rects.map((c) => c.transform).join(' | '),
      heights: rects.map((c) => c.height).join(','),
      activeCount: rects.filter((c) => c.active === 'true').length,
      stackCount: rects.filter((c) => c.role === 'stack').length,
      overlaps,
      lastCard: last ? { top: last.top, bottom: last.bottom, height: last.height, offsetHeight: last.offsetHeight } : null,
      cards: rects,
    };
  });

const snapshots = {};
const shot = async (name) => {
  await page.screenshot({ path: join(here, `rework-${label}-${width}x${height}-${name}.png`) });
};
const scrollTo = async (y) => {
  await page.evaluate((top) => window.scrollTo(0, top), y);
};
const maxScroll = async () => page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight));

// 1) 初进 scrollY=0（切到低概率页后回到顶部）
await scrollTo(0);
await page.waitForTimeout(80);
snapshots.top0 = await measure();
await page.waitForTimeout(1000);
snapshots.top0After1s = await measure();
await shot('top0-1s');

const max = await maxScroll();
if (max > 20) {
  // 2) 中途（离底 240px）
  await scrollTo(max - 240);
  await page.waitForTimeout(80);
  snapshots.mid = await measure();
  await page.waitForTimeout(1000);
  snapshots.midAfter1s = await measure();
  await shot('mid-1s');

  // 3) 拉到底
  await scrollTo(max);
  await page.waitForTimeout(300);
  snapshots.bottom = await measure();
  await page.waitForTimeout(600);
  snapshots.bottomSettled = await measure();
  await shot('bottom');

  // 4) 向上离开底部 → 应重新接上堆叠 / 放大
  await scrollTo(Math.max(0, max - 200));
  await page.waitForTimeout(80);
  snapshots.afterUp = await measure();
  await page.waitForTimeout(1000);
  snapshots.afterUp1s = await measure();
  await shot('afterup-1s');

  // 5) 再拉到底 → 再次铺开
  await scrollTo(max);
  await page.waitForTimeout(300);
  snapshots.bottomAgain = await measure();
} else {
  // 不可滚：不用滚动，应该直接平铺
  snapshots.notScrollable = await measure();
  await shot('notscrollable');
}

const out = { label, width, height, url: base, fixture, tab: process.env.TAB ?? '', snapshots };
mkdirSync(here, { recursive: true });
writeFileSync(join(here, `measure-rework-${label}-${width}x${height}.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
