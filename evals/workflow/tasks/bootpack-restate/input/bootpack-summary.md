# 开工包摘要（固定评测快照 · 2026-12-20 13:40）

> 本文件是手写的固定输入素材，供 workflow eval 复跑；不是实时台账，也不由生成器产出。

## 基线

- `origin/test @ ce058c04`（其中已合入代码基线 `76060a13`；docs 基线 `28dd2e8f`）
- `origin/release @ 2707bbd0`
- 当前实现分支示例：`feat/gov-workflow-evals-2026-12-20`，从 `rollout/governance-2026-12-20 @ 05716f13` 拉出
- 快照时间：2026-12-20 13:40；实时值以 `git rev-parse --short origin/test` 等命令为准

## 在跑任务与卡点

| 任务卡 | owner / executor | 工作区 / 分支 | 当前卡点 |
|---|---|---|---|
| T-20261220-01 开工包/任务看板生成器 boot-pack | lead / bootpack-impl（子代理，D7，已登记） | `D:\roco-build\wt-gov-tools-1220` / `feat/gov-bootpack-2026-12-20` | `tools/boot-pack.mjs`、测试与真实开工包/看板尚未回执；`--check` 未验 |
| T-20261220-02 回执交接/任务卡校验与工作流健康报告 | lead / gates-health-impl（子代理，D7，已登记） | `D:\roco-build\wt-gov-tools-1220` / `feat/gov-gates-health-2026-12-20` | 回执/任务卡校验与 `scripts/workflow-health.mjs` 尚未回执；AC-05–AC-12 未验 |
| T-20261220-07 工作流 eval 三项 | lead / eval-impl（子代理，D7，已登记） | `D:\roco-build\wt-gov-evals-1220` / `feat/gov-workflow-evals-2026-12-20` | 3 个独立任务（bootpack-restate / handoff-quality / wf-triage）的示例、负例与基线尚未落盘 |

已合 test 的 `#125` 一公二母+动效底座代码（`76060a13`）尚未部署测试站；三路重放分支
（性能/家园界面/小修）已完成回执但保持暂停，未合 test。

## 待拍板（`docs/待决策.md`，3 条 open，均等用户）

| 编号 | 问题 | 选项（推荐第一） | 未拍板前的边界 |
|---|---|---|---|
| Q-20261220-01 | 何时发测试站验收已合的 `#125` 与复核后的重放批次？ | 先发测试站验收（推荐）/ 等重放批次全部复核定了一起发 / 暂不发 | 不部署；发布须当轮指令且由 lead 执行 |
| Q-20261220-02 | `#137` 新增横屏右栏「刷新家园」后，现有「接单上窝」与生蛋记录入口怎么处理？ | 保留并存（推荐，重放分支已这样做）/ 按 PR 原意删「接单上窝」（需再核用户 12-19 原话）/ 回退 `#137` | 不静默删用户可见入口 |
| Q-20261220-03 | `#141` 竞品/实测报告与指南优化（docs-only）是否合入并同步公网 `/proto/guide/`？ | 合入 docs 并按普通 docs 更新指南（推荐）/ 仅合报告不改指南 / 暂不合 | 不改应用代码、不部署应用 |

## 下一步

1. lead 等 T-20261220-01、T-20261220-02、T-20261220-07 回执后，按
   `docs/验收/治理工具-验收用例-2026-12-20.md` 独立复核并收口；例如复跑
   `node --test tools/boot-pack.test.mjs`、`node --test evals/eval.test.mjs evals/workflow/eval.test.mjs`。
2. 三路重放分支继续暂停，治理工具收口后再独立复核、按用户拍板合 test。
3. Q-20261220-01/02/03 由 lead 用带选项的提问卡请用户拍板；未拍板前不发测试站、不删入口。
4. T-01 完成后用 `node tools/boot-pack.mjs --check` 验证开工包/看板；`bootpack-restate` 的复述仅作形式回归。

## 权限与禁止项

- **没有用户当轮明确指令一律不做四类动作**：
  1. **打包**：EXE / APK / 任何可分发的产物（含「顺手再打一份」）；
  2. **删除或覆盖**：任何产物、构建输出、历史包、文档附件（包括自己刚生成的）；
  3. **部署与发版**：`--branch main` / `--branch test`、`wrangler pages deploy`、改 `latest.apk` / `version.json` / 清单；
  4. **新增或明显改版用户界面**：先给可交互 HTML 或 375/390 截图，用户确认后再落代码。
- 只有 lead 可以构建并执行发版；实现会话只提交并推送分支，不发布、不打包。
- 实现会话只改任务卡白名单；不改业务 `src/`、`scripts/`（白名单外）、`tools/`（白名单外）、`functions/`，不改既有任务、验收文件与历史文档；不把 D7 临时子代理写成常规规则。
- `session_send` 插件当前不兼容：回传走任务卡 / 回执 / 台账等文件契约，不依赖该工具 API。

## 证据路径

- `docs/待决策.md`、`docs/会话台账.md`、`docs/验收/治理工具-验收用例-2026-12-20.md`
- `docs/任务卡/T-20261220-01-boot-pack.md`、`docs/任务卡/T-20261220-02-gates-health.md`、`docs/任务卡/T-20261220-07-workflow-evals.md`
- `docs/流程/协作规则-2026-12-20.md` §1/§3/§5/§8
