import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(300); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
const btn = page.getByTestId('egg-stock-character');
console.log('BTN', (await btn.innerText()).trim().replace(/\n+/g,' '));
await btn.click({ force: true });
await page.waitForTimeout(400);
const opts = await page.evaluate(() => [...document.querySelectorAll('[data-testid*="egg-stock-character-option"]')].map(e => ({ id:e.getAttribute('data-testid'), t:e.textContent?.trim(), pressed:e.getAttribute('aria-pressed') })));
console.log('OPTIONS', JSON.stringify(opts));
await page.screenshot({ path: '/tmp/multi-open.png' });
const all = page.getByTestId('egg-stock-character-select-all');
if (await all.count()) { await all.click({ force: true }); await page.waitForTimeout(200); }
await page.screenshot({ path: '/tmp/multi-half.png' });
const body = await page.evaluate(() => document.body.innerText);
console.log('HAS_ALL', /全部|已选/.test(body), 'STOCK53', body.includes('53'));
await browser.close();
