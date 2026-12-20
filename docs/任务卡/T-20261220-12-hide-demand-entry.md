---
id: T-20261220-12
title: 家园「接单上窝」先隐藏入口（不删除功能/数据）
type: S
state: running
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
不删除 `HomeDemandPlacements.tsx` 或数据/接口；不改五项主导航/换蛋子导航；不处理其它 7 条反馈；不改新手教程（如发现会切到接单上窝先回报）；不部署/打包/发版；不改验收文件/断言。

## 白名单
- `src/ui/Home.tsx`
- `src/ui/Home.test.tsx`
- `src/ui/homeView.ts`
- `src/ui/homeView.test.ts`（如不存在可新建；或相应测试文件）
- `src/ui/tour.ts` / `e2e/tour.spec.ts` 仅当为消除「接单上窝已隐藏」矛盾且先回报 lead 获批（默认不改）
- `docs/汇报/回执-家园隐藏接单上窝入口-2026-12-20.md`

## 已定决策
- 反馈第 7 条原「删除吧」→ 用户 21:26 改为「先隐藏入口」；与 Q-02 早先「保留并存」冲突按最新指示。
- 解释：隐藏家园页可见入口、不可达（含旧 localStorage 状态），不删除功能代码/数据；独立可见实现会话；先红后绿。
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
无（待实现回执补）
