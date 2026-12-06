# 发版环境快照（2026-12-06 07:40，只读采集）

> 目标：判断「1.6.4 / 49 能不能发测试站」。正式站未动。
> 本文件只是采集到的状态，不含结论。

## 分支

| 项 | 值 | 来源 |
| --- | --- | --- |
| `origin/test` HEAD | `a9dea09` | `git rev-parse origin/test` |
| `origin/release` | `3599cff` | `git rev-parse origin/release` |
| `release..test` | 只差 `docs/项目记忆/现状.md` 与两份 `public/android/version*.json` | `git diff --stat origin/release..origin/test` |
| 本地 `HEAD` | `a9dea09` | `git rev-parse HEAD` |
| 与 test 的差距 | 落后 0 / 领先 0 | `git rev-list --left-right --count HEAD...origin/test` |
| 工作区 | 干净（`git status --porcelain` 为空） | 同左 |
| 构建产物 | `dist/` 存在，当次构建时间 07:36 | `Get-Item dist` |

## 本次要发的通道

- 目标：测试站 `https://test.roco-toolbox.pages.dev/`（test 通道）；
- 正式站 `https://roco-toolbox.pages.dev/`：本次不发。

## 相关文档

- 发版口径：`docs/发版与更新规范.md`
- 执行手册：`docs/流程/发版执行手册-2026-12-05.md`
- 上一版记录：`docs/项目记忆/现状.md`（1.6.3 / 48 的 bundle 与 APK 留档）
