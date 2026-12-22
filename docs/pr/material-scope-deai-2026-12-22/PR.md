# 材质三档收敛 + 18 类材质应用范围修订 + de-ai-ui 界面精修（T-04/05/10/11）

## 改了什么

在上游 PR #142（材质与动效基础）与第 2 层上游 PR #143 `feat/page-turn-2026-12-22`（翻页三选一）之上，对材质与界面做一轮收敛与精修：

1. **材质收敛为三档**（`src/ui/theme/themeStore.ts`、`themes.css`、`SettingsSection.tsx`）：只保留 `无 / 毛玻璃 / 液态玻璃`，移除首版的 `高斯模糊 / 亚克力 / 哑光纸感`；旧持久化值迁移到三档；文案同步（毛玻璃 = 白透渐变 + 16px 背景模糊、弹窗只虚化窗外；液态玻璃 = 25% 白 tint + 折射 + 内外高光、弹窗自带背景虚化）。
2. **材质应用范围**（`themeStore.ts` 新增范围状态 + `SettingsSection.tsx` 范围面板）：按「外壳与控件」18 类逐类可选加入/退出，面板显示 `N / 18 类已应用`；内容层不参与毛玻璃/液态玻璃、保持实心原样；弹窗自带背景虚化并移出范围，仅材质「无」时关闭。
3. **全站标记与组件消费**（`src/App.tsx`、`main.tsx`、`HomeMotherDetailDialog.tsx`、`GapFillDialog.tsx`、`Nearby.tsx`、`market/MarketBuyerP1.css`、`market/MarketEggCard.tsx`、`theme/portrait-card.css`、`primitives/ModalSurface.tsx`、`primitives/BlindsSwap.tsx`、`primitives/ScrollPageTurn.tsx`、`index.css`）：顶部栏、底部导航、分段控件、搜索框、下拉框、输入框、按钮、悬浮按钮、浮窗、标签徽章等挂 `data-mat` 标记；精灵卡与配窝卡消费材质；`materialCoverage.test.tsx` 守住 18 类覆盖。
4. **动效口径修订**（`themeStore.ts`、`ModalSurface.tsx`、`SettingsSection.tsx`、`index.css`）：翻页原语组件级动效开关 `pageTurn`；设置内动效三档口径更新为 `完整 / 自定义 / 关闭`（自定义可分别开关各动效类别），仍持久化并受「减少动态效果」约束。
5. **de-ai-ui 界面精修**（`index.css`、`TourOverlay.tsx`、`themeStore.ts` 等）：移除极光背景，统一字体栈、等宽数字与圆角阶梯；教程弹窗聚焦区可点、点击外部不关闭。
6. **测试**（`themeStore.test.ts`、`materialCoverage.test.tsx`、`materialScope.test.tsx`、`themeStore.motionComponents.test.ts`、`SettingsSection.motionComponents.test.tsx`、`SettingsSection.test.tsx`、`ModalSurface.motion.test.tsx`、`TourOverlay.test.tsx`、`BlindsSwap.test.tsx` 等）：覆盖三档收敛、旧值迁移、18 类范围开关、内容层实心、弹窗移出范围、组件级动效开关与教程弹窗交互。
7. **过程资产**（不计代码规模）：任务卡 T-20261222-04/05/10/11、验收用例 3 份、回执 3 份、设计资产 README/registry/已采用稿/归档索引更新。

## 为什么（对应 issue / 交接文档）

- 用户 2026-12-22 当轮反馈：首版 5 档材质过细、改为三档；材质要能按外壳与控件逐类加入、内容层保持实心；弹窗自带背景虚化不应再被当材质对象；整体去 AI 味精修（任务卡 T-20261222-10-material-scope、T-20261222-11-deai-ui-polish）。
- 验收口径见 `docs/验收/材质与动效-验收用例-2026-12-22.md`、`材质应用到全站卡片与控件-验收用例-2026-12-22.md`、`精灵卡与配窝卡消费材质-验收用例-2026-12-22.md`。

## 涉及的产品口径

- 材质三档：`无 / 毛玻璃 / 液态玻璃`，默认 `液态玻璃`；旧值自动迁移；
- 材质应用范围 18 类逐类可开关，默认全部应用；内容层始终实心；
- 弹窗自带背景虚化，仅材质「无」时关闭；点击弹窗外不关闭，教程聚焦区可点；
- 动效档：`完整 / 自定义 / 关闭`；翻页原语受组件级动效开关控制；
- 移除极光背景，统一字体栈、等宽数字与圆角阶梯。

