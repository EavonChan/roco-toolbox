import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(300);
await page.getByTestId('market-filter-egg-group').click({ force: true });
await page.waitForTimeout(400);
console.log('CARD', await page.evaluate(() => document.querySelector('[data-testid="market-filter-egg-group-card"]')?.textContent?.trim().slice(0,120)));
await page.screenshot({ path: '/tmp/z-card.png', clip: { x: 0, y: 180, width: 425, height: 420 } });
await browser.close();
