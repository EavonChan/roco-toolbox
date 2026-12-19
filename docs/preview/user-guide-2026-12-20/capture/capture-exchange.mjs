import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const OUT = join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'assets');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5311';
const PREFIX = process.env.SHOT_PREFIX || '';
const LOG_SUFFIX = process.env.LOG_SUFFIX || 'local';
const changelogId = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'changelog.json'), 'utf8')).entries[0].id;
const catalogVersion = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'catalog.gen.json'), 'utf8')).dataVersion;

const parent = (id, gameId, nature, body = '大块头') => ({ id, gameId, name: id, nature, body, voice: '婉转声' });
const egg = (id, overrides = {}) => ({
  id, accountId: 'A', gameAccountKey: 'uid:1001', accountName: '甲的大号', eggGameId: 3003,
  nature: '平和', body: '大块头', voice: '婉转声', provenance: 'self-bred', confidence: 'manual',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag', labelSource: 'manual',
  heightCm: 31, weightGrams: 18800, ...overrides,
});
const birth = (id, eggGameId, mother, father, overrides = {}) => ({
  id, accountId: 'A', gameAccountKey: 'uid:1001', eggGameId, nestKey: `nest-${id}`,
  parents: { mother, fathers: [father] }, greenNest: false,
  firstSeenAt: Date.UTC(2026, 11, 6, 6, 30), lastConfirmedAt: Date.UTC(2026, 11, 6, 7, 0),
  takenAt: Date.UTC(2026, 11, 6, 7, 0), takenAtSource: 'patrol', takenAtApprox: true, ...overrides,
});
const state = {
  demands: [],
  eggs: [
    egg('e-annotated', { greenNest: true }),
    egg('e-pending', { eggGameId: 3003, nature: '', voice: 'unknown', heightCm: 33, weightGrams: 20100, labelSource: 'unknown', confidence: 'unknown' }),
    egg('e-chuanwo', { eggGameId: 3002, nature: '平和', provenance: 'external', chuanwo: true }),
  ],
  trades: [],
  watermarks: {},
  orders: {},
  birthLog: [
    birth('b1', 3003, parent('火花母', 3003, '平和'), parent('火神父', 3006, '平和'), { takenAtSource: 'capture', takenAtApprox: false }),
    birth('b2', 3002, parent('水蓝蓝母', 3002, '冷静'), parent('水灵父', 3005, '冷静'), { greenNest: true }),
  ],
};
const group = {
  id: 'g1', name: '周末互换', ownerAccountId: 'A', createdAt: 1_760_000_000_000, groupType: 'mother',
  targetRevision: 0, resourceEpoch: 1, targetReady: true,
  target: { kind: 'mother', criteriaId: 'all-mothers-v4-perfect', mode: 'perfect', bodies: ['大块头'], voices: ['+100'], catalogVersion },
};
const detail = {
  group,
  members: [
    { accountId: 'A', displayName: '阿甲', joinedAt: 1, resourceRevision: 1, resource: null, studResource: null },
    { accountId: 'B', displayName: '阿乙', joinedAt: 2, resourceRevision: 0, resource: null, studResource: null },
  ],
};
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.addInitScript((arg) => {
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', arg.changelog);
  for (const s of ['start','dashboard','home','collection','groups','profile','nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
  localStorage.setItem('roco.accountId', 'A');
  localStorage.setItem('roco.deviceToken', 'mock-token');
  localStorage.setItem('roco.collectionGroups:A', JSON.stringify({ mode: 'group', personalType: 'mother', lastGroupIds: { mother: 'g1' }, inviteCodes: {} }));
  localStorage.setItem('roco.lastTab', 'swap');
}, { changelog: changelogId });

await page.route('https://roco-toolbox.pages.dev/api/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const path = url.pathname;
  const method = req.method();
  if (path === '/api/collection-groups' && method === 'GET') return json(route, { ok: true, groups: [{ id: 'g1', name: '周末互换', ownerAccountId: 'A', memberCount: 2, groupType: 'mother', targetRevision: 0, targetReady: true }] });
  if (path === '/api/collection-groups/g1' && method === 'GET') return json(route, { ok: true, ...detail });
  if (path === '/api/collection-groups/g1/version' && method === 'GET') return json(route, { ok: true, detail: 'd1', demands: 'm1', tasks: 't0' });
  if (path === '/api/collection-groups/g1/egg-matching') return json(route, { version: 3, state });
  if (path === '/api/collection-groups/g1/tasks') return json(route, { ok: true, targetRevision: 0, confirmed: true, pendingMemberIds: [], tasks: [] });
  if (path === '/api/collection-groups/g1/demands') return json(route, { ok: true, demands: [] });
  if (path === '/api/mother-groups' || path === '/api/mother-groups/g1') return json(route, path.endsWith('/g1') ? { group, members: detail.members } : { groups: [{ id: 'g1', name: '周末互换', ownerAccountId: 'A', memberCount: 2 }] });
  if (path === '/api/me') return json(route, { accountId: 'A', username: '阿甲', snapshot: null, createdAt: Date.now() });
  if (path === '/api/points') return json(route, { ok: true, available: 1240, pending: 0, signedToday: false, toShip: 0, toConfirm: 0 });
  if (path === '/api/points/ledger') return json(route, { ok: true, items: [] });
  if (path.startsWith('/api/market/listings')) return json(route, { ok: true, listings: [] });
  if (path.startsWith('/api/market/orders')) return json(route, { ok: true, orders: [] });
  return json(route, { ok: true });
});

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await page.addStyleTag({ content: '#ma-root{display:none!important}' });
await page.waitForTimeout(800);
await page.screenshot({ path: join(OUT, 'exchange-390.png') });
const text = (await page.locator('body').innerText()).replace(/\n{2,}/g, '\n').slice(0, 1200);
// try market tab
const marketTab = page.getByTestId('egg-hub-tab-market');
if (await marketTab.count()) {
  await marketTab.click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(OUT, PREFIX + 'exchange-market-390.png') });
}
writeFileSync(join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'capture', `capture-exchange-log-${LOG_SUFFIX}.txt`), text);
console.log(text);
await browser.close();
