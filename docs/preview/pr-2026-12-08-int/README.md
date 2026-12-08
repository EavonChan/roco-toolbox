# 2026-12-08 整合预览截图（朋友 3 个 PR + 用户口径）

分支：`intake/friend-1208`（基于 `origin/test@9918f0c`）
截图：390 宽、`deviceScaleFactor: 2`（图片是 780px 宽，按 390 CSS 宽看）
生成：`npx vite` dev server + Playwright（`?mock=group`）

## 文件

| 文件 | 内容 |
| --- | --- |
| `01-hub-top-row.png` | 换蛋页顶部一行：计划收集 ｜ 集市 ｜ 蛋仓 3 ｜ 货架 0 ｜ 订单 0（近景，215 高） |
| `01-hub-top-row-full.png` | 同上，整屏（看下方内容有没有被挤掉） |
| `02-points-modal.png` | **「我的积分」悬浮窗**（整屏，带遮罩，看得到底下的我的页） |
| `02-points-modal-only.png` | 同上，只截弹窗本体 |
| `02-profile-before-modal.png` | 点之前的我的页（对照用：用户说「只看到主界面」就是这张） |
| `03-market-filters.png` | 集市筛选浮层（整屏） |
| `03-market-filters-closeup.png` | 同上的近景：搜索 / 筛选 / 重置 一行 + 排序正倒序 + 浮层 |

## 两张图的口径差异（重要）

1. **`?mock=group` 会拦掉所有同源 `/api/*`**
   （`src/dev/mockGroup/index.ts` 的 `window.fetch` patch，没实现的接口直接返回 404「预览模式没有实现这个接口」）。
   所以 `03-market-filters.png` 里那条红字「集市读取失败：预览模式没有实现这个接口」是
   **预览模式本身的限制**，不是本分支引入的问题；登录态 / 线上不会出现。

2. **积分数字来自 playwright 路由喂的假 `/api/points` 快照**
   （可用 1280 / 结算中 150 + 4 条流水）。原因同上：mock 模式下路由拦截打不进去。
   组件、样式、弹窗交互都是真的，只有数据是假的；未登录时这张弹窗里显示的是「登录后查看」。
