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
const nat = await page.evaluate(() => ({
  groups: [...document.querySelectorAll('[data-testid^="filter-nature-group-"]')].map(e=>e.getAttribute('data-testid')),
  anyCount: /\d+ \)/.test(document.querySelector('[data-testid="market-nature-groups"]')?.textContent || ''),
}));
console.log('NATURE', JSON.stringify(nat));
const eggLabels = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="filter-opt-eggGroup-"]')].map(e=>e.textContent?.trim()));
console.log('EGG_GROUPS', JSON.stringify(eggLabels));
// 体型互斥
await page.getByTestId('market-body-大块头').click({ force: true });
await page.waitForTimeout(200);
await page.getByTestId('market-body-小不点').click({ force: true });
await page.waitForTimeout(300);
const pressed = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="market-body-"]')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.getAttribute('data-testid')));
console.log('BODY_PRESSED', JSON.stringify(pressed));
await page.screenshot({ path: '/tmp/aj-filters.png', clip: { x: 0, y: 170, width: 425, height: 400 } });
await browser.close();
