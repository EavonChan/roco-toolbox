/**
 * 换蛋集市 M3（T-20261223-03）：需求到货 / 降价提醒（含预算）。
 *
 * 结构（全部 additive，见 functions/migrations/2026-12-23-market-m3.sql）：
 * - `market_demand_watches`：本人 open 且开启提醒的 EggDemand 的只读投影；
 *   需求发布/编辑/撤回/成交（eggMatching 状态机落库成功后）由 `syncDemandWatches` 增量同步；
 *   挂单新建 / 降价时由 `notifyDemandWatchesForListing` 用 `egg_game_id` 索引 + LIMIT 查候选，
 *   不扫 egg_matching_groups 的 state_json、不扫全量用户需求。
 * - `market_demand_alerts`：站内提醒记录。id 是稳定 eventId
 *   `market:demand.match:<demandId>:<listingId>:<priceBand>`，同需求同挂单同价格档只写一次；
 *   每日每账号最多 DEMAND_ALERT_DAILY_LIMIT（20）条，按北京时间自然日计。
 * - 桥接：同一命中也写一条 `egg_patrol_notifications`（side=market-demand-match，
 *   payload.kind=market.demand.match），复用现有小阿布 claim/lease/ack 队列；不直接调 QQ API。
 *   未发送的 outbox 事件在 claim/validate 时用 `demandAlertNotificationCurrent` 重查：
 *   提醒仍在、需求仍开提醒、挂单仍 active 且价格仍是提醒价时才发；站内记录不因下架/改价删除。
 *
 * 只放公开挂单摘要（物种/性格/体型/声音/绿窝/说明），不存也不返回卖家账号 / 昵称 / UID。
 */
import catalog from '../../../src/data/catalog.gen.json';
import { DEMAND_ALERT_DAILY_LIMIT, type EggDemand } from '../../../src/shared/eggMatching';
export { DEMAND_ALERT_DAILY_LIMIT };

export const DEMAND_ALERT_KIND = 'market.demand.match';
export const DEMAND_ALERT_SIDE = 'market-demand-match';
/** 单次挂单事件最多评估的候选 watch 数（按 egg_game_id 索引 + LIMIT，有界）。 */
export const DEMAND_WATCH_SCAN_LIMIT = 200;

/** 候选 watch 查询：走 idx_market_demand_watches_egg_active(egg_game_id, active, notify_enabled)。 */
export const DEMAND_WATCH_CANDIDATE_SQL = `SELECT demand_id, group_id, demander_account_id, egg_game_id,
         natures_json, body, voice, green_nest, budget_points
    FROM market_demand_watches
   WHERE egg_game_id = ? AND active = 1 AND notify_enabled = 1
     AND demander_account_id <> ?
     AND (budget_points IS NULL OR budget_points >= ?)
   ORDER BY updated_at ASC, demand_id ASC
   LIMIT ?`;

export interface DemandWatchListing {
  id: string;
  accountId: string;
  price: number;
  kind: 'points' | 'free';
  eggSnapshot: unknown;
  note?: string;
  createdAt?: number;
}

export interface DemandWatchRow {
  demand_id: string;
  group_id: string;
  demander_account_id: string;
  egg_game_id: number;
  natures_json: string;
  body: string;
  voice: string;
  green_nest: number;
  budget_points: number | null;
}

export interface DemandNotifyResult {
  candidates: number;
  matched: number;
  alerts: number;
  duplicates: number;
  overDailyLimit: number;
}

export interface DemandAlertSummary {
  eggGameId: number;
  name: string;
  nature: string;
  body: string;
  voice: string;
  greenNest: boolean;
  note: string;
  kind: 'points' | 'free';
  price: number;
}

export interface DemandAlertView {
  id: string;
  demandId: string;
  listingId: string;
  eggGameId: number;
  eggName: string;
  price: number;
  priceBand: string;
  listingKind: 'points' | 'free';
  summary: DemandAlertSummary;
  listingStatus: string | null;
  createdAt: number;
}

const DAY_MS = 86_400_000;
const BEIJING_OFFSET_MS = 8 * 3_600_000;
const SPECIES = catalog.species as readonly { gameId: number; name: string }[];

export function demandEggNameOf(eggGameId: number): string {
  return SPECIES.find((entry) => entry.gameId === eggGameId)?.name ?? '精灵蛋';
}

