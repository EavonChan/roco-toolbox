/**
 * 手动配对测试用的 SQLite 库（node:sqlite，真 SQL）。
 *
 * 与 `market/testing/sqliteD1.ts` 同一套路：跑真实的 migration / schema.sql，
 * 让唯一索引、CHECK、外键级联这些「数据库自己保证」的行为真的被测到。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSqliteDatabase, type SqliteDatabase } from '../../testing/sqliteD1';

const here = path.dirname(fileURLToPath(import.meta.url));

export const MANUAL_PAIRS_MIGRATION_SQL = readFileSync(
  path.resolve(here, '../../../migrations/2026-12-13-manual-pairs.sql'),
  'utf8',
);

export const FULL_SCHEMA_SQL = readFileSync(
  path.resolve(here, '../../../schema.sql'),
  'utf8',
);

/** 只建 manual_pairs 需要的最小表 + 跑 migration；账号 acc-a / acc-b 已播种。 */
export function openManualPairsDb(): SqliteDatabase {
  const db = openSqliteDatabase();
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE accounts (
      id       TEXT PRIMARY KEY,
      username TEXT
    );
    CREATE TABLE tokens (
      token_hash   TEXT PRIMARY KEY,
      account_id   TEXT NOT NULL,
      created_at   INTEGER NOT NULL,
      last_used_at INTEGER
    );
  `);
  db.exec(MANUAL_PAIRS_MIGRATION_SQL);
  const account = db.prepare('INSERT INTO accounts (id, username) VALUES (?, ?)');
  account.run('acc-a', '阿甲');
  account.run('acc-b', '阿乙');
  return db;
}

/** 完整 schema.sql 的库（用于校验 schema 区块与账号级联）。 */
export function openSchemaDb(): SqliteDatabase {
  const db = openSqliteDatabase();
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(FULL_SCHEMA_SQL);
  const stamp = 1_765_630_000_000;
  db.prepare(
    `INSERT INTO accounts (id, created_at, last_seen_at, recovery_hash, username)
     VALUES (?, ?, ?, ?, ?)`,
  ).run('acc-a', stamp, stamp, 'hash-a', '阿甲');
  return db;
}
