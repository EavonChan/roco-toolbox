// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { createDemand, type EggDemand } from '../../../src/shared/eggMatching';
import { asD1, openMarketDb, MARKET_M3_MIGRATION_SQL, type SqliteDatabase } from './testing/sqliteD1';
import {
  DEMAND_ALERT_DAILY_LIMIT,
  DEMAND_WATCH_CANDIDATE_SQL,
  DEMAND_WATCH_SCAN_LIMIT,
  demandAlertEventId,
  listDemandAlerts,
  notifyDemandWatchesForListing,
  syncDemandWatches,
} from './demandWatch';
import { cancelListing, createListing, updateListingPrice } from './store';
import { marketNotificationCurrent } from './events';
import { handleMarket } from './http';
import { sha256Hex, type Env } from '../util';

/**
 * T-20261223-03 · 换蛋集市 M3-A：需求到货/降价提醒（服务端订阅、匹配、去重、每日上限、桥接 outbox）。
 * 用真 SQLite 跑迁移与 store；不碰 QQ API。
 */

const NOW = Date.UTC(2026, 11, 23, 4, 0, 0); // 2026-12-23 12:00 Asia/Shanghai
const DAY = 24 * 3_600_000;
let seq = 0;

const snapshot = (over: Record<string, unknown> = {}) => ({
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  labelSource: 'manual',
  location: 'bag',
  status: 'available',
  kind: 'ordinary',
  gameAccountKey: 'uid:100001',
  ...over,
});

const listingInput = (over: Record<string, unknown> = {}) => ({
  accountId: 'acc-seller',
  eggKey: `egg-m3-${++seq}`,
  eggSnapshot: snapshot(),
  price: 30,
  now: NOW,
  ...over,
});

const demandOf = (over: Partial<Parameters<typeof createDemand>[0]> = {}): EggDemand =>
  createDemand({
    id: 'd1',
    groupId: 'g1',
    demanderAccountId: 'acc-buyer',
    eggGameId: 3001,
    natures: ['平和'],
    body: '大块头',
    voice: '婉转声',
    quantity: 1,
    ...over,
  });

function bindBot(db: SqliteDatabase): void {
  db.prepare(
    `INSERT OR IGNORE INTO egg_bot_bindings (group_id, qq_group_id, bot_id, binding_version, enabled, updated_at)
     VALUES ('g1', '1124313894', '2946301083', 'binding-1', 1, ?)`,
  ).run(NOW);
  db.prepare(
    `INSERT OR IGNORE INTO mother_group_members (group_id, account_id, display_name, joined_at)
     VALUES ('g1', 'acc-buyer', '买家阿乙', ?)`,
  ).run(NOW);
  db.prepare(
    `INSERT OR IGNORE INTO mother_group_accounts (group_id, game_account_key, member_account_id)
     VALUES ('g1', 'uid:200002', 'acc-buyer')`,
  ).run();
}

const sync = (db: SqliteDatabase, next: readonly EggDemand[], previous: readonly EggDemand[] = [], now = NOW) =>
  syncDemandWatches(asD1(db), 'g1', previous, next, now);

const create = (db: SqliteDatabase, over: Record<string, unknown> = {}, now = NOW) =>
  createListing(asD1(db), listingInput({ ...over, now }));

