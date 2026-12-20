// #6 复现量测脚本（可复跑）：已登录 + 有本地家园快照，从别的页签反复点进「家园」，
// 统计 /api/home-pairs 请求次数、首帧是否出现整页「正在读取本地数据…」、以及内容是否在
// 网络返回后被二次刷新（采集时间/配对数从本机值 → 远程值）。
//
// 用法：node docs/preview/feedback-5-6-2026-12-21/measure-home.mjs [label] [delayMs]
// 需要先起 preview：npx vite build && npx vite preview --port 4180 --strictPort
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const label = process.argv[2] ?? 'run';
const delayMs = Number(process.argv[3] ?? 600);
const base = process.env.PREVIEW_URL ?? 'http://localhost:4180';
const changelog = JSON.parse(readFileSync(join(root, 'src/data/changelog.json'), 'utf8'));
const firstId = changelog.entries[0]?.id ?? '';
const tourKeys = ['start', 'dashboard', 'collection', 'groups', 'home', 'profile'];
const fixture = JSON.parse(readFileSync(join(here, 'fixture-home.json'), 'utf8'));
const gameId = fixture.meta.gameId;

const remote = {
  homes: [
    {
      uid: String(gameId),
      accountName: fixture.meta.playerName,
      capturedAt: '2026-12-20T12:00:00.000Z', // 比本机 10:00 更新 → 会替换显示
      source: 'rc-ingest',
      pairs: [
        {
          mother: { petId: 'rc-m1', nestId: 'n1', speciesGameId: 3003, natureId: 2, voiceDb: 100, weightKg: 1.4, heightCm: 120, nestConfigId: 1 },
          fathers: [{ petId: 'rc-f1', nestId: 'n1', speciesGameId: 3003, natureId: 2, voiceDb: 100, weightKg: 1.4, heightCm: 120, nestConfigId: 1 }],
        },
      ],
      sceneEggs: [],
    },
  ],
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addInitScript(
  ({ firstId, tourKeys }) => {
    localStorage.setItem('roco.changelogSeen', firstId);
    for (const k of tourKeys) localStorage.setItem(`roco.tourSeen.${k}`, '8');
    localStorage.setItem('roco.deviceToken', 'e2e-token');
    localStorage.setItem('roco.accountId', 'acc-1');
  },
  { firstId, tourKeys },
);
const page = await context.newPage();
const homePairRequests = [];
page.on('request', (req) => {
  if (req.url().includes('/api/home-pairs')) homePairRequests.push({ at: Date.now(), url: req.url() });
});
await page.route('**/api/home-pairs*', async (route) => {
  await new Promise((r) => setTimeout(r, delayMs));
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(remote) });
});
await page.route('**/api/event*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
await page.route('**/api/me*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));

const t0 = Date.now();
await page.goto(base + '/');
await page.waitForTimeout(500);

// 导入 fixture
const body = readFileSync(join(here, 'fixture-home.json'));
const captureUrl = `https://roco-share.invalid/repro/${Date.now()}.json`;
await page.route(captureUrl, (route) =>
  route.fulfill({ status: 200, contentType: 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body }),
);
await page.evaluate(
  ({ url }) => {
    window.__rocoPendingShare = { kind: 'capture', name: 'home.json', url };
    window.dispatchEvent(new Event('roco-share'));
  },
  { url: captureUrl },
);
await page.locator('[data-testid="import-outcome"]').filter({ hasText: '已保存到本机' }).waitFor({ timeout: 30000 });
await page.waitForTimeout(200);

const selector = `[data-testid="home-account-${gameId}"]`;
const readState = async () => {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const txt = document.body.innerText;
    return {
      section: !!el,
      capturedAt: document.querySelector('[data-testid="home-captured-at"]')?.textContent ?? null,
      pairs: document.querySelectorAll('[data-testid="home-pair-card"]').length,
      loadingText: txt.includes('正在读取本地数据'),
      eggs: document.querySelector('[data-testid="home-egg-count"]')?.textContent ?? null,
    };
  }, selector);
};

const steps = [];
const enterHome = async (name) => {
  const before = homePairRequests.length;
  const start = Date.now();
  await page.getByRole('button', { name: '家园', exact: true }).click();
  await page.locator(selector).waitFor({ timeout: 15000 });
  const visibleMs = Date.now() - start;
  const immediate = await readState();
  // wait for any in-flight home-pairs response
  await page.waitForTimeout(delayMs + 500);
  const settled = await readState();
  steps.push({
    name,
    visibleMs,
    newHomePairRequests: homePairRequests.length - before,
    immediate,
    settled,
  });
};

// 首次进入家园
await enterHome('enter-1');
for (let i = 0; i < 3; i += 1) {
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.waitForTimeout(300);
  await enterHome(`re-enter-${i + 2}`);
}

const out = {
  label,
  delayMs,
  requests: homePairRequests.length,
  requestTimelineMs: homePairRequests.map((r) => r.at - t0),
  steps,
};
writeFileSync(join(here, `measure-home-${label}.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
