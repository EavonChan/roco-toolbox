import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 4; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(800);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(300);
const dims = await page.evaluate(() => [...document.querySelectorAll('[data-testid="market-filters"] button')].slice(0,12).map(e => (e.textContent||'').trim().slice(0,14)));
console.log('DIMS', JSON.stringify(dims));
const nat = page.getByText('性格', { exact: false }).first();
await nat.click({ force: true }).catch(() => {});
await page.waitForTimeout(400);
const g = page.getByTestId('market-filter-green-nest');
console.log('GREEN_AFTER_CLICK', await g.count(), await g.count() ? (await g.first().innerText()).trim() : '');
await page.screenshot({ path: '/tmp/f-nature-open.png' });
await browser.close();
