import { chromium } from 'playwright';
const errs = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
page.on('pageerror', (e) => errs.push('[pageerror] ' + String(e).slice(0, 300)));
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
const txt1 = (await page.evaluate(() => document.body.innerText)).slice(0, 400).replace(/\n+/g, ' | ');
console.log('GROUPS_TAB', txt1);
await page.screenshot({ path: '/tmp/mock-groups.png' });
const egg = page.getByText('换蛋', { exact: true }).first();
if (await egg.count()) { await egg.click(); await page.waitForTimeout(1500); }
console.log('HUB', (await page.evaluate(() => document.body.innerText)).slice(0, 500).replace(/\n+/g, ' | '));
await page.screenshot({ path: '/tmp/mock-hub.png' });
console.log('ERRORS', errs.length, errs.slice(0, 5));
await browser.close();
