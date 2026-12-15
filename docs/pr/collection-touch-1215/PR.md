# 收集页与母本页：筛选栏宽度、触区、对比度、母本卡列宽

## 改了什么

8 个文件：

1. `src/ui/Collection.tsx` — 上传入口说明 10px / slate-500 → `text-meta` / `text-ink-soft`。
2. `src/ui/CollectionGroups.tsx` — 错误条 `rose-600` → `rose-800`；错误条内链接 / 清除 44px 触区；发布按钮 36px → 44px，底色 `accent-strong`。
3. `src/ui/CoverageFilterBar.tsx` — 删除未使用的 `onReset` 入口与「筛选已改」提示条（26 行删除），组件仅保留 `filter` / `onToggleGroup`。
4. `src/ui/AccountFilterBar.tsx` — ▼ 指示符 slate-400 → slate-600；当前账号文字 11px → `text-meta`。
5. `src/ui/StudStack.tsx` — ♂ 符号 9px / slate-400 → 10px / slate-500。
6. `src/ui/MotherView.tsx`
   - 蛋组筛选由 `InlineMultiSelect` 换成新的 `EggGroupTile`（蛋组瓦片弹层）；
   - 母本链摘要 / 排序 / 推荐性格等文字 `text-[11px] slate-400` → `text-meta ink-muted`；
   - 断点控制加 `touch44`，按钮 28px → 30px / 44px 触区；
   - 列表列宽改自适应（auto-fill 136px，找回版口径）。
7. `src/ui/MotherView.test.tsx` — 同步列宽、卡片结构断言（auto-fill 136px、首屏 100 条等）。
8. `src/ui/primitives/EggGroupTile.tsx`（新增）— 蛋组筛选瓦片弹层，`MotherView.tsx` 引用；单文件 170 行。

## 为什么

- 用户 2026-12-14 设计检查标注收集 / 母本页：右栏筛选宽度固定、蛋组筛选占位过窄、文字对比不足；
- `EggGroupTile` 是 12-15 交接里「缺失文件」（`docs/交接/EggGroupTile缺失-handoff-2026-12-15.md`）：`MotherView.tsx` 已引用它但文件未提交，本 PR 一并补齐，否则编译失败；
- 回执：`docs/汇报/回执-S42-收集矩阵页设计检查-2026-12-14.md`、`回执-S46-收集页横屏卡标签-2026-12-14.md`。

## 涉及的产品口径

- 母本页蛋组筛选从「下拉复选」改为「蛋组瓦片弹层」，筛选项与选中态保持一致，锚点 `mother-egg-group-filter` / `mother-egg-group-options` 保留；
- 母本卡列宽自适应（按 136px 卡片宽度 auto-fill），不再固定 4 列；
- `CoverageFilterBar` 去掉「筛选已改 / 重置」UI（未使用入口，清理）。

## 前置依赖

- **必须等原语 PR（`friend/ui-primitives-1215`）先合并**：`MotherView.tsx:827,841` 的 `touch44` 来自它。已在「原语 + 本 PR」组合上验证 `tsc` 通过。
- 与 **#103**（母本卡列数自适应 / 字号）在 `MotherView.tsx` 上有重叠：本 PR 的 `MotherView.tsx` 是当前工作区完整版（含 #103 的列宽改动），若 #103 先合并，本 PR 只剩新的 `EggGroupTile` 等增量。
- `src/ui/primitives/EggGroupTile.tsx` 是新增文件，origin/test 没有，必须随本 PR 一起合。

## 验证

```text
# 原语 PR + 本 PR 组合（独立 worktree）
$ node node_modules/typescript/bin/tsc -b
EXIT=0

$ node node_modules/vitest/vitest.mjs run src/ui/MotherView.test.tsx
 Test Files  1 passed (1)
      Tests  33 passed (33)
```

## 界面变更

390×844 与 1180×820：
- `docs/pr/collection-touch-1215/mother-before-390.png` / `mother-after-390.png`
- `docs/pr/collection-touch-1215/collection-wide-before-1180.png` / `collection-wide-after-1180.png`
- `docs/pr/collection-touch-1215/groups-before-390.png` / `groups-after-390.png`

## 越界声明

- 8 个代码文件 / +234 / −71（其中 `EggGroupTile.tsx` 新增 170 行），**文件数正好在 8 上限内，行数超 400**；按用户「≤15 文件 / ≤1500 行」口径执行，已在正文写明。
- 覆盖仓库协议（≤8 文件 / ≤400 行），原因：`EggGroupTile.tsx` 是补缺失文件，不算新功能。
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/collection-touch-1215` → `test`
- 规模：8 个代码文件，+234 / −71 行
- 基线：`origin/test` @ `06ca35dee`
