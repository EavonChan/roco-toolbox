import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const OUT = process.env.SHOT_OUT || join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'assets');
const BASE = process.env.BASE_URL || 'https://roco-toolbox.pages.dev';
const PREFIX = process.env.SHOT_PREFIX || 'v2-';
const LOG_SUFFIX = process.env.LOG_SUFFIX || 'v2';
mkdirSync(OUT, { recursive: true });
const changelogId = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;

const load = (file) => JSON.parse(readFileSync(join(ROOT, 'src', 'domain', '__fixtures__', file), 'utf8'));
const account1 = load('backup-sample.json');
account1.meta.playerName = '示例玩家';
account1.meta.home = {
  schemaVersion: 1, gameId: '1000001', capturedAt: '2026-12-20T00:10:00.000Z', homeLevel: 2, roomLevel: 3,
  couplesStale: false, snapshotKind: 'full',
  residents: [
    { instanceId: '1101', baseId: '2201', furnitureGuid: '8801', actorId: '7001', name: '火花', nature: '胆小', gender: '母',
      nest: { furnitureGuid: '8801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', roomName: '一楼' } },
    { instanceId: '1102', baseId: '2202', furnitureGuid: '8802', actorId: '7002', name: '火神', nature: '认真', gender: '公',
      nest: { furnitureGuid: '8802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', roomName: '一楼' } },
  ],
  nests: [
    { furnitureGuid: '8801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', residentIds: ['1101'], roomName: '一楼' },
    { furnitureGuid: '8802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', residentIds: ['1102'], roomName: '一楼' },
  ],
  layEggCouples: [{ femaleActorId: '7001', maleActorIds: ['7002'] }],
  sceneEggs: [{ actorId: '7009', furnitureGuid: '8801', npcConfigId: 301 }],
};
const account2 = load('backup-breed-pair.json');
account2.meta.playerName = '火花小号';
account2.meta.home = {
  schemaVersion: 1, gameId: '5550001', capturedAt: '2026-12-20T00:12:00.000Z', homeLevel: 3, roomLevel: 2,
  couplesStale: false, snapshotKind: 'full',
  residents: [
    { instanceId: '2101', baseId: '2301', furnitureGuid: '9801', actorId: '8001', name: '火花', nature: '胆小', gender: '母',
      nest: { furnitureGuid: '9801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', roomName: '一楼' } },
    { instanceId: '2102', baseId: '2302', furnitureGuid: '9802', actorId: '8002', name: '火神', nature: '认真', gender: '公',
      nest: { furnitureGuid: '9802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', roomName: '一楼' } },
  ],
  nests: [
    { furnitureGuid: '9801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', residentIds: ['2101'], roomName: '一楼' },
    { furnitureGuid: '9802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', residentIds: ['2102'], roomName: '一楼' },
  ],
  layEggCouples: [{ femaleActorId: '8001', maleActorIds: ['8002'] }],
  sceneEggs: [],
};
const account3 = load('backup-breed-pair.json');
account3.meta.gameId = 6660001;
account3.meta.playerName = '水蓝小号';
account3.collections.petBackpack.items.forEach((item, i) => {
  item.id = 'capture_6660001_' + (i + 1);
  item.speciesPetId = 3002; item.name = '水蓝蓝';
  item.nature = item.gender === '母' ? '胆小' : '认真';
  item.natureId = item.gender === '母' ? 7 : 5;
  item.voiceDb = 100; item.medalBody = '大块头';
  item.weightPercent = item.gender === '母' ? 97.0 : 96.4;
});
account3.meta.home = {
  schemaVersion: 1, gameId: '6660001', capturedAt: '2026-12-20T00:14:00.000Z', homeLevel: 2, roomLevel: 2,
  couplesStale: false, snapshotKind: 'full',
  residents: [
    { instanceId: '3101', baseId: '3301', furnitureGuid: '9901', actorId: '9001', name: '水蓝蓝', nature: '胆小', gender: '母',
      nest: { furnitureGuid: '9901', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', roomName: '一楼' } },
    { instanceId: '3102', baseId: '3302', furnitureGuid: '9902', actorId: '9002', name: '水灵', nature: '认真', gender: '公',
      nest: { furnitureGuid: '9902', configId: 1001072, nestType: 'academy', nestName: '学院小窝', roomName: '一楼' } },
  ],
  nests: [
    { furnitureGuid: '9901', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', residentIds: ['3101'], roomName: '一楼' },
    { furnitureGuid: '9902', configId: 1001072, nestType: 'academy', nestName: '学院小窝', residentIds: ['3102'], roomName: '一楼' },
  ],
  layEggCouples: [{ femaleActorId: '9001', maleActorIds: ['9002'] }],
  sceneEggs: [],
};
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.addInitScript((changelog) => {
  if (sessionStorage.getItem('guideInit')) return;
  sessionStorage.setItem('guideInit', '1');
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', changelog);
  for (const s of ['start', 'dashboard', 'home', 'collection', 'groups', 'profile', 'nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
}, changelogId);
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);
const hideAnn = async () => page.addStyleTag({ content: '#ma-root{display:none!important}' });
await hideAnn();

const ingest = async (name, obj) => {
  const url = 'https://roco-share.invalid/guide/' + name;
  await page.route(url, (r) => r.fulfill({ status: 200, contentType: 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(obj) }));
  await page.evaluate((u) => { window.__rocoPendingShare = { kind: 'capture', name: 'backup.json', url: u }; window.dispatchEvent(new Event('roco-share')); }, url);
  await page.waitForTimeout(1600);
  await page.unroute(url);
  return page.getByTestId('import-outcome').innerText().catch(() => 'no-outcome');
};
const outcome1 = await ingest('guide-account-1.json', account1);
const outcome2 = await ingest('guide-account-2.json', account2);
const outcome3 = await ingest('guide-account-3.json', account3);
const shot = async (name) => page.screenshot({ path: join(OUT, PREFIX + name), fullPage: false });
const grab = async (key) => ({ key, text: (await page.locator('body').innerText()).replace(/\n{2,}/g, '\n').slice(0, 2600) });
const log = [{ key: 'ingest', text: `${outcome1} | ${outcome2}` }];

await shot('my-2acct-390.png');
log.push(await grab('我的2号'));

// 看板：选目标组合“大婉”（大块头 + 婉转声）后才会出现配窝槽位
await page.getByRole('button', { name: '看板', exact: true }).click();
await page.waitForTimeout(600);
await hideAnn();
const grade = page.getByTestId('dashboard-target-grade-大婉');
if (await grade.count()) { await grade.click(); await page.waitForTimeout(900); }
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(250);
await shot('dashboard-top-390.png');
log.push(await grab('看板顶'));

await page.evaluate(() => window.scrollTo(0, 420));
await page.waitForTimeout(550);
await shot('dashboard-pair-390.png');log.push(await grab('看板配窝'));

// 家园：账号切换器展开
await page.getByRole('button', { name: '家园', exact: true }).click();
await page.waitForTimeout(700);
await hideAnn();
await page.evaluate(() => window.scrollTo(0, 0));
await shot('home-390.png');
log.push(await grab('家园'));
const homeSwitcher = page.getByTestId('home-account-summary').first();
if (await homeSwitcher.count()) {
  await homeSwitcher.click();
  await page.waitForTimeout(450);
  await shot('home-accounts-390.png');
  log.push(await grab('家园切号'));
  await page.keyboard.press('Escape').catch(() => {});
  await page.mouse.click(10, 400).catch(() => {});
  await page.waitForTimeout(250);
}

// 收集 → 母本：只筛主号，这样跨号可补的缺口才会显示
await page.evaluate(() => localStorage.setItem('roco.excludedAccounts', JSON.stringify(['火花小号', '水蓝小号'])));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1100);
await hideAnn();
await page.getByRole('button', { name: '收集', exact: true }).click();
await page.waitForTimeout(500);
await page.getByTestId('collection-kind-mothers').click();
await page.waitForTimeout(750);
await hideAnn();
await page.evaluate(() => window.scrollTo(0, 0));
await shot('mother-list-390.png');
log.push(await grab('母本列表'));

const fillable = page.locator('[data-testid="mother-chain-row"][data-mother-status="fillable"]').first();
if (await fillable.count()) {
  await fillable.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  const card = fillable.locator('[role="button"]').first();
  if (await card.count()) await card.click({ position: { x: 28, y: 28 } });
  else await fillable.click({ position: { x: 28, y: 28 } });
  await page.waitForTimeout(800);
  const dialogOpen = await page.getByTestId('gap-fill-dialog').count();
  await hideAnn();
  await shot('gap-dialog-390.png');
  log.push({ key: '怎么补', text: 'dialogOpen=' + dialogOpen + '\n' + (await page.locator('body').innerText()).replace(/\n{2,}/g, '\n').slice(-1600) });
  const close = page.getByTestId('gap-fill-close');
  if (await close.count()) await close.click().catch(() => {});
  await page.waitForTimeout(300);
}
// 收集 → 种公矩阵
const studTab = page.getByTestId('collection-kind-studs');
if (await studTab.count()) {
  await studTab.click();
  await page.waitForTimeout(700);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('studs-matrix-390.png');
  log.push(await grab('种公矩阵'));
}

// 我的设置尾部
await page.getByRole('button', { name: '我的', exact: true }).click();
await page.waitForTimeout(600);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(350);
await shot('my-settings-390.png');
log.push(await grab('我的设置'));

writeFileSync(join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'capture', `capture-v2-main-log-${LOG_SUFFIX}.json`), JSON.stringify(log, null, 2));
console.log(JSON.stringify({ outcome1, outcome2, outcome3, pages: log.map((l) => ({ key: l.key, len: l.text?.length ?? 0 })) }));
await browser.close();
