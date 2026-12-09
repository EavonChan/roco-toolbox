import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
const n = await page.getByTestId('egg-stock-card').count();
console.log('CARDS', n);
if (n) { await page.getByTestId('egg-stock-card').first().click({ force: true }); await page.waitForTimeout(900); }
console.log('FACTS', await page.getByTestId('egg-detail-facts').count());
await page.screenshot({ path: '/tmp/pr-egg-detail.png' });
await browser.close();
