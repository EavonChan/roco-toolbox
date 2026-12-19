import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:5310';
const OUT = join(process.cwd(), 'docs', 'preview', 'tutorial-2026-12-20');
mkdirSync(OUT, { recursive: true });

const log = [];
const shot = async (page, name) => {
  await page.screenshot({ path: join(OUT, name), fullPage: false });
};
const tourState = async (page) => {
  const root = await page.getByTestId('tour-root').count();
  if (!root) return null;
  return {
    progress: await page.getByTestId('tour-progress').textContent().catch(() => null),
    title: await page.getByTestId('tour-title').textContent().catch(() => null),
    body: await page.getByTestId('tour-body').textContent().catch(() => null),
    spot: await page.getByTestId('tour-spotlight').count(),
    wait: await page.getByTestId('tour-wait').count(),
    prev: await page.getByTestId('tour-prev').count(),
    done: await page.getByTestId('tour-done').count(),
  };
};
const dumpPage = async (page) => {
  return await page.evaluate(() => {
    const q = (sel) => Array.from(document.querySelectorAll(sel)).slice(0, 40).map((el) => ({
      tag: el.tagName.toLowerCase(),
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      testid: el.getAttribute('data-testid'),
      tour: el.getAttribute('data-tour'),
      aria: el.getAttribute('aria-label'),
    }));
    return {
      url: location.href,
      title: document.title,
      bodyText: (document.body.innerText || '').replace(/\n{3,}/g, '\n\n').slice(0, 6000),
      buttons: q('button'),
      links: q('a'),
      headings: q('h1,h2,h3'),
      testids: Array.from(document.querySelectorAll('[data-testid]')).slice(0, 120).map((el) => el.getAttribute('data-testid')),
      tours: Array.from(document.querySelectorAll('[data-tour]')).map((el) => el.getAttribute('data-tour')),
      storage: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])),
    };
  });
};

async function walkTour(page, label) {
  // walk until tour closes; return steps
  const steps = [];
  for (let i = 0; i < 15; i += 1) {
    const st = await tourState(page);
    if (!st) break;
    steps.push(st);
    await shot(page, `${label}-step${i + 1}.png`);
    const next = page.getByTestId('tour-next');
    if (await next.count()) {
      await next.click();
    } else {
      const done = page.getByTestId('tour-done');
      if (await done.count()) await done.click();
      else break;
    }
    await page.waitForTimeout(250);
  }
  return steps;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(`PAGEERROR ${err.message}`));

// 1. First launch (empty storage)
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
await shot(page, '01-首启-初始.png');
log.push({ stage: 'first-launch', tour: await tourState(page), page: await dumpPage(page) });

// Walk the start tour
const startSteps = await walkTour(page, '02-首启主线');
log.push({ stage: 'start-tour', startSteps });
await page.waitForTimeout(500);
await shot(page, '03-首启结束-我的.png');
log.push({ stage: 'after-start', page: await dumpPage(page) });

// 2. Visit each tab for the first time (auto segment popup)
const tabs = ['看板', '家园', '收集', '换蛋', '我的'];
for (const tab of tabs) {
  const btn = page.getByRole('button', { name: tab, exact: true });
  if (!(await btn.count())) {
    log.push({ stage: `tab-missing-${tab}` });
    continue;
  }
  await btn.click();
  await page.waitForTimeout(900);
  await shot(page, `04-${tab}-首次进入.png`);
  const steps = await walkTour(page, `05-${tab}`);
  log.push({ stage: `first-tab-${tab}`, steps, page: await dumpPage(page) });
}

// 3. Visit each tab again (no popup expected) and capture static state (no data)
for (const tab of tabs) {
  await page.getByRole('button', { name: tab, exact: true }).click();
  await page.waitForTimeout(700);
  await shot(page, `06-无数据-${tab}.png`);
  log.push({ stage: `no-data-${tab}`, tour: await tourState(page), page: await dumpPage(page) });
}

writeFileSync(join(OUT, 'probe-run1.json'), JSON.stringify({ log, errors }, null, 2));
console.log(JSON.stringify({ stages: log.map((l) => ({ stage: l.stage, tour: l.tour ? { title: l.tour.title, progress: l.tour.progress } : undefined, steps: l.steps?.length ?? l.startSteps?.length })), errors }, null, 2));
await browser.close();
