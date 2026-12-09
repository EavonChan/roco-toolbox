import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
const grab = async (label) => {
  const tiles = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="filter-tile-"]')].map(t => {
    const r = t.getBoundingClientRect(); const s = getComputedStyle(t);
    return { id: t.getAttribute('data-testid'), w: Math.round(r.width), h: Math.round(r.height), bg: s.backgroundColor, font: s.fontSize, radius: s.borderRadius, parentW: Math.round(t.parentElement.getBoundingClientRect().width), cols: getComputedStyle(t.parentElement).gridTemplateColumns };
  }));
  console.log(label, JSON.stringify(tiles));
};
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await page.getByText('收集', { exact: true }).first().click({ force: true });
await page.waitForTimeout(1000);
const pack = page.getByText('精灵背包', { exact: true }).first();
if (await pack.count()) { await pack.click({ force: true }); await page.waitForTimeout(900); }
for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
await grab('PACK');
await page.getByText('换蛋', { exact: true }).first().click({ force: true });
await page.waitForTimeout(800);
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(700);
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(400);
await grab('MARKET');
await browser.close();
