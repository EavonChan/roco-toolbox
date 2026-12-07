/**
 * 集市测试用的极简 D1 适配层（node:sqlite，真 SQL）。
 *
 * 与 `accountResources.test.ts` 同一套路：不 mock SQL，直接跑真实的 SQLite，
 * 这样唯一索引、CHECK、触发器、batch 回滚这些「并发与一致性」的保证才真的被测到。
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint };
}

export interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
}

export class SqliteD1Statement {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly sql: string,
    private readonly params: readonly unknown[] = [],
  ) {}

  bind(...params: unknown[]): SqliteD1Statement {
    return new SqliteD1Statement(this.db, this.sql, params);
  }

  first<T>(): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params);
    return Promise.resolve((row ?? null) as T | null);
  }

  all<T>(): Promise<{ results: T[] }> {
    return Promise.resolve({ results: this.db.prepare(this.sql).all(...this.params) as T[] });
  }

  run(): Promise<{ meta: { changes: number } }> {
    const result = this.db.prepare(this.sql).run(...this.params);
    return Promise.resolve({ meta: { changes: Number(result.changes) } });
  }
}

/** D1 的 batch 是「一个事务里顺序执行」，这里照做（失败整批回滚）。
 *  并发 batch 按队列串行（真实 D1 也是单写者），这样测试才能用 Promise.all 模拟两人同时下单。 */
export class SqliteD1 {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly db: SqliteDatabase) {}

  prepare(sql: string): SqliteD1Statement {
    return new SqliteD1Statement(this.db, sql);
  }

  batch(statements: SqliteD1Statement[]): Promise<{ meta: { changes: number } }[]> {
    const work = this.queue.then(
      () => this.runBatch(statements),
      () => this.runBatch(statements),
    );
    this.queue = work.then(
      () => undefined,
      () => undefined,
    );
    return work;
  }

  private async runBatch(
    statements: SqliteD1Statement[],
  ): Promise<{ meta: { changes: number } }[]> {
    const results: { meta: { changes: number } }[] = [];
    this.db.exec('BEGIN');
    try {
      for (const statement of statements) results.push(await statement.run());
      this.db.exec('COMMIT');
      return results;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

export const MARKET_MIGRATION_SQL = readFileSync(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../migrations/2026-12-07-market.sql',
  ),
  'utf8',
);

/** 新库：账号 / 令牌最小表 + 集市 migration（migration 自己建全部集市表）。 */
export function openMarketDb(): SqliteDatabase {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = OFF;');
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
  db.exec(MARKET_MIGRATION_SQL);
  const account = db.prepare('INSERT INTO accounts (id, username) VALUES (?, ?)');
  account.run('acc-seller', '卖家阿甲');
  account.run('acc-buyer', '买家阿乙');
  account.run('acc-other', '路人阿丙');
  return db;
}

export function asD1(db: SqliteDatabase): D1Database {
  return new SqliteD1(db) as unknown as D1Database;
}
