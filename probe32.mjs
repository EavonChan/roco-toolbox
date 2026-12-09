import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
const cards = await page.evaluate(() => [...document.querySelectorAll('[data-testid="egg-stock-card"]')].slice(0,4).map(c => ({
  id: c.getAttribute('data-egg-id'),
  text: c.textContent?.trim(),
  obtained: c.querySelector('[data-testid="egg-card-obtained"]')?.textContent?.trim(),
})));
console.log(JSON.stringify(cards, null, 1));
await browser.close();