/** 稳定 eventId：同一需求 + 同一挂单 + 同一价格档永远同一个 id。 */
export function demandAlertEventId(demandId: string, listingId: string, priceBand: string | number): string {
  return `market:demand.match:${demandId}:${listingId}:${priceBand}`;
}

/** 北京时间自然日 [start, end)。 */
export function beijingDayBounds(now: number): { start: number; end: number } {
  const start = Math.floor((now + BEIJING_OFFSET_MS) / DAY_MS) * DAY_MS - BEIJING_OFFSET_MS;
  return { start, end: start + DAY_MS };
}

/** 与 canMatchDemand / marketDemandMatch 相同的兼容档位（大块头↔满体重 等）。 */
export function demandBodyValues(body: unknown): string[] {
  if (typeof body !== 'string' || body === '') return [];
  if (body === '大块头') return ['大块头', '满体重'];
  if (body === '小不点') return ['小不点', '零体重'];
  return [body];
}

export function demandVoiceValues(voice: unknown): string[] {
  if (typeof voice !== 'string' || voice === '') return [];
  if (voice === '婉转声') return ['婉转声', '+100'];
  if (voice === '粗嗓门') return ['粗嗓门', '-100'];
  return [voice];
}

function recordOf(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function naturesOf(json: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) return null;
    return parsed as string[];
  } catch {
    return null;
  }
}

function summaryOf(
  eggGameId: number,
  snapshot: Record<string, unknown>,
  listing: Pick<DemandWatchListing, 'price' | 'kind' | 'note'>,
): DemandAlertSummary {
  return {
    eggGameId,
    name: demandEggNameOf(eggGameId),
    nature: typeof snapshot.nature === 'string' ? snapshot.nature : '',
    body: typeof snapshot.body === 'string' ? snapshot.body : '',
    voice: typeof snapshot.voice === 'string' ? snapshot.voice : '',
    greenNest: snapshot.greenNest === true,
    note: typeof listing.note === 'string' ? listing.note : '',
    kind: listing.kind === 'free' ? 'free' : 'points',
    price: listing.price,
  };
}

/** 单条 watch 是否命中挂单快照（与需求匹配口径一致；缺字段在已设条件上不匹配）。 */
export function watchMatchesSnapshot(
  watch: Pick<DemandWatchRow, 'demander_account_id' | 'egg_game_id' | 'natures_json' | 'body' | 'voice' | 'green_nest' | 'budget_points'>,
  snapshot: Record<string, unknown>,
  listing: Pick<DemandWatchListing, 'accountId' | 'price' | 'kind'>,
): boolean {
  if (listing.accountId === watch.demander_account_id) return false;
  if (snapshot.eggGameId !== watch.egg_game_id) return false;
  const natures = naturesOf(watch.natures_json);
  if (natures === null) return false;
  if (natures.length > 0 && !natures.includes(String(snapshot.nature))) return false;
  const bodies = demandBodyValues(watch.body);
  if (bodies.length > 0 && (typeof snapshot.body !== 'string' || !bodies.includes(snapshot.body))) return false;
  const voices = demandVoiceValues(watch.voice);
  if (voices.length > 0 && (typeof snapshot.voice !== 'string' || !voices.includes(snapshot.voice))) return false;
  if (watch.green_nest === 1 && snapshot.greenNest !== true) return false;
  if (watch.budget_points != null && listing.price > watch.budget_points) return false;
  return true;
}

function validListingPrice(listing: Pick<DemandWatchListing, 'price' | 'kind'>): boolean {
  if (listing.kind === 'free') return listing.price === 0;
  if (listing.kind === 'points') {
    return Number.isInteger(listing.price) && listing.price >= 1 && listing.price <= 999;
  }
  return false;
}

