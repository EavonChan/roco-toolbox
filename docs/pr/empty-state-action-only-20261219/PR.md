# fix(empty-state): 空态默认只留居中操作按钮（本地口径）

## 改了什么

- 以本地 EC1c 口径为准：`EmptyState` 默认 `stacked-center`，只渲染居中按钮，不再输出「还没有数据」标题与引导文案；保留 `actionLabel` 覆盖与稳定 testid。
- `StateNotice` 保留 `descriptionClassName` 与 `layout` 支持；`StudMatrix` 直接复用只留按钮的空态并同步测试。

## 为什么（对应 issue / 交接文档）

- 来源：用户 2026-12-15 对收集页空态「移除文案和标题，只留按钮」的四轮标注；本地回执 `docs/汇报/回执-EC1-收集页空态居中-2026-12-15.md`。本 PR 以本地口径为准，覆盖上游后续新增的 actionOnly 分支。

## 涉及的产品口径

- 无数据空态文案由「标题 + 引导文案 + 按钮」改为只显示「去采集 / 同步」按钮（可按页覆盖文案）；无数据时不改变页面跳转。

## 前置依赖

- 无硬依赖；与 `ui-shell-motion-20261219` 里的 MyPets 调用方配套。

## 验证

本批 PR 从本地合并结果拆出；完整分支 `friend/eavon-ui-polish-20261217` @ `90cd5034e` 上实测：

```text
$ npx tsc -b
（无输出）
EXIT=0
```

尝试运行 `npx vitest run ...` 时，Vitest 启动前即失败：

```text
failed to load config from vite.config.ts
Error: spawn EPERM
    at ChildProcess.spawn (node:internal/child_process:458:11)
    at ensureServiceIsRunning (node_modules/esbuild/lib/main.js:1975:29)
```

原因：当前执行环境禁止 Node `child_process` 启动子进程，esbuild 服务无法启动。**测试未运行、未验证**；本拆分分支未单独复跑 tsc/vitest，前置依赖见上。

## 界面变更

既有 390 宽前后对比图随证据目录提交（来源：docs/pr/empty-state-center-1215）。

- `docs/pr/empty-state-action-only-20261219/empty-before-390.png`
- `docs/pr/empty-state-action-only-20261219/empty-after-390.png`
- `docs/pr/empty-state-action-only-20261219/empty-before-844x390.png`
- `docs/pr/empty-state-action-only-20261219/empty-after-844x390.png`

## 越界与拆分说明

- 本 PR 从 `friend/eavon-ui-polish-20261217` @ `90cd5034e` 按功能切片，仅包含上面列出的文件；其余功能的文件不在本分支。
- 规模：`5 个代码/测试文件，+36 / -40 行（合计 76 行；docs 证据不计）`（按 `git diff --numstat origin/test HEAD` 实测填充；代码/测试计入，docs 证据不计）。用户给定软上限：单 PR ≤15 文件 / ≤1500 行，超出亦可；超出原因见各 PR 说明。
- 本地优先说明：与上游冲突处按用户 2026-12-19「以我的改动为准」保留本地版本；可能回退上游对同一文件的后续改动。
- 未修改发版脚本、未改线上站点、未打包/部署；未向任何共享分支 force-push。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`（S1 原语 / UI 基建）
- 分支：`EavonChan:friend/empty-state-action-only-20261219` → `test`
- 基线：`origin/test` @ `324b4893c`
- 规模：`5 个代码/测试文件，+36 / -40 行（合计 76 行；docs 证据不计）`
