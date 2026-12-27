---
id: T-20261220-12
title: 家园「接单上窝」先隐藏入口（不删除功能/数据）
type: S
state: done
priority: P1
owner: lead
executor: hide-demand-entry（独立可见实现会话 session-9790d2fe-9b2a-43a5-af4c-ae62bb6bc4d9）
worktree: D:\roco-build\wt-hide-demand-entry-1220
branch: feat/hide-demand-entry-2026-12-20
spec: docs/汇报/用户反馈-2026-12-20-优化清单.md
prototype: null
acceptance: docs/验收/家园-隐藏接单上窝入口-验收用例-2026-12-20.md
gate: [ui, code]
approval: "用户 2026-12-20 21:26「第7条先隐藏入口」"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-12 · 家园「接单上窝」先隐藏入口

## 目标
按用户 2026-12-20 21:26「第7条先隐藏入口」：家园页（竖屏页头 + 横屏右栏）不再显示「接单上窝」入口，旧本地状态 `roco.homeView='demands'` 不再落进接单上窝；功能组件/数据不删，保留后续恢复。

## 非目标
不删除 `HomeDemandPlacements.tsx` 或数据/接口；不改五项主导航/换蛋子导航；不处理其它 7 条反馈；不改新手教程（实现中发现家园段旧文案「三块 / 接单上窝」与隐藏冲突 → lead 批准 B 仅改家园段第一步文案与对应断言，见 AC-H9/H10）；不部署/打包/发版；不改验收文件/断言。

## 白名单
- `src/ui/Home.tsx`
- `src/ui/Home.test.tsx`
- `src/ui/homeView.ts`
- `src/ui/homeView.test.ts`（如不存在可新建；或相应测试文件）
- `src/ui/tour.ts` / `src/ui/tour.test.ts` / `e2e/tour.spec.ts`：**lead 已批准 B（2026-12-20 21:4x）**——仅家园段第一步文案/title（「家园分三块」→「家园两块」；body 改「家园现状（窝和实际配对）/ 生蛋记录（手上的蛋）。」）与对应断言等价更新；不改步骤顺序/锚点/其它文案
- `src/ui/TourOverlay.test.tsx`：**lead 于崩溃后复核追认**（仅第 68 行「三块」→「两块」的等价断言更新，属批准 B 的必要同目录测试修复）
- `docs/汇报/回执-家园隐藏接单上窝入口-2026-12-20.md`

## 已定决策
- 反馈第 7 条原「删除吧」→ 用户 21:26 改为「先隐藏入口」；与 Q-02 早先「保留并存」冲突按最新指示。
- 解释：隐藏家园页可见入口、不可达（含旧 localStorage 状态），不删除功能代码/数据；独立可见实现会话；先红后绿。
- 实现会话发现教程家园段第一步仍写「家园分三块 … 接单上窝 …」→ lead 批准 B：同步改 `src/ui/tour.ts` 文案 + `src/ui/tour.test.ts` / `e2e/tour.spec.ts` 对应断言（只改家园段第一步，不弱化；见验收 AC-H9）。
- Q-02 仍留历史记录；本次不删历史文档。

## 验收
- 逐条 AC：`docs/验收/家园-隐藏接单上窝入口-验收用例-2026-12-20.md`（AC-H1..H8）。
- `npx tsc -b`；相关 `npx vitest run src/ui/Home.test.tsx src/ui/HomeDemandPlacements.test.tsx`；`node tools/lint-copy.mjs`；`node tools/check-receipt.mjs --strict <回执>`。

## 下一步
- 已派（2026-12-20 21:3x）：worktree `D:\roco-build\wt-hide-demand-entry-1220`（分支 `feat/hide-demand-entry-2026-12-20`，基线 `origin/test@d62345bb`），独立可见实现会话 `session-9790d2fe-9b2a-43a5-af4c-ae62bb6bc4d9`；UI 闸门（existing 模式）exit 0、code gate exit 0。
- 实现会话：读 AGENTS + 开工包 + 本卡 + 验收表 + 反馈清单；TDD；交付回执（含 `## 交接`）并 push 分支；不部署。

## 停止条件
需改验收/删代码数据/越白名单/其它页面回归或口径冲突 → 停并回报 lead。

## 流程摩擦
实现回执记：旧文案断言分散在 `tour.test.ts`、`TourOverlay.test.tsx`、`e2e/tour.spec.ts` 三处，白名单初次只列两处，补一次请示后由 lead 追认；宿主机多 worktree 并行全量 vitest 曾致内存 OOM，后改单 fork 相关测试通过。

## 结果（lead 复核并合 test，2026-12-20 21:5x）
- 实现分支 `feat/hide-demand-entry-2026-12-20@bfd2f8a1`（基线 `b289d6ab`，已推 origin）；lead 复核差异 9 文件全在白名单/追认范围（`src/ui/Home.tsx`、`homeView.ts`、`tour.ts` 及对应测试、`e2e/tour.spec.ts`、回执），无越界。
- lead 复跑：`node tools/check-receipt.mjs --strict "docs/汇报/回执-家园隐藏接单上窝入口-2026-12-20.md"` exit 0；`npx vitest run src/ui/Home.test.tsx src/ui/HomeDemandPlacements.test.tsx src/ui/homeView.test.ts src/ui/tour.test.ts src/ui/TourOverlay.test.tsx --pool=forks --poolOptions.forks.singleFork` → **5 文件 96/96 passed**（Home 25、HomeDemandPlacements 27、TourOverlay 20、tour 19、homeView 5）；`node tools/lint-copy.mjs` 存量 8 / 新增 0 exit 0。实现会话报告 `npx tsc -b` exit 0、ui/code gate exit 0。
- 合入：merge commit **`5176775b`** 已 push `origin/test`（父 `100df836` + `bfd2f8a1`）；`origin/test=5176775b`。
- 未做/边界：未跑全量 vitest / Playwright（`e2e/tour.spec.ts` 已按批准 B 改断言但需 build+preview 未本地执行，lead 收尾/发版前补）/ 未构建/未部署/未打包；未删 `HomeDemandPlacements.tsx` 与数据接口（27/27 保留）。AC-H1..H10 见回执映射；T-12 done。
