#!/usr/bin/env node
/**
 * 资源归账号 · Step 0 对账脚本（2026-11-28）
 *
 * 比什么：旧表 `mother_group_accounts` 的「账号级投影」（视图 `account_resource_projection`，
 * 也就是 docs/方案-资源归账号-2026-11-28.md §3.1 那套排序） vs 新表 `account_resources`。
 * 差异 0 = 「此刻重跑一遍回填」得到的结果，与新表里的影子数据完全一致。
 *
 * 用法：
 *   node scripts/reconcile-account-resources.mjs --db <本地 SQLite 文件>
 *   node scripts/reconcile-account-resources.mjs --print-sql   # 打印线上要跑的 SQL
 *
 * 线上怎么跑（不在本脚本里，避免误连生产）：
 *   node scripts/reconcile-account-resources.mjs --print-sql > tmp/reconcile-account-resources.sql
 *   npx wrangler d1 execute roco-toolbox-db --remote --file tmp/reconcile-account-resources.sql
 *
 * 退出码：0 = 差异 0；1 = 有差异；2 = 用法或数据库错误（例如新表还没建）。
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 汇总：一次拿齐所有计数，避免多次往返。 */
export const SUMMARY_SQL = `
SELECT
  (SELECT COUNT(*) FROM mother_group_accounts)                       AS old_rows,
  (SELECT COUNT(*) FROM account_resource_projection)                 AS projection_rows,
  (SELECT COUNT(*) FROM account_resources)                           AS shadow_rows,
  (SELECT COUNT(*) FROM account_resource_state)                      AS state_rows,
  (SELECT COUNT(*)
     FROM account_resource_projection p
     LEFT JOIN account_resources s ON s.game_account_key = p.game_account_key
    WHERE s.game_account_key IS NULL)                               AS missing_rows,
  (SELECT COUNT(*)
     FROM account_resource_projection p
     JOIN account_resources s ON s.game_account_key = p.game_account_key
    WHERE p.owner_account_id <> s.owner_account_id
       OR p.account_name <> s.account_name
       OR p.source_exported_at <> s.source_exported_at
       OR p.egg_game_ids <> s.egg_game_ids
       OR COALESCE(p.lines_json, '') <> COALESCE(s.lines_json, '')) AS mismatched_rows,
  (SELECT COUNT(*)
     FROM account_resources s
     LEFT JOIN account_resource_projection p ON p.game_account_key = s.game_account_key
    WHERE p.game_account_key IS NULL)                               AS extra_rows,
  (SELECT COUNT(*)
     FROM (SELECT DISTINCT owner_account_id FROM account_resources) r
     LEFT JOIN account_resource_state st ON st.account_id = r.owner_account_id
    WHERE st.account_id IS NULL)                                    AS state_missing_rows,
  (SELECT COUNT(*) FROM resource_migration_drops)                    AS drops_rows
`;

/** 差异明细：最多 20 条，按「缺行 → 不一致 → 多余」排。 */
export const DIFF_SQL = `
SELECT '缺行' AS kind,
       p.game_account_key AS game_account_key,
       '投影有、新表没有' AS detail
  FROM account_resource_projection p
  LEFT JOIN account_resources s ON s.game_account_key = p.game_account_key
 WHERE s.game_account_key IS NULL
UNION ALL
SELECT '不一致',
       p.game_account_key,
       TRIM(
         CASE WHEN p.owner_account_id   <> s.owner_account_id   THEN ' owner'  ELSE '' END ||
         CASE WHEN p.account_name       <> s.account_name       THEN ' account_name' ELSE '' END ||
         CASE WHEN p.source_exported_at <> s.source_exported_at THEN ' source_exported_at' ELSE '' END ||
         CASE WHEN p.egg_game_ids       <> s.egg_game_ids       THEN ' egg_game_ids' ELSE '' END ||
         CASE WHEN COALESCE(p.lines_json, '') <> COALESCE(s.lines_json, '') THEN ' lines_json' ELSE '' END
       )
  FROM account_resource_projection p
  JOIN account_resources s ON s.game_account_key = p.game_account_key
 WHERE p.owner_account_id   <> s.owner_account_id
    OR p.account_name       <> s.account_name
    OR p.source_exported_at <> s.source_exported_at
    OR p.egg_game_ids       <> s.egg_game_ids
    OR COALESCE(p.lines_json, '') <> COALESCE(s.lines_json, '')
UNION ALL
SELECT '多余',
       s.game_account_key,
       '新表有、投影没有（该号在所有组都已撤回）'
  FROM account_resources s
  LEFT JOIN account_resource_projection p ON p.game_account_key = s.game_account_key
 WHERE p.game_account_key IS NULL
LIMIT 20
`;

