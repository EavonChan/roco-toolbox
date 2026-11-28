/**
 * 对账脚本自测（资源归账号 Step 0，2026-11-28）
 *
 * 跑法：node --test scripts/reconcile-account-resources.test.mjs
 *
 * 用真 SQLite（`node:sqlite`）从 `functions/schema.sql` 建库，再跑真实的回填 SQL 文件，
 * 断言四件事：
 *   ① 回填后对账差异必须是 0；
 *   ② 回填可重复执行（第二次是 no-op）；
 *   ③ 排序规则（同 owner 取数据最新 / 跨 owner 取最近发布者 / 非法键留底）与文档一致；
 *   ④ 新表被人为改坏时，对账能报出来（差异数 + 前 20 条明细 + 退出码）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { formatReport, main, reconcile } from './reconcile-account-resources.mjs';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_SQL = readFileSync(path.join(root, 'functions/schema.sql'), 'utf8');
const BACKFILL_SQL = readFileSync(
  path.join(root, 'functions/migrations/2026-11-28-account-resources-backfill.sql'),
  'utf8',
);

const STAMP = 1_764_000_000_000;
const NOW = Date.now();

function seed() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

  const account = db.prepare(
    'INSERT INTO accounts (id, created_at, last_seen_at, recovery_hash) VALUES (?, ?, ?, ?)',
  );
  account.run('acc-a', STAMP, STAMP, 'hash-a');
  account.run('acc-b', STAMP, STAMP, 'hash-b');

  const group = db.prepare(
    'INSERT INTO mother_groups (id, owner_account_id, name, invite_hash, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  group.run('g1', 'acc-a', '组一', 'hash-1', STAMP);
  group.run('g2', 'acc-a', '组二', 'hash-2', STAMP);

  // published_at 就是「这个人最后一次在这个组发布」的时刻，排序第②③条靠它
  const member = db.prepare(
    'INSERT INTO mother_group_members (group_id, account_id, display_name, joined_at, resource_revision, published_at, catalog_version, criteria_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  member.run('g1', 'acc-a', '甲', STAMP, 3, 1000, 'cat-1', 'all-mothers-v4-perfect');
  member.run('g2', 'acc-a', '甲', STAMP, 5, 2000, 'cat-1', 'all-mothers-v4-medal');
  member.run('g1', 'acc-b', '乙', STAMP, 1, 1000, 'cat-1', 'all-mothers-v4-perfect');
  member.run('g2', 'acc-b', '乙', STAMP, 2, 3000, 'cat-1', 'all-mothers-v4-perfect');

  const shared = db.prepare(
    `INSERT INTO mother_group_accounts
       (group_id, game_account_key, member_account_id, account_name,
        source_exported_at, egg_game_ids, lines_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  // ① 同一个 owner 两个版本：g2 发布更晚（2000），但 g1 的数据更新 → 应该取 g1 那份
  shared.run('g1', 'uid:1001', 'acc-a', '甲A', '2026-11-20T00:00:00.000Z', '[202]', null);
  shared.run('g2', 'uid:1001', 'acc-a', '甲A', '2026-11-10T00:00:00.000Z', '[101]', null);

  // ② 跨 owner 撞同一个 UID：acc-b 在 g2 更晚发布（3000）→ 应该归 acc-b
  shared.run('g1', 'uid:2001', 'acc-a', '甲B', '2026-11-01T00:00:00.000Z', '[301]', null);
  shared.run('g2', 'uid:2001', 'acc-b', '乙B', '2026-11-01T00:00:00.000Z', '[301]', null);

  // ③ 同一个 owner 的旧版本 → 进留底（older-version）
  shared.run('g2', 'uid:3001', 'acc-a', '甲C', '2026-11-05T00:00:00.000Z', '[401]', null);
  shared.run('g1', 'uid:3001', 'acc-a', '甲C', '2026-11-25T00:00:00.000Z', '[401,402]', null);

  // ④ 键不规范的旧行（早期 name: 前缀）→ 不迁移，进留底（invalid-key）
  shared.run('g1', 'name:老号', 'acc-a', '老号', '2026-10-23T00:00:00.000Z', '[999]', null);

  db.exec(BACKFILL_SQL);
  return db;
}

const rows = (db, sql) => db.prepare(sql).all();

test('回填后：投影 = 新表，差异 0', () => {
  const db = seed();
  const result = reconcile(db);
  assert.equal(result.projectionRows, 3, '投影只应有 3 个规范键（name: 那个不进投影）');
  assert.equal(result.shadowRows, 3);
  assert.equal(result.diff, 0, formatReport(result));
  assert.equal(
    result.dropsRows,
    4,
    '落选：uid:1001 的 g2 旧版本、uid:3001 的 g2 旧版本、uid:2001 的 acc-a 版本，加一条非法键',
  );
  assert.equal(result.stateRows, 2, '两个账号各一行信封');
  assert.equal(result.stateMissing, 0);
  db.close();
});

test('回填可重复执行：再跑一遍仍是差异 0，行数不变', () => {
  const db = seed();
  const before = reconcile(db);
  db.exec(BACKFILL_SQL);
  db.exec(BACKFILL_SQL);
  const after = reconcile(db);
  assert.equal(after.diff, 0);
  assert.deepEqual(
    [after.projectionRows, after.shadowRows, after.dropsRows, after.stateRows],
    [before.projectionRows, before.shadowRows, before.dropsRows, before.stateRows],
  );
  db.close();
});

test('排序规则①：同一 owner 取 source_exported_at 最新的那份（跟发布先后无关）', () => {
  const db = seed();
  const row = db
    .prepare("SELECT * FROM account_resources WHERE game_account_key = 'uid:1001'")
    .get();
  assert.equal(row.owner_account_id, 'acc-a');
  assert.equal(row.source_group_id, 'g1', 'g1 那份的数据更新（2026-11-20 > 2026-11-10）');
  assert.equal(row.source_exported_at, '2026-11-20T00:00:00.000Z');
  assert.deepEqual(JSON.parse(row.egg_game_ids), [202]);
  db.close();
});

test('排序规则②：跨 owner 最近发布者胜出', () => {
  const db = seed();
  const row = db
    .prepare("SELECT * FROM account_resources WHERE game_account_key = 'uid:2001'")
    .get();
  assert.equal(row.owner_account_id, 'acc-b', 'acc-b 在 g2 的 published_at=3000 最晚');
  assert.equal(
    db
      .prepare(
        "SELECT reason FROM resource_migration_drops WHERE game_account_key = 'uid:2001'",
      )
      .get().reason,
    'other-owner',
  );
  db.close();
});

test('排序规则③ + 留底：同 owner 的旧版本记为 older-version，非法键记为 invalid-key', () => {
  const db = seed();
  const drops = rows(
    db,
    'SELECT game_account_key, reason, kept_account_id FROM resource_migration_drops ORDER BY game_account_key',
  );
  assert.deepEqual(
    drops.map((row) => [row.game_account_key, row.reason]),
    [
      ['name:老号', 'invalid-key'],
      ['uid:1001', 'older-version'],
      ['uid:2001', 'other-owner'],
      ['uid:3001', 'older-version'],
    ],
  );
  assert.equal(drops[0].kept_account_id, null, '非法键没有可归属的账号');
  assert.equal(drops[1].kept_account_id, 'acc-a', '同 owner 的旧版本指向同一个账号');
  db.close();
});

test('信封：口径取该账号最后一次发布的那一行，medal 记成 medal', () => {
  const db = seed();
  const state = db
    .prepare("SELECT * FROM account_resource_state WHERE account_id = 'acc-a'")
    .get();
  assert.equal(state.mode, 'medal', 'acc-a 最后一次发布在 g2，那边口径是 medal');
  assert.equal(state.criteria_id, 'all-mothers-v4-medal');
  assert.equal(state.revision, 5, '取该账号成员行的最大 resource_revision');
  assert.equal(state.sharing_enabled, 1);
  db.close();
});

test('新表被改坏时：差异数、明细、退出码都能报出来', () => {
  const db = seed();
  db.prepare("DELETE FROM account_resources WHERE game_account_key = 'uid:1001'").run();
  db.prepare("UPDATE account_resources SET owner_account_id = 'acc-b' WHERE game_account_key = 'uid:3001'").run();
  db.prepare(
    `INSERT INTO account_resources
       (game_account_key, owner_account_id, account_name, source_exported_at,
        egg_game_ids, lines_json, source_group_id, source_published_at, updated_at)
     VALUES ('uid:9999', 'acc-a', '多出来的', '2026-11-20T00:00:00.000Z', '[1]', NULL, 'g1', 1000, ?)`,
  ).run(NOW);

  const result = reconcile(db);
  assert.equal(result.missing, 1);
  assert.equal(result.mismatched, 1);
  assert.equal(result.extra, 1);
  assert.equal(result.diff, 3);
  assert.equal(result.samples.length, 3);
  assert.deepEqual(
    result.samples.map((sample) => [sample.kind, sample.key]),
    [
      ['缺行', 'uid:1001'],
      ['不一致', 'uid:3001'],
      ['多余', 'uid:9999'],
    ],
  );

  const report = formatReport(result);
  assert.match(report, /差异：3 行（缺行 1 \/ 不一致 1 \/ 多余 1）/);
  assert.match(report, /\[不一致\] uid:3001 — 字段不一致：owner/);
  db.close();
});

test('新表还没建时：给出可执行的下一步，不抛 SQL 原文', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE mother_group_accounts (game_account_key TEXT)');
  assert.throws(() => reconcile(db), /先执行 functions\/migrations\/2026-11-28-account-resources\.sql/);
  db.close();
});

test('CLI：--print-sql 只打印 SQL（不连库），失败/缺参返回非 0', () => {
  const chunks = [];
  const original = process.stdout.write;
  process.stdout.write = (chunk) => {
    chunks.push(String(chunk));
    return true;
  };
  try {
    assert.equal(main([]), 2, '没有 --db 时是用法错误');
    assert.equal(main(['--print-sql']), 0);
  } finally {
    process.stdout.write = original;
  }
  const sql = chunks.join('');
  assert.match(sql, /account_resource_projection/);
  assert.match(sql, /resource_migration_drops/);
  assert.ok(!/undefined/.test(sql));
});

test('CLI：--db 真实文件，差异 0 退出 0；改坏后退出 1', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'roco-reconcile-'));
  const file = path.join(dir, 'shadow.sqlite');
  try {
    const fileDb = new DatabaseSync(file);
    fileDb.exec('PRAGMA foreign_keys = ON;');
    fileDb.exec(SCHEMA_SQL);
    fileDb.exec(`
      INSERT INTO accounts (id, created_at, last_seen_at, recovery_hash) VALUES
        ('acc-a', ${STAMP}, ${STAMP}, 'h'), ('acc-b', ${STAMP}, ${STAMP}, 'h');
      INSERT INTO mother_groups (id, owner_account_id, name, invite_hash, created_at) VALUES
        ('g1', 'acc-a', '组一', 'h1', ${STAMP}), ('g2', 'acc-a', '组二', 'h2', ${STAMP});
      INSERT INTO mother_group_members
        (group_id, account_id, display_name, joined_at, resource_revision, published_at, catalog_version, criteria_id)
      VALUES
        ('g1', 'acc-a', '甲', ${STAMP}, 1, 1000, 'cat-1', 'all-mothers-v4-perfect'),
        ('g2', 'acc-a', '甲', ${STAMP}, 2, 2000, 'cat-1', 'all-mothers-v4-perfect');
      INSERT INTO mother_group_accounts
        (group_id, game_account_key, member_account_id, account_name, source_exported_at, egg_game_ids)
      VALUES
        ('g1', 'uid:1001', 'acc-a', '甲A', '2026-11-20T00:00:00.000Z', '[101]');
    `);
    fileDb.exec(BACKFILL_SQL);
    fileDb.close();

    assert.equal(main(['--db', file]), 0, '一致时应退出 0');

    const broken = new DatabaseSync(file);
    broken.prepare("DELETE FROM account_resources WHERE game_account_key = 'uid:1001'").run();
    broken.close();

    assert.equal(main(['--db', file]), 1, '有差异时应退出 1');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
