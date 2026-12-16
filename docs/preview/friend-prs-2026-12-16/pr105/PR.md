# 原语 6 项：分段触区 44px、关闭 / 清除按钮对比度

## 改了什么

6 个 `src/ui/primitives/*` 原语文件，都是设计检查点名的触区与对比度问题：

1. `src/ui/primitives/SegmentedControl.tsx`
   - 新增 `touch44?: boolean`（默认关）：点名的分段按钮用 `min-h-[44px] -my-2` 抬到 44px 触区，视觉高度不变；
   - 未选中文字 `text-slate-500` → `text-ink-soft`（浅底对比不足）。
2. `src/ui/primitives/ModalSurface.tsx` — 关闭按钮 `text-slate-400` → `text-ink-muted`。
3. `src/ui/primitives/SearchField.tsx` — 清除按钮 36×36 → 44×44，颜色 `slate-400` → `slate-600`。
4. `src/ui/primitives/NatureSelect.tsx` / `NatureMultiSelect.tsx` — ▼ 指示符 `slate-400` → `text-ink-muted`。
5. `src/ui/primitives/styles.ts` — `CONTROL_MD` 最小高度 36px → 44px。

## 为什么

- 用户 2026-12-14 逐屏标注：多个 36px / 28px 的按钮触区不足 44px，▼ / × 等浅灰对比不足 3:1；
- 证据与逐条对照见 `docs/汇报/回执-S42-收集矩阵页设计检查-2026-12-14.md`、`回执-S43-我的页与外观弹窗设计检查-2026-12-14.md`、`回执-EC1-收集页空态居中-2026-12-15.md`。

## 涉及的产品口径

- 无可见布局尺寸变化（分段按钮用负 margin 抵消视觉增高，外观高度仍是 30px）；
- 触区下限提高到 44px；关闭 / 清除等图标对比度提升；
- 默认行为不变：`touch44` 默认关，未点名调用点输出不变。
- 不做：不改交互流程，不新增控件。

## 前置依赖

- 本 PR 是「收集页 / 看板 / 个别页面」的触区改动前置：`Dashboard.tsx`、`MotherView.tsx` 用到了本 PR 的 `touch44`。
- 基于 `origin/test`；文件内容取自当前工作区完整版，因此可能带出尚未合并的 #103 / #104 内容（这些文件的差异在 `origin/test` 基线上会一并显示）。

## 验证

在 `origin/test` 基线 + 本 PR 6 个文件上（独立 worktree）跑：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0
```

（本组只改原语，无专属测试文件；相关页面测试在对应 PR 里跑。）

## 界面变更

触区 / 对比度类改动，逐屏截图见：
- `docs/pr/collection-touch-1215/`（分段按钮）
- `docs/pr/dashboard-touch-1215/`（看板分段）

## 越界声明

- 6 个文件均在 ≤8 文件 / ≤400 行内（+16 / −7）；
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/ui-primitives-1215` → `test`
- 规模：6 个代码文件，+16 / −7 行
- 基线：`origin/test` @ `06ca35dee`
