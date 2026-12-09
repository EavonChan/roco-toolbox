import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 887, height: 361 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByText('收集', { exact: true }).first().click({ force: true }).catch(()=>{});
await page.waitForTimeout(1200);
await page.getByText('精灵背包', { exact: true }).first().click({ force: true }).catch(()=>{});
await page.waitForTimeout(1000);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
const tile = page.getByTestId('filter-tile-eggGroup');
if (await tile.count()) { await tile.first().click({ force: true }); await page.waitForTimeout(500); }
const box = await page.evaluate(() => { const p = document.querySelector('[data-testid="filter-panel-eggGroup"]'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) }; });
console.log('EGG_PANEL_LANDSCAPE', JSON.stringify(box));
await page.screenshot({ path: '/tmp/ao-landscape.png' });
await browser.close();
