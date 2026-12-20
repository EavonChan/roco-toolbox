import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = process.cwd();
const OUT = process.env.SHOT_OUT || join(tmpdir(), 'guide-nearby');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5311';
const PREFIX = process.env.SHOT_PREFIX || 'v2-';
mkdirSync(OUT, { recursive: true });
const changelogId = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;

const now = Date.now();
const baseX = 510000, baseY = 612000;
const pet = (key, petId, name, over = {}) => ({
  key, cfgId: petId, petId, name, level: 38, voiceDb: 100,
  weightPct: 97.6, heightPct: 98.4, kinds: [], rare: false, alertReason: null, distanceM: null,
  nature: '开朗', gender: '公', pos: { x: baseX + 5000, y: baseY - 3000, z: 0 }, ...over,
});
const snapshot = {
  session: 'guide-nearby-1', scene: 10003,
  pets: [
    pet('pet-1', 3001, '喵喵', { kinds: ['big', 'high'], rare: true, alertReason: '目标出现', pos: { x: baseX + 5600, y: baseY - 3200, z: 0 } }),
    pet('pet-2', 3003, '火花', { kinds: ['big', 'high'], rare: true, alertReason: '目标出现', nature: '胆小', gender: '母', pos: { x: baseX - 4200, y: baseY + 5100, z: 0 } }),
    pet('pet-3', 3002, '水蓝蓝', { kinds: [], rare: false, alertReason: null, level: 34, voiceDb: 62, nature: '胆小', gender: '母', pos: { x: baseX + 2100, y: baseY + 2600, z: 0 } }),
    pet('pet-4', 3011, '恶魔狼', { kinds: ['small', 'low'], rare: true, alertReason: null, level: 45, voiceDb: 55, nature: '固执', pos: { x: baseX - 6800, y: baseY - 5400, z: 0 } }),
    pet('pet-5', 3200, '机械方方', { kinds: ['big'], rare: true, alertReason: null, level: 41, voiceDb: 100, nature: '大胆', gender: '母', pos: { x: baseX + 7900, y: baseY + 6100, z: 0 } }),
    pet('pet-6', 3453, '鸭吉吉', { kinds: [], rare: false, alertReason: null, level: 30, voiceDb: 72, nature: '固执', pos: { x: baseX - 1500, y: baseY - 7200, z: 0 } }),
  ],
  self: { x: baseX, y: baseY }, selfHeading: 30, estimatedSelf: { x: baseX, y: baseY }, selfAt: now, selfSource: 'packet',
  encounter: {
    guardName: '龙棋士', rewardPetId: 3001, rewardName: '喵喵', level: 41, natureId: 1, natureConfirmed: true,
    nature: '开朗', gender: '公', height: 65, weight: 27000, heightPct: 2, weightPct: 3, bodyKinds: ['small'], voiceDb: 60,
  },
  updatedAt: now,
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.addInitScript((arg) => {
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', arg.changelog);
  for (const s of ['start', 'dashboard', 'home', 'collection', 'groups', 'profile', 'nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
  localStorage.setItem('roco.nearbyFilter', 'all');
  localStorage.setItem('roco.nearbyTargets', JSON.stringify([3003, 3001]));
  localStorage.setItem('roco.battleTarget', JSON.stringify({ natures: ['开朗'], gender: '', voices: [], bodies: [], mode: 'any' }));
  localStorage.setItem('roco.captureFocus', 'nearby');
  localStorage.setItem('roco.lastTab', 'profile');
}, { changelog: changelogId });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1400);
const hideAnn = async () => page.addStyleTag({ content: '#ma-root{display:none!important}' });
await hideAnn();

// 注入当前页附近快照（与采集桥同源，仅用于示例截图）
await page.evaluate(async (snap) => {
  const mod = await import('/src/collector/nearbyStore.ts');
  mod.writeNearbySnapshot(snap);
}, snapshot);
await page.waitForTimeout(500);

const log = [];
const shot = async (name) => page.screenshot({ path: join(OUT, PREFIX + name), fullPage: false });
const grab = async (key) => ({ key, text: (await page.locator('body').innerText()).replace(/\n{2,}/g, '\n').slice(0, 2200) });

// 我的：附近卡（带数据）
await page.getByTestId('profile-nearby-card').scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
await shot('my-nearby-390.png');
log.push(await grab('我的附近卡'));

// 进完整列表 → 附近页
await page.getByTestId('profile-nearby-more').click();
await page.waitForTimeout(900);
await hideAnn();
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(350);
await shot('nearby-top-390.png');
log.push(await grab('附近顶'));

// 地图/列表区域
const filters = page.locator('[data-tour="nearby-filters"]').first();
if (await filters.count()) {
  await filters.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
} else {
  await page.evaluate(() => window.scrollTo(0, 420));
  await page.waitForTimeout(500);
}
await shot('nearby-map-390.png');
log.push(await grab('附近地图'));

// 返回我的，切到战斗模式后进入附近页 → 战斗采集卡
await page.getByRole('button', { name: '我的', exact: true }).click();
await page.waitForTimeout(650);
const battleMode = page.getByTestId('profile-nearby-mode-battle');
if (await battleMode.count()) {
  await battleMode.click();
  await page.waitForTimeout(250);
  const more = page.getByTestId('profile-nearby-more');
  if (await more.count()) await more.click();
  await page.waitForTimeout(900);
  await hideAnn();
  const battleCard = page.getByTestId('nearby-battle-card');
  if (await battleCard.count()) {
    await battleCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(550);
    await shot('nearby-battle-390.png');
    log.push(await grab('战斗采集'));
  }
}

writeFileSync(join(OUT, 'capture-v2-nearby-log.json'), JSON.stringify(log, null, 2));
console.log(JSON.stringify({ out: OUT, pages: log.map((l) => ({ key: l.key, len: l.text?.length ?? 0 })) }));
await browser.close();
