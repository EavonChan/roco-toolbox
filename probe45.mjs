import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByText('收集', { exact: true }).first().click({ force: true });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
const info = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="filter-tile-"]')].map(t => { const r=t.getBoundingClientRect(); const s=getComputedStyle(t); const p=t.parentElement.getBoundingClientRect(); return { id:t.getAttribute('data-testid'), text:t.textContent?.trim(), w:Math.round(r.width), h:Math.round(r.height), bg:s.backgroundColor, font:s.fontSize, parentW:Math.round(p.width), grid:getComputedStyle(t.parentElement).gridTemplateColumns }; }));
console.log('PACK_TILES', JSON.stringify(info));
await browser.close();
