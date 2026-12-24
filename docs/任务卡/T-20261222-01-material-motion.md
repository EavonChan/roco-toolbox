---
id: T-20261222-01
title: 材质与动效体系（3 材质 × 3 动效档 + 材质按表面类别可选加入 + 弹窗一律居中）
type: L
state: review
priority: P0
owner: lead
executor: impl-theme / impl-modals / impl-motion / impl-expand（D7 登记子代理并行实现）
worktree: D:\Code\roco-toolbox-clone\.wt-material-motion-1222
branch: feat/material-motion-2026-12-22
spec: docs/方案/材质与动效-方案-2026-12-22.md
prototype: docs/prototypes/material-motion-2026-12-22.html
acceptance: docs/验收/材质与动效-验收用例-2026-12-22.md
gate: [ui, code]
approval: "用户 2026-12-22「都按你说的做」；用户 2026-12-22「接入」"
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-01 · 材质与动效体系

## 目标
按用户 2026-12-22「都按你说的做」落地材质与动效方案：
1. 材质改为与主题正交的 5 档用户可选：无 / 高斯模糊 / 液态玻璃 / 亚克力 / 哑光纸感（`data-material` 挂 `html`）。
2. 动效改为 3 档用户可选：完整（默认）/ 轻柔 / 关闭；关闭 ≠ 无反馈；系统 `prefers-reduced-motion` 自动降轻柔/保持关闭。
3. 动效替代：按压按材质分级、展开收起高度过渡、页签方向转场、分段控件滑块、堆叠卡无过冲吸附、骨架流光可关、成功勾线、搜索栏 morph。
4. 弹窗一律居中（对称入场/退场），现有 6 处 `placement="sheet"` 一并改居中/全屏。

## 非目标
不做 SVG 折射液态玻璃、不引入新依赖、不做材质自定义编辑器；材质不改色板/字号/圆角/布局；不打包、不发版、不改版本/清单/APK；不删除旧稿/历史。

## 已定决策
- 材质只管表面质感，主题继续管颜色/字体/圆角；组件消费材质 token；`.sc-glass` 仅 `glass` 生效；模糊不参与换肤过渡。
- 动效时长与参数见方案第 2 节；首屏错峰仅前 6–8 张，滚动追加不播。
- 原型先评审：可交互对照稿与自动化自检已完成；用户 2026-12-22「接入」确认进入实现。
- 2026-12-22 06:09 `node tools/check-gate.mjs code` exit 0（当时无业务代码改动）后派实现。
- 实现收口：`impl-theme`（材质 token/设置/按压/转场/骨架/搜索栏/系统 reduce）、`impl-modals`（ModalSurface 居中/退场/遮罩材质/6 处弹层去 sheet）、`impl-motion`（页签方向、分段滑块、堆叠卡、首屏错峰）、`impl-expand`（4 处折叠改 grid 行过渡）；lead 复核补修 reduce 通知、`--sc-snap-ms` 消费、深色弹窗文字、旧断言更新。
- 成功勾线 / 换一批在产品内无对应入口，原型演示项未接入，不新造界面。
- **2026-12-22 用户修订材质口径（覆盖上面「不做 SVG 折射液态玻璃」）**：用户给出毛玻璃配方 `background: linear-gradient(#fff2, transparent); border: 1px solid rgba(255,255,255,.1); box-shadow: 0 25px 25px rgba(0,0,0,.25)` 与液态玻璃参考仓库 `https://github.com/lucasromerodb/liquid-glass-effect-macos`。原型已改：`blur` 更名「毛玻璃」并按配方落地（另叠 `blur(16px)`）；`glass` 改为 SVG 折射结构（`.surface` 注入 `.lg-refract` 折射层：`backdrop-filter: blur(3px)` + `filter: url(#glass-distortion)`，feTurbulence seed 5 / baseFrequency 0.01 → feGaussianBlur stdDeviation 3 → feDisplacementMap scale 150；25% 白 tint + 内外 inset 高光 + 柔影；深色减淡）。原型自检 54/54 PASS。**src 仍是旧材质 token（斜向渐变 + blur(14px) + 高斯模糊命名），尚未按新口径返工。**
- **2026-12-22 用户修订②（覆盖上面五档口径）**：用户「移除亚克力和哑光纸感。材质，可选加入，精灵卡片，默认为不选」。原型已改：材质只保留 `none` / `blur`（毛玻璃）/ `glass`（液态玻璃），亚克力/哑光 token、`@supports` 回退、控制台 chip、`sw-acrylic`/`sw-matte`、噪点变量与对应截图全部删除；新增 `html[data-pet-material]`（默认 `off`）：收集页精灵卡 `[data-kind="pet"]` 默认纯白卡（深色 `#1c232b`）、无 `backdrop-filter`、折射层 `.lg-refract` 隐藏，蛋卡 `[data-kind="egg"]` 仍吃材质；控制台开关 `#petMaterialSim`「材质加入精灵卡片」与「我的」页「精灵卡片材质」行（加入 / 不加入）可切换，`on` 时精灵卡与其它卡一样用当前材质。原型自检 **57/57 PASS**。**src 仍未返工**（现有实现是旧五档 + 精灵卡默认吃材质）。
- **2026-12-22 用户修订③（覆盖上面「只有精灵卡片一个开关」的口径）**：材质改为**按表面类别可选加入**——不再只限精灵卡片，而是 19 类表面（精灵卡片、蛋卡片、配窝主卡、配窝卡、列表行、资料卡、设置列表、说明卡、顶部栏、底部导航、分段控件、弹窗、搜索框、下拉框、输入框、按钮、悬浮按钮、浮窗、标签徽章）各自可加入/移出当前材质；**默认只把精灵卡片设为不加入**（其余 18 类加入）。原型已改：`data-pet-material` 改为每元素 `data-mat="<类别>"` + `data-mat-on="on"|"off"`；`off` 时 `.surface` 回 `--off-bg` 纯色、`backdrop-filter:none`、隐藏 `.lg-refract`，按钮/悬浮按钮回实心绿色，文字按钮回透明描边，标签回浅绿底，轻提示回深色实心；输入框加入材质时只取玻璃底色、不注入折射层（避免滤镜扭曲光标文字）。控制台新增「材质加入范围」19 个 chip 与 18/19 计数，「我的」页「精灵卡片材质」行与精灵卡 chip 同步。为给新增表面提供样例，收集页新增玻璃搜索框（实时过滤）与排序下拉框（默认排序/按名称/精灵在前，Esc 与外部点击收起），家园看板新增玻璃浮窗（随页签显隐、× 收起、控制台「浮窗」恢复）。原型自检 **83/83 PASS**（连续两次），`verify-output.json` 已更新；删除旧亚克力/哑光截图。**src 仍未返工**。

