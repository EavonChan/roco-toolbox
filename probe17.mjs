import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 394, height: 790 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(1000);
await page.getByTestId('egg-hub-entry-orders').click({ force: true });
await page.waitForTimeout(1000);
const of = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="order-filter-"]')].map(e=>e.textContent?.trim()));
console.log('ORDER_FILTERS', JSON.stringify(of));
await page.screenshot({ path: '/tmp/s-orders.png' });
await page.getByTestId('egg-hub-entry-shelf').click({ force: true });
await page.waitForTimeout(1000);
const meta = await page.evaluate(() => [...document.querySelectorAll('[data-testid="market-listing-meta"]')].slice(0,3).map(e=>e.textContent?.trim()));
console.log('LISTING_META', JSON.stringify(meta));
await page.screenshot({ path: '/tmp/s-shelf2.png' });
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1000);
const toggle = page.getByTestId('egg-stock-tools-toggle');
console.log('TOGGLE', await toggle.count());
if (await toggle.count()) { await toggle.click({ force: true }); await page.waitForTimeout(500); }
await page.screenshot({ path: '/tmp/s-stock-fold.png' });
const groups = await page.evaluate(() => [...document.querySelectorAll('[data-testid="egg-stock-group"]')].slice(0,5).map(e=>e.textContent?.trim().slice(0,20)));
console.log('GROUPS', JSON.stringify(groups));
await browser.close();
