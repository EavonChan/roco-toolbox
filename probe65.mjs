import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(800);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(250);
console.log('filtersOpen', await page.getByTestId('market-filters').count());
const card = page.getByTestId('stock-group-card').first();
await card.click({ force: true });
await page.waitForTimeout(500);
console.log('filtersAfterCard', await page.getByTestId('market-filters').count(), 'expanded', await page.getByTestId('market-grid').evaluate(el => el.innerText.length > 0));
await page.screenshot({ path: '/tmp/pr-outside.png' });
await browser.close();
