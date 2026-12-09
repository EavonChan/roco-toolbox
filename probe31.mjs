import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const info = await page.evaluate(async () => {
  const r = await fetch('/api/egg-matching?groupId=mock-group');
  const j = await r.json();
  const eggs = j.eggs || j.state?.eggs || j.data?.eggs;
  return { keys: Object.keys(j).slice(0,8), n: eggs?.length, first: eggs?.[0] ? { id: eggs[0].id, obtainedAt: eggs[0].obtainedAt, lastConfirmedAt: eggs[0].lastConfirmedAt, heightCm: eggs[0].heightCm } : null };
});
console.log(JSON.stringify(info));
await browser.close();
