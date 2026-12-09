import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);
const info = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].map((b) => ({ t: (b.textContent || '').trim().slice(0, 20), tid: b.getAttribute('data-testid') }));
  return btns.filter((b) => /跳过|下一步|教程|跳过引导/.test(b.t) || b.tid);
});
console.log(JSON.stringify(info).slice(0, 800));
await browser.close();
