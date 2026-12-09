import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('egg-hub-entry-shelf').click({ force: true });
await page.waitForTimeout(1000);
await page.getByTestId('market-my-listing').first().click({ force: true });
await page.waitForTimeout(700);
const facts = await page.evaluate(() => { const f=document.querySelector('[data-testid="market-sheet-facts"]'); return f?.textContent?.trim(); });
const title = await page.evaluate(() => document.querySelector('[role=dialog] h2')?.textContent?.trim());
console.log('SHEET_TITLE', title);
console.log('SHEET_FACTS', facts);
await page.screenshot({ path: '/tmp/d-price-sheet.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.getByTestId('egg-hub-entry-orders').click({ force: true });
await page.waitForTimeout(900);
const orderCard = page.getByTestId('market-my-order').first();
console.log('ORDER_CARDS', await orderCard.count());
if (await orderCard.count()) { await orderCard.click({ force: true }); await page.waitForTimeout(700);
  console.log('ORDER_FACTS', await page.evaluate(() => document.querySelector('[data-testid="market-order-facts"]')?.textContent?.trim()));
  await page.screenshot({ path: '/tmp/d-order-sheet.png' });
}
await browser.close();
