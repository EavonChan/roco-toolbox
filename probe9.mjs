import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 4; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(1000);
const info = await page.evaluate(() => {
  const row = document.querySelector('[data-testid="market-sort"]');
  const label = row?.querySelector('span');
  const r = label?.getBoundingClientRect();
  return { labelText: label?.textContent, w: r?.width, h: r?.height, rowW: row?.getBoundingClientRect().width, scrollW: row?.scrollWidth };
});
console.log(JSON.stringify(info));
await browser.close();
