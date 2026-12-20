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
const catalogVersion = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'catalog.gen.json'), 'utf8')).dataVersion;

const parent = (id, gameId, nature, body = '大块头') => ({ id, gameId, name: id, nature, body, voice: '婉转声', voiceDb: 100, heightPercent: 99, weightPercent: 99, individualBonuses: [] });
const egg = (id, overrides = {}) => ({
  id, accountId: 'A', gameAccountKey: 'uid:1001', accountName: '甲的大号', eggGameId: 3003,
  nature: '胆小', body: '大块头', voice: '婉转声', provenance: 'self-bred', confidence: 'manual',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag', labelSource: 'manual',
  heightCm: 31, weightGrams: 18800, ...overrides,
});
const snap = (id, overrides = {}) => {
  const e = egg(id, overrides);
  return { ...e, accountId: undefined, gameAccountKey: 'uid:seller', accountName: undefined };
};
const now = Date.UTC(2026, 11, 20, 0, 30);
const eShelf = egg('e-shelf', { greenNest: true, listed: true });
const ePending = egg('e-pending', { eggGameId: 3001, nature: '', body: 'unknown', voice: 'unknown', heightCm: 33, weightGrams: 20100, labelSource: 'unknown', confidence: 'unknown' });
const eOther = egg('e-other', { eggGameId: 3003, nature: '认真', listed: false });
const eRole2 = egg('e-role2', { gameAccountKey: 'uid:1002', accountName: '甲的小号', eggGameId: 3453, nature: '大胆', body: '小不点' });
const eOrderB = snap('order-egg-b', { eggGameId: 3002, nature: '胆小', body: '大块头' });
const eOrderC = snap('order-egg-c', { eggGameId: 3003, nature: '胆小', body: '大块头' });

const state = {
  demands: [],
  eggs: [eShelf, ePending, eOther, eRole2],
  trades: [],
  watermarks: {},
  orders: {},
  birthLog: [],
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

const listing = (id, accountId, sellerName, price, eggSnapshot, eggKey, createdAt) => ({
  id, accountId, eggKey, eggSnapshot, price, status: 'active', createdAt, updatedAt: createdAt, sellerName,
});
const listings = [
  listing('l-own', 'A', '阿甲', 88, eShelf, 'e-shelf', now - 3600_000),
  listing('l-b', 'B', '阿乙', 60, snap('l-b', { eggGameId: 3002, nature: '胆小', body: '大块头' }), 'l-b', now - 7200_000),
  listing('l-c', 'C', '阿丙', 45, snap('l-c', { eggGameId: 3001, nature: '认真', body: '小不点' }), 'l-c', now - 5000_000),
  listing('l-d', 'D', '阿丁', 160, snap('l-d', { eggGameId: 3003, nature: '胆小', body: '大块头' }), 'l-d', now - 1800_000),
  listing('l-e', 'E', '阿戊', 28, snap('l-e', { eggGameId: 3453, nature: '大胆', body: '小不点' }), 'l-e', now - 900_000),
];
const order = (id, over, extra) => ({
  id, listingId: 'l-' + id, buyerAccountId: 'A', sellerAccountId: 'B', price: 60, status: 'settling',
  createdAt: now - 9000_000, shippedAt: null, remindCount: 0, completedAt: null, cancelledAt: null,
  eggKey: 'order-egg-' + id, eggSnapshot: eOrderB, listingStatus: 'ordered',
  buyerName: '阿甲', sellerName: '阿乙', side: 'buy', ...over, ...extra,
});
const orders = [
  order('o1', { status: 'shipped', shippedAt: now - 3600_000, remindCount: 1, price: 60, eggKey: 'order-egg-b', eggSnapshot: eOrderB, side: 'buy', sellerAccountId: 'B', sellerName: '阿乙' }),
  order('o2', { status: 'settling', price: 88, eggKey: 'order-egg-c', eggSnapshot: eOrderC, side: 'sell', sellerAccountId: 'A', sellerName: '阿甲', buyerAccountId: 'C', buyerName: '阿丙', listingId: 'l-own-c', createdAt: now - 1800_000 }),
];
const ledger = [
  { id: 'p-init', delta: 100, kind: 'initial', refId: null, createdAt: now - 9 * 86400_000 },
  { id: 'p-sign1', delta: 50, kind: 'signin', refId: null, createdAt: now - 86400_000 },
  { id: 'p-sell', delta: 88, kind: 'sell', refId: 'o2', createdAt: now - 1200_000 },
  { id: 'p-buy', delta: -60, kind: 'buy', refId: 'o1', createdAt: now - 9000_000 },
];
const points = { available: 540, settling: 60 };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.addInitScript((arg) => {
  if (sessionStorage.getItem('guideInit')) return;
  sessionStorage.setItem('guideInit', '1');
  localStorage.clear();
  localStorage.setItem('roco.changelogSeen', arg.changelog);
  for (const s of ['start', 'dashboard', 'home', 'collection', 'groups', 'profile', 'nearby']) localStorage.setItem('roco.tourSeen.' + s, '8');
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
  if (path === '/api/collection-groups/g1/egg-matching' && method === 'GET') return json(route, { version: 3, state });
  if (path === '/api/collection-groups/g1/tasks') return json(route, { ok: true, targetRevision: 0, confirmed: true, pendingMemberIds: [], tasks: [] });
  if (path === '/api/collection-groups/g1/demands') return json(route, { ok: true, demands: [] });
  if (path === '/api/mother-groups' || path === '/api/mother-groups/g1') return json(route, path.endsWith('/g1') ? { group, members: detail.members } : { groups: [{ id: 'g1', name: '周末互换', ownerAccountId: 'A', memberCount: 2 }] });
  if (path === '/api/me') return json(route, { accountId: 'A', username: '阿甲', snapshot: null, createdAt: Date.now() });
  if (path === '/api/points' && method === 'GET') return json(route, { ok: true, points });
  if (path === '/api/points/ledger' && method === 'GET') return json(route, { ok: true, ledger });
  if (path === '/api/market/listings' && method === 'GET') return json(route, { ok: true, listings });
  if (path === '/api/market/orders' && method === 'GET') return json(route, { ok: true, orders });
  if (path === '/api/home-pairs') return json(route, { ok: true, pairs: [] });
  return json(route, { ok: true });
});

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1800);
const hideAnn = async () => page.addStyleTag({ content: '#ma-root{display:none!important}' });
await hideAnn();
await page.waitForTimeout(700);

