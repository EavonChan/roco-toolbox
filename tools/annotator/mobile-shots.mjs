/**
 * 测试站手机截图（S22，2026-12-06）。
 *
 * 用法：
 *   1. 先起静态服务：`python -m http.server 4173 --bind 127.0.0.1 --directory dist`
 *   2. `node tools/annotator/mobile-shots.mjs [URL] [--out 目录]`
 *
 * 注入内容 = host-bridge.js + S10 的 mobile-annotator.js（构建时组装）。
 * 产出 390×844：入口 / 标注 / 列表 / 挪动 / 导出，以及点「横屏」后的提示 + 844×390 横屏。
 * 脚本会真的点按钮、真拖动；任一步失败直接非 0 退出，不产出「假截图」。
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const url = args.find((arg) => /^https?:/.test(arg)) || 'http://127.0.0.1:4173/';
const outIndex = args.indexOf('--out');
const outDir = resolve(outIndex >= 0 ? args[outIndex + 1] : 'docs/preview/annotator-2026-12-06-s22');
mkdirSync(outDir, { recursive: true });

const shots = [];
async function shot(page, name) {
  const file = resolve(outDir, name);
  await page.screenshot({ path: file });
  shots.push(relative(process.cwd(), file).split('\\').join('/'));
  console.log(`  ✓ ${name}`);
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'zh-CN',
});
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
// 预先把新手引导 / 更新弹窗标成已读，否则首启浮层会挡住页面、点不到真实元素
const latestChangelogId = JSON.parse(readFileSync('src/data/changelog.json', 'utf8')).entries[0].id;
await context.addInitScript((changelogId) => {
  for (const segment of ['start', 'dashboard', 'home', 'collection', 'nearby', 'groups', 'profile']) {
    window.localStorage.setItem(`roco.tourSeen.${segment}`, '7');
  }
  window.localStorage.setItem('roco.changelogSeen', changelogId);
}, latestChangelogId);

const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

console.log(`打开 ${url}`);
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

if (!(await page.locator('#ma-root').count())) {
  throw new Error('标注工具没有注入：构建时是否忘了 VITE_ANNOTATOR=1？');
}
const fabLabels = await page.locator('#ma-fabs .ma-fab').allTextContents();
console.log('右下角按钮:', fabLabels.map((text) => text.trim()).join(' / '));

// 胶水应把真页面的 data-testid 补成 data-ann
const annCount = await page.locator('[data-ann]').count();
console.log('data-ann 块:', annCount);
if (!annCount) throw new Error('data-testid 没有被补成 data-ann');

await page.waitForTimeout(800);
await shot(page, '390-入口.png');

// ---- 标注：点「标注」→ 点页面元素 → 底部抽屉写批注
const target = page.locator('[data-testid="profile-egg-card"]').first();
await target.scrollIntoViewIfNeeded();
await page.locator('#ma-mode').click();
await target.click({ force: true });
await page.waitForTimeout(300);
if (!(await page.locator('#ma-drawer.ma-show').count())) throw new Error('批注抽屉没有弹出');
await page.locator('#ma-note').fill('标题太大，改成「我的蛋仓」');
await page.waitForTimeout(200);
await shot(page, '390-标注.png');

// ---- 保存 → 列表抽屉
await page.locator('#ma-save').click();
await page.waitForTimeout(300);
await page.locator('#ma-list').click();
await page.waitForTimeout(300);
const items = await page.locator('.ma-item').count();
if (!items) throw new Error('列表里没有标注行');
await shot(page, '390-列表.png');

// ---- 挪动：收起列表 → 点「挪动」→ 真拖一个块
await page.locator('#ma-close').click();
await page.waitForTimeout(250);
await page.locator('#ma-move').click();
await target.scrollIntoViewIfNeeded();
const box = await target.boundingBox();
if (!box) throw new Error('拖动目标不可见');
const startX = box.x + box.width / 2;
const startY = box.y + box.height / 2;
const dragId = await page.evaluate(
  ([x, y]) => {
    const el = document.elementFromPoint(x, y);
    const block = el && el.closest('[data-ann]');
    return block ? block.getAttribute('data-ann') : null;
  },
  [startX, startY],
);
console.log('拖动目标:', dragId);
await page.mouse.move(startX, startY);
await page.mouse.down();
await page.mouse.move(startX + 26, startY + 18, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(250);
const moved = await page.evaluate((id) => {
  const el = document.querySelector(`[data-ann="${id}"]`);
  return el ? el.style.transform : '';
}, dragId);
console.log('拖动后 transform:', moved);
if (!/translate\(/.test(moved)) throw new Error('挪动没有生效');
await shot(page, '390-挪动.png');

// ---- 导出：列表 → 导出标注 → 复制（显示「已复制 ✓」）
await page.locator('#ma-list').click();
await page.waitForTimeout(250);
await page.locator('#ma-export-open').click();
await page.waitForTimeout(250);
const exportText = await page.locator('#ma-export-text').inputValue();
if (!exportText.includes('----- JSON -----')) throw new Error('导出内容里没有 JSON');
await shot(page, '390-导出.png');
await page.locator('#ma-copy').click();
await page.waitForTimeout(300);
const copyLabel = (await page.locator('#ma-copy').textContent())?.trim();
console.log('复制按钮状态:', copyLabel);
await shot(page, '390-导出-已复制.png');
const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
if (copied) console.log('剪贴板长度:', copied.length, '含 JSON:', copied.includes('----- JSON -----'));

// ---- 横屏：抽屉标题栏的「横屏」→ 提示 / 锁定 → 844×390 看横屏布局
await page.locator('#ma-orient').click();
await page.waitForTimeout(700);
await shot(page, '390-横屏-提示.png');
// 点「横屏」可能真的进了全屏，先退出来才允许改窗口尺寸
await page.evaluate(async () => {
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock();
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch (error) {
    /* 浏览器不支持就算了，横屏截图只验证布局 */
  }
});
await page.waitForTimeout(300);
await page.locator('#ma-close').click().catch(() => {});
await page.setViewportSize({ width: 844, height: 390 });
await page.waitForTimeout(900);
await page.locator('#ma-list').click();
await page.waitForTimeout(300);
await shot(page, '844-横屏.png');

if (errors.length) {
  console.log(`\n页面错误 ${errors.length} 条：`);
  for (const error of errors) console.log(`  ! ${error}`);
}
await browser.close();

console.log(`\n完成 ${shots.length} 张：`);
for (const file of shots) console.log(`  ${file}`);
if (errors.length) process.exitCode = 1;