const alertCount = (db: SqliteDatabase, accountId = 'acc-buyer'): number =>
  Number(
    (db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts WHERE demander_account_id = ?').get(accountId) as { n: number }).n,
  );

describe('M3 迁移（additive / 可重复执行）', () => {
  test('新表 + 索引建好；同一份 SQL 连跑三次不报错、已有 watch/alert 不丢', async () => {
    const db = openMarketDb();
    expect(MARKET_M3_MIGRATION_SQL).toContain('CREATE TABLE IF NOT EXISTS market_demand_watches');
    expect(MARKET_M3_MIGRATION_SQL).toContain('CREATE TABLE IF NOT EXISTS market_demand_alerts');
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>()
      .map((row) => row.name);
    expect(tables).toContain('market_demand_watches');
    expect(tables).toContain('market_demand_alerts');

    await sync(db, [demandOf({ id: 'keep-watch', notifyEnabled: true, budgetPoints: 100 })]);
    await create(db);
    expect(alertCount(db)).toBe(1);
    expect(() => db.exec(MARKET_M3_MIGRATION_SQL)).not.toThrow();
    expect(() => db.exec(MARKET_M3_MIGRATION_SQL)).not.toThrow();
    expect(alertCount(db)).toBe(1);
    expect(
      Number((db.prepare("SELECT COUNT(*) AS n FROM market_demand_watches WHERE demand_id='keep-watch'").get() as { n: number }).n),
    ).toBe(1);
    db.close();
  });
});

describe('需求订阅匹配（AC-M3-02）', () => {
  test('命中：新上架且全部条件满足 + 预算内 → 站内记录 + 稳定 eventId + 桥接 outbox', async () => {
    const db = openMarketDb();
    bindBot(db);
    await sync(db, [demandOf({ notifyEnabled: true, budgetPoints: 100 })]);
    const listing = await create(db, { price: 80 });
    expect(alertCount(db)).toBe(1);

    const alerts = await listDemandAlerts(asD1(db), 'acc-buyer');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      id: demandAlertEventId('d1', listing.id, '80'),
      demandId: 'd1',
      listingId: listing.id,
      eggGameId: 3001,
      price: 80,
    });
    expect(alerts[0].eggName).toBeTruthy();
    expect(alerts[0].summary).toMatchObject({ nature: '平和', body: '大块头', voice: '婉转声' });
    // 只给需求人；不泄露卖家身份（账号 / 名字 / 游戏 UID 都不进提醒）
    expect(await listDemandAlerts(asD1(db), 'acc-seller')).toHaveLength(0);
    expect(await listDemandAlerts(asD1(db), 'acc-other')).toHaveLength(0);
    const alertJson = JSON.stringify(alerts);
    expect(alertJson).not.toContain('acc-seller');
    expect(alertJson).not.toContain('卖家阿甲');
    expect(alertJson).not.toContain('100001');

    const row = db.prepare('SELECT * FROM egg_patrol_notifications WHERE id = ?').get(alerts[0].id) as Record<string, unknown>;
    expect(row).toMatchObject({ side: 'market-demand-match', trade_id: listing.id, actor_id: 'acc-buyer', uid: '200002' });
    const payload = JSON.parse(String(row.payload_json)) as Record<string, any>;
    expect(payload).toMatchObject({
      kind: 'market.demand.match',
      eventId: alerts[0].id,
      demandId: 'd1',
      listingId: listing.id,
      eggGameId: 3001,
      price: 80,
    });
    expect(payload.uids).toEqual(['200002']);
    expect(payload.message).toContain('80');
    expect(JSON.stringify(payload)).not.toContain('100001');
    expect(JSON.stringify(payload)).not.toContain('acc-seller');
    expect(JSON.stringify(payload)).not.toContain('卖家阿甲');
    db.close();
  });

  test('筛选：物种 / 性格 / 体型兼容档 / 声音兼容档 / 绿窝 / 字段缺失', async () => {
    // 物种不同
    const a = openMarketDb();
    await sync(a, [demandOf({ notifyEnabled: true })]);
    await create(a, { eggSnapshot: snapshot({ eggGameId: 3002 }) });
    expect(alertCount(a)).toBe(0);
    a.close();

    // 性格不匹配
    const b = openMarketDb();
    await sync(b, [demandOf({ notifyEnabled: true, natures: ['固执'] })]);
    await create(b, {});
    expect(alertCount(b)).toBe(0);
    b.close();

    // 体型兼容档：大块头 ↔ 满体重；小不点 ↔ 零体重
    const c = openMarketDb();
    await sync(c, [demandOf({ notifyEnabled: true, body: '大块头', voice: '婉转声' })]);
    await create(c, { eggSnapshot: snapshot({ body: '满体重', voice: '+100' }) });
    expect(alertCount(c)).toBe(1);
    c.close();

    // 声音不匹配（粗嗓门需求只接受粗嗓门/-100）
    const d = openMarketDb();
    await sync(d, [demandOf({ notifyEnabled: true, voice: '粗嗓门' })]);
    await create(d, { eggSnapshot: snapshot({ voice: '婉转声' }) });
    expect(alertCount(d)).toBe(0);
    await create(d, { eggSnapshot: snapshot({ voice: '-100' }) });
    expect(alertCount(d)).toBe(1);
    d.close();

    // 绿窝：需求要绿窝，挂单 greenNest 缺失 / false 都不提醒；true 才提醒
    const e = openMarketDb();
    await sync(e, [demandOf({ notifyEnabled: true, greenNest: true })]);
    await create(e, { eggSnapshot: snapshot() });
    await create(e, { eggSnapshot: snapshot({ greenNest: false }) });
    expect(alertCount(e)).toBe(0);
    await create(e, { eggSnapshot: snapshot({ greenNest: true }) });
    expect(alertCount(e)).toBe(1);
    e.close();

    // 缺字段：需求设了条件而挂单缺字段 → 不误报；需求没设的条件不限
    // 上架资格本身会拒绝缺奖牌的蛋，这里直接调用匹配入口验证「不误报」。
    const f = openMarketDb();
    await sync(f, [demandOf({ notifyEnabled: true, natures: ['平和'], body: '大块头', voice: '婉转声' })]);
    const rawListing = (id: string, snap: Record<string, unknown>) => ({
      id,
      accountId: 'acc-seller',
      price: 30,
      kind: 'points' as const,
      eggSnapshot: snap,
      note: '',
      createdAt: NOW,
    });
    await notifyDemandWatchesForListing(asD1(f), rawListing('raw-nature', snapshot({ nature: undefined })), NOW);
    await notifyDemandWatchesForListing(asD1(f), rawListing('raw-body', snapshot({ body: undefined })), NOW);
    await notifyDemandWatchesForListing(asD1(f), rawListing('raw-voice', snapshot({ voice: undefined })), NOW);
    await notifyDemandWatchesForListing(asD1(f), rawListing('raw-game', snapshot({ eggGameId: undefined })), NOW);
    await notifyDemandWatchesForListing(asD1(f), rawListing('raw-string', snapshot({ body: 'not-a-medal' })), NOW);
    expect(alertCount(f)).toBe(0);
    // 需求没有设的条件（空性格 / 空体型 / 空声音）不因挂单缺字段而拒
    const g = openMarketDb();
    await sync(g, [demandOf({ notifyEnabled: true, natures: [], body: '', voice: '' })]);
    await notifyDemandWatchesForListing(asD1(g), rawListing('raw-open', snapshot({ nature: undefined, body: undefined, voice: undefined })), NOW);
    expect(alertCount(g)).toBe(1);
    g.close();
    f.close();
  });

  test('预算边界：0 只接受免费；100 接受 ≤100（含免费）；无预算不限价', async () => {
    // budget 0：付费 1 分不提醒，免费提醒
    const a = openMarketDb();
    await sync(a, [demandOf({ notifyEnabled: true, budgetPoints: 0 })]);
    await create(a, { price: 1 });
    expect(alertCount(a)).toBe(0);
    await create(a, { price: 0, kind: 'free' });
    expect(alertCount(a)).toBe(1);
    a.close();

    // budget 100：101 不提醒，100 提醒，免费也提醒（0 ≤ 100）
    const b = openMarketDb();
    await sync(b, [demandOf({ notifyEnabled: true, budgetPoints: 100 })]);
    await create(b, { price: 101 });
    expect(alertCount(b)).toBe(0);
    await create(b, { price: 100 });
    await create(b, { price: 0, kind: 'free' });
    expect(alertCount(b)).toBe(2);
    b.close();

    // 无预算：不限价，免费也匹配
    const c = openMarketDb();
    await sync(c, [demandOf({ notifyEnabled: true })]);
    await create(c, { price: 999 });
    await create(c, { price: 0, kind: 'free' });
    expect(alertCount(c)).toBe(2);
    c.close();
  });

  test('反向：自己的挂单 / 未开通知 / 撤回 / 成交 / 关闭通知 / 改预算立即停', async () => {
    // 自己的挂单不提醒
    const a = openMarketDb();
    await sync(a, [demandOf({ notifyEnabled: true })]);
    await create(a, { accountId: 'acc-buyer', eggSnapshot: snapshot({ gameAccountKey: 'uid:200002' }) });
    expect(alertCount(a)).toBe(0);
    a.close();

    // 未开 notify（旧需求 / 默认 false）不提醒
    const b = openMarketDb();
    const plain = demandOf({ id: 'plain' });
    expect(plain.notifyEnabled).not.toBe(true);
    await sync(b, [plain]);
    await create(b, {});
    expect(alertCount(b)).toBe(0);
    b.close();

    // 撤回后不再提醒（watch 置为 inactive）
    const c = openMarketDb();
    const active = demandOf({ id: 'withdraw-me', notifyEnabled: true });
    await sync(c, [active]);
    const withdrawn = { ...active, status: 'withdrawn' as const };
    await sync(c, [withdrawn], [active], NOW + 1000);
    await create(c, {});
    expect(alertCount(c)).toBe(0);
    expect(
      (c.prepare("SELECT active, notify_enabled FROM market_demand_watches WHERE demand_id='withdraw-me'").get() as Record<string, unknown>),
    ).toMatchObject({ active: 0, notify_enabled: 0 });
    c.close();

    // 成交（fulfilled）后不再提醒
    const d = openMarketDb();
    const openDemand = demandOf({ id: 'filled-me', notifyEnabled: true });
    await sync(d, [openDemand]);
    await sync(d, [{ ...openDemand, status: 'fulfilled', fulfilled: 1 }], [openDemand], NOW + 1000);
    await create(d, {});
    expect(alertCount(d)).toBe(0);
    d.close();

    // 关闭 notify 立即停
    const e = openMarketDb();
    const on = demandOf({ id: 'switch-me', notifyEnabled: true, budgetPoints: 100 });
    await sync(e, [on]);
    await sync(e, [{ ...on, notifyEnabled: undefined }], [on], NOW + 1000);
    await create(e, { price: 50 });
    expect(alertCount(e)).toBe(0);
    e.close();

    // 改预算立即停：预算降到 50 后 80 分不再提醒
    const f = openMarketDb();
    const wide = demandOf({ id: 'budget-me', notifyEnabled: true, budgetPoints: 100 });
    await sync(f, [wide]);
    await sync(f, [{ ...wide, budgetPoints: 50 }], [wide], NOW + 1000);
    await create(f, { price: 80 });
    expect(alertCount(f)).toBe(0);
    await create(f, { price: 50 });
    expect(alertCount(f)).toBe(1);
    f.close();
  });
});

