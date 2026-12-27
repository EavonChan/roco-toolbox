---
id: T-20261220-13
title: 集市 P0 止血（隐藏假购物车、48/72h 文案、不可买原因可见、空结果态）
type: S
state: done
priority: P1
owner: lead
executor: market-p0-fixes（独立可见实现会话 session-5c684ad1-67d3-4225-92bd-a51aef6c3fd3）
worktree: D:\roco-build\wt-market-p0-fixes-1220
branch: feat/market-p0-fixes-2026-12-20
spec: docs/汇报/集市-买蛋用户体验走查-2026-12-20.md
prototype: null
acceptance: docs/验收/集市-P0止血-验收用例-2026-12-20.md
gate: [ui, code]
approval: "用户 2026-12-20 21:5x 选择 Q-05 选项A：先P0止血 + 出P1重设计原型（购物车暂隐藏占位）"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-13 · 集市 P0 止血

## 目标
按评审 B-05/B-06/B-08/B-09 做 4 件小修：①隐藏假的「加入购物车」占位（购物车暂不做）；②购买确认 48h/72h 交付文案与后端规则统一；③买不了原因（积分不足/自己的上架/已被下单）在卡内可见，积分不足显示还差多少分并提示签到；④筛选无结果与真空集市分开文案并提供「清除筛选」。

## 非目标
不做集市重设计/新原型（T-14 设计会话另出）；不做游客只读、不做购物车、不做卖家信任、不改后端/订单独占/货架 v4；不改验收或弱化断言；不部署/打包/发版。

## 白名单
- `src/ui/market/**`（含测试；可改 MarketEggCard/MarketPage 及 market 内相关组件与测试）
- `docs/汇报/回执-集市P0止血-2026-12-20.md`
- 如需 `src/index.css` 仅限本批样式（优先用现有类/最小样式）；其它文件越界先回报 lead。

## 已定决策
- Q-20261220-05 closed：用户 21:5x 选 A「先 P0 止血 + 出 P1 重设计原型（推荐）」；购物车暂隐藏占位，真做另议。
- 依据评审 `docs/汇报/集市-买蛋用户体验走查-2026-12-20.md`（B-05/B-06/B-08/B-09）；后端规则以 `functions/_lib/market/tick.ts` 为准（settling 未发货 72h 自动取消退款；shipped 后 48h 自动确认收货）。
- 独立可见实现会话、TDD、验收分离；不自行发测试站。

## 验收
- 逐条 AC：`docs/验收/集市-P0止血-验收用例-2026-12-20.md`（AC-MP0-01..06 + 反向 R1..R5）。
- 命令：`npx tsc -b`；相关 `npx vitest run`；`node tools/lint-copy.mjs`；`node tools/check-receipt.mjs --strict <回执>`。

## 下一步
- 已派（2026-12-20 21:5x）：worktree `D:\roco-build\wt-market-p0-fixes-1220`（分支 `feat/market-p0-fixes-2026-12-20`，基线 `origin/test@84042589`），独立可见实现会话 `session-5c684ad1-67d3-4225-92bd-a51aef6c3fd3`；UI 闸门 existing 模式 exit 0、code gate exit 0。
- 实现：读 AGENTS/开工包/本卡/验收/评审；先红后绿；回执 + push 分支；不部署。

## 停止条件
需动后端/数据结构/范围外页面/改验收 → 停并回报 lead；不确定文案与后端冲突先回报。

## 流程摩擦
lead 复核时用 `--poolOptions.forks.singleFork` 跑整个 `src/ui/market` 目录，3 条 `MarketPage.server.test.tsx` 失败（跨测试文件共享模块状态，单跑该文件 7/7 通过）；改用 `--pool=forks --poolOptions.forks.minForks=1 --poolOptions.forks.maxForks=2` 文件级隔离后 12 文件 106/106 通过。非代码回归；后续复核不用 singleFork 跑多文件（或只单跑）。

## 结果（lead 复核并合 test，2026-12-20 21:5x）
- 实现分支 `feat/market-p0-fixes-2026-12-20@fec55b4b`（代码 `76bc0ecb` + 回执 `fec55b4b`，基线 `84042589`，已推 origin）；差异 6 文件全在白名单内（`src/ui/market/MarketEggCard.tsx/.test.tsx`、`MarketPage.tsx/.test.tsx`、新增 `MarketP0Guard.test.ts`、回执）。
- lead 复核：`node tools/check-receipt.mjs --strict "docs/汇报/回执-集市P0止血-2026-12-20.md"` exit 0；旧文案 grep（`加入购物车|购物车暂未开放|market-add-cart|market-cart|48 小时内未交付`，排除测试）0 命中；`node tools/lint-copy.mjs` 存量 8 / 新增 0 exit 0；`npx vitest run src/ui/market --pool=forks --poolOptions.forks.minForks=1 --poolOptions.forks.maxForks=2` → **12 文件 106/106 passed**（含 6 条新增页面级/守卫测试）；实现会话报告 `npx tsc -b` exit 0、先红 10 failed/50 passed → 绿、ui/code gate exit 0。
- 实现内容：假「加入购物车」占位全部隐藏（`market-add-cart`/`market-cart` 清除，保留购买）；购买确认文案改为「72 小时内卖家未发货自动取消并全额退款；发货后 48 小时自动确认收货」（未改后端）；卡内 `market-buy-blocked` 可见原因：积分不足·还差 N 分·可签到赚积分 / 自己的上架 / 已被下单 / 登录后购买；0 命中且有搜索/筛选 → `market-empty-filtered`「没有符合条件的蛋」+ 真 `market-empty-clear-filters`「清除筛选」，真空集市仍 `market-empty-browse` 原文案。
- 合入：merge commit **`14aad458`** 已 push `origin/test`；`origin/test=14aad458`。
- 未做/边界：未做手机视口截图（留待发测试站后真机抽查卡内原因/价格是否重叠）；未跑全量/未部署/未打包；`已被下单` 卡在 browseGroups 被既有逻辑过滤，由 `MarketEggCard` 单测直接渲染覆盖（回执已写明）。T-13 done。
