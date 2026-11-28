/// <reference types="node" />
// @vitest-environment node
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { publishMemberResource } from './motherGroupsStore';
import {
  modeOfCriteriaId,
  staleShadowKeys,
  touchedKeysOf,
} from './accountResourcesStore';
import { reconcile } from '../../scripts/reconcile-account-resources.mjs';

/**
 * 资源归账号 · Step 0 影子写的一致性测试（2026-11-28）。
 *
 * 两段：
 * 1) 纯函数：涉及哪些号、哪些该删、criteriaId → mode；
 * 2) 真 SQLite（`node:sqlite`）：用真实的 `publishMemberResource()` 连续发布，
 *    每一步都用 `scripts/reconcile-account-resources.mjs` 对账，要求差异恒为 0。
 *
 * 第 2 段是这次改动唯一真正的证据：SQL 是照着 `functions/schema.sql` 建的，之所以这样跑，
 * 是因为「影子表 == 此刻重跑一遍回填」这个性质不可能靠 mock 证明。
 */

// ---- 极简 D1 适配层：只覆盖 motherGroupsStore / accountResourcesStore 用到的接口 ----

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint };
}
interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
}

class SqliteD1Statement {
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

/** D1 的 batch 是「一个事务里顺序执行」，这里照做（失败整批回滚）。 */
class SqliteD1 {
  constructor(readonly db: SqliteDatabase) {}

  prepare(sql: string): SqliteD1Statement {
    return new SqliteD1Statement(this.db, sql);
  }

  async batch(statements: SqliteD1Statement[]): Promise<{ meta: { changes: number } }[]> {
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

const SCHEMA_SQL = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../functions/schema.sql'),
  'utf8',
);

const NOW = 1_764_000_000_000;

function openDb(): SqliteDatabase {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);
  const stamp = 1_764_000_000_000;
  db.prepare(
    'INSERT INTO accounts (id, created_at, last_seen_at, recovery_hash) VALUES (?, ?, ?, ?)',
  ).run('acc-a', stamp, stamp, 'hash-a');
  db.prepare(
    'INSERT INTO accounts (id, created_at, last_seen_at, recovery_hash) VALUES (?, ?, ?, ?)',
  ).run('acc-b', stamp, stamp, 'hash-b');
  db.prepare(
    'INSERT INTO mother_groups (id, owner_account_id, name, invite_hash, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run('g1', 'acc-a', '组一', 'hash-1', stamp);
  db.prepare(
    'INSERT INTO mother_groups (id, owner_account_id, name, invite_hash, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run('g2', 'acc-a', '组二', 'hash-2', stamp);
  const member = db.prepare(
    'INSERT INTO mother_group_members (group_id, account_id, display_name, joined_at) VALUES (?, ?, ?, ?)',
  );
  member.run('g1', 'acc-a', '甲', stamp);
  member.run('g2', 'acc-a', '甲', stamp);
  member.run('g1', 'acc-b', '乙', stamp);
  member.run('g2', 'acc-b', '乙', stamp);
  return db;
}

function draft(accounts: { key: string; name?: string; exportedAt?: string; eggs?: number[] }[]) {
  return {
    schemaVersion: 1 as const,
    criteriaId: 'all-mothers-v4-perfect',
    catalogVersion: 'cat-1',
    accounts: accounts.map((account) => ({
      accountKey: account.key,
      accountName: account.name ?? `号${account.key.slice(4)}`,
      sourceExportedAt: account.exportedAt ?? '2026-11-20T00:00:00.000Z',
      eggGameIds: account.eggs ?? [101],
    })),
  };
}

async function publish(
  db: SqliteDatabase,
  input: {
    groupId: string;
    accountId: string;
    baseRevision: number;
    resource: ReturnType<typeof draft>;
  },
): Promise<void> {
  await publishMemberResource(new SqliteD1(db) as unknown as D1Database, input);
}

function shadowRows(db: SqliteDatabase): Record<string, Record<string, unknown>> {
  const rows = db.prepare('SELECT * FROM account_resources ORDER BY game_account_key').all();
  return Object.fromEntries(rows.map((row) => [String(row.game_account_key), row]));
}

describe('影子写的纯函数', () => {
  test('criteriaId 反推模式：medal 结尾才算双牌，其它一律追满分', () => {
    expect(modeOfCriteriaId('all-mothers-v4-medal')).toBe('medal');
    expect(modeOfCriteriaId('all-mothers-v4-perfect')).toBe('perfect');
    expect(modeOfCriteriaId('mother-v3-8hexdead')).toBe('perfect');
  });

  test('本次涉及的号 = 发布前已有的 ∪ 本次带上的，去重、过滤非规范键、按 UID 数字排序', () => {
    expect(
      touchedKeysOf(['uid:1002', 'name:旧号'], ['uid:1001', 'uid:1002']),
    ).toEqual(['uid:1001', 'uid:1002']);
  });

  test('投影里没有的号要从新表删掉（该号在所有组都撤回了）', () => {
    expect(staleShadowKeys(['uid:1001', 'uid:1002'], new Set(['uid:1002']))).toEqual(['uid:1001']);
    expect(staleShadowKeys(['uid:1001'], new Set())).toEqual(['uid:1001']);
  });
});

describe('影子写：真 SQLite 下的发布 → 对账', () => {
  test('首次发布：新表出现两条，对账 0', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }, { key: 'uid:1002' }]),
    });

