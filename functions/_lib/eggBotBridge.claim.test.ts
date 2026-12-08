// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { claimNotificationRows, includeMarketOf } from './eggBotBridge';
import { asD1, openFullDb, type SqliteDatabase } from './market/testing/sqliteD1';

/**
 * claim 的 includeMarket 过滤（2026-12-08，BOT 关开关时不再空转）。
 * 只测选行 SQL：market-* 行按开关排除，reminder / exchange 永远保留。
 */

const NOW = Date.UTC(2026, 11, 8, 0, 0, 0);
const BOT_ID = '2946301083';
const QQ_GROUP_ID = '1124313894';

function seedNotification(db: SqliteDatabase, id: string, side: string, createdAt: number): void {
  db.prepare(
    `INSERT INTO egg_patrol_notifications
       (id, group_id, binding_version, trade_id, side, uid, actor_id, payload_json, next_at, created_at)
     VALUES (?, 'g1', 'binding-1', ?, ?, 'uid:100001', 'acc-seller', '{}', ?, ?)`,
  ).run(id, id, side, NOW, createdAt);
}

function claim(db: SqliteDatabase, includeMarket?: number): Promise<Array<{ id: string }>> {
  return claimNotificationRows(asD1(db), {
    botId: BOT_ID,
    qqGroupId: QQ_GROUP_ID,
    ...(includeMarket == null ? {} : { includeMarket }),
    now: NOW,
  });
}

async function openSeedDb(): Promise<SqliteDatabase> {
  const db = openFullDb();
  seedNotification(db, 'reminder', 'reminder', NOW);
  seedNotification(db, 'exchange', 'exchange-request', NOW + 1);
  seedNotification(db, 'market', 'market-order-created', NOW + 2);
  return db;
}

describe('claim includeMarket', () => {
  test('includeMarket: 0 → 不返回 market-*，但保留 reminder / exchange', async () => {
    const db = await openSeedDb();
    expect((await claim(db, 0)).map((row) => row.id)).toEqual(['reminder', 'exchange']);
    db.close();
  });

  test('不带 includeMarket → 默认 1，market-* 照常返回', async () => {
    const db = await openSeedDb();
    expect((await claim(db)).map((row) => row.id)).toEqual(['reminder', 'exchange', 'market']);
    db.close();
  });

  test('includeMarket: 1 → 返回 market-*；请求体解析兼容 false / 0 / "0"', async () => {
    const db = await openSeedDb();
    expect((await claim(db, 1)).map((row) => row.id)).toEqual(['reminder', 'exchange', 'market']);
    expect(includeMarketOf({})).toBe(1);
    expect(includeMarketOf({ includeMarket: 1 })).toBe(1);
    expect(includeMarketOf({ includeMarket: 0 })).toBe(0);
    expect(includeMarketOf({ includeMarket: false })).toBe(0);
    expect(includeMarketOf({ includeMarket: '0' })).toBe(0);
    db.close();
  });
});