describe('挂单改价 / 重新上架 / 去重 / 每日上限（AC-M3-03）', () => {
  test('超预算上架不提醒 → 降价进入预算提醒一次 → 同价重复不重复 → 再降价新档提醒 → 涨价不提醒', async () => {
    const db = openMarketDb();
    bindBot(db);
    await sync(db, [demandOf({ notifyEnabled: true, budgetPoints: 100 })]);
    const listing = await create(db, { price: 120 });
    expect(alertCount(db)).toBe(0);

    const lowered = await updateListingPrice(asD1(db), 'acc-seller', listing.id, 100, NOW + 1000);
    expect(lowered.price).toBe(100);
    expect(alertCount(db)).toBe(1);
    const firstId = demandAlertEventId('d1', listing.id, '100');
    expect((db.prepare('SELECT id FROM market_demand_alerts').get() as { id: string }).id).toBe(firstId);

    // 同一价格档重复触发: 手工再通知 / 改 note / 同价保存 都不新增
    await notifyDemandWatchesForListing(asD1(db), {
      id: listing.id,
      accountId: 'acc-seller',
      price: 100,
      kind: 'points',
      eggSnapshot: snapshot(),
      note: '',
      createdAt: listing.createdAt,
    }, NOW + 1500);
    await updateListingPrice(asD1(db), 'acc-seller', listing.id, 100, NOW + 1600);
    expect(alertCount(db)).toBe(1);

    // 继续降到 90：新价格档 → 再提醒一次
    await updateListingPrice(asD1(db), 'acc-seller', listing.id, 90, NOW + 2000);
    expect(alertCount(db)).toBe(2);
    expect(
      Number((db.prepare("SELECT COUNT(*) AS n FROM market_demand_alerts WHERE listing_id=? AND price=90").get(listing.id) as { n: number }).n),
    ).toBe(1);

    // 涨价到 95（仍 ≤ 预算）：不是降价，不产生新提醒
    await updateListingPrice(asD1(db), 'acc-seller', listing.id, 95, NOW + 3000);
    expect(alertCount(db)).toBe(2);
    db.close();
  });

  test('下架后重新上架（新 listing id）按新挂单再提醒一次；旧挂单的 eventId 不同', async () => {
    const db = openMarketDb();
    await sync(db, [demandOf({ notifyEnabled: true })]);
    const first = await create(db, { price: 30 });
    expect(alertCount(db)).toBe(1);
    await cancelListing(asD1(db), 'acc-seller', first.id, NOW + 1000);
    const second = await create(db, { price: 30, eggKey: listingInput().eggKey });
    expect(second.id).not.toBe(first.id);
    expect(alertCount(db)).toBe(2);
    const ids = db.prepare('SELECT id FROM market_demand_alerts ORDER BY created_at, id').all<{ id: string }>().map((r) => r.id);
    expect(ids).toContain(demandAlertEventId('d1', first.id, '30'));
    expect(ids).toContain(demandAlertEventId('d1', second.id, '30'));
    db.close();
  });

  test('同一需求人多个需求都匹配 → 各自一条；不同需求人各自收到', async () => {
    const db = openMarketDb();
    await sync(db, [
      demandOf({ id: 'multi-a', notifyEnabled: true }),
      demandOf({ id: 'multi-b', notifyEnabled: true, budgetPoints: 40 }),
    ]);
    const listing = await create(db, { price: 30 });
    expect(alertCount(db)).toBe(2);
    expect(alertCount(db, 'acc-seller')).toBe(0);
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts WHERE listing_id = ?').get(listing.id),
    ).toMatchObject({ n: 2 });
    db.close();
  });

  test('每日每账号上限 20：达到上限后不再新增，昨天的记录不占今天额度', async () => {
    expect(DEMAND_ALERT_DAILY_LIMIT).toBeLessThanOrEqual(20);
    expect(DEMAND_ALERT_DAILY_LIMIT).toBeGreaterThan(0);
    const seedAlerts = (db: SqliteDatabase, accountId: string, count: number, createdAt: number) => {
      const stmt = db.prepare(
        `INSERT INTO market_demand_alerts
           (id, demand_id, listing_id, demander_account_id, egg_game_id, price, price_band, listing_summary_json, created_at)
         VALUES (?, ?, ?, ?, 3001, 30, '30', '{}', ?)`,
      );
      for (let i = 0; i < count; i += 1) {
        stmt.run(`seed-${accountId}-${createdAt}-${i}`, `seed-demand-${i}`, `seed-listing-${i}`, accountId, createdAt);
      }
    };

    const db = openMarketDb();
    await sync(db, [demandOf({ notifyEnabled: true })]);
    seedAlerts(db, 'acc-buyer', DEMAND_ALERT_DAILY_LIMIT, NOW);
    const result = await notifyDemandWatchesForListing(asD1(db), {
      id: 'cap-listing',
      accountId: 'acc-seller',
      price: 30,
      kind: 'points',
      eggSnapshot: snapshot(),
      note: '',
      createdAt: NOW,
    }, NOW + 1000);
    expect(result.alerts).toBe(0);
    expect(alertCount(db)).toBe(DEMAND_ALERT_DAILY_LIMIT);
    db.close();

    // 昨天已满 20 条，今天仍可提醒（北京日界）
    const nextDayDb = openMarketDb();
    await sync(nextDayDb, [demandOf({ id: 'next-day', demanderAccountId: 'acc-other', notifyEnabled: true })]);
    seedAlerts(nextDayDb, 'acc-other', DEMAND_ALERT_DAILY_LIMIT, NOW - DAY);
    await create(nextDayDb, { price: 30 });
    expect(alertCount(nextDayDb, 'acc-other')).toBe(DEMAND_ALERT_DAILY_LIMIT + 1);
    nextDayDb.close();
  });

  test('outbox 重查：挂单下架 / 改价 / 需求关提醒后，未发送的桥接事件不再有效（站内记录保留）', async () => {
    const db = openMarketDb();
    bindBot(db);
    const demand = demandOf({ id: 'outbox', notifyEnabled: true });
    await sync(db, [demand]);
    const listing = await create(db, { price: 30 });
    expect(alertCount(db)).toBe(1);
    const row = db.prepare('SELECT payload_json FROM egg_patrol_notifications').get() as { payload_json: string };
    const payload = JSON.parse(row.payload_json) as Record<string, unknown>;
    expect(await marketNotificationCurrent(asD1(db), payload)).toBe(true);
    // 关联挂单下架 → 未发送的 QQ 桥接事件失效；站内记录仍在
    await cancelListing(asD1(db), 'acc-seller', listing.id, NOW + 1000);
    expect(await marketNotificationCurrent(asD1(db), payload)).toBe(false);
    expect(alertCount(db)).toBe(1);
    db.close();

    // 改价（新价格档）→ 旧价格的 outbox 事件失效
    const db2 = openMarketDb();
    bindBot(db2);
    await sync(db2, [demandOf({ id: 'outbox-2', notifyEnabled: true })]);
    await create(db2, { price: 30 });
    const oldPayload = JSON.parse(
      (db2.prepare('SELECT payload_json FROM egg_patrol_notifications LIMIT 1').get() as { payload_json: string }).payload_json,
    ) as Record<string, unknown>;
    const listing2 = db2.prepare('SELECT id FROM market_listings LIMIT 1').get() as { id: string };
    await updateListingPrice(asD1(db2), 'acc-seller', listing2.id, 25, NOW + 1000);
    expect(await marketNotificationCurrent(asD1(db2), oldPayload)).toBe(false);
    db2.close();

    // 需求关闭通知 → outbox 事件失效
    const db3 = openMarketDb();
    bindBot(db3);
    const on = demandOf({ id: 'outbox-3', notifyEnabled: true });
    await sync(db3, [on]);
    await create(db3, { price: 30 });
    const payload3 = JSON.parse(
      (db3.prepare('SELECT payload_json FROM egg_patrol_notifications LIMIT 1').get() as { payload_json: string }).payload_json,
    ) as Record<string, unknown>;
    await sync(db3, [{ ...on, notifyEnabled: undefined }], [on], NOW + 1000);
    expect(await marketNotificationCurrent(asD1(db3), payload3)).toBe(false);
    db3.close();
  });

  test('outbox 重查：需求编辑条件后旧挂单不再匹配 → 事件失效', async () => {
    const edits: Array<[string, Partial<EggDemand>]> = [
      ['eggGameId', { eggGameId: 3002 }],
      ['natures', { natures: ['固执'] }],
      ['body', { body: '小不点' }],
      ['voice', { voice: '粗嗓门' }],
      ['greenNest', { greenNest: true }],
    ];
    for (const [field, patch] of edits) {
      const db = openMarketDb();
      const base = demandOf({ id: `edit-${field}`, notifyEnabled: true, greenNest: false });
      await sync(db, [base]);
      const listing = await create(db, { price: 30 });
      expect(alertCount(db)).toBe(1);
      const alert = db
        .prepare('SELECT id FROM market_demand_alerts WHERE demand_id = ? LIMIT 1')
        .get(base.id) as { id: string };
      const payload = {
        kind: 'market.demand.match',
        eventId: alert.id,
        demandId: base.id,
        listingId: listing.id,
        price: 30,
      };
      expect(await marketNotificationCurrent(asD1(db), payload)).toBe(true);
      const edited = { ...base, ...patch };
      await sync(db, [edited], [base], NOW + 1000);
      expect(await marketNotificationCurrent(asD1(db), payload)).toBe(false);
      db.close();
    }
  });
});

