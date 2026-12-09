import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
// 背包页：收集 → 母本
await page.getByText('收集', { exact: true }).first().click({ force: true });
await page.waitForTimeout(1200);
const mom = page.getByText('母本', { exact: true }).first();
if (await mom.count()) { await mom.click({ force: true }); await page.waitForTimeout(800); }
const gg = page.getByTestId('mother-egg-group-filter');
console.log('MOTHER_SELECT', await gg.count());
if (await gg.count()) { await gg.click({ force: true }); await page.waitForTimeout(400); }
await page.screenshot({ path: '/tmp/y-mother-menu.png' });
await page.keyboard.press('Escape').catch(()=>{});
await page.waitForTimeout(300);
// 集市
await page.getByText('换蛋', { exact: true }).first().click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(800);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(300);
await page.getByTestId('market-filter-egg-group').click({ force: true });
await page.waitForTimeout(400);
await page.screenshot({ path: '/tmp/y-market-menu.png' });
await browser.close();
