# 仿真背包翻页效果三选一（T-03/06/07/08/09）：滚动翻页 / 百叶切换 / 关闭

## 改了什么

在上游 PR #142 `feat/material-motion-2026-12-22`（T-01 材质与动效基础）之上，给仿真背包补齐「翻页效果」这一档，并按动效档位联动：

1. **翻页偏好**（`src/ui/scrollPageTurnPreference.ts` + 测试）：`滚动翻页 / 百叶切换 / 关闭` 三选一，默认 `滚动翻页`，本地持久化；与材质/动效设置同源，选完立刻生效。
2. **滚动翻页原语**（`src/ui/primitives/ScrollPageTurn.tsx` 659 行 + 1205 行测试）：左右滑动翻页，卡片逐张翻转；支持惯性、边界回弹、一次只翻一页与滚轮/触摸两种输入；`data-motion` 关闭档退化为直接切页。
3. **百叶切换原语**（`src/ui/primitives/BlindsSwap.tsx` 493 行 + 1188 行测试）：整页卡片像百叶一样逐条翻面，卡片级重做版本（替换早先整页 3D 翻转方案）。
4. **仿真背包接入**（`src/ui/SimulatedBackpack.tsx` +310/-74）：翻页容器改为按偏好选择 `ScrollPageTurn` / `BlindsSwap` / 直接切页，保留原有卡片渲染与数据逻辑；新增 `SimulatedBackpack.scrollTurn.test.tsx`、`SimulatedBackpack.blinds.test.tsx`。
5. **设置入口**（`src/ui/profile/sections/SettingsSection.tsx` +47）：动效弹窗内新增「翻页效果」分组（3 个选项 + 说明 + 已选态），`SettingsSection.scrollPageTurn.test.tsx` 覆盖。
6. **样式**（`src/index.css` +143）：翻页 3D 透视、百叶条带、滚动吸附与关闭档降级样式。
7. **过程资产**（不计代码规模）：任务卡 T-20261222-03/06/07/08/09、验收用例 5 份、回执 4 份与浏览器复核 JSON 2 份（`docs/汇报/滚动翻页-浏览器复核-2026-12-22.json`、`滚动翻页-设置开关-浏览器复核-2026-12-22.json`）。

## 为什么（对应 issue / 交接文档）

- 用户 2026-12-22 当轮要求：仿真背包翻页做成「滚动翻页 / 百叶切换 / 关闭」三选一，并在动效弹窗里可选（任务卡 T-20261222-07-page-turn-mode、T-20261222-09-horizontal-page-turn）。
- 验收口径见 `docs/验收/翻页效果三选一-验收用例-2026-12-22.md` 及四份子用例。

## 涉及的产品口径

- 翻页效果三选一，默认「滚动翻页」；「关闭」= 用底部按钮直接翻页，不播翻页效果；
- 动效档「关闭」时所有翻页效果 ≤1ms 直接切页；「轻柔」时取消错峰；
- 仅影响仿真背包的翻页表现，不改卡片数据、不改配方/孵化逻辑。

## 前置依赖

- 依赖上游 PR #142 `feat/material-motion-2026-12-22`（材质三档与全局动效，`themeStore` / `data-motion` token / `ModalSurface` 动效）。本 PR 的 base 为 `test`，分支已在 PR #142 最新提交 `cf3332da6` 之上重放；**在 #142 合入前，GitHub 的 diff 会同时包含 #142 的前置层**，请按 `#142 → 本 PR → PR #3` 的顺序审阅合入。

## 验证

```text
$ node node_modules/typescript/bin/tsc -b
（无输出）
EXIT=0

$ node node_modules/vitest/vitest.mjs run src/ui/SimulatedBackpack.blinds.test.tsx src/ui/SimulatedBackpack.scrollTurn.test.tsx src/ui/primitives/BlindsSwap.test.tsx src/ui/primitives/ScrollPageTurn.test.tsx src/ui/profile/sections/SettingsSection.scrollPageTurn.test.tsx src/ui/scrollPageTurnPreference.test.ts
 ✓ src/ui/scrollPageTurnPreference.test.ts (11 tests) 42ms
 ✓ src/ui/primitives/ScrollPageTurn.test.tsx (32 tests) 1610ms
 ✓ src/ui/profile/sections/SettingsSection.scrollPageTurn.test.tsx (5 tests) 805ms
 ✓ src/ui/SimulatedBackpack.blinds.test.tsx (8 tests) 2452ms
 ✓ src/ui/primitives/BlindsSwap.test.tsx (24 tests) 6438ms
 ✓ src/ui/SimulatedBackpack.scrollTurn.test.tsx (27 tests) 6058ms
 Test Files  6 passed (6)
      Tests  107 passed (107)
```

- 浏览器实测（滚动翻页、设置开关）见 `docs/汇报/滚动翻页-浏览器复核-2026-12-22.json` 与 `docs/汇报/滚动翻页-设置开关-浏览器复核-2026-12-22.json`。
- `src/App.test.tsx` 在独立 worktree 单跑 12 passed（全量回归在顶层 PR 统一跑）。
- 2026-12-23 重放到最新 `origin/test`（`4eab17ce5`）之上复跑：`tsc -b` exit 0；上述 6 个测试文件 107 passed。

## 界面变更

实机 390×844（DPR 2，Playwright Chromium，Vite dev）：

| 位置 | 改前（上游 PR #142 分支 `357df5c96`） | 改后（本分支 `9cb0a0c95`，重放后对应 `05e2d7ebd`，截图树一致） |
| --- | --- | --- |
| 动效弹窗（新增「翻页效果」分组） | ![before](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/page-turn-2026-12-22/docs/pr/page-turn-2026-12-22/before-motion-dialog-390.png) | ![after](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/page-turn-2026-12-22/docs/pr/page-turn-2026-12-22/after-motion-dialog-390.png) |

- 翻页动效本身为动画过程，静态截图无法呈现；动态验收以 6 个测试文件的 107 条用例与浏览器复核 JSON 为准。

## 越界声明

- 用户当轮口径「按功能拆分，不受上限控制」：本 PR 是三个功能拆分中的第 2 个（翻页效果）。代码 12 个 `src` 文件 / +6416 / -74 行（其中 6 个为测试文件 4709 行），超出仓库软上限 8 文件 / 400 行，**已按用户明确豁免执行**。
- 不包含材质范围修订与界面精修（见上游 PR #144 `EavonChan:feat/material-scope-deai-2026-12-22`）。
- 未发版、未改线上。

## 归属工作区

- 工作区：S4 精灵库与导入（仿真背包翻页）
- 分支：`EavonChan:feat/page-turn-2026-12-22` → `test`（链式 PR 第 2 层；在 #142 合入前 diff 含前置层，按 `#142 → 本 PR → PR #3` 顺序合入）
- 规模：29 个文件（12 个 `src` + 17 个 `docs`），`src` 部分 `+6416 / -74` 行
- 基线：`origin/test` @ `4eab17ce5` + PR #142 最新提交 `cf3332da6`
