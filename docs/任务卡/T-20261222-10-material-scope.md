---
id: T-20261222-10
title: 材质修订落地（3 材质 + 19 类表面可选加入 + 精灵卡默认不加入）
type: L
state: done
priority: P0
owner: lead
executor: impl-material-scope（D7 登记子代理）
worktree: D:\roco-build\wt-material-scope-1222
branch: feat/material-scope-2026-12-22
spec: docs/方案/材质与动效-方案-2026-12-22.md
prototype: docs/prototypes/material-motion-2026-12-22.html
acceptance: docs/验收/材质与动效-验收用例-2026-12-22.md
gate: [ui, code]
approval: "用户 2026-12-22 13:04「写进去」"
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-10 · 材质修订落地

## 目标
用户 2026-12-22 13:04「写进去」：把评审原型当前口径写进业务代码——
1. 材质只保留 3 档：无 / 毛玻璃 / 液态玻璃；删去亚克力、哑光纸感；旧存储值 `acrylic|matte` 回退 `glass`。
2. 材质按 19 类表面可选加入（精灵卡片、蛋卡片、配窝主卡、配窝卡、列表行、资料卡、设置列表、说明卡、顶部栏、底部导航、分段控件、弹窗、搜索框、下拉框、输入框、按钮、悬浮按钮、浮窗、标签徽章）；默认只精灵卡片不加入，其余 18 类加入；持久化并即时生效。
3. 移出材质＝回到实心原样（卡片/弹窗/栏/输入框/浮窗纯色，主按钮与悬浮按钮实心绿，文字按钮透明描边，标签浅绿底，轻提示深色实心白字）；输入框永不注入折射层。
4. 设置面板提供「材质加入范围」入口与 19 类开关；「我的」页精灵卡片材质行与精灵卡片同步。
5. 按原型更新毛玻璃用户配方与液态玻璃表现；补材质范围相关单测/组件测试；不打包、不发版、不 commit/push。

## 非目标
不改色板/字号/圆角/布局；不新增依赖；不重写无关动效；不打包发版；不改验收断言。

## 白名单
- `src/ui/theme/themeStore.ts`、`src/ui/theme/themes.css`、`src/ui/theme/themeStore.test.ts`、`src/ui/theme/materialCoverage.test.tsx`
- `src/ui/profile/sections/SettingsSection.tsx` 及其测试
- `src/main.tsx`、`src/index.css`
- 需要标注 `data-mat` / 范围入口的组件与对应测试（优先用 CSS 选择器与根属性，少改 JSX）
- 新增 `src/ui/theme/materialScope.test.tsx`

## 验收命令
- `npx vitest run src/ui/theme/themeStore.test.ts src/ui/theme/materialCoverage.test.tsx src/ui/theme/materialScope.test.tsx src/ui/profile/sections/SettingsSection.test.tsx`
- `npx tsc -b`
- `node tools/lint-copy.mjs`
- 5173 Playwright 实测材质 3 档与范围切换（如可用）

## 未决
- 已由 `impl-material-scope` 实现并交回执；lead 已把 15 个文件（14 改 + 1 新增测试）合回主工作区，主工作区 7 个测试文件 104/104 通过、`npx tsc -b` exit 0、`node tools/lint-copy.mjs` exit 0。回执：`docs/汇报/回执-材质修订落地-2026-12-22.md`。
- 已知边界：折射层 `.lg-refract` 未全站自动挂载，当前玻璃观感依赖 tint/高光/柔影/blur(3px)；部分类别（hero/nest/row/profile/settings/about/appbar/tabbar/seg/float）按既有语义/类名映射，未做全页面截图回归；未打包发版。

## 停止条件
需要改验收断言 / 需要新依赖或发版 / 工作树与主工作区冲突无法合并 → 停并回报 lead。

## 2026-12-22 晚间追加口径（已落地）
- 弹窗：面板恒纯白，`blur` 改为遮罩 `blur(4px)`（弹窗外虚化），`glass` 不作用于弹窗；GapFillDialog / HomeMotherDetailDialog 遮罩补 `roco-modal-scrim`。
- 内容层（pet/egg/hero/nest/row/profile/settings/about）不使用毛玻璃/液态玻璃：非 none 时范围面板不列出并强制 off；仅外壳与控件（appbar/tabbar/seg/search/select/input/btn/fab/float/tag，blur 另含 modal）可加入。`glass` 10 类、`blur` 11 类、`none` 仍 19 类。
- `themes.css`：删除泛化圆角卡片材质规则；按钮材质只匹配 `button` / `[data-mat="btn"]`；标签材质只匹配 `[data-kit="chip"]` / `[data-mat="tag"]`。
- 验证：`npx vitest run src/ui/theme/materialCoverage.test.tsx src/ui/theme/materialScope.test.tsx src/ui/profile/sections/SettingsSection.test.tsx` 3 文件 38/38；`npx tsc --noEmit` exit 0；Playwright 扫看板/家园/收集/我的/设置，glass 内容层 0 泄漏，blur 仅外壳与真实按钮控件保留材质。

## 2026-12-22 晚间最终口径（以本节为准）
- **弹窗自带背景虚化**：弹窗面板恒实底纯白；毛玻璃与液态玻璃下，`.roco-modal-scrim` 默认 `backdrop-filter: blur(4px)`，仅材质「无」时关闭；不再有「弹窗」范围项（`MaterialScopeId` 18 项）。`glass` 范围 10/10、`blur` 10/10、`none` 默认 17/18。设置说明改为「内容层不参与毛玻璃 / 液态玻璃，保持实心原样；弹窗自带背景虚化，仅材质「无」时关闭。」
- **教程弹窗**：`src/ui/TourOverlay.tsx` 取消全屏遮罩点击关闭；遮罩改为四块 `tour-backdrop-pane` 留出聚焦矩形，点击 pane 不关闭也不穿透，点击聚焦区域命中底层控件，Esc / 卡片内按钮仍可操作。聚焦矩形不虚化；毛玻璃与液态玻璃下四块遮罩 `backdrop-filter: blur(4px)`，材质「无」时不虚化。
- **验证**：`npx vitest run src/ui/theme src/ui/primitives/ModalSurface.motion.test.tsx src/ui/profile/sections/SettingsSection.test.tsx src/ui/profile/sections/SettingsSection.motionComponents.test.tsx src/ui/TourOverlay.test.tsx` → 8 files 128/128 pass；`src/App.test.tsx src/ui/tour.anchors.test.ts src/ui/tour.test.ts src/App.motion.test.tsx` → 4 files 49/49 pass；`npx tsc --noEmit -p tsconfig.app.json` exit 0；`node tools/lint-copy.mjs` exit 0（存量 8、新增 0）。Playwright 390×844 实测弹窗 scrim glass/blur `blur(4px)`、none `none`、三档 panel 均纯白；教程外部点击/聚焦点命中、pane 排列与虚化见 `tmp/verify-latest.log`，截图 `tmp/latest-*.png`。
- 仍未 commit/push/打包/发版；临时验证服务仅本地。

> 2026-12-27 经用户确认归档收口（对应代码均已合入测试/正式分支）。
