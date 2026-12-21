---
id: T-20261220-18
title: 实现集市买方体验 P1（2列比较卡 + 三段式详情 + 同弹层购买确认）
type: M
state: done
priority: P1
owner: lead
executor: market-p1-impl（独立可见实现会话 session-a6aecea5-40df-43e8-9bda-707999493db5）
worktree: D:\roco-build\wt-market-p1-impl-1221
branch: feat/market-p1-impl-2026-12-21
spec: docs/方案/集市-买方体验-2026-12-20.md
prototype: docs/prototypes/market-buyer-2026-12-20.html
acceptance: docs/验收/集市买方体验P1实现-验收用例-2026-12-21.md
gate: [ui, code]
approval: "用户 2026-12-21「目前的集市页还是不好用，继续推进优化吧」"
created: 2026-12-21
updated: 2026-12-21
next_check: 2026-12-21
---

# T-20261220-18 · 集市买方体验 P1 实现

## 目标
用户 2026-12-21「目前的集市页还是不好用，继续推进优化吧」→ Q-06 按推荐确认，按已发布 P1 原型（`market-buyer-2026-12-20.html`）与方案实现集市买方体验：2 列比较卡（在售数/起价/价格区间/性格/奖牌/蛋重/放心买/绿窝/卖家数）、点击进单个底部弹层三段式（蛋信息 / 母本+全部父本完整平铺 / 底部购买，不叠层）、同弹层购买确认+成功、积分不足可见还差+去签到、筛选空态/真空分离、折叠默认展开；覆盖原 8 条反馈中的集市 #1–#4/#8（#7 已隐藏入口；#5/#6 另卡）。

## 非目标
D-01 真购物车 / D-02 游客只读 / D-03 卖家口碑 / D-04 订单状态本版不做；不改 `functions/`/后端字段/数据结构/订单接口；不改货架 v4 `ShelfV4`/五项导航；不删弱既有断言；不部署/不打包/不发版；不动 `src/index.css`（T-17 正在改；新样式用 Tailwind 或 `src/ui/market/*.css`，必须先改 index.css 则先回报 lead）。

## 白名单
- `src/ui/market/**`（含新组件/测试/`__preview__` 夹具）
- `src/ui/plan/EggMatchingHub.tsx`（仅集市/换蛋接线；不改五项导航/不改 ShelfV4 行为）
- `tools/proto-diff.mjs`（仅追加 market-buyer 锚点规则，不改既有）
- 回执 `docs/汇报/回执-集市P1实现-2026-12-21.md`；截图/证据放 `docs/preview/diff/market-p1-*` 或 `docs/preview/market-p1-impl-*`
- 不改 `docs/验收/**`、`docs/设计资产/**` 之外旧稿、`src/index.css`、`functions/`、其它页面。

## 已定决策
- 用户「继续推进优化吧」= Q-20261220-06 确认；原型/方案路径在上下；D-01..D-04 本版不做，H-01/H-02 统计口径按方案默认；不出现假购物车。
- 与 T-17（friend-pr-backfill）并行：T-17 占用 `src/index.css` 与 `PetCard* / PetList* / MyPets* / SimulatedBackpack*`，本会话不得改这些；MarketPage/MarketPane/EggMatchingHub 归本会话。
- 先红后绿；整份 App 页面级测试（S0/S1）；真实 actions；回执 strict；只推分支。

## 验收
- 逐条 AC：`docs/验收/集市买方体验P1实现-验收用例-2026-12-21.md`（AC-MP1-01..09 + R1..R6）。
- 命令：`npx tsc -b`；相关 `npx vitest run src/ui/market src/ui/plan/EggMatchingHub*.test.tsx`；`node tools/lint-copy.mjs`；`node tools/proto-diff.mjs docs/prototypes/market-buyer-2026-12-20.html <实现URL> …`（如可用）；`node tools/check-receipt.mjs --strict <回执>`。

