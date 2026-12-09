import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(800);
await page.getByTestId('market-tab-mine').click({ force: true });
await page.waitForTimeout(800);
const n = await page.getByTestId('market-my-listing').count();
console.log('CARDS', n);
if (n) { await page.getByTestId('market-my-listing').first().click({ force: true }); await page.waitForTimeout(900); }
console.log('SHEET', await page.getByTestId('market-sheet-facts').count());
await page.screenshot({ path: '/tmp/pr-sheet.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.getByTestId('market-tab-orders').click({ force: true });
await page.waitForTimeout(800);
console.log('ORDERS', await page.getByTestId('market-my-order').count());
await page.screenshot({ path: '/tmp/pr-orders2.png' });
await browser.close();
