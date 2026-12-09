import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 4; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(800);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(400);
const g = await page.getByTestId('market-filter-green-nest').boundingBox();
const u = await page.getByTestId('market-uncollected-slot').boundingBox();
console.log('GREEN', JSON.stringify(g));
console.log('UNCOLLECTED', JSON.stringify(u));
console.log('GREEN_ABOVE_UNCOLLECTED', g && u ? g.y < u.y : false);
await page.screenshot({ path: '/tmp/f-green-right.png' });
await browser.close();
