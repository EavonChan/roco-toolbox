# 看板：分段触区 44px、进度卡小字号与触区

## 改了什么

2 个文件：

1. `src/ui/Dashboard.tsx`
   - 目标奖牌组合切换、种公推荐 / 母本缺口切换加 `touch44`（原 30px 触区 → 44px，视觉高度不变）；
   - 账户下拉、奖牌选项、关闭按钮等 44px 触区；
   - 去掉行首 BOM（`import` 行）。
2. `src/ui/ProgressCard.tsx`
   - 小字号 11.5px → 11px；9px → 10px；
   - 信息 / 叹号按钮补 44×44 触区（负 margin）。

## 为什么

- 用户 2026-12-14 设计检查标注看板：分段按钮和进度卡小图标触区不足、9px 字太小；
- 回执：`docs/汇报/回执-S42-收集矩阵页设计检查-2026-12-14.md`、`回执-S43-我的页与外观弹窗设计检查-2026-12-14.md`。

## 涉及的产品口径

- 分段按钮触区 44px（`touch44` 由原语 PR 提供）；
- 进度卡字号最小 10px；
- 无流程 / 数据口径变化。

## 前置依赖（重要）

- **必须等原语 PR（`friend/ui-primitives-1215`）先合并**：`Dashboard.tsx:517,665` 传给 `SegmentedControl` 的 `touch44` 属性在该 PR 里才存在。已实测：单独合本 PR 会 `tsc` 报 `Property 'touch44' does not exist`。
- 已在「原语 + 本 PR」组合上验证 `tsc` 通过（见验证）。

## 验证

```text
# 原语 PR + 本 PR 组合（独立 worktree）
$ node node_modules/typescript/bin/tsc -b
EXIT=0
```

单独本 PR（缺原语）预期失败，作为前置依赖证据：

```text
src/ui/Dashboard.tsx(517,15): error TS2322: ... Property 'touch44' does not exist
src/ui/Dashboard.tsx(665,15): error TS2322: ...
```

## 界面变更

390×844：
- `docs/pr/dashboard-touch-1215/dashboard-before-390.png` / `dashboard-after-390.png`
- `docs/pr/dashboard-touch-1215/dashboard-mock-before-390.png` / `dashboard-mock-after-390.png`

## 越界声明

- 2 个代码文件 / +9 / −7，符合 ≤8 文件 / ≤400 行；
- 依赖原语 PR（`touch44`），已在正文写明；
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/dashboard-touch-1215` → `test`
- 规模：2 个代码文件，+9 / −7 行
- 基线：`origin/test` @ `06ca35dee`
