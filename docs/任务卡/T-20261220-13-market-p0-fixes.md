---
id: T-20261220-13
title: 集市 P0 止血（隐藏假购物车、48/72h 文案、不可买原因可见、空结果态）
type: S
state: running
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
无
