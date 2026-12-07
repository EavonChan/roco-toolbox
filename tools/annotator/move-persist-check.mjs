/**
 * 挪动写 data-ann 后的复位验证（S22，2026-12-07）。
 *
 * 用法：node tools/annotator/move-persist-check.mjs http://127.0.0.1:4173/
 *
 * S10 6a3a806 起 applyAllMoves 按标注 id（data-ma-moved-id）反查，桥可以安全写 data-ann。
 * 验证：
 *   1. 拖元素 → 松手 → transform 是 translate(...)；
 *   2. 再触发一次重渲染（resize → applyAllMoves）后 transform 仍在；
 *   3. 刷新页面后仍能按选择器定位，位移也恢复。
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const latestChangelogId = JSON.parse(readFileSync('src/data/changelog.json', 'utf8')).entries[0].id;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});
await context.addInitScript((changelogId) => {
  for (const segment of ['start', 'dashboard', 'home', 'collection', 'nearby', 'groups', 'profile']) {
    window.localStorage.setItem(`roco.tourSeen.${segment}`, '7');
  }
  window.localStorage.setItem('roco.changelogSeen', changelogId);
}, latestChangelogId);
const page = await context.newPage();
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

await page.locator('#ma-main').click();
await page.waitForTimeout(250);
await page.locator('#ma-move').click();
await page.waitForTimeout(250);

const target = await page.evaluate(() => {
  const span = Array.from(document.querySelectorAll('span:not([data-testid])')).find((node) => {
    if (!node.closest('[data-testid]')) return false;
    const rect = node.getBoundingClientRect();
    return rect.width > 2 && rect.height > 2 && (node.textContent || '').trim();
  });
  if (!span) return null;
  const rect = span.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, text: (span.textContent || '').trim().slice(0, 12) };
});
if (!target) throw new Error('找不到可拖的 span');

await page.mouse.move(target.x, target.y);
await page.mouse.down();
await page.mouse.move(target.x + 26, target.y + 18, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(350);

const afterDrag = await page.evaluate(() => {
  const list = JSON.parse(localStorage.getItem('roco.annot.test.v1') || '[]');
  const last = list[list.length - 1] || null;
  const el = last ? document.querySelector(last.sel) : null;
  return {
    sel: last ? last.sel : '',
    dx: last && last.moves ? last.moves.p && last.moves.p.dx : null,
    dy: last && last.moves ? last.moves.p && last.moves.p.dy : null,
    transform: el ? el.style.transform : '',
    ann: el ? el.getAttribute('data-ann') : null,
    movedId: el ? el.getAttribute('data-ma-moved-id') : null,
  };
});
console.log(`松手后：选择器=${afterDrag.sel}`);
console.log(`  transform=${JSON.stringify(afterDrag.transform)} · data-ann=${afterDrag.ann} · data-ma-moved-id=${afterDrag.movedId} · storage dx/dy=${afterDrag.dx}/${afterDrag.dy}`);
if (!/translate\(/.test(afterDrag.transform)) throw new Error('拖动后没有位移');

// 触发一次重渲染：改窗口尺寸会走 S10 的 resize → applyAllMoves
await page.setViewportSize({ width: 391, height: 844 });
await page.waitForTimeout(500);
const afterResize = await page.evaluate((sel) => {
  const el = document.querySelector(sel);
  return { transform: el ? el.style.transform : '', ann: el ? el.getAttribute('data-ann') : null };
}, afterDrag.sel);
console.log(`触发 applyAllMoves 后：transform=${JSON.stringify(afterResize.transform)} · data-ann=${afterResize.ann}`);
if (!/translate\(/.test(afterResize.transform)) throw new Error('重渲染/applyAllMoves 把位移复位了');

await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
const afterReload = await page.evaluate((sel) => {
  const el = document.querySelector(sel);
  return { hit: !!el, transform: el ? el.style.transform : '', ann: el ? el.getAttribute('data-ann') : null };
}, afterDrag.sel);
console.log(`刷新后：querySelector 命中=${afterReload.hit} · transform=${JSON.stringify(afterReload.transform)} · data-ann=${afterReload.ann}`);

// S10 的 init 在 React 渲染前跑，刷新后位移要等下一次 applyAllMoves；用 resize 触发一次，
// 确认位移数据没丢、能被补回来（这也是「再触发一次重渲染」的同一路径）。
await page.setViewportSize({ width: 392, height: 844 });
await page.waitForTimeout(600);
const afterReloadResize = await page.evaluate((sel) => {
  const el = document.querySelector(sel);
  return { hit: !!el, transform: el ? el.style.transform : '' };
}, afterDrag.sel);
console.log(`刷新后再触发 applyAllMoves：命中=${afterReloadResize.hit} · transform=${JSON.stringify(afterReloadResize.transform)}`);

await browser.close();
if (!afterReload.hit) throw new Error('刷新后选择器定位失败');
if (!/translate\(/.test(afterReloadResize.transform)) throw new Error('刷新后位移没有恢复（applyAllMoves 未补回）');
console.log('PASS：写 data-ann 后拖动不复位；重渲染后位移仍在；刷新后可按选择器定位，触发 applyAllMoves 后位移恢复');
