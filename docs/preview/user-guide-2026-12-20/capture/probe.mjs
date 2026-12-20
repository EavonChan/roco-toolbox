import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = process.cwd();
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5311';
const mk = (file, extra = {}) => {
  const j = JSON.parse(readFileSync(join(ROOT, 'src', 'domain', '__fixtures__', file), 'utf8'));
  Object.assign(j.meta, extra);
  return j;
};
const one = mk('backup-sample.json', { playerName: '示例玩家' });
const two = mk('backup-breed-pair.json', { playerName: '火花小号' });
one.meta.home = {
  schemaVersion: 1, gameId: '1000001', capturedAt: '2026-12-19T12:00:00.000Z', homeLevel: 2, roomLevel: 3,
  couplesStale: false, snapshotKind: 'full',
  residents: [
    { instanceId: '1101', baseId: '2201', furnitureGuid: '8801', actorId: '7001', name: '机械方方', nature: '大胆', gender: '母',
      nest: { furnitureGuid: '8801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', roomName: '一楼' } },
    { instanceId: '1102', baseId: '2202', furnitureGuid: '8802', actorId: '7002', name: '火花', nature: '固执', gender: '公',
      nest: { furnitureGuid: '8802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', roomName: '一楼' } },
  ],
  nests: [
    { furnitureGuid: '8801', configId: 1001071, nestType: 'ordinary', nestName: '普通小窝', residentIds: ['1101'], roomName: '一楼' },
    { furnitureGuid: '8802', configId: 1001072, nestType: 'academy', nestName: '学院小窝', residentIds: ['1102'], roomName: '一楼' },
  ],
  layEggCouples: [{ femaleActorId: '7001', maleActorIds: ['7002'] }],
  sceneEggs: [],
};
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.addInitScript((changelog) => {
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', changelog);
  for (const s of ['start','dashboard','home','collection','groups','profile','nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
}, JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id);
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(700);
const ingest = async (name, obj) => {
  const url = 'https://roco-share.invalid/guide/' + name;
  await page.route(url, (r) => r.fulfill({ status: 200, contentType: 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(obj) }));
  await page.evaluate((u) => { window.__rocoPendingShare = { kind: 'capture', name: 'backup.json', url: u }; window.dispatchEvent(new Event('roco-share')); }, url);
  await page.waitForTimeout(1500);
  await page.unroute(url);
  return page.getByTestId('import-outcome').innerText().catch(() => 'no-outcome');
};
console.log('ingest1', await ingest('one.json', one));
console.log('ingest2', await ingest('two.json', two));
await page.getByRole('button', { name: '看板', exact: true }).click();
await page.waitForTimeout(600);
const grade = page.getByTestId('dashboard-target-grade-大婉');
console.log('grade count', await grade.count());
if (await grade.count()) { await grade.click(); await page.waitForTimeout(900); }
console.log('--- dashboard text ---');
console.log((await page.locator('body').innerText()).replace(/\n{2,}/g, '\n').slice(0, 2600));
await page.screenshot({ path: join(tmpdir(), 'guide-probe-dashboard.png') });
await browser.close();
