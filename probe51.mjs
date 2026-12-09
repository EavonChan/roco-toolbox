import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(300);
await page.getByTestId('filter-tile-nature').click({ force: true });
await page.waitForTimeout(400);
const allW = await page.evaluate(() => Math.round(document.querySelector('[data-testid="filter-panel-nature"]').getBoundingClientRect().width));
await page.getByTestId('filter-nature-target-toggle').click({ force: true });
await page.waitForTimeout(400);
const targetW = await page.evaluate(() => Math.round(document.querySelector('[data-testid="filter-panel-nature"]').getBoundingClientRect().width));
console.log('WIDTH all=' + allW + ' target=' + targetW);
await page.screenshot({ path: '/tmp/al-nature-target.png', clip: { x: 0, y: 170, width: 425, height: 260 } });
await browser.close();
