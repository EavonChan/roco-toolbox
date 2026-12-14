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
const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
await page.goto(`${BASE}?mock=group`, { waitUntil: 'load', timeout: 30000 });
await page.waitForSelector('nav[data-tour="tab-nav"]', { timeout: 20000 });
await dismissOverlays(page);
await page.locator('nav[data-tour="tab-nav"] [data-tour="tab-collection"]').click();
await page.waitForTimeout(400);
await page.getByTestId('collection-kind-inventory').click();
await page.waitForTimeout(1000);
await dismissOverlays(page);

const read = () =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll('.pet-card-inventory')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 20 && r.height > 20;
    });
    const first = cards[0];
    const header = first?.querySelector('[data-testid="pet-card-header"]');
    return {
      headerText: header ? header.textContent.trim().slice(0, 30) : null,
      hasMetricLabel: !!first?.querySelector('[data-testid="pet-card-label-metric"]'),
      hasEggChip: !!first?.querySelector('[data-testid="pet-card-egg-groups"]'),
      toggleVisible: !!document.querySelector('[data-testid="card-label-toggle"]'),
      toggleButtons: [...document.querySelectorAll('[data-testid="card-label-toggle"] button')].map((b) => b.textContent.trim()),
    };
  });

console.log('1180 默认:', JSON.stringify(await read()));

// 尝试点「蛋组」看卡片是否变化（宽横屏下这个开关是否还有效）
const eggBtn = page.getByTestId('card-label-eggGroup');
if (await eggBtn.count()) {
  await eggBtn.click();
  await page.waitForTimeout(600);
  console.log('1180 点蛋组后:', JSON.stringify(await read()));
} else {
  console.log('1180 无 card-label-eggGroup 按钮');
}

await page.close();
await browser.close();
