/**
 * 真实浏览器验证标注工具（Playwright）
 * 运行：node tools/annotator/verify.mjs
 * 期望：挂载成功 → R 进标注 → 点元素 → 写备注 → Enter → 有 1 条 → 截图
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.env.ANNOTATE_URL || 'http://localhost:5174/';
const OUT = 'docs/preview/annotator';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

const mounted = await page.evaluate(() => !!window.__ROCO_ANNOTATE__);
console.log('挂载 =', mounted);
if (!mounted) {
  console.log('页面错误 =', errors.slice(0, 3));
  await browser.close();
  process.exit(1);
}

// R 进入标注模式
await page.keyboard.press('r');
await page.waitForTimeout(300);
const pillText = await page.evaluate(() => {
  const host = document.getElementById('roco-annotate-host');
  return host?.shadowRoot?.querySelector('.pill .txt')?.textContent;
});
console.log('胶囊文字 =', pillText);

// 点一个可见元素（底部导航「我的」或页面上任意按钮）
const clicked = await page.evaluate(() => {
  const cand =
    document.querySelector('[data-testid="nav-profile"]') ||
    document.querySelector('nav button') ||
    document.querySelector('button') ||
    document.querySelector('a');
  if (!cand) return null;
  const r = cand.getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), tag: cand.tagName, text: (cand.innerText || '').slice(0, 20) };
});
console.log('待点元素 =', clicked);
if (!clicked) {
  console.log('页面上没有可点元素');
  await browser.close();
  process.exit(1);
}

await page.mouse.click(clicked.x, clicked.y);
await page.waitForTimeout(400);
const editorOpen = await page.evaluate(() => {
  const host = document.getElementById('roco-annotate-host');
  return host?.shadowRoot?.querySelector('.editor')?.style.display === 'block';
});
console.log('备注框打开 =', editorOpen);

if (editorOpen) {
  await page.keyboard.type('这个元素需要调整');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
}

const items = await page.evaluate(() => window.__ROCO_ANNOTATE__.items());
console.log('标注条数 =', items.length);
if (items.length) console.log('第一条 =', JSON.stringify({ selector: items[0].selector, note: items[0].note, route: items[0].route, component: items[0].component, source: items[0].source }));

// 刷新后是否仍在
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const afterReload = await page.evaluate(() => window.__ROCO_ANNOTATE__?.items().length ?? -1);
console.log('刷新后条数 =', afterReload);

await page.screenshot({ path: `${OUT}/annotator-验证.png` });
console.log('截图 =', `${OUT}/annotator-验证.png`);
if (errors.length) console.log('页面错误 =', errors.slice(0, 3));

await browser.close();
const ok = mounted && editorOpen && items.length === 1 && afterReload === 1;
console.log(ok ? '\n结论：通过' : '\n结论：不通过');
process.exit(ok ? 0 : 1);
