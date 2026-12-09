import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
const nav = page.getByText('收集', { exact: true }).first();
if (await nav.count()) { await nav.click({ force: true }); await page.waitForTimeout(1500); }
await page.screenshot({ path: '/tmp/w-collect.png' });
console.log('COLLECT_TEXT', (await page.evaluate(() => document.body.innerText)).slice(0, 300).replace(/\n+/g, ' | '));
await browser.close();
