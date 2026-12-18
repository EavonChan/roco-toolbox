-- 鸡蛋换蛋小组状态拆表（2026-12-18）：把 eggs 从 egg_matching_groups.state_json 移到子表。
--
-- 背景（2026-12-18 线上实测）：
--   主群 19445fa2-4f94-4c3f-894f-d0b34f3893a2 的 state_json = 1,439,533 B；
--   其中 eggs = 2208 颗、占 1,224,265 B（85%），D1 单行硬限 2,000,000 B。
--   拆表后该行 meta 约 215,260 B（demands/trades/lines 等），不再随蛋数量线性膨胀。
--
-- 执行（由助理会话在发版窗口跑；实现会话不执行）：
--   npx wrangler d1 execute roco-toolbox-db --remote --file functions/migrations/2026-12-18-egg-state-split.sql
--   本地预览把 --remote 换成 --local
--
-- 可重复执行：表 / 索引全部 IF NOT EXISTS；搬迁用 INSERT OR IGNORE，第二次跑源已没有 $.eggs。
-- 本文件与 functions/schema.sql 的 `>>> egg-state-split (2026-12-18)` 区块必须一致。
--
-- 回滚（先还原 state_json 的 $.eggs，再删索引和子表；顺序不能反）：
--   UPDATE egg_matching_groups
--      SET state_json = json_set(
--        state_json,
--        '$.eggs',
--        json(COALESCE((
--          SELECT json_group_array(json(x.data_json))
--            FROM (SELECT data_json FROM egg_matching_group_eggs e
--                   WHERE e.group_id = egg_matching_groups.group_id
--                   ORDER BY e.ord ASC, e.account_id ASC, e.egg_id ASC) x
--        ), '[]'))
--      )
--    WHERE json_valid(state_json);
--   DROP INDEX IF EXISTS idx_egg_matching_group_eggs_account;
--   DROP INDEX IF EXISTS idx_egg_matching_group_eggs_order;
--   DROP TABLE IF EXISTS egg_matching_group_eggs;

-- >>> egg-state-split (2026-12-18)
-- 每颗蛋一行，按 (group_id, account_id, egg_id) 唯一；ord 保留原 eggs 数组顺序。
-- state_json 只留轻量 meta（demands / trades / lines / birthLog / ...），不再有 eggs。
CREATE TABLE IF NOT EXISTS egg_matching_group_eggs (
  group_id   TEXT NOT NULL REFERENCES egg_matching_groups(group_id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  egg_id     TEXT NOT NULL,
  ord        INTEGER NOT NULL CHECK(ord >= 0),
  data_json  TEXT NOT NULL,
  PRIMARY KEY (group_id, account_id, egg_id)
);
CREATE INDEX IF NOT EXISTS idx_egg_matching_group_eggs_order
  ON egg_matching_group_eggs(group_id, ord);
CREATE INDEX IF NOT EXISTS idx_egg_matching_group_eggs_account
  ON egg_matching_group_eggs(group_id, account_id, ord);

-- 把既有所有小组的 $.eggs 无损搬进子表；空 / 非法 state 跳过，不炸迁移。
INSERT OR IGNORE INTO egg_matching_group_eggs (group_id, account_id, egg_id, ord, data_json)
SELECT g.group_id,
       COALESCE(json_extract(e.value, '$.accountId'), ''),
       COALESCE(json_extract(e.value, '$.id'), ''),
       CAST(e.key AS INTEGER),
       json(e.value)
  FROM egg_matching_groups g,
       json_each(
         CASE WHEN json_valid(g.state_json) THEN g.state_json ELSE '{}' END,
         '$.eggs'
       ) e
 WHERE CASE WHEN json_valid(g.state_json)
            THEN json_type(g.state_json, '$.eggs')
            ELSE NULL END = 'array';

UPDATE egg_matching_groups
   SET state_json = json_remove(state_json, '$.eggs')
 WHERE json_valid(state_json)
   AND json_type(state_json, '$.eggs') = 'array';
-- <<< egg-state-split (2026-12-18)
