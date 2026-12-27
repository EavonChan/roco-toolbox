# 回执 · S29 claim 支持 includeMarket（2026-12-08）

工作区 `D:\roco-build\wt-mserver`，分支 `feat/market-server-1207`。
**只改 claim 选行 + 测试：未部署、未执行 migration。**

## 命令 + 输出

```text
npx tsc -p functions/tsconfig.json --noEmit
(无输出，exit 0)

npx tsc -b
(无输出，exit 0)

npx vitest run --config vitest.functions.config.ts functions/_lib/eggBotBridge.claim.test.ts --reporter=verbose
 ✓ claim includeMarket > includeMarket: 0 → 不返回 market-*，但保留 reminder / exchange
 ✓ claim includeMarket > 不带 includeMarket → 默认 1，market-* 照常返回
 ✓ claim includeMarket > includeMarket: 1 → 返回 market-*；请求体解析兼容 false / 0 / "0"
 Test Files  1 passed (1)
      Tests  3 passed (3)

npx vitest run --config vitest.functions.config.ts
 Test Files  8 passed (8)
      Tests  64 passed (64)

node tools/lint-copy.mjs
文案 lint 通过：存量 9 条，新增 0 条。
```

## claim SQL 前后对比

改前（`functions/_lib/eggBotBridge.ts` claim 分支）：

```sql
SELECT n.* FROM egg_patrol_notifications n JOIN egg_bot_bindings b
  ON b.group_id=n.group_id AND b.binding_version=n.binding_version AND b.enabled=1
 WHERE b.bot_id=? AND b.qq_group_id=?
   AND n.status IN ('pending','leased') AND n.next_at<=? AND n.lease_until<=?
 ORDER BY n.created_at LIMIT 20
-- bind: botId, qqGroupId, now, now
```

改后：

```sql
SELECT n.* FROM egg_patrol_notifications n JOIN egg_bot_bindings b
  ON b.group_id=n.group_id AND b.binding_version=n.binding_version AND b.enabled=1
 WHERE b.bot_id=? AND b.qq_group_id=? AND (? = 1 OR n.side NOT LIKE 'market-%')
   AND n.status IN ('pending','leased') AND n.next_at<=? AND n.lease_until<=?
 ORDER BY n.created_at LIMIT 20
-- bind: botId, qqGroupId, includeMarket, now, now
```

参数解析：`includeMarketOf(input)` 把 `false / 0 / "0"` 视为 `0`，其余（含缺省、`1`、`true`）视为 `1`；缺省 `1` 与老机器人兼容。

## 三条测试输出

```text
✓ claim includeMarket > includeMarket: 0 → 不返回 market-*，但保留 reminder / exchange
✓ claim includeMarket > 不带 includeMarket → 默认 1，market-* 照常返回
✓ claim includeMarket > includeMarket: 1 → 返回 market-*；请求体解析兼容 false / 0 / "0"
```

测试用真 SQLite：同一库插入 `side=reminder` / `exchange-request` / `market-order-created` 三行，分别用 `includeMarket 0`、缺省、`1` 调 `claimNotificationRows()`，断言返回的 id 列表。

## 改了什么

- `functions/_lib/eggBotBridge.ts`：抽出 `claimNotificationRows()`（claim 选行 SQL），新增 `(? = 1 OR n.side NOT LIKE 'market-%')`；新增 `includeMarketOf()` 解析请求体；原 claim 分支改调这两个函数。`ack` / `validate` / `ingest` 未动。
- 新增 `functions/_lib/eggBotBridge.claim.test.ts`（3 条），复用 `openFullDb()` 的完整 schema 与绑定种子。
- 没有改 `market/*` 事件产出、tick、前端、migration。

## 没做什么 / 边界

- **只动了 claim 选行**：`ack` / `validate` / `ingest` / `disable` / `redeem` 一字未改。
- **没有改 `includeMarket` 的存储或机器人侧**：开关是请求体参数，不落库；机器人每次 claim 自己带。
- **没有跑全量前端测试、没部署、没发版**：只跑 functions 64 条 + `tsc -b` + `tsc -p functions`。

## 我定了什么

- `includeMarket` 缺省按 `1` 处理：老机器人不带该字段时行为完全不变；只有显式 `false / 0 / "0"` 才过滤 `market-*`。
- 只按 `side NOT LIKE 'market-%'` 过滤，不解析 payload：机器人关开关时连 `market.*` 行都不领，避免空转。
