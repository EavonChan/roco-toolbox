---
id: T-20261220-10
title: 货架与备货仓库原型信息密度重制 v2（用户反馈「信息密度太低了」）
type: M
state: done
priority: P1
owner: lead
executor: shelf-density-design（子代理，D7，已登记）
worktree: D:\roco-build\wt-shelf-density-1220
branch: design/shelf-density-2026-12-20
spec: docs/方案/货架与备货仓库-2026-12-20.md
prototype: docs/prototypes/shelf-warehouse-2026-12-20-v2.html
acceptance: docs/preview/shelf-2026-12-20-v2/README.md
gate: [ui]
approval: "用户 2026-12-19 要求重制货架；2026-12-20 19:32 对 v1 原型反馈原话「信息密度太低了」→ 只改 docs/原型与截图，不改 src/不部署"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-10 · 货架/备货仓库原型 v2（提高信息密度）

## 目标
按用户 19:32「信息密度太低了」迭代 v1 方案/可交互原型，给卖家高密度但可辨、可点的界面：同样 390×844 一屏要明显多看见蛋（在售货架与备货仓库都至少 6 条/卡，v1 只有 3 条），售价、关键标签、改价/下架/上架/多选入口一眼可见，不复刻 v1 的 150px 大卡和多余留白。

## 边界
只动 `docs/`：v2 原型（新文件，保留 v1 对照）、v2 375/390 截图、README/方案修订说明、回执；不改 `src/`、`scripts/`、`tools/`、接口/数据；不部署应用；不扩大成实现。保留 v1 已确认边界：不改五项主导航；不做统一蛋详情/亲本/标注；不新增批量改价；不可卖/待标注留蛋仓；改价浮层保留。

## 验收
- v2 方案/原型自包含 HTML 可 `file://`/静态打开；375×812 与 390×844 无横向溢出；至少首屏（未操作初始态）在售货架 ≥6 个条目、备货仓库 ≥6 个条目或明显 ≥v1 两倍，并列实测数字（Playwright 可见条目数/首屏截图）；
- 改价浮层、下架、备货单颗/多选批量上架、空态可交互；点蛋不直接进统一蛋详情（保留查看详情入口）；
- 旧 v1 文件/链接不覆盖；截图路径/README/回执写清；`check-receipt` 过。

## 停止条件
需要改业务代码/接口或产品口径冲突 → 停并报告；不自己把原型当已确认实现。

## 流程摩擦
无（子代理按登记执行；v1 线上公网图片因相对路径缺失，v2 改用内嵌 data URI 并实测 0 坏图）。

## 结果（19:5x lead 核验并发布）
- 分支 `design/shelf-density-2026-12-20@7e8b78ed`（基于 v1 design `0ba2a6fa`；仅 docs，未合 test/未实现）。v2 原型自包含 HTML 356,481 B，SHA-256 `c7cdd3dd5de658579175bf446587581eb1e2748aa0e43b9ec02c0a03d4dd792b`。
- Playwright 实测首屏完整可见：390×844 在售 **8/8**（v1 3/3）、备货 **8/8**（v1 5/5）；375×812 同为 **8/8、8/8**；无横向溢出、无坏图。
- 子代理 `verify-v2` 两视口 190 PASS/0 FAIL；README/方案修订/回执/27 张截图/对比图在 design 分支；`check-receipt` 过。
- 公网发布（lead，同 hash 回读）：https://xbzs.fun/proto/shelf-2026-12-20-v2/index.html · 对比图 https://xbzs.fun/proto/shelf-2026-12-20-v2/v1-vs-v2-390-shelf.png · 备货图 https://xbzs.fun/proto/shelf-2026-12-20-v2/390-warehouse.png 。v1 原链接保留不覆盖。
- 未做：未写 src、未派实现、未部署应用；Q-20261220-04 仍等用户审 v2 后确认是否进入实现。
