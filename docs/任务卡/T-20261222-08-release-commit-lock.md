---
id: T-20261222-08
title: 正式发版锁定已批准提交
type: M
state: done
priority: P1
owner: lead
executor: workflow_release（Codex 子代理，D7，已登记）
worktree: D:\roco-build\wt-workflow-release-1222
branch: codex/workflow-release-1222
spec: docs/方案/工作流优化-2026-12-22.md
acceptance: docs/验收/工作流优化-验收用例-2026-12-22.md
gate: [code]
approval: "本轮整体工作流优化，T-20261222-06；未授权发版"
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-08 · 正式发版提交锁

## 目标和白名单

对 `check-gate deploy` 和 `deploy-web.mjs` 的 main 通道共同要求 `--expect-commit <完整提交 SHA>`，同时保留 release 血缘、明确授权、干净构建和现有内容检查。测试通道兼容。回滚仍遵守现有明确授权和目标记录。

白名单 `tools/check-gate.mjs`、`tools/check-gate.test.mjs`、`tools/release-commit.mjs`、`scripts/deploy-web.mjs`、`scripts/deploy-web.test.mjs`、`tools/test/deploy-web.test.mjs`、`tools/test/annotator-injection.test.mjs`、`docs/汇报/回执-正式发版提交锁-2026-12-22.md`。现有部署和标注测试更新临时 Git 夹具以接入新参数，保留断言。

## 验收命令

`node --test tools/check-gate.test.mjs scripts/deploy-web.test.mjs tools/test/deploy-web.test.mjs`；`node --test --test-name-pattern '③|④|⑤' tools/test/annotator-injection.test.mjs`；`node tools/check-receipt.mjs --strict docs/汇报/回执-正式发版提交锁-2026-12-22.md`。详见独立验收用例。成功部署只测离线临时夹具的 `--dry-run`，失败案例不调用真实外部工具。

## 下一步与停止条件

实现分支提交和回执后 lead 复跑。不改独立验收、不构建、不推送、不部署，也不访问生产配置。

## 结果

Lead 独立复跑后本地集成 `fb850ff6`。实现回执见 `docs/汇报/回执-正式发版提交锁-2026-12-22.md`。下次获授权的正式发布使用新闸门。
