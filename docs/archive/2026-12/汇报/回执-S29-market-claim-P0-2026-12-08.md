# 回执 · S29 P0：market 事件 claim 被静默跳过（2026-12-08）

工作区 `D:\roco-build\wt-mserver`，分支 `feat/market-server-1207`。
**未部署；合并后由 A1 部署。**

## 命令 + 输出

```text
npx tsc -p functions/tsconfig.json --noEmit
(无输出，exit 0)

npx tsc -b
(无输出，exit 0)

npx vitest run --config vitest.functions.config.ts
 Test Files  9 passed (9)
      Tests  68 passed (68)

npx vitest run --config vitest.functions.config.ts functions/_lib/eggBotBridge.market.test.ts --reporter=verbose
 ✓ market 事件 claim > 两条 market.created 能被 claim 到（events=2），租约落库；ack 后 attempts+1
 ✓ market 事件 claim > 订单已 cancelled：order.created 不再返回，attempts 保持 0
 ✓ market 事件 claim > includeMarket:false 时仍被过滤（不回归）
 ✓ market 事件 claim > 同一订单同一 kind 只留一条（重复 enqueue 返回 false）
 Tests  4 passed (4)

node tools/lint-copy.mjs
文案 lint 通过：存量 9 条，新增 0 条。
```

## 改前 / 改后实测（同一用例）

为按 P0 复现，临时去掉 `currentNotification()` 里的 market 分支（与线上旧代码一致），跑同一条 claim 用例：

```text
npx vitest run --config vitest.functions.config.ts functions/_lib/eggBotBridge.market.test.ts -t "两条 market.created"
 × 两条 market.created 能被 claim 到（events=2）…
   → expected [] to have a length of 2 but got +0
 Tests  1 failed | 3 skipped (4)
```

恢复 market 分支后：

```text
npx vitest run --config vitest.functions.config.ts functions/_lib/eggBotBridge.market.test.ts -t "两条 market.created"
 ✓ 两条 market.created 能被 claim 到（events=2），租约落库；ack 后 attempts+1
 Tests  1 passed | 3 skipped (4)
```

说明：本分支在 `76fdc96` 已加过 `currentNotification` 的 market 分支；线上若仍命中旧代码，合并本分支后即恢复。本轮同时补了状态判断测试与去重守卫。

## 根因与修复

`currentNotification()` 原来只认识 `reminder` / `exchange`，其余落到：

```ts
return tasks.some(task => patrolTaskKey(task) === payload.taskKey);
```

market payload 没有 `taskKey` → 永远 false → claim 的 `if (!(await currentNotification(...))) continue` 跳过，行一直 `pending`、`attempts=0`。

修复（`functions/_lib/eggBotBridge.ts:73`）：

```ts
if (typeof payload.kind === 'string' && payload.kind.startsWith('market.')) {
  return marketNotificationCurrent(db, payload);
}
```

`marketNotificationCurrent()`（`functions/_lib/market/events.ts`）从 `payload.orderId` 查 `market_orders`，按订单状态判定：

| kind | 放行条件 |
| --- | --- |
| `market.order.created` | 订单存在且 `status IN ('settling','shipped')` |
| `market.ship.remind` | `settling` |
| `market.confirm.remind` | `shipped` |
| `market.confirm.overdue` | `completed` |
| `market.ship.timeout` | `cancelled` |
| 订单不存在 / 未知 kind | `false` |

> `attempts` 的语义沿用现有桥：claim 只写租约（`status='leased'`, `lease_token`），`ack` 时 `attempts+1`。所以「claim 成功」看 `events>0` + 租约落库；测试里再 ack 一次验证 `attempts` 从 0 变 1。

## 去重守卫

`enqueueMarketEvent()` 增加第二道保险：**同一订单同一 `side` 只留一条**（提醒按 attempt 分档，两类 `*-remind` 不套这个守卫，靠 eventId 的 `:attempt` 区分）。即使 eventId 规则以后变化，重复下单 / 重复 tick 也不会产生重复通知。

## 测试覆盖（真 SQLite）

| 要求 | 用例 |
| --- | --- |
| market 行能被 claim | `eggBotBridge.market.test.ts` · `两条 market.created…events=2，租约落库；ack 后 attempts+1` |
| 订单 cancelled 后不再返回 | `…订单已 cancelled：order.created 不再返回，attempts 保持 0` |
| includeMarket:false 不回归 | `…includeMarket:false 时仍被过滤` |
| 同订单同 kind 只一条 | `…同一订单同一 kind 只留一条（重复 enqueue 返回 false）` |

## 改了什么

- `functions/_lib/eggBotBridge.ts`：`currentNotification()` 显式放行 `market.*`，转 `marketNotificationCurrent()`（不是无脑 true）。
- `functions/_lib/market/events.ts`：`enqueueMarketEvent()` 增加「同订单同 side 只一条」守卫（非 remind）。
- 新增 `functions/_lib/eggBotBridge.market.test.ts`（4 条，真 SQLite + 实际 claim / ack）。
- 未改 `marketNotificationCurrent()` 的状态判断（此前已实现，本轮补测试验证）。

## 没做什么 / 边界

- **没有改生产库**：未执行 migration、未改 D1 数据；线上那 4 条 `pending` 行合并部署后会被 claim 领走。
- **没有改机器人代码**：协议不变，仍按 `eventId` 去重。
- **没有动 `ack` 的 outcome 白名单**：仍只接受 `sent|failed|unbound`。
- **没跑全量前端测试、没部署**：只跑 functions 68 条 + 两个 `tsc`。
