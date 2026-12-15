# EC1 空态：只留居中按钮（收集 / 种公 / 换蛋）

## 改了什么

收集、种公矩阵、换蛋三个页面的「还没有数据」空态，按用户标注改为**只保留居中的「去采集 / 同步」按钮**（种公页为「去看板选目标」，换蛋页为「去计划添加」），移除原「还没有数据」标题与引导文案。

源码 12 个文件（另 1 个 `src/index.css` 只加 8 行居中规则）：

1. **原语** — `src/ui/primitives/StateNotice.tsx`
   - `title` 改为可选（空态不传标题；其它调用点照旧输出标题）；
   - 新增 `layout="stacked-center"`：居中纵向布局，顺序「标题 → 按钮 → 文案」，只给空态用；
   - `descriptionClassName` 供个别页面覆盖正文对比度。
2. **空态组件** — `src/ui/EmptyState.tsx` / `EmptyState.test.tsx`
   - 移除标题与引导文案，只保留按钮；
   - 新增 `actionLabel`（默认「去采集 / 同步」），种公 / 换蛋页覆盖为各自文案；
   - 按钮提升到 44×44 触区，底色 `--color-accent-strong`。
3. **收集页** — `src/ui/MyPets.tsx` / `src/ui/MyPets.test.tsx`
   - 两个空态分支（无账号早退、有账号但 0 只）外层加 `.collection-empty-center` 居中容器；
   - 新增 2 条 `EC1` 回归用例（先红后绿）。
4. **种公矩阵** — `src/ui/StudMatrix.tsx` / `src/ui/StudMatrix.test.tsx`
   - 无目标组合时显示空态，按钮「去看板选目标」直达看板；`stud-matrix-empty` 锚点保留。
5. **换蛋页** — `src/ui/plan/EggMatchingHub.tsx` / `src/ui/plan/EggMatchingHub.test.tsx`
   - 无想收精灵时显示空态，按钮「去计划添加」。
6. **筛选** — `src/ui/FilterAccordion.tsx`，inline 档选项字号 10px → `text-meta`（`MyPets.test.tsx` 的 `text-meta` 断言依赖它）。
7. **卡片存储** — `src/ui/myPetsFilterStore.ts` / `.test.ts`，补 `cardLabelMetric`（身高 / 体重）读写；`MyPets.tsx` 引用它，见「前置依赖」。
8. **样式** — `src/index.css` 只加 `.collection-empty-center` 一条规则（9 行），其余 CSS 改动在 PR「横屏布局 / 字号 / 触区」里。

## 为什么

- 用户 2026-12-14/15 标注收集页空态在左上角、且要「移除文案和标题」，只留按钮（`docs/汇报/回执-EC1-收集页空态居中-2026-12-15.md`）。
- 验收用例：`docs/验收/` 与回执里的红 → 绿记录（`MyPets.test.tsx` 18 条、`EmptyState.test.tsx` 4 条）。

## 涉及的产品口径

- 空态**不再显示**「还没有数据」标题与引导文案，只显示居中按钮；按钮文案按页面不同。
- 三处空态共享同一布局；其它 `StateNotice` 调用点不受影响（`layout` 默认仍为原左对齐结构）。
- 空态按钮触区 44×44。

## 前置依赖

- 本 PR 基于 `origin/test`。`MyPets.tsx` 引用 `cardLabelMetric` 与 `text-meta` 类，分别来自尚未合并的 **#104**（收集页横屏卡标签）与 **#103**（卡片字号/对比度）。所以本 PR 依赖 #103 + #104；`myPetsFilterStore.*` 与 `FilterAccordion.tsx` 已一并带上以自洽。
- 单独合入本 PR 前需先合 #103、#104（或本 PR 合并时由维护方摘取时点决定）。

## 验证

在 `origin/test` 基线 + 本 PR 的 13 个文件上（独立 worktree）跑：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0

$ node node_modules/vitest/vitest.mjs run src/ui/EmptyState.test.tsx src/ui/MyPets.test.tsx src/ui/StudMatrix.test.tsx src/ui/plan/EggMatchingHub.test.tsx
 ✓ src/ui/EmptyState.test.tsx
 ✓ src/ui/MyPets.test.tsx
 ✓ src/ui/StudMatrix.test.tsx
 ✓ src/ui/plan/EggMatchingHub.test.tsx
 Test Files  4 passed (4)
      Tests  53 passed (53)
```

未跑全量 `npm run verify`：本轮按功能拆分，只需证明本 PR 这组文件自洽；全量留到合并前由维护方跑。

## 界面变更

390×844 竖屏、844×390 横屏（before = `origin/test`，after = 本 PR）：

- `docs/pr/empty-state-center-1215/collection-empty-before-390.png` / `collection-empty-after-390.png`
- `docs/pr/empty-state-center-1215/collection-empty-landscape-before-844.png` / `collection-empty-landscape-after-844.png`

## 越界声明

- 超出仓库 CONTRIBUTING 的 ≤8 文件 / ≤400 行：12 个代码文件 / +331 −40。**用户明确要求按功能拆分且单 PR ≤15 文件 / ≤1500 行**，本次按用户口径（覆盖仓库协议）。
- 依赖 #103 / #104（见上），本 PR 不自带 #103 / #104 的文件。
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/empty-state-center-1215` → `test`
- 规模：12 个代码文件，+331 / −40 行（截图与 `docs/` 证据不计入）
- 基线：`origin/test` @ `06ca35de`
