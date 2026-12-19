# 其它 UI：配窝卡、蛋详情、导入面板、守卫遮罩、蛋仓等触区与字号

## 改了什么

10 个文件：

1. `src/ui/NestPlanCard.tsx` — stats 大卡 10.5px → 11px；配窝按钮 / 加入按钮 44px 触区（负 margin）；白字按钮底色 `accent-strong`，选中文字对比度 `emerald-100` → `emerald-50`、`amber-100` → `amber-50`；琥珀主按钮 `amber-500` → `amber-700`；空闲提示 `slate-400` → `ink-muted`。
2. `src/ui/NestPlanCard.test.tsx` — 断言同步（`text-[9px]` → `text-[10px]`）。
3. `src/ui/EggFacts.tsx` — 蛋详情标签 / 百分比 9px → 10px，slate-400 → slate-500。
4. `src/ui/ImportPanel.tsx` — ▼ slate-300 → `ink-muted`；按钮 36px → 44px；说明文字 slate-400 → ink-muted。
5. `src/ui/RecommendedNatureEditor.tsx` — 列表按钮补 `min-h-[44px]`。
6. `src/ui/SourceNotice.tsx` — footer 文字 slate-400 → ink-muted；两个链接 28px → 44px 触区（负 margin），slate-500 → slate-600。
7. `src/ui/TargetGradeSelector.tsx` — 体格 / 声音兜底文字 9px → 10px，slate-400 → slate-500。
8. `src/ui/TourOverlay.tsx` — 新手引导高亮框夹到视口内（贴屏边时不再溢出 6~8px）；新增 `CORNER_SIZE` 常量。
9. `src/ui/plan/EggStorePage.tsx` — 24px → 44px 触区多处；9px → 10px；`StockCard` 不再导出；金窝图标改非绝对定位（`size-2.5 shrink-0`）；去掉 `data-testid="egg-card-content"` 的重复包装。
10. `src/ui/plan/EggStorePage.test.tsx` — 绿窝图标断言改为非 absolute 断言。

## 为什么

- 用户 2026-12-14 设计检查标注配窝卡 / 蛋详情 / 导入面板等处触区不足、9px 字太小、对比不足；
- 回执：`docs/汇报/回执-S42-收集矩阵页设计检查-2026-12-14.md`、`回执-S48-母本卡窄屏-2026-12-14.md`、`回执-S49-配窝卡字号-2026-12-14.md`、`回执-S50-精灵卡小字号-2026-12-14.md`。

## 涉及的产品口径

- 触区 ≥44px；最小字号 ≥10px；
- 蛋仓卡片不再保留 `egg-card-content` 锚点（内部结构简化），相关测试同步；
- `TourOverlay` 高亮框贴边时收进视口，不再溢出；
- 无流程 / 数据口径变化。

## 前置依赖

- 基于 `origin/test`；文件内容取自当前工作区完整版，可能带出尚未合并的 #103 / #104 内容（`NestPlanCard.tsx` 与 #103 重叠、`EggStorePage.*` 与 testfix 记录相关）。

## 验证

在 `origin/test` 基线 + 本 PR 10 个文件上（独立 worktree）：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0

$ node node_modules/vitest/vitest.mjs run src/ui/NestPlanCard.test.tsx src/ui/plan/EggStorePage.test.tsx
 Test Files  2 passed (2)
      Tests  100 passed (100)
```

## 界面变更

390×844：
- `docs/pr/misc-ui-touch-1215/dashboard-mock-before-390.png` / `dashboard-mock-after-390.png`
- `docs/pr/misc-ui-touch-1215/home-before-390.png` / `home-after-390.png`

## 越界声明

- 10 个代码文件 / +75 / −52；**文件数超仓库 8 上限**（10 个），按用户 ≤15 文件口径执行；
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/misc-ui-touch-1215` → `test`
- 规模：10 个代码文件，+75 / −52 行
- 基线：`origin/test` @ `06ca35dee`
