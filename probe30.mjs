import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-entry-stock').click({ force: true });
await page.waitForTimeout(1200);
const info = await page.evaluate(() => {
  const c = document.querySelector('[data-testid="egg-stock-card"]');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  const ob = c.querySelector('[data-testid="egg-card-obtained"]');
  return { cardH: Math.round(r.height), scrollH: c.scrollHeight, obtained: ob?.textContent?.trim(), obBottom: ob ? Math.round(ob.getBoundingClientRect().bottom - r.top) : null };
});
console.log('STOCK_CARD', JSON.stringify(info));
await page.screenshot({ path: '/tmp/s-stock-card.png', clip: { x: 0, y: 200, width: 425, height: 300 } });
await browser.close();
