import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
await page.getByTestId('egg-stock-card').first().click({ force: true });
await page.waitForTimeout(700);
console.log('FACTS', await page.evaluate(() => document.querySelector('[data-testid="egg-detail-facts"]')?.textContent?.trim()));
console.log('OBTAINED', await page.evaluate(() => document.querySelector('[data-testid="egg-detail-obtained"]')?.textContent?.trim()));
await page.screenshot({ path: '/tmp/u-stock-detail.png' });
await browser.close();
