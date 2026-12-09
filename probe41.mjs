import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(300); }
await page.getByText('收集', { exact: true }).first().click({ force: true });
await page.waitForTimeout(1200);
const pack = page.getByText('精灵背包', { exact: true }).first();
if (await pack.count()) { await pack.click({ force: true }); await page.waitForTimeout(1000); }
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(300); }
await page.screenshot({ path: '/tmp/ab-backpack.png', clip: { x: 0, y: 100, width: 425, height: 340 } });
await browser.close();
