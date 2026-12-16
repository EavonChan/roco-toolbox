/**
 * 标注「页面上下文」四场景实测（S22，2026-12-09）。
 *
 * 用法：
 *   node tools/annotator/nav-context-check.mjs \
 *     --prod http://127.0.0.1:4173/ \
 *     --dev  "http://localhost:5175/?mock=group"
 *
 * 场景：
 *   1. 换蛋 → 蛋仓（dev mock 提供数据）
 *   2. 集市 → 筛选（dev mock）
 *   3. 我的 → 积分卡（生产构建即可）
 *   4. 打开积分弹窗后标弹窗内元素（生产构建）
 *
 * 每个场景都真的点按钮、写批注、打开导出面板，解析 JSON 里的 nav 并截图。
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : '';
};
const prodUrl = value('--prod') || 'http://127.0.0.1:4173/';
const devUrl = value('--dev') || 'http://localhost:5175/?mock=group';
const outDir = resolve('docs/preview/annotator-2026-12-09-nav');
mkdirSync(outDir, { recursive: true });

const latestChangelogId = JSON.parse(readFileSync('src/data/changelog.json', 'utf8')).entries[0].id;
const tourVersion = readFileSync('src/ui/tour.ts', 'utf8').match(/TOUR_VERSION\s*=\s*'([^']+)'/)[1];

const browser = await chromium.launch();
const results = [];

async function newPage(url) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  await context.addInitScript(({ id, version }) => {
    for (const s of ['start', 'dashboard', 'home', 'collection', 'nearby', 'groups', 'profile']) {
      localStorage.setItem(`roco.tourSeen.${s}`, version);
    }
    localStorage.setItem('roco.changelogSeen', id);
  }, { id: latestChangelogId, version: tourVersion });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('  pageerror:', error.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  // dev mock 会把 tourSeen 覆盖成旧版本，这里兜底跳过
  for (let i = 0; i < 3; i++) {
    const skip = page.getByText('跳过', { exact: true }).first();
    if (!(await skip.count())) break;
    await skip.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  return { context, page };
}

async function closeDrawer(page) {
  if (await page.locator('#ma-drawer.ma-show').count()) {
    await page.locator('#ma-close').click();
    await page.waitForTimeout(250);
  }
}

async function openTool(page, id) {
  await closeDrawer(page);
  const expanded = await page.locator('#ma-fabs').evaluate((el) => el.classList.contains('ma-expanded'));
  if (!expanded) {
    await page.locator('#ma-main').click();
    await page.waitForTimeout(250);
  }
  await page.locator(`#${id}`).click();
  await page.waitForTimeout(300);
}

async function setMode(page, on) {
  const current = await page.evaluate(() => window.MobileAnnotator.isMode());
  if (current !== on) await openTool(page, 'ma-mode');
}

async function annotate(page, target, note) {
  await setMode(page, true);
  await target.scrollIntoViewIfNeeded();
  await target.click({ force: true });
  await page.waitForTimeout(350);
  if (!(await page.locator('#ma-drawer.ma-show').count())) throw new Error('批注抽屉没有弹出');
  await page.locator('#ma-note').fill(note);
  await page.locator('#ma-save').click();
  await page.waitForTimeout(350);
}

/** 按元素中心点坐标点击：用来选「有文字的卡片」，避免 locator 点到图标子节点。 */
async function clickSpot(page, selector, minText = 4, note = '') {
  const spot = await page.evaluate(({ selector, minText }) => {
    const nodes = Array.from(document.querySelectorAll(selector)).filter((el) => el.getClientRects().length);
    const el = nodes.find((node) => (node.textContent || '').trim().length >= minText && node.getBoundingClientRect().width > 40);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const rect = el.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, text: (el.textContent || '').trim().slice(0, 30) };
  }, { selector, minText });
  if (!spot) throw new Error(`找不到可点的 ${selector}`);
  await setMode(page, true);
  await page.mouse.click(spot.x, spot.y);
  await page.waitForTimeout(350);
  if (!(await page.locator('#ma-drawer.ma-show').count())) throw new Error(`点 ${selector} 没有弹出批注抽屉`);
  await page.locator('#ma-note').fill(note);
  await page.locator('#ma-save').click();
  await page.waitForTimeout(350);
}

