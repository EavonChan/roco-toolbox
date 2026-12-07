/**
 * S10 单按钮悬浮 + 抽屉收起 实测（S22，2026-12-07）。
 *
 * 用法：node tools/annotator/fab-drawer-check.mjs http://127.0.0.1:4173/
 *
 * 验证：
 *   1. 常态只有一个主按钮；点开向上展开「标注 / 列表 N / 挪动 / 设置」，再点收起；
 *   2. 主按钮可拖动，位置写入 roco.ann.float.v1；
 *   3. 打开列表 → 点「收起」后：抽屉关闭、标注模式仍开、悬浮按钮回到原位。
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const outDir = resolve('docs/preview/annotator-2026-12-06-s22');
mkdirSync(outDir, { recursive: true });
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

const state = () =>
  page.evaluate(() => {
    const fabs = document.querySelector('#ma-fabs');
    const list = document.querySelector('#ma-fab-list');
    const main = document.querySelector('#ma-main');
    const rect = fabs.getBoundingClientRect();
    const listRect = list ? list.getBoundingClientRect() : null;
    const listStyle = list ? getComputedStyle(list) : null;
    return {
      expanded: !!(fabs && fabs.classList.contains('ma-expanded')),
      // 收起时 max-height:0 + opacity:0，用尺寸/透明度判断，别只看有没有 rect
      listVisible: !!(listRect && listRect.height > 8 && Number(listStyle.opacity) > 0.5),
      listHeight: listRect ? Math.round(listRect.height) : 0,
      mainVisible: !!(main && main.getClientRects().length),
      fabCount: document.querySelectorAll('#ma-fab-list .ma-fab').length,
      labels: Array.from(document.querySelectorAll('#ma-fab-list .ma-fab')).map((b) => b.textContent.trim()),
      pos: { left: Math.round(rect.left), top: Math.round(rect.top) },
      mode: window.MobileAnnotator.isMode(),
      drawer: !!document.querySelector('#ma-drawer.ma-show'),
    };
  });

const initial = await state();
console.log(`初始：展开=${initial.expanded} · 工具列表可见=${initial.listVisible} · 主按钮可见=${initial.mainVisible} · 位置=${initial.pos.left},${initial.pos.top} · 标注模式=${initial.mode}`);
if (initial.expanded || initial.listVisible) throw new Error('常态不应展开');

await page.locator('#ma-main').click();
await page.waitForTimeout(300);
const expanded = await state();
console.log(`点开：展开=${expanded.expanded} · 按钮=${expanded.labels.join(' / ')} · 工具列表可见=${expanded.listVisible}`);
await page.screenshot({ path: resolve(outDir, '390-单按钮展开.png') });
if (!expanded.expanded || !expanded.listVisible) throw new Error('点主按钮没有展开');
if (expanded.labels.length !== 4) throw new Error(`展开后应有 4 个按钮，实际 ${expanded.labels.length}`);

await page.locator('#ma-main').click();
await page.waitForTimeout(300);
const collapsed = await state();
console.log(`再点：展开=${collapsed.expanded} · 工具列表可见=${collapsed.listVisible}`);
await page.screenshot({ path: resolve(outDir, '390-单按钮收起.png') });
if (collapsed.expanded || collapsed.listVisible) throw new Error('再点没有收起');

// 拖动主按钮
const box = await page.locator('#ma-main').boundingBox();
if (!box) throw new Error('主按钮不可见');
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
// S10 需要按住约 260ms 才进入拖动状态
await page.waitForTimeout(380);
await page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2 - 120, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(400);
const dragged = await state();
const float = await page.evaluate(() => localStorage.getItem('roco.ann.float.v1'));
console.log(`拖动后：位置=${dragged.pos.left},${dragged.pos.top} · float=${float}`);
if (dragged.pos.left === initial.pos.left && dragged.pos.top === initial.pos.top) {
  throw new Error('主按钮没有移动');
}
await page.screenshot({ path: resolve(outDir, '390-悬浮按钮拖动.png') });

// 展开 → 开标注（选完工具会自动收起）→ 再展开 → 开列表 → 收起
await page.locator('#ma-main').click();
await page.waitForTimeout(250);
await page.locator('#ma-mode').click();
await page.waitForTimeout(250);
await page.locator('#ma-main').click();
await page.waitForTimeout(250);
await page.locator('#ma-list').click();
await page.waitForTimeout(350);
const beforeClose = await state();
console.log(`列表打开：抽屉=${beforeClose.drawer} · 标注模式=${beforeClose.mode}`);
await page.locator('#ma-close').click();
await page.waitForTimeout(400);
const afterClose = await state();
console.log(
  `点收起后：抽屉=${afterClose.drawer} · 标注模式=${afterClose.mode} → ${afterClose.mode ? '结束标注' : '标注'} · 主按钮可见=${afterClose.mainVisible} · 位置=${afterClose.pos.left},${afterClose.pos.top}`,
);
await page.screenshot({ path: resolve(outDir, '390-抽屉收起后.png') });
if (afterClose.drawer) throw new Error('抽屉没有关闭');
if (!afterClose.mode) throw new Error('收起抽屉把标注模式也关了');
if (!afterClose.mainVisible) throw new Error('收起后悬浮按钮不见了');
if (afterClose.pos.left !== dragged.pos.left || afterClose.pos.top !== dragged.pos.top) {
  throw new Error(`收起后悬浮按钮位置变了：${afterClose.pos.left},${afterClose.pos.top} vs ${dragged.pos.left},${dragged.pos.top}`);
}

await browser.close();
console.log('PASS：单按钮展开/收起/拖动正常；列表收起不连带关标注、悬浮按钮原位');
