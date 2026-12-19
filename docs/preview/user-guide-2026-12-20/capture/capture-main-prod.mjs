import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const OUT = join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'assets');
mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5311';
const PREFIX = process.env.SHOT_PREFIX || '';
const LOG_SUFFIX = process.env.LOG_SUFFIX || 'local';
const changelogId = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;
const sample = JSON.parse(readFileSync(join(ROOT, 'src', 'domain', '__fixtures__', 'backup-sample.json'), 'utf8'));
sample.meta.playerName = '示例玩家';
sample.meta.home = {
  schemaVersion: 1,
  gameId: '1000001',
  capturedAt: '2026-12-19T12:00:00.000Z',
  homeLevel: 2,
  roomLevel: 3,
  couplesStale: false,
  snapshotKind: 'full',
  residents: [
    {
      instanceId: '1101', baseId: '2201', furnitureGuid: '8801', actorId: '7001',
      name: '火花', nature: '固执', gender: '母',
      nest: { furnitureGuid: '8801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', roomName: '一楼' },
    },
    {
      instanceId: '1102', baseId: '2202', furnitureGuid: '8802', actorId: '7002',
      name: '火神', nature: '固执', gender: '公',
      nest: { furnitureGuid: '8802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', roomName: '一楼' },
    },
  ],
  nests: [
    { furnitureGuid: '8801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', residentIds: ['1101'], roomName: '一楼' },
    { furnitureGuid: '8802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', residentIds: ['1102'], roomName: '一楼' },
  ],
  layEggCouples: [{ femaleActorId: '7002', maleActorIds: ['7001'] }],
  sceneEggs: [{ actorId: '7009', furnitureGuid: '8801', npcConfigId: 301 }],
};
const fixtureBody = JSON.stringify(sample);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.addInitScript((arg) => {
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', arg.changelog);
  for (const s of ['start','dashboard','home','collection','groups','profile','nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
}, { changelog: changelogId });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(800);
const hideAnn = async () => page.addStyleTag({ content: '#ma-root{display:none!important}' });
await hideAnn();

// inject fixture through share path
const url = 'https://roco-share.invalid/guide/backup-sample.json';
await page.route(url, (route) => route.fulfill({
  status: 200, contentType: 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: fixtureBody,
}));
await page.evaluate((captureUrl) => {
  window.__rocoPendingShare = { kind: 'capture', name: 'backup-sample.json', url: captureUrl };
  window.dispatchEvent(new Event('roco-share'));
}, url);
await page.waitForTimeout(1800);
const outcome = await page.getByTestId('import-outcome').innerText().catch(() => 'no-outcome');
const shot = async (name) => {
  await page.screenshot({ path: join(OUT, PREFIX + name), fullPage: false });
};
const grab = async (key) => {
  const text = await page.locator('body').innerText();
  return { key, text: text.replace(/\n{2,}/g, '\n').slice(0, 2400) };
};
const log = [];
log.push({ outcome });
await page.waitForTimeout(400);
await shot('my-390.png');
log.push(await grab('我的'));

for (const [tab, name] of [['看板', 'dashboard-390.png'], ['家园', 'home-390.png'], ['收集', 'collection-390.png'], ['换蛋', 'exchange-390.png']]) {
  await page.getByRole('button', { name: tab, exact: true }).click();
  await page.waitForTimeout(700);
  await hideAnn();
  await shot(name);
  log.push(await grab(tab));
}

// Collection: inventory view
await page.getByRole('button', { name: '收集', exact: true }).click();
await page.waitForTimeout(400);
await page.getByTestId('collection-kind-inventory').click();
await page.waitForTimeout(700);
await shot('pets-390.png');
log.push(await grab('精灵背包'));

// Home: birth records view
await page.getByRole('button', { name: '家园', exact: true }).click();
await page.waitForTimeout(500);
const birth = page.getByTestId('home-egg-stock');
if (await birth.count()) {
  await birth.click();
  await page.waitForTimeout(700);
  await shot('home-birth-390.png');
  log.push(await grab('生蛋记录'));
}

// Collection: stud matrix view
await page.getByRole('button', { name: '收集', exact: true }).click();
await page.waitForTimeout(500);
const stud = page.getByRole('button', { name: '种公', exact: true });
if (await stud.count()) {
  await stud.click();
  await page.waitForTimeout(700);
  await shot('collection-studs-390.png');
  log.push(await grab('种公'));
}

// Exchange tab and nearby (post login page)
await page.getByRole('button', { name: '换蛋', exact: true }).click();
await page.waitForTimeout(500);
await shot('exchange-390.png');
log.push(await grab('换蛋2'));

// Profile lower part (settings) via scroll
await page.getByRole('button', { name: '我的', exact: true }).click();
await page.waitForTimeout(500);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(300);
await shot('my-settings-390.png');

writeFileSync(join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'capture', `capture-main-log-${LOG_SUFFIX}.json`), JSON.stringify(log, null, 2));
console.log(JSON.stringify({ outcome, pages: log.map((l) => ({ key: l.key, len: l.text?.length ?? 0 })) }));
await browser.close();
