import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:5173/';

async function dismissOverlays(page) {
  const ok = page.locator('[data-testid="changelog-ok"]');
  if (await ok.count()) await ok.first().click().catch(() => {});
  for (let i = 0; i < 14; i += 1) {
    if (!(await page.locator('[data-testid="tour-root"]').count())) return;
    const done = page.locator('[data-testid="tour-done"]');
    const skip = page.locator('[data-testid="tour-skip"]');
    if (await done.count()) await done.first().click().catch(() => {});
    else if (await skip.count()) await skip.first().click().catch(() => {});
    else return;
    await page.waitForTimeout(100);
  }
}

const browser = await chromium.launch();
for (const [label, w, h] of [['phone-landscape 887', 887, 361], ['wide 1180', 1180, 820], ['portrait 390', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${BASE}?mock=group`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('nav[data-tour="tab-nav"]', { timeout: 20000 });
  await dismissOverlays(page);
  await page.locator('nav[data-tour="tab-nav"] [data-tour="tab-collection"]').click();
  await page.waitForTimeout(400);
  await page.getByTestId('collection-kind-inventory').click();
  await page.waitForTimeout(900);
  await dismissOverlays(page);

  const info = await page.evaluate(() => {
    const toggles = [...document.querySelectorAll('[data-testid="card-label-toggle"]')];
    const cards = [...document.querySelectorAll('.pet-card-inventory')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 20 && r.height > 20;
    });
    const first = cards[0];
    return {
      toggleCount: toggles.length,
      toggles: toggles.map((t) => [...t.querySelectorAll('button')].map((b) => b.textContent.trim())),
      headerText: first ? first.querySelector('[data-testid="pet-card-header"]')?.textContent.trim().slice(0, 24) : null,
      hasMetricLabel: !!first?.querySelector('[data-testid="pet-card-label-metric"]'),
    };
  });
  console.log(label, JSON.stringify(info));
  await page.close();
}
await browser.close();
