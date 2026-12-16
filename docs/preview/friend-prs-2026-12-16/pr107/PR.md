# 家园页：触区 44px、横屏空态、开发用 `?tab=` 初始页签

## 改了什么

7 个文件：

1. `src/App.tsx` — 顶栏两个按钮最小高度 30px → 44px。
2. `src/ui/Home.tsx` — 「接单上窝」「蛋仓」等按钮 28px → 44px（负 margin 抵消视觉增高）；帮助按钮 24×24 → 44×44；「按游戏实际配对」文字 10px / slab-400 → `text-meta` / `text-ink-muted`。
3. `src/ui/HomePairCards.tsx` — 配对卡里 `partnerLabel` 9px / slate-400 → 10px / ink-muted。
4. `src/ui/GenderMark.tsx` — ♀ ♂ 标记 9px → 10px；粉底文字 `pink-600` → `pink-800`，灰底 `slate-500` → `slate-600`（对比度）。
5. `src/ui/lastTab.ts` — 开发环境支持 `?tab=` 指定初始页签（仅 `import.meta.env.DEV`，打包后条件恒假；供无头检查工具量非默认页）。
6. `src/ui/useWideLandscape.ts` — `usePhoneLandscape` 判据简化为任意横屏 `(orientation: landscape)`。
7. `src/ui/primitives/rail.css` — 横屏三列侧栏第三列 2.6rem → 3.4rem；rail 导航按钮 44×44 触区、`word-break` 换 `nowrap`、计数文字 9px → 10px / `#64748b`。

## 为什么

- 用户 2026-12-14 设计检查标注家园页按钮触区不足、小字对比不足；
- `?tab=` 是 12-14 起给无头检查工具的开关（`lastTab.ts` 注释），只在 DEV 生效；
- 回执：`docs/汇报/回执-S43-我的页与外观弹窗设计检查-2026-12-14.md`、`回执-S42-收集矩阵页设计检查-2026-12-14.md`。

## 涉及的产品口径

- 家园页按钮可点区域 ≥44px，视觉尺寸不变（负 margin）；
- 横屏侧栏第三列略宽（3.4rem），文字不换行；
- 生产构建不读 `?tab=`，行为不变。

## 前置依赖

- 基于 `origin/test`；文件内容取自当前工作区完整版，因此可能带出尚未合并的 #103 / #104 内容。

## 验证

在 `origin/test` 基线 + 本 PR 7 个文件上（独立 worktree）跑：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0
```

（本组未带专属测试；相关页面行为见截图与页面测试。）

## 界面变更

390×844 与 844×390：
- `docs/pr/home-touch-1215/home-before-390.png` / `home-after-390.png`
- 横屏空态见 `docs/pr/empty-state-center-1215/collection-empty-landscape-*.png`

## 越界声明

- 7 个文件 / +34 / −23，在 ≤8 文件 / ≤400 行内；
- `src/ui/lastTab.ts` 的 `?tab=` 仅在 DEV 生效；
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/home-touch-1215` → `test`
- 规模：7 个代码文件，+34 / −23 行
- 基线：`origin/test` @ `06ca35dee`
