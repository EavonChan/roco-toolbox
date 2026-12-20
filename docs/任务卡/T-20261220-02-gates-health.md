---
id: T-20261220-02
title: 回执交接/任务卡校验与工作流健康报告
type: M
state: running
priority: P1
owner: lead
executor: gates-health-impl（子代理，D7，已登记）
worktree: D:\roco-build\wt-gov-tools-1220
branch: feat/gov-gates-health-2026-12-20
spec: docs/方案/协作与治理升级-2026-12-20.md
prototype: null
acceptance: docs/验收/治理工具-验收用例-2026-12-20.md#ac-05
gate: [code]
approval: "用户 2026-12-20 13:20：「按推荐批准，整个流程完整推进完吧」；D1–D7"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-02 · 回执交接/任务卡校验与工作流健康报告

## 目标
1. `tools/check-receipt.mjs`：识别 `## 交接` 段并校验最小字段（task_id/已完成/未做或边界/已定决策/未决/下一步/停止条件/流程摩擦/证据路径），默认 warning 兼容旧回执，`--strict` 缺字段 exit 1；旧检查不回归。
2. `tools/check-gate.mjs`：新增可选 `--task <T-YYYYMMDD-NN>`（按 `docs/任务卡/` 查卡，校验卡存在/owner/executor/验收命令/状态；默认 warning；`--strict` 失败 exit 1）；旧用法不回归。
3. `scripts/workflow-health.mjs`：从任务卡、待决策、回执、WF 台账、AGENTS/开工包计算 6 类健康信号，输出 Markdown（`--json`、`--write` 写 `docs/汇报/工作流健康-YYYY-MM-DD.md`）；测试 temp fixtures。

## 非目标
不改业务功能/部署；不新增依赖；不自动改规则或任务卡；不改历史回执。

## 约束
- 白名单：`tools/check-receipt.mjs`、`tools/check-receipt.test.mjs`、`tools/check-gate.mjs`、`tools/check-gate.test.mjs`、`scripts/workflow-health.mjs`、`scripts/workflow-health.test.mjs`；不改其他 `src/`。
- 兼容现有 CLI/测试；warning 不阻断；`--strict` 才有非零退出。
- 新文件零依赖、Windows 路径兼容、缺失输入不崩。

## 已定决策
- 新协议先 warning；新任务验收用 `--strict` 实测通过后 lead 再决定默认硬闸门；不弱化旧测试。

## 验收命令 / 证据
见 `docs/验收/治理工具-验收用例-2026-12-20.md` AC-05–AC-12；至少 `node --test tools/check-receipt.test.mjs tools/check-gate.test.mjs scripts/workflow-health.test.mjs`、`npx tsc -b`。

## 未决
- 无；warning 转硬由 lead 根据数据决定。

## 停止条件
需要改白名单外文件/破坏旧 CLI/无法在缺失输入时运行 → 停下报告。

## 流程摩擦
无 / 待实现回执填写
