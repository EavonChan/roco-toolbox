import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
await page.getByTestId('egg-hub-entry-orders').click({ force: true });
await page.waitForTimeout(900);
const info = await page.evaluate(() => {
  const c = document.querySelector('[data-testid="market-my-order"]');
  const r = c.getBoundingClientRect();
  return { cardH: Math.round(r.height), scrollH: c.scrollHeight, kids: [...c.children].map(k => ({ top: Math.round(k.getBoundingClientRect().top - r.top), h: Math.round(k.getBoundingClientRect().height), t: (k.textContent||'').trim().slice(0,12) })) };
});
console.log(JSON.stringify(info));
await browser.close();
