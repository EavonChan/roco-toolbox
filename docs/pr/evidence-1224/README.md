# PR UI 截图证据（2026-12-24）

- 来源：每个开放 PR 的隔离 worktree（`D:/roco-build/wt-*`），启动该分支自身 Vite，真实 Chromium/Playwright 执行。
- 数据：`src/domain/__fixtures__/backup-sample.json`，通过 `window.__rocoPendingShare` 导入；清空教程/更新弹窗；每个视口独立 newContext。
- 视口：390×844 与 375×812；PR #150 另外拍 1280×900 横屏（用于右侧栏按钮）。
- 图片：`prNNN-*.png`，名称包含 PR 号与页面状态。页面实际行为见各 PR 的验证章节。
- 仅作为界面证据分支，不是待合并 PR；不修改任何业务分支。
