---
id: T-20261220-06
title: 协作治理 Phase 1–3 落地与验证
type: L
state: running
priority: P1
owner: lead
executor: lead + bootpack/gates 实现子代理 + 复核子代理
worktree: D:\roco-build\wt-gov-rollout-1220；D:\roco-build\wt-gov-tools-1220
branch: rollout/governance-2026-12-20；feat/gov-bootpack-2026-12-20；feat/gov-gates-health-2026-12-20
spec: docs/方案/协作与治理升级-2026-12-20.md
prototype: null
acceptance: docs/验收/治理工具-验收用例-2026-12-20.md
gate: [code]
approval: "用户 2026-12-20 13:20：「按推荐批准，整个流程完整推进完吧」→ D1–D7"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-06 · 协作治理 Phase 1–3 落地与验证

## 目标
按已批准的 D1–D7 把协作治理从方案变成默认工作方式：规则与入口瘦身、任务卡/开工包、回执交接/任务卡校验、流程问题台账、周健康报告、工作流 eval、定时任务接线、真实冷启动验证与回执。

## 范围
- 文档：AGENTS ≤60 行、规则索引/迁移矩阵、现状归档（保留历史）、流程文档状态/接线、会话台账注册表化、批次生成物、WF 台账/首份周健康、回执。
- 工具（另派实现子代理）：`tools/boot-pack.mjs`、workflow-health、check-receipt/check-gate 扩展、evals。
- 不改业务功能；不部署/发正式；三路重放与 #141 按各自卡处理。

## 验收
见 `docs/验收/治理工具-验收用例-2026-12-20.md`；冷启动复述 7 问；正/负例；真实首次生成/校验/健康报告；独立复核 P1/P2 关闭。

## 停止条件
发现需删历史/改数据/影响线上/用户口径冲突 → 停并请用户确认。
