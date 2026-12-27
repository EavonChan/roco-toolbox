---
id: T-20261222-07
title: 开工包减负与周报统计口径修正
type: M
state: done
priority: P1
owner: lead
executor: workflow_signals（Codex 子代理，D7，已登记）
worktree: D:\roco-build\wt-workflow-signals-1222
branch: codex/workflow-signals-1222
spec: docs/方案/工作流优化-2026-12-22.md
acceptance: docs/验收/工作流优化-验收用例-2026-12-22.md
gate: [code]
approval: "本轮整体工作流优化，T-20261222-06"
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-07 · 开工包与周报

## 目标和白名单

- 开工包只展活跃和状态异常任务，完成、取消仍保留在完整任务看板和计数中。
- 快照日期由实际更新日期确定。计划复查日只显示在任务行。
- 周报的新协议覆盖率和补缺提示只针对适用批次。历史覆盖数可审计。按验收用例处理无日期、未来日期和零分母。
- 白名单 `tools/boot-pack.mjs`、`tools/boot-pack.test.mjs`、`scripts/workflow-health.mjs`、`scripts/workflow-health.test.mjs`、`docs/汇报/回执-工作流信号-2026-12-22.md`。

## 验收命令

`node --test tools/boot-pack.test.mjs scripts/workflow-health.test.mjs`；`node tools/check-receipt.mjs --strict docs/汇报/回执-工作流信号-2026-12-22.md`。先红后绿，保留既有历史汇总的结构化字段。不改独立验收文件，不推送、不部署。

## 下一步与停止条件

实现分支提交、回执后交 lead 复跑。涉及业务功能、覆盖生成视图或白名单外文件即停。生成文件只由 lead 在集成后刷新。

## 结果

Lead 独立复跑后本地集成 `7c1a7ed9`。实现回执见 `docs/汇报/回执-工作流信号-2026-12-22.md`，后续观察由 T-20261220-08 承接。
