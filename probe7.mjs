import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
for (let i = 0; i < 4; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(350); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
await page.getByTestId('egg-batch-list').click({ force: true });
await page.waitForTimeout(800);
const sheet = page.getByTestId('egg-batch-list-sheet');
console.log('SHEET_TEXT', (await sheet.innerText()).replace(/\n+/g, ' | '));
console.log('TITLE', await page.locator('[role=dialog] h2, [role=dialog] header').first().innerText().catch(() => 'n/a'));
await page.screenshot({ path: '/tmp/v-sheet2.png' });
await browser.close();
