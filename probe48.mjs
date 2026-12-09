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
const info = await page.evaluate(() => ({
  controls: [...document.querySelectorAll('[data-testid="nature-group-controls"] button')].map(b=>b.textContent?.trim()),
  target: document.querySelectorAll('[data-testid="filter-nature-group-target"] button[data-testid^="filter-opt-nature-"]').length,
}));
console.log('NATURE', JSON.stringify(info));
await page.screenshot({ path: '/tmp/ah-nature.png', clip: { x: 0, y: 170, width: 425, height: 400 } });
await page.getByTestId('nature-show-all-toggle').click({ force: true });
await page.waitForTimeout(400);
console.log('GROUPS', await page.evaluate(() => [...document.querySelectorAll('[data-testid^="filter-nature-group-"]')].map(e=>e.getAttribute('data-testid'))));
await page.screenshot({ path: '/tmp/ai-nature-all.png', clip: { x: 0, y: 170, width: 425, height: 400 } });
await browser.close();
