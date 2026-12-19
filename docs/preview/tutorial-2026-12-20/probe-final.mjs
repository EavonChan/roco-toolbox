import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:5310';
const OUT = join(process.cwd(), 'docs', 'preview', 'tutorial-2026-12-20');
mkdirSync(OUT, { recursive: true });
const CHANGELOG_ID = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;
const hideAnn = async (page) => page.addStyleTag({ content: '#ma-root{display:none!important}' });
const allSeen = ['start','dashboard','home','collection','groups','profile','nearby'];

const browser = await chromium.launch();

async function context(viewport, seen = []) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.addInitScript((arg) => {
    localStorage.clear();
    localStorage.setItem('roco.changelogSeen', arg.changelog);
    for (const s of arg.seen) localStorage.setItem('roco.tourSeen.' + s, '8');
  }, { changelog: CHANGELOG_ID, seen });
  return { ctx, page };
}

// 1. clean first-launch steps at 390 and 375
for (const [width, height, tag] of [[390, 844, '390'], [375, 812, '375']]) {
  const { ctx, page } = await context({ width, height });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  await hideAnn(page);
  for (let i = 1; i <= 6; i += 1) {
    if (!(await page.getByTestId('tour-root').count())) break;
    await page.screenshot({ path: join(OUT, `${tag}-首启-${i}.png`) });
    if (await page.getByTestId('tour-next').count()) await page.getByTestId('tour-next').click();
    else if (await page.getByTestId('tour-done').count()) await page.getByTestId('tour-done').click();
    await page.waitForTimeout(700);
  }
  await ctx.close();
}

// 2. clean empty-state pages, 390 + 375
for (const [width, height, tag] of [[390, 844, '390'], [375, 812, '375']]) {
  const { ctx, page } = await context({ width, height }, allSeen);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  await page.screenshot({ path: join(OUT, `${tag}-空态-我的.png`) });
  for (const tab of ['看板', '家园', '收集', '换蛋']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(OUT, `${tag}-空态-${tab}.png`) });
  }
  await ctx.close();
}

// 3. groups empty mis-pop (centered card, no spotlight)
{
  const { ctx, page } = await context({ width: 390, height: 844 }, ['start','dashboard','home','collection','profile','nearby']);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  await page.getByRole('button', { name: '换蛋', exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, '390-换蛋空态-误弹5入口引导.png') });
  await ctx.close();
}

// 4. profile replay on empty (5 steps)
{
  const { ctx, page } = await context({ width: 390, height: 844 }, allSeen);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  await page.getByTestId('guide-open').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(OUT, '390-空态我的-点教程重播5步.png') });
  await ctx.close();
}

await browser.close();
console.log('done');
