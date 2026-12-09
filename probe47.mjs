import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByText('收集', { exact: true }).first().click({ force: true });
await page.waitForTimeout(1200);
await page.getByText('精灵背包', { exact: true }).first().click({ force: true }).catch(()=>{});
await page.waitForTimeout(1200);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
const tiles = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="filter-tile-"]')].map(e=>e.getAttribute('data-testid')));
console.log('TILES', JSON.stringify(tiles));
const egg = page.getByTestId('filter-tile-eggGroup');
if (await egg.count()) { await egg.first().click({ force: true }); await page.waitForTimeout(500); }
await page.screenshot({ path: '/tmp/ag-backpack-open.png', clip: { x: 0, y: 100, width: 425, height: 340 } });
console.log('OPEN', await page.evaluate(() => document.querySelector('[data-testid^="filter-panel-"]')?.getBoundingClientRect().width));
await browser.close();
