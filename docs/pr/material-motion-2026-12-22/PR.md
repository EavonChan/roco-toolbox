# 材质三档与全局动效（T-01）：材质 / 动效设置入口 + 全站动效开关 + 设计原型

## 改了什么

在最新 `test`（`64f5903f0`）之上，新增材质与动效这一层全站外观能力：

1. **材质三档**（`src/ui/theme/themeStore.ts`、`themes.css`、`index.css`、`main.tsx`）：`无 / 毛玻璃 / 液态玻璃`（本 PR 首次引入时含完整材质集合与 5 档设置项），选完立即生效并持久化到 `localStorage`，`<html data-material>` 驱动 CSS token；液态玻璃使用内联 SVG 位移滤镜实现折射与内外高光，无外链资源。
2. **动效三档**（`themeStore.ts`、`index.css`）：`完整 / 轻柔 / 关闭`，由 `<html data-motion>` 驱动；系统开启「减少动态效果」时完整档按轻柔节奏生效；关闭档统一压到 ≤1ms。
3. **设置入口**（`src/ui/profile/sections/SettingsSection.tsx`）：「我的 → 外观画风」下方新增「材质」「动效」两行入口与弹窗；弹窗沿用 `ModalSurface`，带进出场动效与背景虚化。
4. **动效原语与全站接入**（`src/ui/primitives/`、`src/ui/kit/`、`src/ui/Home.tsx`、`CoverageMatrix.tsx`、`EggParentPicker.tsx`、`EggStorePage.tsx`、`ModalSurface.tsx` 等 45 个 `src` 文件）：新增 `useStagger` / `useSlidingHighlight` / `useInertialScroll` / `useSearchBarExpand` / `useStackingCards` / `momentumStagger` / `stackCards` 等原语，并把分段控件、弹窗、骨架屏、搜索栏、堆叠卡片接入动效档位。
5. **测试**（新增/更新）：`App.motion.test.tsx`、`motion.motion.test.tsx`、`ModalSurface.motion.test.tsx`、`useStagger.test.tsx`、`Skeleton.test.tsx` 等，覆盖三档切换、持久化、减少动态效果与关闭档兜底。
6. **设计与过程资产**（不计入代码规模）：可交互原型 `docs/prototypes/material-motion-2026-12-22/`（HTML + 校验脚本 + 375/390 截图 24 张）、任务卡 `docs/任务卡/T-20261222-01-material-motion.md`、方案、验收用例、回执与设计资产登记（`docs/设计资产/`）。

## 为什么（对应 issue / 交接文档）

- 用户 2026-12-22 当轮要求：新增「材质」与「动效」两档外观设置，并先给可交互原型确认后再实现（`docs/任务卡/T-20261222-01-material-motion.md`、`docs/方案/`）。
- 设计口径与验收见 `docs/验收/材质与动效-验收用例-2026-12-22.md`、回执 `docs/汇报/`。

## 涉及的产品口径

- 新增「材质」三档：`无`（纯色实底）/ `毛玻璃`（白透渐变 + 背景模糊）/ `液态玻璃`（白 tint + 折射 + 内外高光），默认 `液态玻璃`；
- 新增「动效」三档：`完整 / 轻柔 / 关闭`，默认 `完整`；系统「减少动态效果」开启时完整档按轻柔生效；
- 均为本地持久化偏好，不写云端、不改变任何数据口径。

## 前置依赖

- 无。本 PR 已重放到最新 `test` @ `4eab17ce5`，独立可编译、可测试；后续两个功能 PR 均以 `test` 为 base、按本分支重放后链式提交：[上游 PR #143 翻页三选一](https://github.com/sasaki-ishiran/roco-toolbox/pull/143)、[上游 PR #144 材质范围修订](https://github.com/sasaki-ishiran/roco-toolbox/pull/144)。在 #142 合入前，#143 / #144 的 diff 会包含前置层，请按 `#142 → #143 → #144` 顺序审阅合入。

## 验证

```text
$ node node_modules/typescript/bin/tsc -b
（无输出）
EXIT=0

$ node node_modules/vitest/vitest.mjs run src/App.motion.test.tsx src/ui/primitives/motion.motion.test.tsx src/ui/primitives/ModalSurface.motion.test.tsx src/ui/kit/Skeleton.test.tsx src/ui/primitives/useStagger.test.tsx
 ✓ src/ui/kit/Skeleton.test.tsx (7 tests) 526ms
 ✓ src/ui/primitives/useStagger.test.tsx (10 tests) 682ms
 ✓ src/ui/primitives/ModalSurface.motion.test.tsx (13 tests) 1434ms
 ✓ src/ui/primitives/motion.motion.test.tsx (25 tests) 1150ms
 ✓ src/App.motion.test.tsx (7 tests) 11825ms
 Test Files  5 passed (5)
      Tests  62 passed (62)
```

（本 PR 只跑了与本功能直接相关的 5 个测试文件；全量单测在顶层 PR 验证，见下方说明。）

- 2026-12-23 重放到最新 `origin/test`（`4eab17ce5`）之上复跑：`tsc -b` exit 0；上述 5 个测试文件 62 passed。

## 界面变更

实机 390×844（DPR 2，Playwright Chromium，Vite dev，干净上游 `64f5903f0` vs 本分支 `357df5c96`；重放后功能提交为 `44d08681a`，截图树一致）：

| 位置 | 改前（test @ 64f5903f0） | 改后（本分支） |
| --- | --- | --- |
| 我的 → 设置列表 | ![before](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-motion-2026-12-22/docs/pr/material-motion-2026-12-22/before-profile-390.png) | ![after](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-motion-2026-12-22/docs/pr/material-motion-2026-12-22/after-profile-390.png) |
| 材质弹窗 | 无此入口 | ![material](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-motion-2026-12-22/docs/pr/material-motion-2026-12-22/after-material-dialog-390.png) |
| 动效弹窗 | 无此入口 | ![motion](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-motion-2026-12-22/docs/pr/material-motion-2026-12-22/after-motion-dialog-390.png) |

- 原型与 375/390 设计截图另见 `docs/prototypes/material-motion-2026-12-22/screenshots/`。
- 截图均为本次提交前重新用真实构建抓取（非设计稿）：改前取自 `test` @ `64f5903f0`，改后取自本分支 `357df5c96`（重放前；重放后对应 `44d08681a`）。

## 越界声明

- 用户当轮口径「按功能拆分，不受上限控制」：本 PR 是三个功能拆分中的第 1 个（材质与动效基础）。代码 45 个 `src` 文件 / 文档 38 个，超出仓库软上限 8 文件 / 400 行，**已按用户明确豁免执行**。
- 不包含翻页原语（见 PR #143）与材质范围修订 / 界面精修（见 PR #144）。
- 未发版、未改线上、未改数据库与云函数。

## 归属工作区

- 工作区：S4 精灵库与导入（主题 / 动效外壳，跨页面共用）
- 分支：`EavonChan:feat/material-motion-2026-12-22` → `sasaki-ishiran:test`
- 规模：83 个文件（45 个 `src` + 38 个 `docs`），`+5507 / -320` 行
- 基线：`test` @ `4eab17ce5`
