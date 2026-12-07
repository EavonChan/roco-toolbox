-- 集市服务端一期（2026-12-07）：挂单 / 订单 / 积分账户 / 积分流水。
--
-- 执行（由助理会话在发版窗口跑，实现会话不碰生产）：
--   npx wrangler d1 execute roco-toolbox-db --remote --file functions/migrations/2026-12-07-market.sql
--   本地预览把 --remote 换成 --local
--
-- 回滚（顺序不能反，先删触发器再删表）：
--   DROP TRIGGER IF EXISTS points_signin_credit;
--   DROP TABLE IF EXISTS points_ledger;
--   DROP TABLE IF EXISTS points_accounts;
--   DROP TABLE IF EXISTS market_orders;
--   DROP TABLE IF EXISTS market_listings;
--
-- 可重复执行：表 / 索引 / 触发器全部 IF NOT EXISTS。
-- 本文件与 functions/schema.sql 的 `>>> market (2026-12-07)` 区块必须一致。

-- >>> market (2026-12-07)
-- 挂单：egg_snapshot 是上架那一刻的蛋资料快照（JSON），列表直接读它，
-- 不依赖蛋仓最新状态；同一颗蛋同时只能有一个 active / ordered 挂单。
CREATE TABLE IF NOT EXISTS market_listings (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  egg_key       TEXT NOT NULL,
  egg_snapshot  TEXT NOT NULL,
  price         INTEGER NOT NULL CHECK(price BETWEEN 1 AND 999),
  status        TEXT NOT NULL DEFAULT 'active'
                CHECK(status IN ('active', 'ordered', 'sold', 'cancelled')),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_listings_status_account
  ON market_listings(status, account_id);
CREATE INDEX IF NOT EXISTS idx_market_listings_account_created
  ON market_listings(account_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_market_listings_open_egg
  ON market_listings(egg_key) WHERE status IN ('active', 'ordered');

-- 订单：买家可直接确认（settling → completed），卖家先发货则 settling → shipped → completed；
-- cancelled 只从 settling / shipped 进入。
-- cancelled_at 是审计列（brief 的必备列之外补的），用来给重复撤单做幂等判定。
CREATE TABLE IF NOT EXISTS market_orders (
  id                TEXT PRIMARY KEY,
  listing_id        TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  buyer_account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  seller_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  price             INTEGER NOT NULL CHECK(price > 0),
  status            TEXT NOT NULL DEFAULT 'settling'
                    CHECK(status IN ('settling', 'shipped', 'completed', 'cancelled')),
  created_at        INTEGER NOT NULL,
  shipped_at        INTEGER,
  remind_count      INTEGER NOT NULL DEFAULT 0,
  completed_at      INTEGER,
  cancelled_at      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_market_orders_buyer_status
  ON market_orders(buyer_account_id, status);
CREATE INDEX IF NOT EXISTS idx_market_orders_seller_status
  ON market_orders(seller_account_id, status);
-- 同一挂单同时只能有一笔进行中的订单；撤单后可重新下单。
CREATE UNIQUE INDEX IF NOT EXISTS uniq_market_orders_open_listing
  ON market_orders(listing_id) WHERE status IN ('settling', 'shipped');

-- 积分账户：可用 / 结算中两个数，是余额的唯一权威。
-- CHECK(available >= 0) 让「余额不足」在下单批次里直接报错回滚，避免先扣成负数。
CREATE TABLE IF NOT EXISTS points_accounts (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  available  INTEGER NOT NULL DEFAULT 0 CHECK(available >= 0),
  settling   INTEGER NOT NULL DEFAULT 0 CHECK(settling >= 0),
  updated_at INTEGER NOT NULL
);

-- 积分流水：只追加。ref_id 对 buy / sell / refund 存订单 id，对 signin 存北京日期。
CREATE TABLE IF NOT EXISTS points_ledger (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  delta      INTEGER NOT NULL,
  kind       TEXT NOT NULL CHECK(kind IN ('signin', 'buy', 'sell', 'refund', 'initial')),
  ref_id     TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_points_ledger_account_created
  ON points_ledger(account_id, created_at DESC);
-- 一笔订单只能各记一次买入 / 卖出 / 退款；重复请求插不进去。
CREATE UNIQUE INDEX IF NOT EXISTS uniq_points_ledger_buy
  ON points_ledger(ref_id) WHERE kind = 'buy';
CREATE UNIQUE INDEX IF NOT EXISTS uniq_points_ledger_sell
  ON points_ledger(ref_id) WHERE kind = 'sell';
CREATE UNIQUE INDEX IF NOT EXISTS uniq_points_ledger_refund
  ON points_ledger(ref_id) WHERE kind = 'refund';
CREATE UNIQUE INDEX IF NOT EXISTS uniq_points_ledger_signin
  ON points_ledger(account_id, ref_id) WHERE kind = 'signin';

-- 签到加分由触发器完成：一条 INSERT OR IGNORE 同时保证「当日只加一次」与「钱和流水同批落库」。
CREATE TRIGGER IF NOT EXISTS points_signin_credit
AFTER INSERT ON points_ledger
WHEN NEW.kind = 'signin'
BEGIN
  UPDATE points_accounts
     SET available = available + NEW.delta,
         updated_at = NEW.created_at
   WHERE account_id = NEW.account_id;
END;
-- <<< market (2026-12-07)
