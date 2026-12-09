import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);
for (let i = 0; i < 4; i++) {
  const btn = page.getByTestId('tour-skip');
  if (!(await btn.count())) break;
  await btn.first().click({ force: true }).catch(() => {});
  await page.waitForTimeout(400);
}
await page.waitForTimeout(500);
await page.screenshot({ path: '/tmp/v-plan2.png' });
const stock = page.getByTestId('egg-hub-entry-stock');
if (await stock.count()) { await stock.first().click({ force: true }); await page.waitForTimeout(1500); }
await page.screenshot({ path: '/tmp/v-stock2.png' });
console.log('TXT', (await page.evaluate(() => document.body.innerText)).slice(0, 300).replace(/\n+/g, ' | '));
await browser.close();
