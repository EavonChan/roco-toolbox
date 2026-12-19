# test(mother): 母本页虚拟滚动与整屏 stagger 回归用例

## 改了什么

- 验收用例单独成 PR：覆盖初始窗口有界且静置不爬升、滚动平移、整屏 stagger 全播、屏外 0 动画、滚动新挂行不重播、12 个蛋组分区完整可达。

## 为什么（对应 issue / 交接文档）

- 按「验收用例 ≠ 实现」从 PERF3 拆分，对应 `回执-PERF3` 追加节。

## 涉及的产品口径

- 仅测试，无产品口径变化。

## 前置依赖

- 前置依赖：`perf-mother-virtual-core-20261219`、`stagger-momentum-primitives-20261219`。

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

无界面改动（测试）。

- 无附件（纯代码/服务端/性能无视觉变化）。

## 越界与拆分说明

- 本 PR 从 `friend/eavon-ui-polish-20261217` @ `90cd5034e` 按功能切片，仅包含上面列出的文件；其余功能的文件不在本分支。
- 规模：`4 个代码/测试文件，+1172 / -122 行（合计 1294 行；docs 证据不计）`（按 `git diff --numstat origin/test HEAD` 实测填充；代码/测试计入，docs 证据不计）。用户给定软上限：单 PR ≤15 文件 / ≤1500 行，超出亦可；本 PR 已按 review-pr 阈值拆到上限内。
- 本地优先说明：与上游冲突处按用户 2026-12-19「以我的改动为准」保留本地版本；可能回退上游对同一文件的后续改动。
- 未修改发版脚本、未改线上站点、未打包/部署；未向任何共享分支 force-push。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`（S2 母本与配窝）
- 分支：`EavonChan:friend/perf-mother-virtual-tests-20261219` → `test`
- 基线：`origin/test` @ `324b4893c`
- 规模：`4 个代码/测试文件，+1172 / -122 行（合计 1294 行；docs 证据不计）`
