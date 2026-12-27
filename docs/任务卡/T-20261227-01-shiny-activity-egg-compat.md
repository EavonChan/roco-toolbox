---
id: T-20261227-01
title: 修复新增异色活动蛋被误归为活动蛋/普通蛋图标
type: S
state: done
priority: P1
owner: lead
executor: lead（Gemini 主控直接修复：复杂跨解码/状态/展示兼容 bug）
worktree: D:\roco-build\wt-fix-shiny-egg-1227
branch: fix/shiny-activity-egg-2026-12-27
spec: 用户 2026-12-27 11:08 截图与反馈「刚刚采集的两颗背包里的异色蛋没有变成异色蛋图标」；D1 快照证据（馆藏 293143，instance 4972/4973，obtainedAt 2026-12-27T03:04:10Z）
acceptance: 测试站刷新后蛋仓最上方两颗（大耳帽兜/牵线木偶，11:04）显示「异色蛋」标签和异色蛋图标；不再显示「活动蛋」；既有异色蛋/活动蛋与问题25不受影响；本次发版回执 strict 通过
gate: [deploy]
approval: "用户 2026-12-27 11:08 报「刚刚采集的两颗背包里的异色蛋没有变成异色蛋图标」并附真实蛋仓截图；按 Q-20261225-01 B 测试站常规发布阶段预授权仅发 test（CF test + HK /test/），正式站/APK/D1 迁移不动。"
created: 2026-12-27
updated: 2026-12-27
next_check: 2026-12-27
---

# T-20261227-01 · 新增异色活动蛋兼容识别与异色图标兜底

## 目标

- 两颗 11:04 新采集的背包异色活动蛋（物品 `420009`/`420056`，对应新蛋配置 `3121009`/`3234007`，物种 3121/3234）恢复为 `kind:'shiny', specialCategory:'shiny'`，显示「异色蛋」标签与异色蛋图标。
- 旧快照/旧云端行也立即恢复，不依赖用户重新抓包或改 D1；下一次 stock-sync 不把新识别出的 shiny 降回旧 activity。

## 根因（实测证据）

- D1 `snapshots` 最新版本（version 175，updatedAt 2026-12-27 11:07 +08）解析后 account 293143 的两颗蛋：`petConfId=3121009/3234007`、`itemConfId=420009/420056`、`isShiny=false`、`sourceType=活动`、`activityEggType=活动蛋`。
- D1 `egg_matching_group_eggs` 对应两行（obtainedAt `2026-12-27T03:04:10Z`）：`kind=special, specialCategory=activity, provenance=unknown, location=bag, itemConfId=420009/420056`；页面因此按活动蛋排序/文案展示。
- 解码器 `src/pcap-decoder/tools/pcap-json-app/src/generated/catalog.json` 的 `eggPets` 停留在旧版本，缺新配置 `3121009`/`3234007`，`core.js` 取不到 `preciousEggType=2`，于是 `isShiny=false`。
- wiki 尚无 `Item_420009.png`/`Item_420056.png`（404）；即使改回异色，原 `EggArt` 只会回退普通物种图，需要同物种异色蛋图兜底。

## 非目标

- 不改其它未知活动蛋规则（只对用户确认的这两个新物品做兼容）；不修改已有活动蛋/自产蛋自动标注口径；不改问题25体型奖牌；不改布局/配色/组件；不做 D1 直改或迁移；不打包 APK、不发正式站、不改依赖版本。

## 实现清单

- [x] 新增 `src/shared/eggShinyCompat.ts`：已知新异色活动蛋物品映射（420009/420056），图标兜底 150703/150728，`eggArtCandidates`。
- [x] `src/domain/eggInventory.ts` `capturedEggKind` 兼容旧快照 `isShiny=false` 的已知物品 → `shiny`。
- [x] `src/shared/eggWorkflow.ts` `normalizeEgg` 兼容旧行、`normalizeKnownEggCompat`、`applyStockSyncAction` 不降级 shiny。
- [x] `src/ui/plan/eggStoreView.ts` 旧云端行展示前应用兼容归一化。
- [x] `src/ui/plan/EggStockPanel.tsx` `EggArt` 使用候选链：新物品图 → 同物种异色蛋图 → 普通物种图。
- [x] 解码器 `catalog.json` 补 `3121009`/`3234007`（`preciousEggType:2`），后续新采集直接正确。
- [x] 先红后绿回归并入 `src/domain/eggInventory.test.ts`（16 条，含新增 6 条兼容/图标断言）；相关 EggStoreView 23 条、EggStorePage 106 条、eggWorkflow 67 条、eggInventory 16 条；tsc/lint。
- [x] functions 全量 24 文件/232 tests 通过；根全量 344 passed / 1 failed（EggStockView 4 条既有 jsdom 异步/localStorage 时间敏感 flake，单独 23/23 通过）/ 2 skipped。
- [x] 测试站构建与发布、回读通过（构建 `ebf9635e`；CF test `5ff73465` / `index-CSju8gN6.js`，HK `/test/` `ok-ebf9635e` / `index-D15BRkrs.js`；正式站仍 `index-B39SsRPd.js`）；用户 F5 验收。

## 停止条件

测试失败、哈希/回读不一致、误触正式站、构建源不是 `origin/test` 最新（docs-only 提交例外）→ 停止并回报，不宣称发布完成。
