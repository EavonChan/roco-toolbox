import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
for (let i = 0; i < 5; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(300); }
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/w-browse.png' });
const order = await page.evaluate(() => {
  const box = document.querySelector('[data-testid="market-browse-filters"]');
  return [...(box?.children || [])].map((c) => c.getAttribute('data-testid'));
});
console.log('BROWSE_ORDER', JSON.stringify(order));
await page.getByTestId('egg-hub-entry-shelf').click({ force: true });
await page.waitForTimeout(900);
await page.screenshot({ path: '/tmp/w-shelf.png' });
const shelf = await page.evaluate(() => { const p = document.querySelector('[data-testid="market-page"]'); return [...(p?.querySelectorAll('[data-testid="shelf-filter"],[data-testid="shelf-search"]') || [])].map(e => e.getAttribute('data-testid')); });
console.log('SHELF_ORDER', JSON.stringify(shelf));
await page.getByTestId('egg-hub-entry-orders').click({ force: true });
await page.waitForTimeout(900);
await page.screenshot({ path: '/tmp/w-orders.png' });
const ord = await page.evaluate(() => [...document.querySelectorAll('[data-testid="order-filter"],[data-testid="orders-search"]')].map(e => e.getAttribute('data-testid')));
console.log('ORDERS_ORDER', JSON.stringify(ord));
await browser.close();