const number = (value) => (typeof value === 'number' ? value : Number(value ?? 0));

/**
 * 跑一次对账。
 *
 * `db` 只需要 `prepare(sql).get()/all()`（node:sqlite 的 DatabaseSync 就够用）。
 * 返回纯数据；打印与退出码留给 CLI / 测试各自决定。
 */
export function reconcile(db) {
  let summary;
  try {
    summary = db.prepare(SUMMARY_SQL).get();
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/no such table|no such view/i.test(message)) {
      throw new Error(
        `新表还没建好（${message}）。先执行 functions/migrations/2026-11-28-account-resources.sql，再建/迁移数据。`,
      );
    }
    throw error;
  }

  const result = {
    oldRows: number(summary.old_rows),
    projectionRows: number(summary.projection_rows),
    shadowRows: number(summary.shadow_rows),
    stateRows: number(summary.state_rows),
    missing: number(summary.missing_rows),
    mismatched: number(summary.mismatched_rows),
    extra: number(summary.extra_rows),
    stateMissing: number(summary.state_missing_rows),
    dropsRows: number(summary.drops_rows),
    samples: [],
  };
  result.diff = result.missing + result.mismatched + result.extra;
  if (result.diff > 0) {
    result.samples = db.prepare(DIFF_SQL).all().map((row) => ({
      kind: String(row.kind),
      key: String(row.game_account_key),
      detail: String(row.detail ?? '').trim(),
    }));
  }
  return result;
}

/** 人看的报告；数字只从库里来，会话里不要手抄。 */
export function formatReport(result, source = '') {
  const lines = [];
  if (source) lines.push(`数据源：${source}`);
  lines.push(`旧表 mother_group_accounts：${result.oldRows} 行`);
  lines.push(`旧表投影（应有的一份）：${result.projectionRows} 行`);
  lines.push(`新表 account_resources：${result.shadowRows} 行`);
  lines.push(
    `新表 account_resource_state：${result.stateRows} 行` +
      (result.stateMissing > 0 ? `（另有 ${result.stateMissing} 个有资源的账号缺信封）` : ''),
  );
  if (result.dropsRows > 0) {
    lines.push(`迁移留底 resource_migration_drops：${result.dropsRows} 行（留底不算差异）`);
  }
  lines.push(
    `差异：${result.diff} 行` +
      (result.diff > 0
        ? `（缺行 ${result.missing} / 不一致 ${result.mismatched} / 多余 ${result.extra}）`
        : ''),
  );

  if (result.diff > 0) {
    lines.push('前 20 条：');
    result.samples.forEach((sample, index) => {
      const detail =
        sample.kind === '不一致' && sample.detail
          ? `字段不一致：${sample.detail}`
          : sample.detail;
      lines.push(`  ${index + 1}. [${sample.kind}] ${sample.key}${detail ? ` — ${detail}` : ''}`);
    });
    lines.push('不对：影子写或回填没跟上，Step 1 之前必须清零。');
  } else {
    lines.push('一致：新表 = 此刻重跑一遍回填的结果。');
  }
  return lines.join('\n');
}

const USAGE = `资源归账号 Step 0 对账

  node scripts/reconcile-account-resources.mjs --db <sqlite 文件>   本地对账（差异 0 退出码 0）
  node scripts/reconcile-account-resources.mjs --print-sql          打印线上要跑的 SQL
`;

export function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (argv.includes('--print-sql')) {
    process.stdout.write(
      [
        '-- 资源归账号 Step 0 对账（由 scripts/reconcile-account-resources.mjs 生成）',
        '-- 跑法：npx wrangler d1 execute roco-toolbox-db --remote --file <本文件>',
        '',
        `${SUMMARY_SQL.trim()};`,
        '',
        `${DIFF_SQL.trim()};`,
        '',
      ].join('\n'),
    );
    return 0;
  }

  const index = argv.indexOf('--db');
  const dbPath = index >= 0 ? argv[index + 1] : null;
  if (!dbPath) {
    process.stderr.write(USAGE);
    return 2;
  }

  let db;
  try {
    // 只在 --db 分支里加载 node:sqlite：--print-sql 不该依赖本机有什么 Node 版本
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    db = new DatabaseSync(path.resolve(dbPath), { readOnly: true });
  } catch (error) {
    process.stderr.write(`打不开数据库 ${dbPath}：${error?.message ?? error}\n`);
    return 2;
  }

  try {
    const result = reconcile(db);
    process.stdout.write(`${formatReport(result, path.resolve(dbPath))}\n`);
    return result.diff === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error?.message ?? error}\n`);
    return 2;
  } finally {
    db.close();
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