/** 站内提醒 + 桥接 outbox 一条；返回插入结果（去重 / 上限时会跳过，不抛错）。 */
export async function notifyDemandWatchesForListing(
  db: D1Database,
  listing: DemandWatchListing,
  now = Date.now(),
): Promise<DemandNotifyResult> {
  const result: DemandNotifyResult = { candidates: 0, matched: 0, alerts: 0, duplicates: 0, overDailyLimit: 0 };
  if (!validListingPrice(listing)) return result;
  const snapshot = recordOf(listing.eggSnapshot);
  if (!snapshot) return result;
  const eggGameId = snapshot.eggGameId;
  if (typeof eggGameId !== 'number' || !Number.isSafeInteger(eggGameId) || eggGameId <= 0) return result;

  const { results } = await db
    .prepare(DEMAND_WATCH_CANDIDATE_SQL)
    .bind(eggGameId, listing.accountId, listing.price, DEMAND_WATCH_SCAN_LIMIT)
    .all<DemandWatchRow>();
  result.candidates = results.length;
  if (results.length === 0) return result;

  const summary = summaryOf(eggGameId, snapshot, listing);
  const day = beijingDayBounds(now);
  const alertIdOf = (demandId: string) => demandAlertEventId(demandId, listing.id, String(listing.price));
  const insertAlert = db.prepare(
    `INSERT OR IGNORE INTO market_demand_alerts
       (id, demand_id, listing_id, demander_account_id, egg_game_id, price, price_band,
        listing_summary_json, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM market_demand_alerts
              WHERE demander_account_id = ? AND created_at >= ? AND created_at < ?) < ?`,
  );
  for (const watch of results) {
    if (!watchMatchesSnapshot(watch, snapshot, listing)) continue;
    result.matched += 1;
    const alertId = alertIdOf(watch.demand_id);
    const inserted = await insertAlert
      .bind(
        alertId,
        watch.demand_id,
        listing.id,
        watch.demander_account_id,
        eggGameId,
        listing.price,
        String(listing.price),
        JSON.stringify(summary),
        now,
        watch.demander_account_id,
        day.start,
        day.end,
        DEMAND_ALERT_DAILY_LIMIT,
      )
      .run();
    if ((inserted.meta.changes ?? 0) === 0) {
      const existing = await db
        .prepare('SELECT 1 AS found FROM market_demand_alerts WHERE id = ?')
        .bind(alertId)
        .first<{ found: number }>();
      if (existing) result.duplicates += 1;
      else result.overDailyLimit += 1;
      continue;
    }
    result.alerts += 1;
    try {
      await enqueueDemandAlertEvent(db, {
        id: alertId,
        demandId: watch.demand_id,
        listingId: listing.id,
        demanderAccountId: watch.demander_account_id,
        eggGameId,
        price: listing.price,
        listingKind: listing.kind,
        summary,
        now,
      });
    } catch (error) {
      // outbox 只是站内提醒之外的桥接副本；写失败不影响已落库的站内提醒和挂单主流程。
      console.error('market demand alert enqueue:', error);
    }
  }
  return result;
}

