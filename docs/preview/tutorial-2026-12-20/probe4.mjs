import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:5310';
const OUT = join(process.cwd(), 'docs', 'preview', 'tutorial-2026-12-20');
mkdirSync(OUT, { recursive: true });
const CHANGELOG_ID = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;
const hideAnn = async (page) => page.addStyleTag({ content: '#ma-root{display:none!important}' });

async function make(browser, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  return { ctx, page };
}
const seed = async (page, map) => page.addInitScript((arg) => {
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', arg.changelog);
  for (const [k, v] of Object.entries(arg.map)) localStorage.setItem(k, v);
}, { changelog: CHANGELOG_ID, map });
const tstate = async (page) => {
  if (!(await page.getByTestId('tour-root').count())) return null;
  return {
    progress: await page.getByTestId('tour-progress').textContent().catch(() => null),
    title: await page.getByTestId('tour-title').textContent().catch(() => null),
    spot: await page.getByTestId('tour-spotlight').count(),
  };
};

const browser = await chromium.launch();
const out = {};

// A. groups auto-skip timeline on empty state
{
  const { ctx, page } = await make(browser);
  await seed(page, {
    'roco.tourSeen.start': '8', 'roco.tourSeen.dashboard': '8', 'roco.tourSeen.home': '8',
    'roco.tourSeen.collection': '8', 'roco.tourSeen.profile': '8', 'roco.tourSeen.nearby': '8',
  });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  await hideAnn(page);
  await page.getByTestId('guide-open').click(); // on profile, seen - replay profile
  await page.waitForTimeout(300);
  if (await page.getByTestId('tour-skip').count()) await page.getByTestId('tour-skip').click();
  await page.getByRole('button', { name: '换蛋', exact: true }).click();
  const timeline = [];
  const t0 = Date.now();
  for (let i = 0; i < 30; i += 1) {
    await page.waitForTimeout(200);
    const st = await tstate(page);
    timeline.push({ ms: Date.now() - t0, ...(st ?? { closed: true }) });
    if (!st) break;
  }
  out.groupsSkipTimeline = timeline;
  await ctx.close();
}

// B. registration flow (mocked API)
{
  const { ctx, page } = await make(browser);
  await page.route('https://roco-toolbox.pages.dev/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (method === 'POST' && path === '/api/auth/signup') {
      return json({ accountId: 'acct-audit', token: 'tok-audit', username: 'newbie' });
    }
    if (method === 'PUT' && path === '/api/sync') return json({ version: 1 });
    if (method === 'GET' && path === '/api/sync') return json({ snapshot: null });
    if (method === 'GET' && path === '/api/me') return json({ accountId: 'acct-audit', username: 'newbie', snapshot: null, createdAt: Date.now() });
    return json({ ok: true });
  });
  await page.addInitScript((arg) => {
    localStorage.clear();
    localStorage.setItem('roco.changelogSeen', arg.changelog);
    for (const s of ['start','dashboard','home','collection','groups','profile','nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
  }, { changelog: CHANGELOG_ID });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  const res = {};
  await page.getByTestId('profile-header-register').click();
  await page.waitForTimeout(300);
  await page.getByTestId('account-username-input').fill('newbie_test');
  await page.getByTestId('account-password-input').fill('password123');
  await page.getByTestId('account-register').click();
  await page.waitForTimeout(900);
  res.afterRegisterPanel = await page.getByTestId('profile-identity-panel').innerText().catch(() => null);
  res.afterRegisterCard = await page.getByTestId('profile-header').innerText().catch(() => null);
  await page.screenshot({ path: join(OUT, '30-网页版注册后引导采集.png') });
  const startBtn = page.getByTestId('profile-guide-start');
  if (await startBtn.count()) {
    await startBtn.click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(OUT, '31-网页版注册后点开始采集-0.7秒.png') });
    await page.waitForTimeout(2600);
    await page.screenshot({ path: join(OUT, '32-网页版注册后点开始采集-3.3秒.png') });
    res.afterStartCollect = await page.getByTestId('profile-collect-inline-panel').innerText().catch(() => null);
    res.notice = await page.getByTestId('profile-collect-notice').innerText().catch(() => null);
  }
  out.register = res;
  await ctx.close();
}

// C. click 教程 on each page (all seen) - replay current page segment
{
  const { ctx, page } = await make(browser);
  await seed(page, Object.fromEntries(['start','dashboard','home','collection','groups','profile','nearby'].map((s) => ['roco.tourSeen.' + s, '8'])));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  await hideAnn(page);
  const res = {};
  for (const tab of ['我的', '看板', '家园', '收集', '换蛋']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByTestId('guide-open').click();
    await page.waitForTimeout(700);
    res[tab] = await tstate(page);
    await page.screenshot({ path: join(OUT, `33-空态重播教程-${tab}.png`) });
    if (await page.getByTestId('tour-skip').count()) await page.getByTestId('tour-skip').click();
    await page.waitForTimeout(250);
  }
  out.replayEmpty = res;
  await ctx.close();
}

// D. old user version upgrade
{
  // v7 user: only start seen at '7'
  const { ctx, page } = await make(browser);
  await seed(page, { 'roco.tourSeen.start': '7' });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  const res = { first: await tstate(page) };
  // skip twice to close start
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(200);
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(300);
  res.afterStartClosed = await tstate(page);
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.waitForTimeout(800);
  res.dashboard = await tstate(page);
  res.storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.includes('tourSeen')).map((k) => [k, localStorage.getItem(k)])));
  out.upgradeV7 = res;
  await ctx.close();
}
{
  // legacy user: roco.tourSeen='1'
  const { ctx, page } = await make(browser);
  await seed(page, { 'roco.tourSeen': '1' });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await hideAnn(page);
  const res = { first: await tstate(page) };
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(200);
  await page.getByTestId('tour-skip').click();
  await page.waitForTimeout(300);
  res.afterStartClosed = await tstate(page);
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.waitForTimeout(800);
  res.dashboard = await tstate(page);
  res.storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.includes('tourSeen')).map((k) => [k, localStorage.getItem(k)])));
  out.legacyUser = res;
  await ctx.close();
}

writeFileSync(join(OUT, 'probe-run4.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
