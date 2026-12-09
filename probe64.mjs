import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(800);
// 1) 筛选打开 -> 点排序按钮：筛选关、排序开（动作生效）
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(250);
await page.getByTestId('market-sort-toggle').click({ force: true });
await page.waitForTimeout(250);
console.log('filters', await page.getByTestId('market-filters').count(), 'sort', await page.getByTestId('market-sort-popover').count());
// 2) 排序打开 -> 点正序：排序关且方向变了
await page.getByTestId('market-sort-desc').click({ force: true });
await page.waitForTimeout(250);
console.log('sortAfter', await page.getByTestId('market-sort-popover').count(), 'descPressed', await page.getByTestId('market-sort-desc').getAttribute('aria-pressed'));
// 3) 筛选打开 -> 点蛋卡：筛选关且浮窗打开
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(250);
const card = page.getByTestId('market-group-card').first();
console.log('cards', await page.getByTestId('market-group-card').count());
if (await card.count()) { await card.click({ force: true }); await page.waitForTimeout(500); }
console.log('filtersAfterCard', await page.getByTestId('market-filters').count());
await browser.close();
