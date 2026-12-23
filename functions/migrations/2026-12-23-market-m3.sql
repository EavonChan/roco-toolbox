-- >>> market-m3 demand alerts (2026-12-23)
-- 换蛋集市 M3（T-20261223-03）：需求到货/降价提醒（含预算）。
--
-- 纯 additive：只新建两张表 + 索引，不改 2026-12-23 夜间批已有的 market_* 表结构，
-- 不重建表、不回填旧数据。全部语句 IF NOT EXISTS，重复执行安全（无 DROP / DELETE）。
--
-- 1) market_demand_watches：open 且开启提醒的 EggDemand 的只读投影（订阅表）。
--    挂单新建 / 降价时只按 egg_game_id + 索引查这张表，不扫 egg_matching_groups 的 state_json，
--    也不扫全量用户需求；单次最多评估 200 条候选（见 demandWatch.ts DEMAND_WATCH_SCAN_LIMIT）。
--    需求撤回 / 成交 / 关闭提醒 / 改预算时同步把对应行置为 inactive（active=0, notify_enabled=0）。
-- 2) market_demand_alerts：站内到货提醒记录。id 是稳定 eventId
--    `market:demand.match:<demandId>:<listingId>:<priceBand>`（priceBand = 挂单价格整数），
--    同一需求同挂单同价格档只写一次；每日每账号最多 20 条（demandWatch.ts 常量）。
--    只放公开挂单摘要（物种/性格/体型/声音/绿窝/说明），不存也不返回卖家账号 / 昵称 / 游戏 UID。
--
-- 应用顺序：先执行本文件，再发布带提醒读取/写入的代码。回滚仅需（确认无数据依赖后）：
--   DROP TABLE IF EXISTS market_demand_alerts;
--   DROP TABLE IF EXISTS market_demand_watches;

CREATE TABLE IF NOT EXISTS market_demand_watches (
  demand_id            TEXT PRIMARY KEY,
  group_id             TEXT NOT NULL,
  demander_account_id  TEXT NOT NULL,
  egg_game_id          INTEGER NOT NULL CHECK(egg_game_id > 0),
  natures_json         TEXT NOT NULL DEFAULT '[]',
  body                 TEXT NOT NULL DEFAULT '',
  voice                TEXT NOT NULL DEFAULT '',
  green_nest           INTEGER NOT NULL DEFAULT 0 CHECK(green_nest IN (0, 1)),
  budget_points        INTEGER CHECK(budget_points IS NULL OR budget_points BETWEEN 0 AND 999),
  notify_enabled       INTEGER NOT NULL DEFAULT 0 CHECK(notify_enabled IN (0, 1)),
  active               INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_demand_watches_egg_active
  ON market_demand_watches (egg_game_id, active, notify_enabled);
CREATE INDEX IF NOT EXISTS idx_market_demand_watches_demander
  ON market_demand_watches (demander_account_id, active);

CREATE TABLE IF NOT EXISTS market_demand_alerts (
  id                    TEXT PRIMARY KEY,
  demand_id             TEXT NOT NULL,
  listing_id            TEXT NOT NULL,
  demander_account_id   TEXT NOT NULL,
  egg_game_id           INTEGER NOT NULL,
  price                 INTEGER NOT NULL CHECK(price BETWEEN 0 AND 999),
  price_band            TEXT NOT NULL,
  listing_summary_json  TEXT NOT NULL,
  created_at            INTEGER NOT NULL,
  UNIQUE(demand_id, listing_id, price_band)
);
CREATE INDEX IF NOT EXISTS idx_market_demand_alerts_account_created
  ON market_demand_alerts (demander_account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_market_demand_alerts_listing
  ON market_demand_alerts (listing_id);
-- <<< market-m3 demand alerts (2026-12-23)
