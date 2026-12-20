// #5 复现量测脚本（可复跑）：真实 Chromium 390×844，导入 fixture 后进看板，
// 滚到配窝建议列表底部，等动效结束后输出每张 breed-suggestion li 的几何 + 交叠。
//
// 用法：node docs/preview/feedback-5-6-2026-12-21/measure-breed.mjs [label] [viewportWidth] [viewportHeight]
// 需要先起 preview：npx vite build && npx vite preview --port 4180 --strictPort
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const label = process.argv[2] ?? 'run';
const width = Number(process.argv[3] ?? 390);
const height = Number(process.argv[4] ?? 844);
const base = process.env.PREVIEW_URL ?? 'http://localhost:4180';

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
const requests = [];
page.on('request', (req) => requests.push(`${req.method()} ${req.url()}`));
await page.goto(base + '/');
await page.waitForTimeout(400);

// 走壳内采集同一条 roco-share 路径导入 fixture
const fixture = process.env.FIXTURE ?? 'src/domain/__fixtures__/backup-breed-pair.json';
const body = readFileSync(join(root, fixture));
const captureUrl = `https://roco-share.invalid/repro/${Date.now()}.json`;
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
    window.__rocoPendingShare = { kind: 'capture', name: 'repro.json', url };
    window.dispatchEvent(new Event('roco-share'));
  },
  { url: captureUrl },
);
await page.locator('[data-testid="import-outcome"]').filter({ hasText: '已保存到本机' }).waitFor({ timeout: 30000 });
await page.waitForTimeout(200);

await page.getByRole('button', { name: '看板', exact: true }).click();
await page.locator('[data-testid="breed-list"]').waitFor({ timeout: 15000 });
await page.waitForTimeout(1200);
if (process.env.TAB === 'low') {
  await page.getByTestId('stud-tab-low').click();
  await page.waitForTimeout(1200);
}

const measure = () =>
  page.evaluate(() => {
    const round = (n) => Math.round(n * 10) / 10;
    const items = [...document.querySelectorAll('[data-testid="breed-suggestion"]')];
    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const inner = [...el.querySelectorAll('*')].filter((n) => n instanceof HTMLElement && n.scrollWidth > n.clientWidth + 1);
      return {
        testId: el.getAttribute('data-testid'),
        layout: el.getAttribute('data-layout'),
        top: round(r.top),
        bottom: round(r.bottom),
        left: round(r.left),
        right: round(r.right),
        width: round(r.width),
        height: round(r.height),
        offsetHeight: el.offsetHeight,
        transform: el.style.transform || cs.transform,
        position: cs.position,
        topStyle: el.style.top || cs.top,
        zIndex: cs.zIndex,
        role: el.getAttribute('data-sc-role'),
        active: el.getAttribute('data-sc-active'),
        next: el.getAttribute('data-sc-next'),
        text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
        clippedX: inner.length,
      };
    });
    const overlaps = [];
    for (let i = 1; i < rects.length; i += 1) {
      const a = rects[i - 1];
      const b = rects[i];
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (overlapY > 0 && overlapX > 0) {
        overlaps.push({
          pair: [i - 1, i],
          overlapX: round(overlapX),
          overlapY: round(overlapY),
          gap: round(b.top - a.bottom),
        });
      }
    }
    // 最后一张卡里的文字/子卡是否被上一张盖住：比较最后卡里所有可读元素底边与最后卡 rect 的关系
    const last = items[items.length - 1];
    const lastRect = last ? last.getBoundingClientRect() : null;
    const lastInnerBottom = last
      ? Math.max(...[...last.querySelectorAll('*')].map((n) => n.getBoundingClientRect().bottom), last.getBoundingClientRect().bottom)
      : null;
    const doc = document.documentElement;
    return {
      scrollY: round(window.scrollY),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      list: (() => {
        const l = document.querySelector('[data-testid="breed-list"]');
        if (!l) return null;
        const r = l.getBoundingClientRect();
        return { top: round(r.top), bottom: round(r.bottom), height: round(r.height), count: items.length };
      })(),
      cards: rects,
      overlaps,
      lastCardBottomVsLastInnerBottom: lastRect ? round(lastInnerBottom - lastRect.bottom) : null,
      docHeight: doc.scrollHeight,
      maxScroll: doc.scrollHeight - window.innerHeight,
    };
  });

const snapshots = {};
snapshots.afterEnter = await measure();

// 滚到列表中部（模拟用户滚到配窝建议区）
await page.evaluate(() => {
  const list = document.querySelector('[data-testid="breed-list"]');
  if (list) window.scrollTo(0, list.getBoundingClientRect().top + window.scrollY - 120);
});
await page.waitForTimeout(40);
snapshots.listTopMid = await measure();
await page.waitForTimeout(900);
snapshots.listTop = await measure();

// 继续滚到页面底部：最后一张卡应完整平铺
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(40);
snapshots.bottomMid = await measure();
await page.waitForTimeout(900);
snapshots.bottom = await measure();

// 再等一拍，确认稳定态不变
await page.waitForTimeout(900);
snapshots.bottomSettled = await measure();

const out = { label, width, height, url: base, requests: requests.filter((r) => r.includes('/api/')), snapshots };
mkdirSync(here, { recursive: true });
writeFileSync(join(here, `measure-breed-${label}-${width}x${height}.json`), JSON.stringify(out, null, 2));
await page.screenshot({ path: join(here, `breed-${label}-${width}x${height}.png`) });
console.log(JSON.stringify(out, null, 2));
await browser.close();
