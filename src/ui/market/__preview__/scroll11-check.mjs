/**
 * AC-V4-09 最小浏览器实测：11 卡在售列表滚到 80px，开蛋详情弹窗后分别用
 * X / 遮罩 / Esc 关闭，量 scrollY 与同一 onsale-list 节点、11 卡是否保持。
 *
 * 用法（先起本地 Vite：npx vite --port 5173 --strictPort）：
 *   node src/ui/market/__preview__/scroll11-check.mjs
 *
 * 只起一个 Chromium、一个 390×844 页面；不进生产构建。
 */
import { chromium } from 'playwright';

const URL = process.env.SHELF_V4_URL
  ?? 'http://localhost:5173/src/ui/market/__preview__/shelfV4Preview.html#s11';
const VIEWPORT = { width: 390, height: 844 };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT });
const page = await context.newPage();
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => document.getElementById('roco-annotate-host')?.remove());
await page.waitForTimeout(300);

const before = await page.evaluate(() => ({
  cards: document.querySelectorAll('[data-testid^="onsale-card-"]').length,
  scrollH: document.documentElement.scrollHeight,
  clientH: innerHeight,
}));
console.log('SCROLL 390x844 before', JSON.stringify(before));

let allPass = true;
for (const method of ['X', 'backdrop', 'Esc']) {
  // 每次都重新给 onsale-list 打标记并滚到 80px（同一节点要跨开/关保持）。
  const start = await page.evaluate(() => {
    const list = document.querySelector('[data-testid="onsale-list"]');
    list.dataset.keep = 'yes';
    window.__shelfList = list;
    window.scrollTo(0, 80);
    return { scrollY: window.scrollY, sameList: true };
  });
  await page.waitForTimeout(120);
  // 用 DOM click 开卡，避免 Playwright 自动滚动改变 scrollY。
  await page.evaluate(() => document.querySelector('[data-testid="onsale-card-s5"]')?.click());
  await page.waitForTimeout(200);
  const open = await page.evaluate(() => ({
    scrollY: window.scrollY,
    dialog: Boolean(document.querySelector('[data-testid="egg-detail"]')),
    sameList: document.querySelector('[data-testid="onsale-list"]') === window.__shelfList,
    keep: document.querySelector('[data-testid="onsale-list"]')?.dataset.keep,
    cards: document.querySelectorAll('[data-testid^="onsale-card-"]').length,
    active: document.activeElement?.getAttribute('data-testid'),
  }));
  if (method === 'X') {
    await page.evaluate(() => document.querySelector('[data-testid="detail-close"]')?.click());
  } else if (method === 'backdrop') {
    await page.evaluate(() => document.querySelector('[data-testid="detail-backdrop"]')?.click());
  } else {
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(180);
  const closed = await page.evaluate(() => ({
    scrollY: window.scrollY,
    dialog: Boolean(document.querySelector('[data-testid="egg-detail"]')),
    sameList: document.querySelector('[data-testid="onsale-list"]') === window.__shelfList,
    keep: document.querySelector('[data-testid="onsale-list"]')?.dataset.keep,
    cards: document.querySelectorAll('[data-testid^="onsale-card-"]').length,
  }));
  const pass =
    start.scrollY === 80 && open.scrollY === 80 && open.dialog === true &&
    open.sameList === true && open.keep === 'yes' && open.cards === 11 &&
    closed.scrollY === 80 && closed.dialog === false &&
    closed.sameList === true && closed.keep === 'yes' && closed.cards === 11;
  if (!pass) allPass = false;
  console.log(
    `SCROLL 390x844 close=${method} start=${JSON.stringify(start)} open=${JSON.stringify(open)} closed=${JSON.stringify(closed)} result=${pass ? 'PASS' : 'FAIL'}`,
  );
}

console.log(
  `RESULT 390x844 scrollY=80->80->80 X/backdrop/Esc all sameList=true cards=11 ${allPass ? 'PASS' : 'FAIL'}`,
);
await browser.close();
process.exit(allPass ? 0 : 1);
