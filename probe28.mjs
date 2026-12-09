import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(1200);
console.log('MARKET_GROUP_TEXT', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-testid="stock-group-card"]')].slice(0,3).map(e=>e.textContent?.trim()))));
await page.screenshot({ path: '/tmp/r-market-groups.png', clip: { x: 0, y: 220, width: 425, height: 260 } });
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1000);
await page.getByTestId('egg-stock-tools-toggle').click({ force: true }).catch(()=>{});
await page.waitForTimeout(600);
console.log('STOCK_GROUP_TEXT', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-testid="stock-group-card"]')].slice(0,3).map(e=>e.textContent?.trim()))));
await browser.close();
