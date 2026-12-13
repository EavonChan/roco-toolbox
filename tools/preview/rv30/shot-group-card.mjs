import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 400 }, deviceScaleFactor: 2 });
await page.goto('http://localhost:5237/docs/preview/s30-market-2026-12-13/group-card.html', { waitUntil: 'networkidle' });
await page.waitForSelector('[data-testid="stock-group-card"]');
await page.waitForTimeout(300);
await page.screenshot({ path: 'docs/preview/s30-market-2026-12-13/390-stock-group-card.png' });
await browser.close();
console.log('ok');
