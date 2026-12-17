-- 手动配对（2026-12-13）：待标注左列的「＋ 手动指定父母」。
--
-- 口径（Q-122，用户 2026-12-13 18:5x 拍板 B：跨设备同步）：
-- - 一个登录账号（account_id）+ 一个角色（game_account_key，uid:<正整数>）+ 一个蛋物种（egg_game_id）
--   只保留一行；同一物种再确认一次 = 覆盖母本 / 种公。
-- - 删除用 deleted_at 软删（tombstone）：别的设备拉 includeDeleted 时能看到「这条已删」，
--   不会把旧数据又当新配对用。软删后同一 scope 再 PUT = 原行复活（id 不变）。
-- - 服务端只存 petId，不存精灵快照：父母卡由前端用本机收集池按 id 解析；
--   服务端不校验性别 / 蛋组 / 物种（它没有精灵池），这些由客户端在提交前保证。
--
-- 执行（由助理会话在发版窗口跑，实现会话不碰生产）：
--   npx wrangler d1 execute roco-toolbox-db --remote --file functions/migrations/2026-12-13-manual-pairs.sql
--   本地预览把 --remote 换成 --local
--
-- 回滚（先删索引再删表）：
--   DROP INDEX IF EXISTS uniq_manual_pairs_scope;
--   DROP INDEX IF EXISTS idx_manual_pairs_account_updated;
--   DROP TABLE IF EXISTS manual_pairs;
--
-- 可重复执行：表 / 索引全部 IF NOT EXISTS。
-- 本文件与 functions/schema.sql 的 `>>> manual-pairs (2026-12-13)` 区块必须一致。

-- >>> manual-pairs (2026-12-13)
-- 手动配对：同一登录账号 + 角色 + 蛋物种只有一行；deleted_at 非空 = 已删除（保留给跨设备同步）。
CREATE TABLE IF NOT EXISTS manual_pairs (
  id               TEXT PRIMARY KEY,
  account_id       TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  game_account_key TEXT NOT NULL,
  egg_game_id      INTEGER NOT NULL CHECK(egg_game_id > 0),
  mother_pet_id    TEXT NOT NULL,
  father_pet_id    TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER,
  CHECK(mother_pet_id <> father_pet_id),
  CHECK(length(game_account_key) BETWEEN 1 AND 64),
  CHECK(length(mother_pet_id) BETWEEN 1 AND 128),
  CHECK(length(father_pet_id) BETWEEN 1 AND 128)
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_manual_pairs_scope
  ON manual_pairs(account_id, game_account_key, egg_game_id);
CREATE INDEX IF NOT EXISTS idx_manual_pairs_account_updated
  ON manual_pairs(account_id, updated_at DESC);
-- <<< manual-pairs (2026-12-13)