## 白名单（实现阶段）
- 主题/材质/动效核心：`src/ui/theme/themeStore.ts`、`src/ui/theme/themes.css`、`src/ui/theme/themeStore.test.ts`、`src/index.css`、`src/main.tsx`（实际路径更正：store/css 在 `src/ui/theme/` 下）
- 设置入口：`src/ui/profile/sections/SettingsSection.tsx` 及其测试
- 弹层：`src/ui/primitives/ModalSurface.tsx`；6 处底部弹层文件 `src/ui/DemandPublishSheet.tsx`、`src/ui/Nearby.tsx`、`src/ui/ProfileAvatarPicker.tsx`、`src/ui/plan/EggParentPicker.tsx`、`src/ui/primitives/NatureMultiSelect.tsx`、`src/ui/primitives/NatureSelect.tsx`
- 动效 hooks：`src/ui/primitives/SegmentedControl.tsx`、`SegmentedTabs.tsx`、`useSlidingHighlight.ts`、`useStagger.ts`、`momentumStagger.ts`、`stackCards.ts`、`useInertialScroll.ts`、`useSearchBarExpand.ts`、`useStackingCards.ts`
- 页面转场与折叠（lead 补充白名单）：`src/App.tsx`、`src/App.motion.test.tsx`、`src/ui/CoverageFilterBar.tsx`、`src/ui/CoverageMatrix.tsx`、`src/ui/Home.tsx`、`src/ui/ImportAdditionCard.tsx` 及对应测试、`src/ui/primitives/motion.motion.test.tsx`、`src/ui/primitives/ModalSurface.motion.test.tsx`
- 新增/更新对应测试文件
- 禁止：`docs/验收/`、本任务卡状态、`package.json` 版本/清单/APK、发版脚本

## 验收命令
- 原型：`node docs/prototypes/material-motion-2026-12-22/verify.mjs`（当前 83/83 PASS）
- 设计资产：`node scripts/design-assets.mjs --check`
- 实现阶段（待补具体测试路径）：相关 Vitest + 页面级 Playwright 配方矩阵 + `node tools/lint-copy.mjs` + `node tools/proto-diff.mjs <原型> <实现>`

## 产物证据
- 原型：`docs/prototypes/material-motion-2026-12-22.html`
- 说明：`docs/prototypes/material-motion-2026-12-22/README.md`
- 自检：`docs/prototypes/material-motion-2026-12-22/verify-output.json`、`screenshots/`
- 方案：`docs/方案/材质与动效-方案-2026-12-22.md`
- 验收：`docs/验收/材质与动效-验收用例-2026-12-22.md`
- 设计资产：`docs/设计资产/registry.json`（评审中）
- 实现回执：`docs/汇报/回执-材质与动效接入-2026-12-22.md`

