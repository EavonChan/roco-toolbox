# 全局样式：横屏布局、字号、触区与对比度（不含 EC1 空态居中）

## 改了什么

只 1 个文件 `src/index.css`（+59 / −54），内容为 2026-12-14 设计检查里需要写在全局 CSS 的部分：

- 顶栏刷新 / 教程按钮 2.5rem → 2.9rem（39px → ≈44px 触区）；
- 看板侧栏账号信息 0.6rem / 0.62rem → 11px；侧栏折叠按钮 2.2rem → 44px；
- 收集页收起筛选 / 仿真背包按钮触区 44px；卡头 label 10px → 0.625rem 等等值写法；
- 收集页右栏宽度 `213px` → `clamp(213px, 20vw, 320px)`（随屏宽变化，下限保留）；
- 母本卡列宽 `minmax(44px,1fr)` → `auto-fill 136px`（与 PR 收集页的 MotherView 配套）；
- 手机横屏媒体查询从 `max-width:1119px and min-aspect-ratio:16/10` 放宽为 `(orientation: landscape)`（与 `usePhoneLandscape` 的简化配套）；
- 身高 / 性格 / 蛋组三等分改为换行布局；`pet-card-inventory` 部分字号（8px → 10px 等）；
- 卡片竖屏小字号回归（7.5px / 8.5px 等，找回版 #103 同期内容）。

**不包含** EC1 的 `.collection-empty-center`（8 行）——那部分在 `friend/empty-state-center-1215`。

## 为什么

- 用户 2026-12-14 设计检查的全局 CSS 部分（触区、字号、对比度、右栏宽度、横屏断点）；
- 回执：`docs/汇报/回执-S42-收集矩阵页设计检查-2026-12-14.md`、`回执-S43-我的页与外观弹窗设计检查-2026-12-14.md`、`回执-S46-收集页横屏卡标签-2026-12-14.md`。

## 涉及的产品口径

- 横屏右栏宽度随屏宽（下限 213px、上限 320px）；
- 手机横屏媒体查询放宽为任意横屏，与 JS 侧判据一致；
- 母本卡列宽 136px auto-fill；
- 触区 / 字号 / 对比度按点名项；
- 不改数据、不改流程。

## 前置依赖

- 与 **#103** 在 `src/index.css` 上有重叠（`#103` 也改了这张表的字号 / 母本卡列宽 22 行）；本 PR 的 `index.css` 是当前工作区完整版（含 #103 那 22 行 + 本次 12-14/15 的其余部分），若 #103 先合并，本 PR 只剩增量。
- 本 PR 不含 EC1 空态居中规则（在 `friend/empty-state-center-1215`）。

## 验证

在 `origin/test` 基线 + 本 PR 1 个文件上（独立 worktree）：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0
```

（只改 CSS，无单测。）

## 界面变更

390×844、844×390、1180×820：
- `docs/pr/index-css-touch-1215/collection-wide-before-1180.png` / `collection-wide-after-1180.png`
- `docs/pr/index-css-touch-1215/collection-before-390.png` / `collection-after-390.png`
- `docs/pr/index-css-touch-1215/mother-before-390.png` / `mother-after-390.png`
- `docs/pr/index-css-touch-1215/home-before-390.png` / `home-after-390.png`

补充：手机横屏空态的对比见 `docs/pr/empty-state-center-1215/collection-empty-landscape-*.png`。

## 越界声明

- 1 个代码文件 / +59 / −54，符合 ≤8 文件 / ≤400 行；
- 与 #103 重叠，已在正文写明；
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/index-css-touch-1215` → `test`
- 规模：1 个代码文件，+59 / −54 行
- 基线：`origin/test` @ `06ca35dee`