## 下一步
- 已派（2026-12-21 02:xx）：worktree `D:\roco-build\wt-market-p1-impl-1221`（分支 `feat/market-p1-impl-2026-12-21`，基线 `origin/test@8bdff572`），独立可见实现会话 `session-a6aecea5-40df-43e8-9bda-707999493db5`；UI gate existing exit 0、code gate exit 0。
- 会话：读验收/方案/原型/README/当前 market 代码 → UI+code gate → 红测 → 实现 → 相关验证/截图 → 回执/推送 → session_send lead。
- lead：复核合 test；T-17/T-19 合入后打 PC 包。

## 停止条件
需改 `src/index.css`、后端、验收、白名单外；或口径不清 → 停并回报 lead。

## 流程摩擦
- 预览夹具把原型中图鉴不存在的「小不点 / 毛毛虫」替换为「圣剑侍从 / 可爱猿」，proto-diff 对这两个卡锚点写了说明性跳过（仅预览夹具，不是实现缺数据）；截图/几何来自渲染真实 `MarketBuyerP1` 的本地 preview 夹具，不是测试站实拍。
- 为保既有 `MarketPage.test.tsx` 50 条断言不被改写，`MarketPage` 在未传 `buyerP1` 时保留旧 browse 回归分支；真实 App 的 `MarketPane` 默认 `buyerP1=true` 恒走 P1。旧 browse 代码是否清理留后续 refactor，不在本批。

## 结果（lead 复核并合 test，2026-12-21 02:xx）
- 分支 `feat/market-p1-impl-2026-12-21@f0304dab`（代码 `d1a48b99` + 证据/回执 `f0304dab`；基线 `8bdff572`）；改动均在白名单：`src/ui/market/**` 新 `MarketBuyerP1.tsx/.css`、`marketBuyerModel.ts`、`marketP1Fixture.ts`、`MarketP1.page.test.tsx`、`__preview__/marketP1*`、`MarketPage.tsx`/`MarketPane.tsx` 接线、`tools/proto-diff.mjs` 仅追加、回执与 `docs/preview/market-p1-*` 证据；未改 `src/index.css`/`functions/`/验收/`ShelfV4`/`EggMatchingHub`。
- lead 复核：`check-receipt --strict` 通过；`lint-copy` 存量 8/新增 0；lead 复跑 `MarketP1.page.test.tsx`(17) + `MarketPage.test.tsx`(50) + `MarketEggCard.test.tsx`(8) + `MarketP0Guard.test.ts`(2) + `ShelfV4.page.test.tsx`(7) + `MarketPane.test.tsx`(1) → **6 文件 85/85 通过**；合并后主工作区复跑 `src/ui/market` → **14 文件 130/130 通过**；抽看 `390-browse.png`/`390-detail.png`/`390-confirm.png` 与原型一致。实现会话报告 17 文件 163 条全过、tsc 0、先红 16 failed/1 passed→绿、10 状态 proto-diff 缺失 0（127 可比/27 跳过）。
- 已实现：browse 换 2 列比较卡（在售数/起价/价格区间/性格/奖牌/蛋重/放心买/绿窝/卖家数、摘要、搜索/筛选/排序、默认展开可收起、筛选空态/真空分离）；单个底部弹层三段式（蛋信息→母本+全部父本平铺完整卡→底部购买，同种可切换，缺项逐项未记录，无查看亲本/假购物车）；确认购买与成功同弹层不叠层（蛋摘要/售价/可用/买后余额/卖家/72h未发货自动取消全额退+发货后48h自动确认）；积分不足可见还差+去签到+50 后变可买；自己的上架/已被下单可见原因；真实 `MarketPane` 默认 `buyerP1=true` 走既有 `actions.buy/signIn`，本地演示/服务端模式均测。
- 合入：merge commit **`dbd62cc6`** 已 push `origin/test`（父 `6005cd14` + `f0304dab`）。
- 未做/边界：未部署/未发测试站/未打包；D-01 真购物车 / D-02 游客只读 / D-03 卖家口碑 / D-04 订单状态本版不做；截图/几何来自本地预览夹具非测试站实拍；旧 browse 回归分支保留未清理；未跑全量 e2e。T-18 done。