const log = [];
const shot = async (name) => page.screenshot({ path: join(OUT, PREFIX + name), fullPage: false });
const grab = async (key) => ({ key, text: (await page.locator('body').innerText()).replace(/\n{2,}/g, '\n').slice(0, 2200) });

await page.evaluate(() => window.scrollTo(0, 0));
await shot('hub-390.png');
log.push(await grab('换蛋入口'));

const marketTab = page.getByTestId('egg-hub-tab-market');
if (await marketTab.count()) {
  await marketTab.click();
  await page.waitForTimeout(900);
  await shot('market-390.png');
  log.push(await grab('集市'));
  const card = page.getByText('火花', { exact: true }).first();
  if (await card.count()) {
    await card.click();
    await page.waitForTimeout(700);
    await shot('market-expanded-390.png');
    log.push(await grab('集市展开'));
    const close = page.getByRole('button', { name: '关闭', exact: true });
    if (await close.count()) await close.click().catch(() => {});
    else await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(450);
  }
}
const shelfEntry = page.getByTestId('egg-hub-entry-shelf');
if (await shelfEntry.count()) {
  await shelfEntry.click();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('shelf-390.png');
  log.push(await grab('货架'));
}
const ordersEntry = page.getByTestId('egg-hub-entry-orders');
if (await ordersEntry.count()) {
  await ordersEntry.click();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('orders-390.png');
  log.push(await grab('订单'));
}
const stockEntry = page.getByTestId('egg-hub-entry-stock');
if (await stockEntry.count()) {
  await stockEntry.click();
  await page.waitForTimeout(850);
  const onlyTradable = page.getByTestId('egg-stock-only-tradable');
  if (await onlyTradable.count()) { await onlyTradable.click().catch(() => {}); await page.waitForTimeout(450); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('eggstock-390.png');
  log.push(await grab('蛋仓'));
  const accountBtn = page.getByTestId('egg-store-account-button');
  if (await accountBtn.count()) {
    await accountBtn.click();
    await page.waitForTimeout(450);
    await shot('eggstock-roles-390.png');
    log.push(await grab('蛋仓角色'));
    await page.keyboard.press('Escape').catch(() => {});
  } else {
    log.push({ key: '蛋仓角色', text: 'no egg-store-account-button' });
  }
}

writeFileSync(join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20', 'capture', `capture-v2-exchange-log-${LOG_SUFFIX}.json`), JSON.stringify(log, null, 2));
console.log(JSON.stringify({ pages: log.map((l) => ({ key: l.key, len: l.text?.length ?? 0 })) }));
await browser.close();
