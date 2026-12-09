import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(300); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(1000);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(500);
console.log('TILES', await page.evaluate(() => [...document.querySelectorAll('[data-testid^="filter-tile-"]')].map(e=>e.textContent?.trim())));
await page.screenshot({ path: '/tmp/ac-market-filters.png', clip: { x: 0, y: 150, width: 425, height: 360 } });
await browser.close();
