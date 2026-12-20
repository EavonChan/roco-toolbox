import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:5310';
const OUT = join(process.cwd(), 'docs', 'preview', 'tutorial-2026-12-20');
mkdirSync(OUT, { recursive: true });
const FIXTURE = join(process.cwd(), 'src', 'domain', '__fixtures__', 'backup-breed-pair.json');
const fixtureBody = readFileSync(FIXTURE);
const CHANGELOG_ID = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;

const hideAnn = async (page) => page.addStyleTag({ content: '#ma-root{display:none!important}' });

async function newPage(browser, viewport, { seedTour = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  if (seedTour) {
    await page.addInitScript((changelogId) => {
      const segs = ['start','dashboard','home','collection','groups','profile','nearby'];
      for (const s of segs) localStorage.setItem('roco.tourSeen.' + s, '8');
      localStorage.setItem('roco.changelogSeen', changelogId);
    }, CHANGELOG_ID);
  }
  return { ctx, page };
}

async function seedData(page) {
  const url = 'https://roco-share.invalid/audit/backup.json';
  await page.route(url, (route) => route.fulfill({
    status: 200,
    contentType: 'application/octet-stream',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: fixtureBody,
  }));
  await page.evaluate((captureUrl) => {
    window.__rocoPendingShare = { kind: 'capture', name: 'audit-backup.json', url: captureUrl };
    window.dispatchEvent(new Event('roco-share'));
  }, url);
  try {
    await page.getByTestId('import-outcome').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(800);
    return await page.getByTestId('import-outcome').innerText();
  } catch {
    return null;
  }
}

const browser = await chromium.launch();
const result = {};

// A. data-seeded state, 390, all tours already seen
{
  const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, { seedTour: true });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await hideAnn(page);
  await page.waitForTimeout(200);
  const outcome = await seedData(page);
  result.seed = outcome;
  await page.screenshot({ path: join(OUT, '10-有数据-我的-390.png') });
  const tabs = ['看板', '家园', '收集', '换蛋', '我的'];
  result.dataPages = {};
  for (const tab of tabs) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.waitForTimeout(900);
    await hideAnn(page);
    await page.screenshot({ path: join(OUT, `11-有数据-${tab}-390.png`) });
    result.dataPages[tab] = await page.evaluate(() => (document.body.innerText || '').replace(/\n{3,}/g, '\n\n').slice(0, 3000));
  }
  // nearby sub view from profile
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await page.waitForTimeout(500);
  const more = page.getByTestId('profile-nearby-more');
  if (await more.count()) {
    await more.click();
    await page.waitForTimeout(700);
    await hideAnn(page);
    await page.screenshot({ path: join(OUT, '11-有数据-附近-390.png') });
    result.dataPages['附近'] = await page.evaluate(() => (document.body.innerText || '').slice(0, 3000));
  }
  await ctx.close();
}

// B. 375 data-seeded key pages
{
  const { ctx, page } = await newPage(browser, { width: 375, height: 812 }, { seedTour: true });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await hideAnn(page);
  await seedData(page);
  await page.screenshot({ path: join(OUT, '12-有数据-我的-375.png') });
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.waitForTimeout(900);
  await hideAnn(page);
  await page.screenshot({ path: join(OUT, '12-有数据-看板-375.png') });
  await ctx.close();
}

// C. fresh first launch at 375
{
  const { ctx, page } = await newPage(browser, { width: 375, height: 812 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  await hideAnn(page);
  await page.screenshot({ path: join(OUT, '13-首启-375.png') });
  await ctx.close();
}

console.log(JSON.stringify(result.seed ? { seed: result.seed } : result, null, 2));
writeFileSync(join(OUT, 'probe-run2.json'), JSON.stringify(result, null, 2));
await browser.close();
