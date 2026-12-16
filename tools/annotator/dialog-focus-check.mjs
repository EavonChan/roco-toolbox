/**
 * 弹窗内标注 + 默认不弹输入法 实测（S22，2026-12-07）。
 *
 * 用法（先起带 VITE_ANNOTATOR=1 的 dist 静态服务）：
 *   node tools/annotator/dialog-focus-check.mjs http://127.0.0.1:4173/
 *
 * 验证：
 *   1. 应用内浮层（更新内容弹窗）打开时，点弹窗里的元素能选中，弹窗不被误关；
 *   2. 抽屉进入 top-layer（<dialog id="ma-dialog"> + showModal），并给出 dialog 数量与层级证据；
 *   3. 默认 autoFocus=false：点元素后 document.activeElement 不是 TEXTAREA；
 *   4. 设置里打开「自动聚焦」后才聚焦 TEXTAREA（正向用例）。
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const outDir = resolve('docs/preview/annotator-2026-12-06-s22');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});
// 只把新手引导标成已读，不标更新弹窗 —— 让应用自己弹出「更新内容」浮层
await context.addInitScript((changelogId) => {
  for (const segment of ['start', 'dashboard', 'home', 'collection', 'nearby', 'groups', 'profile']) {
    window.localStorage.setItem(`roco.tourSeen.${segment}`, '7');
  }
  window.localStorage.removeItem('roco.changelogSeen');
}, '');
const page = await context.newPage();
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1600);

const modal = page.locator('[data-testid="changelog-modal"]');
if (!(await modal.count())) throw new Error('应用内更新弹窗没有出现');
const before = await page.evaluate(() => ({
  dialogs: document.querySelectorAll('dialog').length,
  maDialogOpen: !!document.querySelector('#ma-dialog') && document.querySelector('#ma-dialog').open,
  modalVisible: !!document.querySelector('[data-testid="changelog-modal"]'),
}));
console.log(`弹窗打开：应用浮层可见=${before.modalVisible} · 页面 dialog 数=${before.dialogs} · #ma-dialog.open=${before.maDialogOpen}`);

await page.locator('#ma-mode').click();
await page.waitForTimeout(200);
// 点弹窗正文里的条目（不是「知道了」按钮，避免自己关掉弹窗）
const inside = page.locator('[data-testid="changelog-body"] li').first();
await inside.scrollIntoViewIfNeeded();
await inside.click();
await page.waitForTimeout(400);

const after = await page.evaluate(() => {
  const dialog = document.querySelector('#ma-dialog');
  const drawer = document.querySelector('#ma-drawer');
  const modalEl = document.querySelector('[data-testid="changelog-modal"]');
  return {
    drawerOpen: !!drawer && drawer.classList.contains('ma-show'),
    modalStillThere: !!modalEl,
    modalVisible: !!(modalEl && modalEl.getClientRects().length),
    dialogs: document.querySelectorAll('dialog').length,
    maDialogOpen: !!(dialog && dialog.open),
    maDialogModal: !!(dialog && dialog.matches && dialog.matches(':modal')),
    drawerZ: drawer ? getComputedStyle(drawer).zIndex : '',
    active: document.activeElement ? document.activeElement.tagName : '',
    sel: document.querySelector('#ma-selpath') ? document.querySelector('#ma-selpath').textContent : '',
  };
});
console.log(
  `点弹窗内元素后：抽屉=${after.drawerOpen} · 弹窗仍在=${after.modalStillThere}/可见=${after.modalVisible} · dialog 数=${after.dialogs} · #ma-dialog.open=${after.maDialogOpen} · :modal=${after.maDialogModal} · 抽屉 z-index=${after.drawerZ}`,
);
console.log(`选择器：${after.sel}`);
console.log(`activeElement=${after.active}（默认 autoFocus=false，不应是 TEXTAREA）`);
await page.screenshot({ path: resolve(outDir, '390-弹窗标注.png') });

if (!after.drawerOpen) throw new Error('弹窗内点击没有打开批注抽屉');
if (!after.modalStillThere || !after.modalVisible) throw new Error('应用弹窗被误关');
if (!after.maDialogOpen || !after.maDialogModal) throw new Error('标注抽屉没有进入 top-layer');
if (after.active === 'TEXTAREA') throw new Error('默认 autoFocus=false 时不应聚焦输入框');

// 正向用例：设置里打开「自动聚焦」后再点元素，应聚焦 TEXTAREA
await page.locator('#ma-close').click();
await page.waitForTimeout(250);
if (!(await page.locator('#ma-settings').isVisible())) {
  // 抽屉打开时会把悬浮按钮收起，只剩一个「•」，先展开
  await page.locator('#ma-dot').click().catch(() => {});
  await page.waitForTimeout(300);
}
await page.locator('#ma-settings').click();
await page.waitForTimeout(300);
await page.locator('[data-setting="autoFocus"]').click();
const settings = await page.evaluate(() => localStorage.getItem('roco.annot.settings.v1'));
await page.locator('#ma-close').click();
await page.waitForTimeout(250);
await page.locator('[data-testid="changelog-body"] li').first().click();
await page.waitForTimeout(350);
const focused = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
console.log(`打开「自动聚焦」后：settings=${settings} · activeElement=${focused}`);
if (focused !== 'TEXTAREA') throw new Error('打开自动聚焦后应聚焦 TEXTAREA');

await browser.close();
console.log('PASS：弹窗内可标注且不误关，抽屉在 top-layer；默认不弹输入法，开启后才聚焦');