## 未决
- 实现子代理已完成，lead 复核 + 浏览器实测通过（390×844：弹窗中心 195,422；glass 面板 blur(14px) saturate(1.8)、遮罩 blur(4px)、16px 圆角；选哑光纸感后 `data-material=matte`、行文案「哑光纸感」；关闭档 `data-motion=off`、`roco.motion=off`、行文案「动效关闭」；5 材质属性均可切）。
- 全量单测：308/312 文件通过、3066 passed、2 skipped；2 个失败文件 `EggStockView.test.tsx`（2–6 条）与 `App.test.tsx`（1 条）在干净基线 `64f5903f0` 上同样复现（EggStockView 基线 2 failed/21 passed），属既有不稳定用例；`App.test.tsx` 单独运行通过。
- 未 commit/push（`git fetch origin` schannel 无凭据）；未打包/发版；未上传公网。
- 公网原型链接 `https://xbzs.fun/proto/material-motion-2026-12-22.html` 尚未上传（本会话无服务器凭据）；上传后回读 200 再交付用户。
- 2026-12-22 材质修订仅落在原型与 docs；`src/ui/theme/themes.css`、`themeStore.ts`、`SettingsSection.tsx`、`src/index.css` 等实现仍是旧材质口径，需用户确认新原型后派实现会话返工（含「高斯模糊→毛玻璃」改名与测试更新、折射层 DOM 结构、`@supports` 回退）。
- 2026-12-22 修订②③：`src` 需按现行口径返工——材质枚举/文案删去亚克力与哑光纸感（只留无/毛玻璃/液态玻璃，含 `themeStore.ts` 的 `MATERIALS` 与 `themeStore.test.ts` 断言）、删除对应 token 与 `@supports`；新增材质加入范围状态（19 类表面默认仅精灵卡片不加入，持久化到 `roco.*` 设置），各表面按类别消费 `data-mat-on`，`off` 回实心原样、隐藏折射层，输入框永不注入折射层；设置入口提供「材质加入范围」，「我的」页「精灵卡片材质」行与精灵卡片一类同步；补收集页搜索/排序与家园浮窗（若产品已有对应控件则复用，不新造界面）。

## 下一步
1. 上传原型到 `https://xbzs.fun/proto/material-motion-2026-12-22.html` 并回读 200。
2. 用户确认原型 → 更新任务卡状态 running，建实现 worktree/分支，先写失败测试。
3. 实现完成后按验收表逐条验收（独立复核）。
4. 2026-12-22 材质修订：等用户确认新原型（毛玻璃配方 + SVG 折射液态玻璃）后，派实现会话把 `themes.css`/`themeStore.ts`/`SettingsSection.tsx`/`src/index.css` 及测试按新口径返工。
5. 2026-12-22 修订②③：等用户确认新原型（3 材质 + 材质按 19 类表面可选加入、默认仅精灵卡不加入 + 搜索框/下拉排序/浮窗样例）后，一并纳入第 4 步的实现返工范围；验收按更新后的 `docs/验收/材质与动效-验收用例-2026-12-22.md`（含 AC-MAT-13～17）。

## 停止条件
用户不确认原型 / 需要新增明显改版界面 / 需要打包发版 / 发现必须改验收断言 → 停并回报 lead。

## 流程摩擦
- 本机 worktree 使用 sparse-checkout，`docs/任务卡`、`docs/流程`、`docs/验收` 默认未检出；本轮已 `git sparse-checkout add` 补齐，记录备查。
- `git fetch origin` 因 schannel `SEC_E_NO_CREDENTIALS` 失败，基线用本地 `origin/test@64f5903f0`；推送/上传待凭据恢复。

## Lead 合入记录（2026-12-22 08:5x）

- 08:45 用户问「材质，动画设置开关呢」→ lead 把 `feat/material-motion-2026-12-22`（本地 commit `357df5c96`）合入主工作区，与已合入的滚动翻页共存；保留其它会话的本地改动。
- 合入方式：`git apply --3way` 应用文本补丁；`src/index.css` 用 `git merge-file` 三路合并（0 冲突，保留滚动翻页 CSS 与材质 CSS）。
- 冲突处理：
  - `SettingsSection.tsx` 行序为 外观画风 → 材质 → 动效 → 滚动翻页，保留离线 `localOnly` 与滚动翻页开关。
  - `App.tsx` 同时保留主工作区离线 `withoutOfflineGroups` 与 `navDirection`/`data-nav-dir`。
  - `MotherViewStagger.test.tsx` 按主工作区新版 5 例适配新动效契约（前 8 张、delay 0/24/…、duration 180、frames `0 6px`→`0 0`）。
  - `决策.md` 保留双方条目；`index.css` 删除旧 dashboard reduce 块以满足新动效契约（reduce 块=2）。
- 主工作区验证：`tsc -b` exit 0；18 个相关测试文件 257 passed；`node tools/lint-copy.mjs` 新增 0、exit 0；5173 Playwright 实测材质切 `matte`、动效切 `off`/`full`、滚动翻页开关仍在、`pageErrors=[]`。
- 现状：已本地合入主工作区，未 push、未打包/发版；其它会话的暂存/未暂存改动保持原样。
