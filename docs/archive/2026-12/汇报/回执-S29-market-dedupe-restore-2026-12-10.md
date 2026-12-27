# 回执 · S29 恢复 market 去重守卫与 4 条测试（2026-12-10）

分支：`fix/market-dedupe-restore-1210`（基于 `origin/test` @ `671c193`）。
**只恢复 `functions/` 两个文件；未改 `src/`、`scripts/`、`.github/`、`android-shell/`；未部署。**

## 命令 + 输出

```text
git diff origin/test --stat -- functions
 functions/_lib/eggBotBridge.market.test.ts | 157 +++++++++++++++++++++++++++++
 functions/_lib/market/events.ts            |  12 ++-
 2 files changed, 168 insertions(+), 1 deletion(-)

git diff 80daada -- functions/_lib/market/events.ts functions/_lib/eggBotBridge.market.test.ts
(无输出，exit 0；两个文件与 80daada 完全一致)

npx tsc -p functions/tsconfig.json --noEmit
(无输出，exit 0)

npx tsc -b
(无输出，exit 0)

npx vitest run --config vitest.functions.config.ts
 Test Files  9 passed (9)
      Tests  68 passed (68)

node tools/lint-copy.mjs
文案 lint 通过：存量 8 条，新增 0 条。
```

## 现状与原因

`feat/market-server-1207` 的 `80daada` 本身是完整的；回归发生在 `origin/test` 合并 PR#85 的 merge commit：`git diff 80daada origin/test -- functions` 显示只有两处回退——

- `functions/_lib/market/events.ts`：`enqueueMarketEvent()` 的「同订单同 side 只留一条」守卫被删，INSERT 的 `side` 又变回内联 `sideOf(input.kind)`；
- `functions/_lib/eggBotBridge.market.test.ts`：整个文件被删（157 行）。

`currentNotification()` 的 market 分支仍在，所以 claim 是通的；缺的是去重保护和守它的测试。

## 改了什么

- 从 `80daada` 恢复 `functions/_lib/market/events.ts`：`const side = sideOf(input.kind)` + 「同订单同 kind 只留一条」守卫（两类 `*-remind` 不套，按 attempt 分档）；INSERT 重新使用同一个 `side` 变量。`marketNotificationCurrent()` 等后续内容保持与 80daada 一致（`git diff 80daada` 为空）。
- 从 `80daada` 恢复 `functions/_lib/eggBotBridge.market.test.ts`：4 条真 SQLite 测试；
- 未动 `eggBotBridge.ts` / `market/tick.ts` / `currentNotification`；未新增其他改动。

恢复的 4 条测试覆盖：

| 用例 | 内容 |
| --- | --- |
| `两条 market.created 能被 claim 到（events=2）…` | claim 出 2 条、租约落库；ack 后 `attempts` 0→1 |
| `订单已 cancelled：order.created 不再返回…` | 订单结束后不再投递，`attempts` 保持 0 |
| `includeMarket:false 时仍被过滤（不回归）` | claim 开关过滤仍有效 |
| `同一订单同一 kind 只留一条（重复 enqueue 返回 false）` | **直接覆盖去重守卫**，重复 enqueue 返回 false、D1 只留 1 行 |

## 没做什么 / 边界

- **没有动 `functions/` 以外的代码**：只新增本回执；未改 `src/`、`scripts/`、`.github/`、`android-shell/`。
- **没有 rebase / 改写历史**：新分支基于 `origin/test` 当前 HEAD，只提交这两个文件的恢复；不动其他会话的提交。
- **没有部署、没有执行 migration**。
- **没有动 `currentNotification()` 的 market 分支**：`events.ts` 以 80daada 为准，后续内容逐行比对一致。
