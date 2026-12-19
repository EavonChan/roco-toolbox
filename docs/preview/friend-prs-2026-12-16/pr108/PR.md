# 我的页：触区 44px、字号分档合并、对比度

## 改了什么

6 个文件：

1. `src/ui/Profile.tsx`
   - 环境角标「自定义」sky-600 → `text-info`（3.84:1 → 达标）；
   - 版本号 / 分隔符 `ink-faint` → `ink-muted`；
   - 返回按钮、检查更新标题 `text-sm` → `text-body`（语义字号档）。
2. `src/ui/ProfileHeader.tsx`
   - 同步 / 切换账号按钮 `min-h-touch`（32px）→ 45px 高 / 44px 宽；
   - 主按钮底色改 `accent-strong`（白字对比）；
   - 账号名按钮补 44×44 触区；点号等小徽章补 44px 触区（负 margin）。
3. `src/ui/profile/sections/QuickEntriesSection.tsx`
   - 「签到」按钮 24px → 44×44；字号 10.5 / 9.5px → `text-meta`；
   - 积分数字 20px → `text-hero`；单位 / 说明 10px → `text-meta`；
   - 窄屏特例（`max-[340px]` 10.5px 字号）删除，统一分档。
4. `src/ui/profile/sections/CollectNearbySection.tsx`
   - 单次 / 持续采集按钮、战斗 / 跑图分段、历史记录等链接补 44px 触区（负 margin）。
5. `src/ui/profile/sections/IdentityPanels.tsx` — 主按钮底色 `accent-strong`。
6. `src/ui/kit/tokens.css`
   - `--fs-caption` / `--fs-meta` 合并为 0.75rem（实算 ≈11.6px，消除横屏 9.7px 小字档）；
   - `--size-touch` 2rem → 2.75rem（44px）。

## 为什么

- 用户 2026-12-14 设计检查标注「我的」页：签到 / 同步等按钮触区不足、积分卡字号特例多、白字按钮底色对比不足；
- 回执：`docs/汇报/回执-S43-我的页与外观弹窗设计检查-2026-12-14.md`。

## 涉及的产品口径

- 触区下限 44px；视觉尺寸尽量不变（负 margin 抵消）；
- 字号分档从 caption / meta 两档合并为一档（横屏下不再出现 9.7px 小字）；
- 白字主按钮统一 `accent-strong`；无新控件、无流程变化。

## 前置依赖

- 基于 `origin/test`；文件内容取自当前工作区完整版，可能带出尚未合并的 #103 / #104 内容。
- `tokens.css` 的字号 / 触区变量是全站基础，其它 PR 的视觉与之相关，但本 PR 的 6 个文件在 `origin/test` 上单独 `tsc` 通过。

## 验证

在 `origin/test` 基线 + 本 PR 6 个文件上（独立 worktree）：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0
```

（本组未带专属测试；我的页相关测试在既有 `Profile` / `MyPets` 套件里，见对应 PR。）

## 界面变更

390×844：
- `docs/pr/profile-touch-1215/profile-before-390.png` / `profile-after-390.png`

## 越界声明

- 6 个代码文件 / +40 / −26，符合 ≤8 文件 / ≤400 行；
- `src/ui/kit/tokens.css` 是全局 token（字体档 / 触区下限），改动会影响全站字号，已在正文说明；
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/profile-touch-1215` → `test`
- 规模：6 个代码文件，+40 / −26 行
- 基线：`origin/test` @ `06ca35dee`
