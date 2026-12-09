import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(400);
console.log('SELECTS', await page.evaluate(() => [...document.querySelectorAll('[data-testid="market-filter-selects"] button')].map(b=>b.textContent?.trim())));
await page.screenshot({ path: '/tmp/x-filters.png', clip: { x: 0, y: 200, width: 425, height: 300 } });
await page.getByTestId('market-filter-nature').click({ force: true });
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/x-filters-open.png', clip: { x: 0, y: 200, width: 425, height: 360 } });
await browser.close();