    const rows = shadowRows(db);
    expect(Object.keys(rows)).toEqual(['uid:1001', 'uid:1002']);
    expect(rows['uid:1001'].owner_account_id).toBe('acc-a');
    expect(reconcile(db).diff).toBe(0);
    db.close();
  });

  test('同一账号在第二个组只发布其中一个号：新表不能少掉另一个号（镜像的是投影，不是本次发布）', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }, { key: 'uid:1002' }]),
    });
    await publish(db, {
      groupId: 'g2',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }]),
    });

    // g1 里 uid:1002 还在，所以账号级仍然有它 —— 这正是 Step 1 切读后该看到的样子
    expect(Object.keys(shadowRows(db))).toEqual(['uid:1001', 'uid:1002']);
    expect(reconcile(db)).toMatchObject({ diff: 0, shadowRows: 2 });
    db.close();
  });

  test('在 g1 停止共享：只剩 g2 还发布的那个号，另一个从新表删掉，对账仍为 0', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }, { key: 'uid:1002' }]),
    });
    await publish(db, {
      groupId: 'g2',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }]),
    });
    // 停止共享 = 发布空摘要（旧模型里这是「撤回」）
    await publish(db, { groupId: 'g1', accountId: 'acc-a', baseRevision: 1, resource: draft([]) });

    expect(Object.keys(shadowRows(db))).toEqual(['uid:1001']);
    expect(reconcile(db).diff).toBe(0);

    // 两个组都撤回 → 新表清空
    await publish(db, { groupId: 'g2', accountId: 'acc-a', baseRevision: 1, resource: draft([]) });
    expect(Object.keys(shadowRows(db))).toEqual([]);
    expect(reconcile(db).diff).toBe(0);
    db.close();
  });

  test('同一账号两个版本：取 source_exported_at 更新的那份', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001', exportedAt: '2026-11-01T00:00:00.000Z', eggs: [101] }]),
    });
    await publish(db, {
      groupId: 'g2',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001', exportedAt: '2026-11-20T00:00:00.000Z', eggs: [101, 202] }]),
    });
    // 反过来在 g1 发一份更旧的：不能把新表打回旧值
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 1,
      resource: draft([{ key: 'uid:1001', exportedAt: '2026-11-20T00:00:00.000Z', eggs: [101, 202] }]),
    });

    const row = shadowRows(db)['uid:1001'];
    expect(row.source_exported_at).toBe('2026-11-20T00:00:00.000Z');
    expect(JSON.parse(String(row.egg_game_ids))).toEqual([101, 202]);
    expect(reconcile(db).diff).toBe(0);
    db.close();
  });

  test('跨账号撞同一个 UID：最近发布者胜出，对账 0', async () => {
    const db = openDb();
    // acc-a 先在 g1 发布
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:3001', name: '甲的号' }]),
    });
    expect(shadowRows(db)['uid:3001'].owner_account_id).toBe('acc-a');

    // acc-b 在 g2 后发布同一个 UID（旧模型允许，跨组）
    const publishedAt = Date.now() + 1000;
    const realNow = Date.now;
    Date.now = () => publishedAt;
    try {
      await publish(db, {
        groupId: 'g2',
        accountId: 'acc-b',
        baseRevision: 0,
        resource: draft([{ key: 'uid:3001', name: '乙的号' }]),
      });
    } finally {
      Date.now = realNow;
    }

    expect(shadowRows(db)['uid:3001'].owner_account_id).toBe('acc-b');
    expect(reconcile(db).diff).toBe(0);
    db.close();
  });

  test('信封：revision 递增、口径/图鉴跟着发布走，medal 记为 medal', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }]),
    });
    const first = db.prepare('SELECT * FROM account_resource_state WHERE account_id = ?').get('acc-a');
    expect(first).toMatchObject({
      account_id: 'acc-a',
      revision: 1,
      schema_version: 1,
      criteria_id: 'all-mothers-v4-perfect',
      catalog_version: 'cat-1',
      mode: 'perfect',
      sharing_enabled: 1,
    });

    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 1,
      resource: {
        ...draft([{ key: 'uid:1001' }]),
        criteriaId: 'all-mothers-v4-medal',
        catalogVersion: 'cat-2',
      },
    });
    expect(
      db.prepare('SELECT * FROM account_resource_state WHERE account_id = ?').get('acc-a'),
    ).toMatchObject({ revision: 2, criteria_id: 'all-mothers-v4-medal', mode: 'medal', catalog_version: 'cat-2' });
    db.close();
  });

  test('影子写失败（新表不存在）不影响发布本身', async () => {
    const db = openDb();
    db.exec('DROP VIEW account_resource_projection; DROP TABLE account_resources;');
    // 影子写失败会打一条日志（这是设计），测试里把它收起来，避免污染输出
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await expect(
        publish(db, {
          groupId: 'g1',
          accountId: 'acc-a',
          baseRevision: 0,
          resource: draft([{ key: 'uid:1001' }]),
        }),
      ).resolves.toBeUndefined();
    } finally {
      quiet.mockRestore();
    }

    // 旧表照旧写入；这正是「不改读路径」的意思
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM mother_group_accounts').get(),
    ).toMatchObject({ n: 1 });
    expect(
      db
        .prepare('SELECT resource_revision FROM mother_group_members WHERE group_id = ? AND account_id = ?')
        .get('g1', 'acc-a'),
    ).toMatchObject({ resource_revision: 1 });
    db.close();
  });

  test('自愈：影子表被人为改坏后，同账号下一次发布会校准回来', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }, { key: 'uid:1002' }]),
    });
    expect(reconcile(db).diff).toBe(0);

    // 模拟「上一次影子写失败 / 有人手工动过表」
    db.prepare("DELETE FROM account_resources WHERE game_account_key = 'uid:1002'").run();
    db.prepare("UPDATE account_resources SET account_name = '错的名字' WHERE game_account_key = 'uid:1001'").run();
    expect(reconcile(db).diff).toBe(2);

    // 再发布一次（同一组、同一批号）→ 影子表回到投影
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 1,
      resource: draft([{ key: 'uid:1001' }, { key: 'uid:1002' }]),
    });
    expect(reconcile(db).diff).toBe(0);
    expect(shadowRows(db)['uid:1001'].account_name).toBe('号1001');
    db.close();
  });
});

describe('影子写的时间戳', () => {
  test('发布时用服务器时间，不用客户端时间', async () => {
    const db = openDb();
    await publish(db, {
      groupId: 'g1',
      accountId: 'acc-a',
      baseRevision: 0,
      resource: draft([{ key: 'uid:1001' }]),
    });
    const row = shadowRows(db)['uid:1001'];
    expect(Number(row.source_published_at)).toBeGreaterThan(NOW - 10_000);
    db.close();
  });
});
