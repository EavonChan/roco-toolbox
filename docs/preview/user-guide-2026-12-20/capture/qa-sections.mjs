import { chromium } from 'playwright';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:8787/index.html', { waitUntil: 'networkidle' });
for (const id of ['why', 'exchange', 'capture', 'bot']) {
  await page.evaluate((sel) => { document.documentElement.style.scrollBehavior = 'auto'; const el = document.querySelector(sel); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + 4); }, '#' + id);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(tmpdir(), 'guide-qa-' + id + '.png') });
}
await browser.close();
console.log('qa done');
