import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 394, height: 790 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
console.log('ORDER_FILTERS', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-testid^="order-filter-"]')].map(e=>e.textContent?.trim()))));
await page.getByTestId('egg-hub-entry-shelf').click({ force: true });
await page.waitForTimeout(1000);
const first = page.getByTestId('market-my-listing').first();
console.log('LISTING_META', await page.evaluate(() => { const c=document.querySelector('[data-testid="market-my-listing"]'); const m=c?.querySelector('[data-testid="market-listing-meta"]'); return m?.textContent?.trim() || 'NONE'; }));
await page.screenshot({ path: '/tmp/s-shelf.png' });
await browser.close();
