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
console.log('SHELF_CARD', JSON.stringify(await page.evaluate(() => { const c=document.querySelector('[data-testid="market-my-listing"]'); return c ? [...c.querySelectorAll('span')].map(s=>s.textContent?.trim()).filter(Boolean) : null; })));
await page.screenshot({ path: '/tmp/p-shelf.png' });
await page.getByTestId('egg-hub-entry-orders').click({ force: true });
await page.waitForTimeout(900);
console.log('ORDER_CARD', JSON.stringify(await page.evaluate(() => { const c=document.querySelector('[data-testid="market-my-order"]'); return c ? [...c.querySelectorAll('span')].map(s=>s.textContent?.trim()).filter(Boolean) : null; })));
await page.screenshot({ path: '/tmp/p-orders.png' });
await browser.close();