describe('性能 / 容错（AC-M3-04）', () => {
  test('候选查询按 egg_game_id 索引走 + LIMIT 限额（不扫全表）', () => {
    const db = openMarketDb();
    const plan = db
      .prepare(`EXPLAIN QUERY PLAN ${DEMAND_WATCH_CANDIDATE_SQL}`)
      .all(3001, 'acc-seller', 30, DEMAND_WATCH_SCAN_LIMIT)
      .map((row) => String((row as Record<string, unknown>).detail ?? ''))
      .join('\n');
    expect(plan).toMatch(/idx_market_demand_watches_egg_active/);
    expect(plan).not.toMatch(/SCAN market_demand_watches/);
    expect(DEMAND_WATCH_CANDIDATE_SQL).toMatch(/LIMIT \?/);
    expect(DEMAND_WATCH_SCAN_LIMIT).toBeLessThanOrEqual(200);
    db.close();
  });

  test('提醒生成失败（表不可用）不阻断挂单主流程：createListing 仍成功', async () => {
    const db = openMarketDb();
    await sync(db, [demandOf({ notifyEnabled: true })]);
    db.exec('DROP TABLE market_demand_watches');
    const listing = await create(db, { price: 30 });
    expect(listing.status).toBe('active');
    expect(listing.price).toBe(30);
    expect(
      Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts').get() as { n: number }).n),
    ).toBe(0);
    db.close();
  });

  test('提醒只按候选上限分批读取：超过 200 条 watch 时只评估前 200 条，不无界循环', async () => {
    const db = openMarketDb();
    // 直接把 LIMIT+5 条 watch 写入表，不依赖 205 次 sync
    const insert = db.prepare(
      `INSERT INTO market_demand_watches
         (demand_id, group_id, demander_account_id, egg_game_id, natures_json, body, voice, green_nest,
          budget_points, notify_enabled, active, created_at, updated_at)
       VALUES (?, 'g1', 'acc-buyer', 3001, '["平和"]', '大块头', '婉转声', 0, 100, 1, 1, ?, ?)`,
    );
    for (let i = 0; i < DEMAND_WATCH_SCAN_LIMIT + 5; i += 1) {
      insert.run(`bulk-${i}`, NOW + i, NOW + i);
    }
    await create(db, { price: 30 });
    // 每日上限 20 先截断；这里关心的是只评估 200 条后有界（不会超出日上限）
    expect(alertCount(db)).toBe(DEMAND_ALERT_DAILY_LIMIT);
    db.close();
  });
});