/** 写一条小阿布队列事件（现有 egg_patrol_notifications claim/lease/ack 通道）。 */
export async function enqueueDemandAlertEvent(
  db: D1Database,
  input: {
    id: string;
    demandId: string;
    listingId: string;
    demanderAccountId: string;
    eggGameId: number;
    price: number;
    listingKind: 'points' | 'free';
    summary: DemandAlertSummary;
    now: number;
  },
): Promise<boolean> {
  const binding = await db
    .prepare(
      `SELECT b.group_id, b.binding_version
         FROM egg_bot_bindings b
         JOIN mother_group_members me ON me.group_id = b.group_id AND me.account_id = ?
        WHERE b.enabled = 1
        ORDER BY me.joined_at ASC, b.group_id ASC
        LIMIT 1`,
    )
    .bind(input.demanderAccountId)
    .first<{ group_id: string; binding_version: string }>();
  if (!binding) return false;
  const uidRow = await db
    .prepare(
      `SELECT game_account_key FROM mother_group_accounts
        WHERE member_account_id = ? AND game_account_key LIKE 'uid:%'
        ORDER BY group_id ASC LIMIT 1`,
    )
    .bind(input.demanderAccountId)
    .first<{ game_account_key: string }>();
  const uid = uidRow ? /^uid:(\d{5,24})$/.exec(uidRow.game_account_key)?.[1] : undefined;
  const attrs = [input.summary.nature, input.summary.body, input.summary.voice].filter(Boolean).join(' · ');
  const priceText = input.listingKind === 'free' || input.price === 0 ? '免费送' : `${input.price} 分`;
  const message = `到货提醒：${input.summary.name} 有符合你需求的挂单，${priceText}${attrs ? `（${attrs}）` : ''}。去换蛋集市 · 计划收集查看。`;
  const payload = {
    eventId: input.id,
    kind: DEMAND_ALERT_KIND,
    demandId: input.demandId,
    listingId: input.listingId,
    eggGameId: input.eggGameId,
    eggName: input.summary.name,
    price: input.price,
    listingKind: input.listingKind,
    listingSummary: input.summary,
    uids: uid ? [uid] : [],
    message,
    createdAt: input.now,
  };
  const inserted = await db
    .prepare(
      `INSERT OR IGNORE INTO egg_patrol_notifications
         (id, group_id, binding_version, trade_id, side, uid, actor_id, payload_json, next_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.id,
      binding.group_id,
      binding.binding_version,
      input.listingId,
      DEMAND_ALERT_SIDE,
      uid ?? '',
      input.demanderAccountId,
      JSON.stringify(payload),
      input.now,
      input.now,
    )
    .run();
  return (inserted.meta.changes ?? 0) > 0;
}

/** claim / validate 时重查：仅当需求仍开提醒、挂单仍 active 且价格未变时才继续发 QQ 桥接事件。 */
export async function demandAlertNotificationCurrent(
  db: D1Database,
  payload: Record<string, unknown>,
): Promise<boolean> {
  if (payload.kind !== DEMAND_ALERT_KIND) return false;
  if (
    typeof payload.eventId !== 'string' ||
    typeof payload.demandId !== 'string' ||
    typeof payload.listingId !== 'string' ||
    typeof payload.price !== 'number'
  ) {
    return false;
  }
  const alert = await db
    .prepare('SELECT demander_account_id FROM market_demand_alerts WHERE id = ?')
    .bind(payload.eventId)
    .first<{ demander_account_id: string }>();
  if (!alert) return false;
  const watch = await db
    .prepare(
      `SELECT demander_account_id, egg_game_id, natures_json, body, voice, green_nest, budget_points
         FROM market_demand_watches
        WHERE demand_id = ? AND active = 1 AND notify_enabled = 1`,
    )
    .bind(payload.demandId)
    .first<{
      demander_account_id: string;
      egg_game_id: number;
      natures_json: string;
      body: string;
      voice: string;
      green_nest: number;
      budget_points: number | null;
    }>();
  if (!watch || watch.demander_account_id !== alert.demander_account_id) return false;
  if (watch.budget_points != null && payload.price > watch.budget_points) return false;
  const listing = await db
    .prepare('SELECT account_id, price, kind, status, egg_snapshot FROM market_listings WHERE id = ?')
    .bind(payload.listingId)
    .first<{
      account_id: string;
      price: number;
      kind: string;
      status: string;
      egg_snapshot: string | null;
    }>();
  if (!listing || listing.status !== 'active') return false;
  if (listing.price !== payload.price) return false;
  if (listing.account_id === watch.demander_account_id) return false;
  const snapshot = recordOf(listing.egg_snapshot);
  if (!snapshot) return false;
  return watchMatchesSnapshot(
    watch,
    snapshot,
    {
      accountId: listing.account_id,
      price: listing.price,
      kind: listing.kind === 'free' ? 'free' : 'points',
    },
  );
}

function watchSignature(demand: EggDemand | undefined): string {
  if (!demand) return '';
  return JSON.stringify([
    demand.groupId,
    demand.demanderAccountId,
    demand.eggGameId,
    demand.natures,
    demand.body,
    demand.voice,
    demand.greenNest === true,
    demand.status,
    demand.notifyEnabled === true,
    typeof demand.budgetPoints === 'number' ? demand.budgetPoints : null,
  ]);
}

/**
 * 需求状态变化后增量同步订阅表：
 * - 新发布 / 编辑后仍 open 且 notifyEnabled=true → upsert watch；
 * - 关闭提醒 / 撤回 / 成交 / 预算或条件变更 → upsert 新条件或置 inactive（立即不再匹配）；
 * - 没有变化的旧需求不写库（旧数据没有任何通知副作用）。
 */
export async function syncDemandWatches(
  db: D1Database,
  groupId: string,
  previous: readonly EggDemand[],
  next: readonly EggDemand[],
  now = Date.now(),
): Promise<void> {
  const before = new Map(previous.map((demand) => [demand.id, demand]));
  const after = new Map(next.map((demand) => [demand.id, demand]));
  const statements: D1PreparedStatement[] = [];
  const deactivate = db.prepare(
    `UPDATE market_demand_watches SET active = 0, notify_enabled = 0, updated_at = ? WHERE demand_id = ?`,
  );
  const upsert = db.prepare(
    `INSERT INTO market_demand_watches
       (demand_id, group_id, demander_account_id, egg_game_id, natures_json, body, voice,
        green_nest, budget_points, notify_enabled, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
     ON CONFLICT(demand_id) DO UPDATE SET
       group_id = excluded.group_id,
       demander_account_id = excluded.demander_account_id,
       egg_game_id = excluded.egg_game_id,
       natures_json = excluded.natures_json,
       body = excluded.body,
       voice = excluded.voice,
       green_nest = excluded.green_nest,
       budget_points = excluded.budget_points,
       notify_enabled = 1,
       active = 1,
       updated_at = excluded.updated_at`,
  );
  for (const [id, demand] of after) {
    if (before.has(id) && watchSignature(before.get(id)) === watchSignature(demand)) continue;
    const active = demand.notifyEnabled === true && demand.status === 'open' && demand.fulfilled < demand.quantity;
    if (!active) {
      statements.push(deactivate.bind(now, id));
      continue;
    }
    const budget = typeof demand.budgetPoints === 'number' ? demand.budgetPoints : null;
    statements.push(
      upsert.bind(
        id,
        groupId,
        demand.demanderAccountId,
        demand.eggGameId,
        JSON.stringify(demand.natures ?? []),
        demand.body ?? '',
        demand.voice ?? '',
        demand.greenNest === true ? 1 : 0,
        budget,
        now,
        now,
      ),
    );
  }
  for (const id of before.keys()) {
    if (!after.has(id)) statements.push(deactivate.bind(now, id));
  }
  if (statements.length > 0) await db.batch(statements);
}

function parseAlertRow(row: {
  id: string;
  demand_id: string;
  listing_id: string;
  egg_game_id: number;
  price: number;
  price_band: string;
  listing_summary_json: string;
  created_at: number;
  listing_status: string | null;
}): DemandAlertView {
  let summary: DemandAlertSummary;
  try {
    const parsed = JSON.parse(row.listing_summary_json) as Partial<DemandAlertSummary> | null;
    summary = {
      eggGameId: typeof parsed?.eggGameId === 'number' ? parsed.eggGameId : row.egg_game_id,
      name: typeof parsed?.name === 'string' && parsed.name ? parsed.name : demandEggNameOf(row.egg_game_id),
      nature: typeof parsed?.nature === 'string' ? parsed.nature : '',
      body: typeof parsed?.body === 'string' ? parsed.body : '',
      voice: typeof parsed?.voice === 'string' ? parsed.voice : '',
      greenNest: parsed?.greenNest === true,
      note: typeof parsed?.note === 'string' ? parsed.note : '',
      kind: parsed?.kind === 'free' || row.price === 0 ? 'free' : 'points',
      price: typeof parsed?.price === 'number' ? parsed.price : row.price,
    };
  } catch {
    summary = {
      eggGameId: row.egg_game_id,
      name: demandEggNameOf(row.egg_game_id),
      nature: '',
      body: '',
      voice: '',
      greenNest: false,
      note: '',
      kind: row.price === 0 ? 'free' : 'points',
      price: row.price,
    };
  }
  return {
    id: row.id,
    demandId: row.demand_id,
    listingId: row.listing_id,
    eggGameId: row.egg_game_id,
    eggName: summary.name,
    price: row.price,
    priceBand: row.price_band,
    listingKind: summary.kind,
    summary,
    listingStatus: row.listing_status ?? null,
    createdAt: row.created_at,
  };
}

/** 给需求人自己的站内提醒（最近 N 条；不返回任何卖家身份）。 */
export async function listDemandAlerts(
  db: D1Database,
  accountId: string,
  limit = 20,
): Promise<DemandAlertView[]> {
  const capped = Math.max(1, Math.min(50, Math.floor(Number.isFinite(limit) ? limit : 20)));
  const { results } = await db
    .prepare(
      `SELECT a.id, a.demand_id, a.listing_id, a.egg_game_id, a.price, a.price_band,
              a.listing_summary_json, a.created_at, l.status AS listing_status
         FROM market_demand_alerts a
         LEFT JOIN market_listings l ON l.id = a.listing_id
        WHERE a.demander_account_id = ?
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT ?`,
    )
    .bind(accountId, capped)
    .all<{
      id: string;
      demand_id: string;
      listing_id: string;
      egg_game_id: number;
      price: number;
      price_band: string;
      listing_summary_json: string;
      created_at: number;
      listing_status: string | null;
    }>();
  return results.map(parseAlertRow);
}
