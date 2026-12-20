---
id: T-20261220-04
title: 家园/界面/小修朋友 PR（#136/#137/#140/#122/#123）重放复核
type: M
state: review
priority: P2
owner: lead
executor: home-ui-replay + smallfix-replay（子代理，D7 临时回退）
worktree: D:\roco-build\wt-home-ui-replay；D:\roco-build\wt-smallfix-replay
branch: merge/pr-home-ui-2026-12-20；merge/pr-smallfix-2026-12-20
spec: docs/方案/协作与治理升级-2026-12-20.md
prototype: null
acceptance: docs/汇报/回执-重放-家园与界面组-2026-12-20.md；docs\汇报\回执-重放-教程与标注器-2026-12-20.md
gate: [code, ui]
approval: "用户 2026-12-20 12:44：朋友 PR 是提意见，合理就合；2026-12-20 13:20 批准完整推进治理流程"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-04 · 家园/界面/小修朋友 PR 重放复核

## 目标
已推回执待 lead 复核：`merge/pr-home-ui-2026-12-20@b7b9cadd`（#136/#137/#140）、`merge/pr-smallfix-2026-12-20@54326a57`（#122/#123）。在最新 test 上取正向并保留现行口径，验证后合 test。

## 非目标 / 边界
不自动合/部署；未做 UI 像素/全量 e2e，转正式前补。

## 已定决策
- #137 保留右栏「接单上窝」与生蛋记录现状，只新增「刷新家园」；是否删接单上窝待用户另定。
- 小修 #122 引导中先关引导、再点教程重播两步交互；#123 保留 36/104/176 尺寸，不带 44px 放大。

## 验收
lead 复核回执、tsc、相关测试与 combined diff；按普通更新流程另走测试站验收。

## 未决
lead 复核/合并；UI 截图与全量 e2e 未做。

## 流程摩擦
子代理开始前漏登记，已补记。
