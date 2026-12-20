---
id: T-20261220-07
title: 工作流 eval 三项（开工包复述、交接完整性、摩擦分诊）
type: M
state: ready
priority: P2
owner: lead
executor: 待派（eval-impl 子代理，D7 已登记）
worktree: D:\roco-build\wt-gov-evals-1220
branch: feat/gov-workflow-evals-2026-12-20
spec: docs/方案/协作与治理升级-2026-12-20.md
prototype: null
acceptance: docs/验收/治理工具-验收用例-2026-12-20.md#ac-17
gate: [code]
approval: "用户 2026-12-20 13:20 批准 D1–D7 并完整推进；方案 §3.4 工作流 eval 3 项"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-07 · 工作流 eval 三项

## 目标
在现有 `evals/`/`scripts/eval.mjs` 框架下新增 3 个可重复评测任务：①开工包复述（新会话只看入口能否答出当前基线/在跑/待决/下一步/权限边界）；②交接完整性（回执 `## 交接` 必备字段/证据/未决/停止条件/流程摩擦）；③流程摩擦分诊（P1/P2/P3、断点/根因、修复产物、独立验证）。给 example-good（满分）与负例验证，基线分数落盘。

## 边界
不破坏既有 5 个任务与 `evals/eval.test.mjs`；新任务放独立目录（如 `evals/workflow/`），用 `scripts/eval.mjs --tasks-dir` 可跑；不改 `scripts/eval.mjs` 除非必要且安全（若改需全回归）；不改业务 src/tools；不编造真实分数（基线来自实际 example/负例运行输出）；不宣称模型实测。

## 验收
- `node --test evals/eval.test.mjs` 既有全过；
- 新增 `evals/workflow/eval.test.mjs`（或 node:test）含每个任务示例得分、缺 must 点失败、负例低分/exit1；
- `node scripts/eval.mjs --tasks-dir evals/workflow/tasks --all --runs evals/workflow/baseline/2026-12-20` 或等价命令真实输出；
- 回执 `docs/汇报/回执-T-20261220-07-workflow-evals-2026-12-20.md` 过 check-receipt 含 `## 交接`。

## 停止条件
需改业务代码、破坏既有任务/依赖、或只能伪造分数 → 停并报告。

## 流程摩擦
待回执填写。