## 前置依赖

- 依赖上游 PR #142 `feat/material-motion-2026-12-22`（材质与动效基础）与第 2 层上游 PR #143 `EavonChan:feat/page-turn-2026-12-22`（翻页三选一，本 PR 修订其组件级动效开关与设置口径）。本 PR 的 base 为 `test`，分支已在第 2 层最新提交 `61ebb4dd6` 之上重放；**在前置 PR 合入前，GitHub 的 diff 会同时包含 #142、#143 与本层的前置层**，请按 `#142 → #143 → 本 PR` 顺序审阅合入。

## 验证

```text
$ node node_modules/typescript/bin/tsc -b
（无输出）
EXIT=0

$ node node_modules/vitest/vitest.mjs run <12 个相关测试文件>
 Test Files  12 passed (12)
      Tests  206 passed (206)

$ node node_modules/vitest/vitest.mjs run   # 全量
 Test Files  ... (3213 passed / 3 failed)
  - src/ui/EggStockView.test.tsx 2 failed：干净上游 test@64f5903f0 同样 3 failed，为既有环境/数据相关失败；
  - src/App.test.tsx「全站渲染文本不出现…」：单跑 5615ms 超过默认 5s 超时；--testTimeout=30000 单跑通过，属边缘慢测非功能回归。
```

- 相关测试文件：`themeStore.test.ts`、`materialCoverage.test.tsx`、`materialScope.test.tsx`、`themeStore.motionComponents.test.ts`、`SettingsSection.motionComponents.test.tsx`、`SettingsSection.test.tsx`、`SettingsSection.scrollPageTurn.test.tsx`、`ModalSurface.motion.test.tsx`、`TourOverlay.test.tsx`、`BlindsSwap.test.tsx`、`ScrollPageTurn.test.tsx`、`SimulatedBackpack.scrollTurn.test.tsx`。
- 2026-12-23 重放到最新 `origin/test`（`4eab17ce5`）之上复跑：`tsc -b --force` exit 0；本分支改动的 10 个测试文件 150 passed；其余 3 个翻页测试文件 107 passed 已在第 2 层复跑。

## 界面变更

实机 390×844（DPR 2，Playwright Chromium，Vite dev，改前 = 第 2 层分支 `9cb0a0c95`，改后 = 本分支 `799f824be`，重放后对应 `cf6542467`，截图树一致）：

| 位置 | 改前（fork PR #2） | 改后（本分支） |
| --- | --- | --- |
| 我的 → 设置列表（入口行文案与顺序） | ![before](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/before-profile-390.png) | ![after](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/after-profile-390.png) |
| 材质弹窗（5 档 → 3 档 + 18 类应用范围） | ![before](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/before-material-dialog-390.png) | ![after](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/after-material-dialog-390.png) |
| 动效弹窗（完整/轻柔/关闭 → 完整/自定义/关闭） | ![before](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/before-motion-dialog-390.png) | ![after](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/after-motion-dialog-390.png) |
| 看板（去极光背景 / 圆角与字体统一） | — | ![after](https://raw.githubusercontent.com/EavonChan/roco-toolbox/feat/material-scope-deai-2026-12-22/docs/pr/material-scope-deai-2026-12-22/after-board-390.png) |

- 截图均为本次提交前用真实分支重新抓取（非设计稿）。

## 越界声明

- 用户当轮口径「按功能拆分，不受上限控制」：本 PR 是三个功能拆分中的第 3 个（材质范围修订 + 界面精修）。代码 26 个 `src` 文件 / `+2851 / -597` 行，超出仓库软上限 8 文件 / 400 行，**已按用户明确豁免执行**。
- 未发版、未改线上、未改云函数。

## 归属工作区

- 工作区：S4 精灵库与导入（主题 / 动效外壳，跨页面共用）
- 分支：`EavonChan:feat/material-scope-deai-2026-12-22` → `test`（链式 PR 第 3 层；在前置 PR 合入前 diff 含前置层，按 `#142 → 翻页 PR → 本 PR` 顺序合入）
- 规模：40 个文件（26 个 `src` + 14 个 `docs`），`src` 部分 `+2851 / -597` 行
- 基线：`origin/test` @ `4eab17ce5` + 第 2 层最新提交 `61ebb4dd6`