async function exportLast(page, name) {
  await openTool(page, 'ma-list');
  await page.waitForTimeout(300);
  await page.locator('#ma-export-open').click();
  await page.waitForTimeout(350);
  const hint = (await page.locator('#ma-page-hint').textContent())?.trim();
  const raw = await page.locator('#ma-export-text').inputValue();
  const json = JSON.parse(raw.split('----- JSON -----')[1]);
  const last = json.anns[json.anns.length - 1];
  const shot = resolve(outDir, `${name}.png`);
  await page.screenshot({ path: shot });
  await page.locator('#ma-export-close').click();
  await page.waitForTimeout(250);
  const row = {
    name,
    hint,
    page: json.page,
    url: json.url,
    path: json.path,
    scrollY: json.scrollY,
    nav: last.nav,
    text: last.text,
    rect: last.rect,
    sel: last.sel,
    note: last.note,
    shot,
  };
  results.push(row);
  console.log(`\n[${name}]`);
  console.log(`  面板：${hint}`);
  console.log(`  nav=${JSON.stringify(row.nav)} · scrollY=${row.scrollY} · text=${JSON.stringify(row.text)} · rect=${JSON.stringify(row.rect)}`);
  console.log(`  url=${row.url}`);
  console.log(`  page=${row.page}`);
  return row;
}

/* ---------- dev mock：换蛋→蛋仓、集市→筛选 ---------- */
{
  const { context, page } = await newPage(devUrl);
  await page.locator('nav[data-tour="tab-nav"] button[aria-label="换蛋"]').click();
  await page.waitForTimeout(1000);

  // 1) 换蛋 → 蛋仓
  await page.locator('[data-testid="egg-hub-entry-stock"]').click();
  await page.waitForTimeout(900);
  await clickSpot(page, '[data-testid="egg-stock-card"] strong', 2, '蛋仓卡片：名字和角标挤在一起');
  const case1 = await exportLast(page, '1-换蛋-蛋仓');

  // 2) 集市 → 筛选（先关标注模式，否则页面点击会被标注器拦截）
  await setMode(page, false);
  await page.locator('[data-testid="egg-hub-tab-market"]').click();
  await page.waitForTimeout(900);
  const browseTab = page.locator('[data-testid="market-tab-browse"]').first();
  if (await browseTab.count()) {
    await browseTab.click({ force: true });
    await page.waitForTimeout(600);
  }
  await page.locator('[data-testid="market-filters-toggle"]').click();
  await page.waitForTimeout(500);
  await clickSpot(page, '[data-testid="market-filters"]', 2, '筛选面板：价格区间太窄');
  const case2 = await exportLast(page, '2-集市-筛选');

  const expect = (row, tab, view, modal) => {
    if (!row.nav) throw new Error(`${row.name} 没有 nav`);
    if (row.nav.tab !== tab) throw new Error(`${row.name} tab=${row.nav.tab} 期望 ${tab}`);
    if (row.nav.view !== view) throw new Error(`${row.name} view=${row.nav.view} 期望 ${view}`);
    if (row.nav.modal !== modal) throw new Error(`${row.name} modal=${row.nav.modal} 期望 ${modal}`);
  };
  expect(case1, '换蛋', '蛋仓', null);
  expect(case2, '换蛋', '集市', null);
  await context.close();
}

/* ---------- 生产构建：我的→积分卡、积分弹窗 ---------- */
{
  const { context, page } = await newPage(prodUrl);
  await page.locator('nav[data-tour="tab-nav"] button[aria-label="我的"]').click();
  await page.waitForTimeout(900);

  // 3) 我的 → 积分卡（标注模式拦截点击，不会打开弹窗）
  await annotate(page, page.locator('[data-testid="profile-entry-points"]').first(), '积分卡：数字太靠右');
  const case3 = await exportLast(page, '3-我的-积分卡');

  // 4) 打开积分弹窗，标弹窗内元素
  await setMode(page, false);
  await page.locator('[data-testid="profile-entry-points"]').first().click({ force: true });
  await page.waitForTimeout(700);
  if (!(await page.locator('[role="dialog"]').count())) throw new Error('积分弹窗没有打开');
  await annotate(page, page.locator('[role="dialog"] h2').first(), '积分弹窗：标题换行');
  const case4 = await exportLast(page, '4-积分弹窗');

  const expect = (row, tab, view, modal) => {
    if (!row.nav) throw new Error(`${row.name} 没有 nav`);
    if (row.nav.tab !== tab) throw new Error(`${row.name} tab=${row.nav.tab} 期望 ${tab}`);
    if (row.nav.view !== view) throw new Error(`${row.name} view=${row.nav.view} 期望 ${view}`);
    if (row.nav.modal !== modal) throw new Error(`${row.name} modal=${row.nav.modal} 期望 ${modal}`);
  };
  expect(case3, '我的', '', null);
  expect(case4, '我的', '', '我的积分');
  await context.close();
}

await browser.close();
console.log('\n四份导出 nav 汇总：');
for (const row of results) {
  console.log(`  ${row.name}: ${JSON.stringify(row.nav)} · ${row.hint}`);
}
console.log('PASS：四个场景的 nav.tab/view/modal 全部正确');
