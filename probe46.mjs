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
await page.getByTestId('filter-tile-eggGroup').click({ force: true });
await page.waitForTimeout(400);
const info = await page.evaluate(() => { const p = document.querySelector('[data-testid^="filter-panel-"]'); if (!p) return null; const r = p.getBoundingClientRect(); const cs = getComputedStyle(p); return { id: p.getAttribute('data-testid'), w: Math.round(r.width), h: Math.round(r.height), pos: cs.position, bg: cs.backgroundColor, shadow: cs.boxShadow !== 'none' }; });
console.log('PANEL', JSON.stringify(info));
await page.screenshot({ path: '/tmp/ae-market-open.png', clip: { x: 0, y: 170, width: 425, height: 380 } });
await page.getByTestId('filter-tile-nature').click({ force: true });
await page.waitForTimeout(400);
await page.screenshot({ path: '/tmp/af-market-nature.png', clip: { x: 0, y: 170, width: 425, height: 380 } });
await browser.close();
