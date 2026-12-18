#!/usr/bin/env node
/**
 * RV-118 收集页横屏「身高 / 体重」滑块与卡片标签实测。
 *
 * 用真实 Chromium（Playwright）+ 仓库内 backup fixture 播种，检查：
 * - 390×844 竖屏：竖屏卡不变（编号 / 蛋组 + 详情行单项）；
 * - 844×390 手机横屏 / 1180×820 宽横屏：滑块可见、默认身高、点「体重」可切换；
 * - 真实 matchMedia 断点：手机横屏命中 PHONE_LANDSCAPE_QUERY，宽横屏不命中。
 *
 * 用法：先启动 `npm run dev -- --host 127.0.0.1 --port 5173`（或 preview），
 * 再运行 `node tools/preview/rv118/check-collection-landscape.mjs`。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.RV118_BASE ?? 'http://127.0.0.1:5173';
const OUT = 'docs/preview/collection-landscape-rv118-2026-12-18';
mkdirSync(OUT, { recursive: true });

const TOUR_VERSION = readFileSync('src/ui/tour.ts', 'utf8').match(/TOUR_VERSION\s*=\s*'([^']+)'/)?.[1] ?? '';
const CHANGELOG = JSON.parse(readFileSync('src/data/changelog.json', 'utf8'));
const CHANGELOG_SEEN = CHANGELOG.entries?.[0]?.id ?? '';
const FIXTURE = readFileSync('src/domain/__fixtures__/backup-sample.json');
const CAPTURE_URL = 'https://roco-share.invalid/e2e/rv118.json';

const TOUR_SEGMENTS = ['start', 'dashboard', 'collection', 'groups', 'home', 'profile'];

async function waitForServer(url) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`server not reachable: ${url}`);
}

async function importFixture(page) {
  await page.route(CAPTURE_URL, (route) => route.fulfill({
    status: 200,
    contentType: 'application/octet-stream',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: FIXTURE,
  }));
  await page.evaluate(({ captureUrl }) => {
    window.__rocoPendingShare = { kind: 'capture', name: 'rv118.json', url: captureUrl };
    window.dispatchEvent(new Event('roco-share'));
  }, { captureUrl: CAPTURE_URL });
  await page.waitForFunction(
    () => document.querySelector('[data-testid="import-outcome"]')?.textContent?.includes('已保存到本机'),
    null,
    { timeout: 30_000 },
  );
}

async function readUi(page) {
  return page.evaluate(() => {
    const firstCard = document.querySelector('[data-testid="pet-list-items"] > li > article');
    const toggle = document.querySelector('[data-testid="card-label-toggle"]');
    const rectOf = (element) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        x: Number(rect.x.toFixed(1)), y: Number(rect.y.toFixed(1)),
        width: Number(rect.width.toFixed(1)), height: Number(rect.height.toFixed(1)),
      };
    };
    const pressed = (testId) => {
      const element = document.querySelector(`[data-testid="${testId}"]`);
      return element ? element.getAttribute('aria-pressed') : null;
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      media: {
        landscape: window.matchMedia('(orientation: landscape)').matches,
        phoneLandscape: window.matchMedia('(orientation: landscape) and (max-width: 1119px) and (min-aspect-ratio: 16/10)').matches,
        wideLandscape: window.matchMedia('(orientation: landscape) and (min-width: 1120px)').matches,
      },
      toggle: {
        count: document.querySelectorAll('[data-testid="card-label-toggle"]').length,
        text: toggle?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
        rect: rectOf(toggle),
        heightPressed: pressed('card-label-height'),
        weightPressed: pressed('card-label-weight'),
        numberExists: !!document.querySelector('[data-testid="card-label-number"]'),
        eggGroupExists: !!document.querySelector('[data-testid="card-label-eggGroup"]'),
      },
      firstCard: {
        portrait: !!firstCard?.classList.contains('pet-card-portrait'),
        labelMetric: firstCard?.querySelector('[data-testid="pet-card-label-metric"]')?.textContent?.trim() ?? null,
        details: firstCard?.querySelector('[data-testid="pet-card-sizes"]')?.textContent?.trim() ?? null,
        eggGroups: !!firstCard?.querySelector('[data-testid="pet-card-egg-groups"]'),
      },
      cardCount: document.querySelectorAll('[data-testid="pet-list-items"] article').length,
    };
  });
}

const CASES = [
  {
    name: '390x844-portrait',
    width: 390,
    height: 844,
    kind: 'portrait',
    shots: ['390x844-portrait.png'],
  },
  {
    name: '844x390-phone-landscape',
    width: 844,
    height: 390,
    kind: 'landscape',
    shots: ['844x390-default-height.png', '844x390-weight.png'],
  },
  {
    name: '1180x820-wide-landscape',
    width: 1180,
    height: 820,
    kind: 'landscape',
    shots: ['1180x820-default-height.png', '1180x820-weight.png'],
  },
];

const results = [];
let failed = false;
const check = (condition, message, bucket) => {
  if (!condition) {
    failed = true;
    bucket.push(message);
  }
};

await waitForServer(BASE);
const browser = await chromium.launch();
try {
  for (const testCase of CASES) {
    const issues = [];
    const context = await browser.newContext({
      viewport: { width: testCase.width, height: testCase.height },
      deviceScaleFactor: 2,
    });
    await context.addInitScript(({ changelogSeen, tourVersion, segments }) => {
      try {
        localStorage.setItem('roco.changelogSeen', changelogSeen);
        for (const segment of segments) localStorage.setItem(`roco.tourSeen.${segment}`, tourVersion);
      } catch {
        // ignore storage errors
      }
    }, { changelogSeen: CHANGELOG_SEEN, tourVersion: TOUR_VERSION, segments: TOUR_SEGMENTS });
    const page = await context.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await importFixture(page);
    await page.getByRole('button', { name: '收集', exact: true }).click();
    await page.getByTestId('collection-kind-inventory').click();
    await page.locator('[data-testid="pet-list-items"] article').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForTimeout(250);

    const initial = await readUi(page);
    const toggle = page.getByTestId('card-label-toggle');
    const firstCard = page.locator('[data-testid="pet-list-items"] > li > article').first();

    check(initial.cardCount > 0, 'fixture cards not rendered', issues);
    check(initial.toggle.count === 1, `expected 1 toggle, got ${initial.toggle.count}`, issues);
    check(initial.media.landscape === (testCase.kind === 'landscape'),
      `landscape media mismatch: ${JSON.stringify(initial.media)}`, issues);

    if (testCase.kind === 'portrait') {
      check(initial.media.phoneLandscape === false && initial.media.wideLandscape === false,
        `portrait should not match landscape queries: ${JSON.stringify(initial.media)}`, issues);
      check(initial.toggle.text === '编号蛋组', `portrait toggle text=${initial.toggle.text}`, issues);
      check(initial.toggle.numberExists && !initial.toggle.heightPressed && !initial.toggle.weightPressed,
        `portrait toggle controls=${JSON.stringify(initial.toggle)}`, issues);
      check(initial.firstCard.portrait, 'portrait card should be portrait variant', issues);
      check(initial.firstCard.labelMetric === null, `portrait should not draw metric label: ${initial.firstCard.labelMetric}`, issues);
      check(/^(高|重)/.test(initial.firstCard.details ?? '') && !(initial.firstCard.details ?? '').includes('·'),
        `portrait detail should be single metric: ${initial.firstCard.details}`, issues);
      await page.screenshot({ path: `${OUT}/${testCase.shots[0]}` });
    } else {
      const expectPhone = testCase.width === 844;
      check(initial.media.phoneLandscape === expectPhone, `phone query mismatch: ${JSON.stringify(initial.media)}`, issues);
      check(initial.media.wideLandscape === !expectPhone, `wide query mismatch: ${JSON.stringify(initial.media)}`, issues);
      check(initial.toggle.text === '身高体重', `landscape toggle text=${initial.toggle.text}`, issues);
      check(initial.toggle.heightPressed === 'true' && initial.toggle.weightPressed === 'false',
        `default selection=${JSON.stringify(initial.toggle)}`, issues);
      check(!!initial.toggle.rect && initial.toggle.rect.width > 0 && initial.toggle.rect.height > 0 &&
        initial.toggle.rect.x >= 0 && initial.toggle.rect.y >= 0 &&
        initial.toggle.rect.x + initial.toggle.rect.width <= testCase.width + 1 &&
        initial.toggle.rect.y + initial.toggle.rect.height <= testCase.height + 1,
        `toggle not visible in viewport: ${JSON.stringify(initial.toggle.rect)}`, issues);
      check((initial.firstCard.labelMetric ?? '').startsWith('高'), `default card label=${initial.firstCard.labelMetric}`, issues);
      check((initial.firstCard.details ?? '').startsWith('重') && !(initial.firstCard.details ?? '').includes('·'),
        `default card details=${initial.firstCard.details}`, issues);
      check(!initial.firstCard.eggGroups, 'landscape card should not show egg group chip', issues);

      await page.screenshot({ path: `${OUT}/${testCase.shots[0]}` });
      await toggle.screenshot({ path: `${OUT}/${testCase.name}-toggle-height.png` });
      await firstCard.screenshot({ path: `${OUT}/${testCase.name}-card-height.png` });

      await page.getByTestId('card-label-weight').click();
      await page.waitForTimeout(200);
      const switched = await readUi(page);
      check(switched.toggle.weightPressed === 'true' && switched.toggle.heightPressed === 'false',
        `weight selection=${JSON.stringify(switched.toggle)}`, issues);
      check((switched.firstCard.labelMetric ?? '').startsWith('重'), `weight card label=${switched.firstCard.labelMetric}`, issues);
      check((switched.firstCard.details ?? '').startsWith('高') && !(switched.firstCard.details ?? '').includes('·'),
        `weight card details=${switched.firstCard.details}`, issues);
      check(switched.toggle.text === '身高体重', `weight toggle text=${switched.toggle.text}`, issues);
      await page.screenshot({ path: `${OUT}/${testCase.shots[1]}` });
      await toggle.screenshot({ path: `${OUT}/${testCase.name}-toggle-weight.png` });
      await firstCard.screenshot({ path: `${OUT}/${testCase.name}-card-weight.png` });
      results.push({ ...testCase, initial, switched, issues });
      await context.close();
      console.log(`${testCase.name}: ${issues.length ? issues.join('; ') : 'OK'} ${JSON.stringify({ media: initial.media, initial: initial.toggle, switched: switched.toggle, card: initial.firstCard })}`);
      continue;
    }
    results.push({ ...testCase, initial, issues });
    await context.close();
    console.log(`${testCase.name}: ${issues.length ? issues.join('; ') : 'OK'} ${JSON.stringify({ media: initial.media, toggle: initial.toggle, card: initial.firstCard })}`);
  }
} finally {
  await browser.close();
}

writeFileSync(`${OUT}/result.json`, `${JSON.stringify({ base: BASE, failed, results }, null, 2)}\n`);
if (failed) process.exitCode = 1;
