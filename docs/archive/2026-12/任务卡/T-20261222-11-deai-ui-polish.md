---
id: T-20261222-11
title: de-ai-ui 去 AI 味 UI 精修（字体栈 / 等宽数字 / 圆角收敛 / 移除极光背景）
type: M
state: done
priority: P1
owner: lead
executor: lead（用户当轮直接指派，本会话执行，非独立 worktree）
branch: friend/eavon-ui-polish-20261217（当前工作树，含既有 405 个未提交改动）
spec: https://github.com/tinydesign-wq/chris-skills （SKILL.md + references/design-tokens.md + copy-purification.md）
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-11 · de-ai-ui 去 AI 味 UI 精修

## 目标
用户 2026-12-22 20:13 拍板「A，再移除极光背景」：按 chris-skills 的 de-ai-ui 四步流程精修，**保留**现行 15 套画风、3 档材质、19 类表面、动效三档，只落兼容项，并彻底移除极光背景。

## 已落地
1. **移除极光背景**：删 `src/index.css` 的 `@keyframes roco-aurora-drift` + `body::before` 三个 radial-gradient 规则；删 `themeStore.ts` 的 `aurora` 选项与联合类型；同步两个动效测试期望（22→21 类，设置页分组 8→7）。
2. **字体栈**：`index.css :root` 新增 `--font-sans`（Inter / Plus Jakarta Sans / Geist / MiSans / PingFang SC / HarmonyOS Sans SC / Noto Sans SC / Microsoft YaHei / system-ui，不引外链字体）；`body` 应用并加抗锯齿；`MarketBuyerP1.css` 的独立字体栈改为 `var(--font-sans)`。保留 editorial 画风的宋体。
3. **等宽数字**：`body` 设 `font-variant-numeric: tabular-nums lining-nums` 与 `font-feature-settings: "tnum" 1, "lnum" 1`，全站继承。
4. **圆角收敛**：`index.css / themes.css / MarketBuyerP1.css / portrait-card.css` 的随手值统一到 6/8/12/16/20 阶梯并改用 rem（7/9→0.5rem、10/11/13→0.75rem、14/18→1rem、26→1.25rem、3→0.25rem、5→0.375rem、0.4rem→0.375rem、0.6rem→0.5rem，共 50 处 token）；tsx 里 `rounded-[4px]/[5px]/[6px]/[14px]` → `rounded / rounded-md / rounded-md / rounded-2xl`（4 个文件）。
5. **未改（体检后判断）**：描边——现有 border 是主题中性细线（`border-slate-200` 177 处）与选中/状态语义（`border-emerald-500` 64 处），不是彩色装饰描边牢笼，全站强删会伤 15 套画风对比度，保留；文案感叹号「稀有精灵出现！」是通知标题且被 4 个测试断言，按「实现不改断言」保留；装饰性 Emoji 本就为 0。

## 白名单（本轮实际改动）
- `src/index.css`
- `src/ui/theme/themeStore.ts`、`src/ui/theme/themeStore.motionComponents.test.ts`
- `src/ui/profile/sections/SettingsSection.motionComponents.test.tsx`
- `src/ui/primitives/useGlobalMotionEffects.ts`（仅注释）
- `src/ui/theme/themes.css`、`src/ui/theme/portrait-card.css`
- `src/ui/market/MarketBuyerP1.css`、`src/ui/market/MarketEggCard.tsx`
- `src/ui/Nearby.tsx`、`src/ui/plan/EggStorePage.tsx`、`src/ui/profile/sections/SettingsSection.tsx`（仅圆角 class）

## 验收命令
- `npx vitest run src/ui/theme/themeStore.motionComponents.test.ts src/ui/profile/sections/SettingsSection.motionComponents.test.tsx src/ui/theme/materialCoverage.test.tsx src/ui/theme/materialScope.test.tsx` → 4 文件 35/35
- `npx tsc -b` → exit 0
- `node tools/lint-copy.mjs` → exit 0，新增 0 条
- Playwright 390×844 截图 5 个主 tab（`tmp/visual/*.png`）目视：背景已无蓝紫光斑

## 停止条件
需要改画风/材质口径、需要新依赖、需要打包发版 → 停并回报。
