---
id: T-20261220-03
title: 性能三条朋友 PR（#127/#128/#129）重放复核
type: M
state: running
priority: P2
owner: lead
executor: perf-replay（子代理，D7 临时回退）
worktree: D:\roco-build\wt-perf-replay
branch: merge/pr-perf-2026-12-20
spec: docs/方案/协作与治理升级-2026-12-20.md
prototype: null
acceptance: docs/汇报/回执-重放-性能组-2026-12-20.md
gate: [code]
approval: "用户 2026-12-20 12:44：朋友 PR 是提意见，合理就合；2026-12-20 13:20 批准完整推进治理流程"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-03 · 性能三条朋友 PR 重放复核

## 目标
在最新 test（ce058c04，代码含 #125+动效）上评估并重放 #127/#128/#129 的正向性能优化；保留 `metricToggle`、RV-107 每组独立一行、RV-97/102 对齐等现行口径；提交回执与相关测试。

## 非目标 / 边界
不合 test/release、不部署、不评论/关闭 PR；不照抄旧基线回退；不删现行断言。

## 已定决策
朋友 PR 是建议；正向就适配，不因旧冲突拒绝；分期复核后由 lead 合并。

## 验收
子代理回执含分支+commit、逐 PR 正向/保留项、真实命令输出；lead 复核 tsc+相关测试后决定合 test。

## 未决
等 perf-replay 交付；治理完成后复核。

## 停止条件
任一 PR 与现行口径无法兼容/可能回退 → 停并报告。

## 流程摩擦
子代理开始前漏登记，已补记（见 12-20 下午治理）。
