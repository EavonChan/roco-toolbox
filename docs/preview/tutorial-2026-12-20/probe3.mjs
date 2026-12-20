import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:5310';
const TEST_SITE = 'https://test.roco-toolbox.pages.dev/';
const OUT = join(process.cwd(), 'docs', 'preview', 'tutorial-2026-12-20');
mkdirSync(OUT, { recursive: true });
const CHANGELOG_ID = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;
const hideAnn = async (page) => page.addStyleTag({ content: '#ma-root{display:none!important}' });

async function make(browser, viewport = { width: 390, height: 844 }, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  if (opts.seedTour) {
    await page.addInitScript((arg) => {
      if (arg.changelog) localStorage.setItem('roco.changelogSeen', arg.changelog);
      for (const s of arg.segments) localStorage.setItem('roco.tourSeen.' + s, '8');
    }, { changelog: CHANGELOG_ID, segments: opts.seedTour === true ? ['start','dashboard','home','collection','groups','profile','nearby'] : opts.seedTour });
  }
  return { ctx, page };
}
const tstate = async (page) => {
  if (!(await page.getByTestId('tour-root').count())) return null;
  return {
    progress: await page.getByTestId('tour-progress').textContent().catch(() => null),
    title: await page.getByTestId('tour-title').textContent().catch(() => null),
    body: await page.getByTestId('tour-body').textContent().catch(() => null),
    spot: await page.getByTestId('tour-spotlight').count(),
    next: await page.getByTestId('tour-next').count(),
    done: await page.getByTestId('tour-done').count(),
    skip: await page.getByTestId('tour-skip').count(),
  };
};

const browser = await chromium.launch();
const out = {};

// A. test site fresh first launch (read-only)
{
  const { ctx, page } = await make(browser, { width: 390, height: 844 });
  try {
    await page.goto(TEST_SITE, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);
    out.testSite = {
      url: page.url(),
      title: await page.title(),
      tourRoot: await page.getByTestId('tour-root').count(),
      changelogModal: await page.getByTestId('changelog-modal').count(),
      text: (await page.locator('body').innerText()).replace(/\n{3,}/g, '\n\n').slice(0, 1200),
    };
    await page.screenshot({ path: join(OUT, '20-测试站首启-无自动引导.png') });
    // click 教程
    const guide = page.getByTestId('guide-open');
    if (await guide.count()) {
      await guide.click();
      await page.waitForTimeout(900);
      out.testSite.afterGuideClick = await tstate(page);
      await page.screenshot({ path: join(OUT, '21-测试站点教程-当前页分段.png') });
    }
  } catch (e) {
    out.testSite = { error: String(e) };
  }
  await ctx.close();
}

// B. web 单次采集 / 持续采集 behavior
{
  const { ctx, page } = await make(browser, { width: 390, height: 844 }, { seedTour: true });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  await hideAnn(page);
  const collect = {};
  await page.getByTestId('profile-entry-collect').click();
  await page.waitForTimeout(500);
  collect.single500 = await page.getByTestId('profile-collect-inline-panel').innerText().catch(() => null);
  await page.screenshot({ path: join(OUT, '22-网页版点单次采集-0.5秒.png') });
  await page.waitForTimeout(2800);
  collect.single3300 = await page.getByTestId('profile-collect-inline-panel').innerText().catch(() => null);
  await page.screenshot({ path: join(OUT, '23-网页版点单次采集-3.3秒.png') });
  await page.getByTestId('profile-nearby-live').click();
  await page.waitForTimeout(500);
  collect.live500 = await page.getByTestId('profile-collect-inline-panel').innerText().catch(() => null);
  await page.screenshot({ path: join(OUT, '24-网页版点持续采集-0.5秒.png') });
  // stop
  const live = page.getByTestId('profile-nearby-live');
  if (await live.count()) {
    await live.click();
    await page.waitForTimeout(600);
  }
  collect.liveStopped = await page.getByTestId('profile-collect-inline-panel').innerText().catch(() => null);
  collect.notice = await page.getByTestId('profile-collect-notice').innerText().catch(() => null);
  await page.screenshot({ path: join(OUT, '25-网页版点持续采集-停止后.png') });
  out.webCollect = collect;
  await ctx.close();
}

// C. skip behavior on start
{
  const { ctx, page } = await make(browser, { width: 390, height: 844 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  await hideAnn(page);
  const res = { before: await tstate(page) };
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(400);
  res.afterSkip = await tstate(page);
  await page.screenshot({ path: join(OUT, '26-首启点跳过后落在收尾步.png') });
  res.storageAfterSkip = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.includes('tour')).map((k) => [k, localStorage.getItem(k)])));
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(300);
  res.afterSecondSkip = { tour: await tstate(page), storage: await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.includes('tour')).map((k) => [k, localStorage.getItem(k)]))) };
  out.skip = res;
  await ctx.close();
}

// D. switch tab while a tour is open
{
  const { ctx, page } = await make(browser, { width: 390, height: 844 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  await hideAnn(page);
  const res = { before: await tstate(page) };
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.waitForTimeout(900);
  res.afterClickDashboardTab = {
    tour: await tstate(page),
    dashboardHeading: await page.getByRole('heading', { name: '种公全收集' }).count(),
    bodyStart: (await page.locator('body').innerText()).slice(0, 300),
  };
  await page.screenshot({ path: join(OUT, '27-引导中切到看板-旧引导仍在.png') });
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(400);
  res.afterSkip = await tstate(page);
  res.storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.includes('tour')).map((k) => [k, localStorage.getItem(k)])));
  // the page tour for the newly landed page may auto-open immediately; close it before switching tabs
  if (await page.getByTestId('tour-skip').count()) {
    await page.getByTestId('tour-skip').click();
    await page.waitForTimeout(300);
  }
  res.afterClosingPageTour = await tstate(page);
  await page.getByRole('button', { name: '家园', exact: true }).click();
  await page.waitForTimeout(900);
  res.afterHomeTab = await tstate(page);
  await page.screenshot({ path: join(OUT, '28-首次进家园自动弹引导.png') });
  out.tabSwitch = res;
  await ctx.close();
}

// E. empty home auto-skip timeline
{
  const { ctx, page } = await make(browser, { width: 390, height: 844 }, { seedTour: ['start', 'dashboard', 'collection', 'groups', 'profile', 'nearby'] });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  await page.getByRole('button', { name: '家园', exact: true }).click();
  const timeline = [];
  const t0 = Date.now();
  for (let i = 0; i < 26; i += 1) {
    await page.waitForTimeout(250);
    const st = await tstate(page);
    timeline.push({ ms: Date.now() - t0, ...(st ?? { closed: true }) });
    if (!st) break;
  }
  out.homeSkipTimeline = timeline;
  await ctx.close();
}

// F. lengths of all tour steps
{
  const mod = await import('../src/ui/tour.ts').catch(() => null);
  // can't import TS directly in node; parse via regex? Instead read file and extract bodies/titles roughly.
  out.note = 'step lengths computed separately';
}

writeFileSync(join(OUT, 'probe-run3.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  testSite: out.testSite,
  webCollect: out.webCollect,
  skip: out.skip,
  tabSwitch: out.tabSwitch,
  homeSkipTimeline: out.homeSkipTimeline,
}, null, 2));
await browser.close();
