import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
const box = await page.getByTestId('market-listing-price').first().boundingBox();
if (box) { await page.mouse.click(box.x + 5, box.y + 40); await page.waitForTimeout(800); }
const has = await page.getByTestId('market-sheet-facts').count();
console.log('SHEET', has);
await page.screenshot({ path: '/tmp/pr-sheet.png' });
await browser.close();
