-- 资源归账号 · Step 0（2026-11-28）：只建表 + 视图，不改旧表、不改任何读取路径。
--
-- 执行（由助理会话在发版窗口跑，实现会话不碰生产）：
--   npx wrangler d1 execute roco-toolbox-db --remote --file functions/migrations/2026-11-28-account-resources.sql
--   本地预览库把 --remote 换成 --local
--
-- 回滚（一行）：
--   DROP VIEW IF EXISTS account_resource_projection;
--   DROP TABLE IF EXISTS account_resources;
--   DROP TABLE IF EXISTS account_resource_state;
--   DROP TABLE IF EXISTS resource_migration_drops;
--   旧表零改动，所以上面的 DROP + 代码回退 = 完全回到今天的行为。
--
-- 可重复执行（表 / 索引 IF NOT EXISTS；视图 DROP + CREATE，因为 SQLite 的 CREATE VIEW 不支持 IF NOT EXISTS）。
-- 本文件与 functions/schema.sql 的 `>>> account-resources (2026-11-28)` 区块必须一致。

-- >>> account-resources (2026-11-28)
-- 资源归账号（Step 0：只建表 + 影子写，旧表仍是唯一读取来源）。
-- 方案：docs/方案-资源归账号-2026-11-28.md；执行步骤：docs/迁移-资源归账号-Step0-2026-11-28.md
-- 增量文件 functions/migrations/2026-11-28-account-resources.sql 必须与本区块一致
-- （tools/test/verify-mother-groups-schema.mjs 会逐列比较）。
--
-- 唯一一处不用 IF NOT EXISTS：SQLite 的 CREATE VIEW 不支持它，所以视图用 DROP + CREATE，
-- 仍然可重复执行（表与索引照旧用 IF NOT EXISTS）。

-- 资源本体：一个游戏 UID 全局只归一个账号（「一个 UID 不能同时属于两个账号」就靠这个主键）
CREATE TABLE IF NOT EXISTS account_resources (
  game_account_key    TEXT PRIMARY KEY,  -- 规范形式 uid:<正整数>（见 src/shared/motherGroups.ts）
  owner_account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  account_name        TEXT NOT NULL,
  source_exported_at  TEXT NOT NULL,     -- 这份游戏数据本身的导出时间（新旧判据）
  egg_game_ids        TEXT NOT NULL,     -- 达标母本蛋血脉 ID（JSON，升序）
  lines_json          TEXT,              -- 产线（JSON）；NULL = 旧摘要没带（未知）
  -- 以下两列只为「影子写 / 回填 / 对账」能复现同一套排序而留，不参与业务读取（Step 1 后可删）
  source_group_id     TEXT,              -- 这一行来自哪个组的发布
  source_published_at INTEGER,           -- 那次发布的成员级 published_at（毫秒）
  updated_at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_resources_owner
  ON account_resources (owner_account_id);

-- 账号级信封：整份资源的版本与口径，外加「要不要共享出去」
CREATE TABLE IF NOT EXISTS account_resource_state (
  account_id      TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  revision        INTEGER NOT NULL DEFAULT 0,   -- 每次写入 +1（客户端判新鲜度用）
  schema_version  INTEGER NOT NULL DEFAULT 1,
  criteria_id     TEXT NOT NULL,                -- 由用户自己的模式算出
  catalog_version TEXT NOT NULL,
  mode            TEXT NOT NULL,                -- 'perfect' | 'medal'
  published_at    INTEGER,
  sharing_enabled INTEGER NOT NULL DEFAULT 1,   -- 1 = 组里能看到；0 = 所有组都看不到
  updated_at      INTEGER NOT NULL
);

-- 旧的按组数据（mother_group_accounts）→ 账号级「应有一份」的唯一排序口径。
-- 回填 SQL、影子写、对账脚本都只认这个视图，避免三处各写一份排序规则。
-- 排序规则（与 docs/方案-资源归账号-2026-11-28.md §3.1 一致）：
--   ① 同一个 owner 的多个版本 → source_exported_at 最大（数据最新）
--   ② 跨 owner → published_at 最大（最近发布者胜出）
--   ③ 完全平局按 group_id 字典序最小，保证任何一次执行结果都一样
-- 键不规范的旧行（早期 `name:<账号名>`）**不进视图**：它们永远不能进新表，
-- 由回填写进 resource_migration_drops 留底（reason='invalid-key'）。
DROP VIEW IF EXISTS account_resource_projection;
CREATE VIEW account_resource_projection AS
WITH owner_best AS (
  SELECT a.game_account_key,
         a.member_account_id AS owner_account_id,
         a.account_name,
         a.source_exported_at,
         a.egg_game_ids,
         a.lines_json,
         a.group_id,
         COALESCE(m.published_at, 0) AS published_at,
         ROW_NUMBER() OVER (
           PARTITION BY a.game_account_key, a.member_account_id
           ORDER BY a.source_exported_at DESC, COALESCE(m.published_at, 0) DESC, a.group_id ASC
         ) AS owner_rank
    FROM mother_group_accounts a
    JOIN mother_group_members m
      ON m.group_id = a.group_id AND m.account_id = a.member_account_id
   WHERE LENGTH(a.game_account_key) > 4
     AND SUBSTR(a.game_account_key, 1, 4) = 'uid:'
     AND SUBSTR(a.game_account_key, 5) NOT GLOB '*[^0-9]*'
     AND SUBSTR(a.game_account_key, 5) NOT GLOB '0*'
)
SELECT game_account_key, owner_account_id, account_name, source_exported_at,
       egg_game_ids, lines_json, group_id, published_at
  FROM (
    SELECT owner_best.*,
           ROW_NUMBER() OVER (
             PARTITION BY game_account_key
             ORDER BY published_at DESC, source_exported_at DESC, group_id ASC
           ) AS key_rank
      FROM owner_best
     WHERE owner_rank = 1
  )
 WHERE key_rank = 1;

-- 迁移留底：只给回滚与核对用，不参与业务读
CREATE TABLE IF NOT EXISTS resource_migration_drops (
  game_account_key   TEXT NOT NULL,
  -- NULL = 这一行没有可归属的账号（键不是 uid:<正整数>，例如旧版本的 name:<账号名>）
  kept_account_id    TEXT,
  dropped_account_id TEXT NOT NULL,
  dropped_group_id   TEXT NOT NULL,
  source_exported_at TEXT NOT NULL,
  published_at       INTEGER,
  reason             TEXT NOT NULL,   -- 'other-owner' | 'older-version' | 'invalid-key'
  created_at         INTEGER NOT NULL,
  PRIMARY KEY (game_account_key, dropped_group_id, dropped_account_id)
);
-- <<< account-resources (2026-11-28)
