import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('egg-hub-entry-shelf').click({ force: true });
await page.waitForTimeout(900);
console.log('SHELF', JSON.stringify(await page.evaluate(() => { const c=document.querySelector('[data-testid="market-my-listing"]'); return { price: c?.querySelector('[data-testid="market-listing-price"]')?.textContent?.trim(), meta: c?.querySelector('[data-testid="market-listing-meta"]')?.textContent?.trim(), obtained: c?.querySelector('[data-testid="market-listing-obtained"]')?.textContent?.trim() }; })));
await page.screenshot({ path: '/tmp/q-shelf.png', clip: { x: 0, y: 220, width: 425, height: 300 } });
await page.getByTestId('egg-hub-entry-orders').click({ force: true });
await page.waitForTimeout(900);
console.log('ORDER', JSON.stringify(await page.evaluate(() => { const c=document.querySelector('[data-testid="market-my-order"]'); return { price: c?.querySelector('[data-testid="market-order-price"]')?.textContent?.trim(), meta: c?.querySelector('[data-testid="market-order-meta"]')?.textContent?.trim(), obtained: c?.querySelector('[data-testid="market-order-obtained"]')?.textContent?.trim() }; })));
await page.screenshot({ path: '/tmp/q-orders.png', clip: { x: 0, y: 220, width: 425, height: 300 } });
await browser.close();