describe('HTTP GET /api/market/demand-alerts（只给需求人）', () => {
  test('未登录 401；需求人只看到自己的公开摘要，别的账号为空且没卖家身份', async () => {
    const db = openMarketDb();
    const BUYER_TOKEN = 'buyer-token-demand-alerts-0123456789';
    const SELLER_TOKEN = 'seller-token-demand-alerts-0123456789';
    const OTHER_TOKEN = 'other-token-demand-alerts-0123456789';
    const insertToken = db.prepare(
      'INSERT INTO tokens (token_hash, account_id, created_at, last_used_at) VALUES (?, ?, ?, ?)',
    );
    insertToken.run(await sha256Hex(BUYER_TOKEN), 'acc-buyer', NOW, NOW);
    insertToken.run(await sha256Hex(SELLER_TOKEN), 'acc-seller', NOW, NOW);
    insertToken.run(await sha256Hex(OTHER_TOKEN), 'acc-other', NOW, NOW);
    const env = { DB: asD1(db) } as unknown as Env;
    const getAlerts = (token: string | null) =>
      handleMarket(
        new Request('https://example.com/api/market/demand-alerts', {
          method: 'GET',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
        env,
        null,
      );
    expect((await getAlerts(null)).status).toBe(401);

    await sync(db, [demandOf({ notifyEnabled: true })]);
    await create(db, { price: 30 });
    const buyer = await getAlerts(BUYER_TOKEN);
    expect(buyer.status).toBe(200);
    const buyerBody = (await buyer.json()) as Record<string, any>;
    expect(buyerBody.alerts).toHaveLength(1);
    expect(buyerBody.alerts[0]).toMatchObject({ price: 30, demandId: 'd1' });
    expect(JSON.stringify(buyerBody)).not.toContain('acc-seller');
    expect(JSON.stringify(buyerBody)).not.toContain('卖家阿甲');
    expect(JSON.stringify(buyerBody)).not.toContain('100001');
    for (const token of [SELLER_TOKEN, OTHER_TOKEN]) {
      const response = await getAlerts(token);
      expect(response.status).toBe(200);
      expect(((await response.json()) as Record<string, any>).alerts).toEqual([]);
    }
    db.close();
  });
});
