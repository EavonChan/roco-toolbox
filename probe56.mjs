import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
const card = page.getByTestId('market-my-listing').first();
console.log('CARDS', await page.getByTestId('market-my-listing').count());
if (await card.count()) { await card.click({ force: true }); await page.waitForTimeout(800); }
console.log('SHEET', await page.getByTestId('market-sheet-facts').count(), await page.getByTestId('market-sheet-obtained').count());
await page.screenshot({ path: '/tmp/pr-sheet.png' });
await browser.close();
