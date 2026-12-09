import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
const skip = page.getByText('跳过', { exact: true });
if (await skip.count()) { await skip.first().click(); await page.waitForTimeout(500); }
await page.screenshot({ path: '/tmp/v-plan.png' });
const stock = page.getByTestId('egg-hub-entry-stock');
if (await stock.count()) { await stock.first().click(); await page.waitForTimeout(1500); }
await page.screenshot({ path: '/tmp/v-stock.png' });
console.log('STOCK_TEXT', (await page.evaluate(() => document.body.innerText)).slice(0, 400).replace(/\n+/g, ' | '));
await browser.close();
console.log('ERRORS', errs.length, errs.slice(0, 3));
