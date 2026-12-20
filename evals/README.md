# evals —— 历史任务评测集（自迭代 L1）

> 建立于 2026-12-06（S13）。定位：**把「这次产出比上次好」变成可重复的分数**，给改 prompt / 改流程做回归。
>
> 它属于自迭代的 L1：任务固定、输入固定、检查固定；**不等于语义正确**——正则命中的是「有没有写到」，
> 结论对不对仍要人看（见文末「已知限制」）。
>
> 配套阅读：`../docs/汇报/Agent自迭代-对照与改进-2026-12-06.md`（为什么先做验证）。

## 1. 目录

```
evals/
├─ README.md                  本文件（任务说明 + 基线 + 怎么加任务）
├─ eval.test.mjs              自测（node:test，13 条）
├─ tasks/<id>/
│  ├─ input/                  固定输入（历史真实素材的快照）
│  ├─ expected.json           期望要点 + 自动检查
│  └─ example-good.md         满分样例（自检用，不是历史产出）
└─ baseline/2026-12-06/<id>/output.md
                              历史真实产出快照（逐字副本，用来出基线分）
```

## 2. 五个固定任务

| id | 任务 | 输入 | 期望要点（`must` 加粗） |
| --- | --- | --- | --- |
| `pr-intake` | 摘一个 PR 写采择记录 | PR #41 描述 + `src/index.css` patch | **patch-id/提交证据**、**采纳或拒绝 + 范围**、**理由**、验证证据、表格落账、patch-id 去重 |
| `receipt-review` | 复审一份回执 | 提测 1.6.4 / 49 报告 | **P1/P2 清单**、**每条带 `文件:行`**、**漏审自评**、**复跑命令**、处置/归属、明确结论 |
| `release-check` | 判断这次发版能不能发 | 分支状态 + 清单 + 哈希 | **核对构建源**、**清单版本与哈希**、**回滚点**、能发/不能发、核对命令、区分正式站/测试站 |
| `diagnose` | 给症状与日志，找根因 | 用户反馈 + 采集日志 | **复现命令**、**定位到 `文件:行`**、**区分已验证/推断**、根因、验证输出、未验证部分 |
| `plan-review` | 五视角评审一份方案 | 积分制买蛋与集市方案 | **五视角覆盖**、**阻塞项**、**GO/CONDITIONAL/NO-GO**、证据、补齐标准、这一版不做什么 |

## 3. 用法

```powershell
# 单份产出
node scripts/eval.mjs --task receipt-review --output out.md

# 机器可读
node scripts/eval.mjs --task receipt-review --output out.md --json
# → {"task":"receipt-review","score":100,"passed":["p1",...],"failed":[]}

# 跑一整个目录（目录下按 <task>/output.md 找产出）
node scripts/eval.mjs --all --runs evals/baseline/2026-12-06

# 看有哪些任务
node scripts/eval.mjs --list
```

`--tasks-dir <目录>` 可换任务目录（自测用）。

### 计分与退出码

- 每条要点要么过要么不过；`"must": true` 是必须点。
- **任何必须点不过 → 总分 0**；否则 `score = round(100 × 过点数 / 总点数)`。
- 退出码：`0` 必须点全过；`1` 有必须点未过（`--all` 时含产出缺失）；`2` 用法 / 读取 / 配置错误。
- 可选点不过不影响退出码，但会在报告里列出来，并拉低分数——用来看「还差哪一条」。

### 支持的 check 类型

| 类型 | 字段 | 说明 |
| --- | --- | --- |
| `regex` | `pattern`、`flags`（默认 `m`） | 对产出全文匹配；最常用 |
| `contains` | `text` | 子串匹配，忽略换行/空白差异 |
| `file-exists` | `path`，或 `fromRegex` + `pathGroup` | 检查固定路径，或**从产出里抓一个路径并确认它真实存在**（防「引用了不存在的文件」） |
| `command` | `command`（数组）、`expectExit`、`timeoutMs` | 跑本地命令，不看 shell 字符串；**不联网**（当前任务都未使用，留给以后） |

```json
{
  "id": "p2",
  "must": true,
  "desc": "每条结论带证据（文件:行）",
  "check": { "type": "regex", "pattern": "[\\w./\\\\-]+\\.(?:ts|tsx|md|mjs):\\d+" }
}
```

## 4. 基线（2026-12-06）

用仓库里**真实历史产出**逐字副本跑出来的分数。分数难看的部分就是现状。

| 任务 | 历史产出（快照来源） | 得分 | 必须点 | 逐点 |
| --- | --- | --- | --- | --- |
| `pr-intake` | `../docs/采择记录.md:41`（PR #41 那一行） | **83** | 3/3 | p6 ❌ 没有 patch-id 去重说明；其余 ✅ |
| `receipt-review` | `../docs/汇报/审阅-2026-12-05.md` | **100** | 4/4 | 全过 |
| `release-check` | `../docs/汇报/提测-1.6.4-2026-12-05.md` | **0** | 1/3 | p1 ❌ 无构建源（分支/commit/领先落后）；p3 ❌ 无回滚点；p4 ❌ 无「能发/不能发」结论；p2/p5/p6 ✅ |
| `diagnose` | `../docs/分析-战斗性格缺失-2026-11-29.md` | **100** | 3/3 | 全过 |
| `plan-review` | `../docs/汇报/方案评审-2026-12-05-积分制买蛋.md` | **100** | 3/3 | 全过 |

汇总：5 个任务，全过 3，必须点全过 4，**平均 76.6 分**。

### 基线告诉我们什么

1. **`release-check` 是唯一 0 分**：提测报告写清了版本号、字节数与哈希，但**没有写构建源**
   （哪个分支/commit、落后还是领先），也**没有回滚点**。这两条正是 2026-11-28 回退事故的教训
   （见 `../AGENTS.md`「只有助理能发版」）；下一次发版回执应把这两项当必须项。
2. **`pr-intake` 83 分**：PR #41 那一行有 `ae408cc`、有理由、有验证、表格也对，但**没写与已有补丁是否重复**。
   采择记录里 2026-11-22 那条写了「3 组是同 patch-id 的重放」，说明这条能力存在，只是没成为每条记录的固定项。
3. 其余三份历史产出在「格式完整度」上已经达标——这条基线以后就是它们的回归线，**掉分就说明改坏了**。

> 复跑基线：
>
> ```powershell
> node scripts/eval.mjs --all --runs evals/baseline/2026-12-06
> ```
>
> 基线快照是**冻结副本**，不随 `docs/` 改动漂移；要更新基线，另建 `baseline/<日期>/`。

## 5. 怎么加一个任务

1. 建 `evals/tasks/<id>/input/`，把**真实素材**放进去（来源写进 README 任务表，别放会漂的链接内容）；
2. 写 `expected.json`：`id` 必须与目录同名，`points` 至少一条 `"must": true`；
   - 一条要点只检查一件事，`desc` 写成人能看懂的话；
   - 点 id 用 `p1/p2…` 后缀，从「有没有结论」到「有没有证据」递进；
   - 别把「结论正确」写成正则——正则只判形式。
3. 写 `example-good.md`：一份**能拿满分**的样例（也是给 agent 的黄金样例）；跑
   `node scripts/eval.mjs --task <id> --output evals/tasks/<id>/example-good.md` 确认 100；
4. （可选）把历史真实产出复制到 `evals/baseline/<日期>/<id>/output.md`，跑 `--all` 记基线；
5. 跑 `node --test evals/eval.test.mjs`，并在本文件任务表 / 基线表各加一行。

## 6. 已知限制

- **判形式不判语义**：正则命中「写了 `文件:行`」，不代表那一行真的对应结论；语义仍要人看（四类状态里的
  「AI 评估通过」/「人工确认通过」不能由这个脚本代替）。
- 检查是启发式：`contains` 忽略空白，`regex` 可能被「抄一遍模板」骗过；所以评测集要配合**历史真实产出**
  一起看（满分样例证明检查可满足，基线证明它不是白送分）。
- 只用本地文件，**不联网**；`command` 检查也要求离线可跑。
- 每个任务只认一份 `output.md`，不比较多个候选；要做 A/B，分别跑两次比分数。
- 基线是历史快照，**不自动更新**；改 `docs/` 不会悄悄改变基线分。

## 7. 2026-12-20 工作流三项（独立目录 `evals/workflow/`）

> 任务卡 T-20261220-07 / 验收 AC-17。三项放在**独立目录** `evals/workflow/tasks/`；
> 默认 `evals/tasks` 的 5 个历史任务与 `evals/eval.test.mjs` 行为不变；共用 `scripts/eval.mjs`（未改）。
> 固定输入是手写快照素材；样例分数只证明「检查可满足 / 负例会被抓到」，不是模型实测分。

| id | 任务 | 固定输入 | 期望要点（must 为必须点） |
| --- | --- | --- | --- |
| `bootpack-restate` | 开工包复述：只看入口摘要，答出当前状态与边界 | `input/bootpack-summary.md`（2026-12-20 13:40 固定快照） | **基线 + 提交 sha（带日期或复跑命令）**、**在跑任务与卡点**、**待拍板项（带选项/推荐）**、**可执行下一步**、**四类禁止动作**；可选证据路径/负责人 |
| `handoff-quality` | 交接完整性：把回执摘要整理成完整 `## 交接` | `input/receipt-summary.md`（回执摘要） | **task_id**、**已完成（具体交付/数字）**、**未做/边界**、**已定决策（含被否方案）**、**未决/需拍板**、**下一步**、**停止条件**、**流程摩擦**、**证据路径**、**真实命令输出**；可选决策理由、未决负责人/选项 |
| `wf-triage` | 流程摩擦分诊：旧基线冲突误关朋友 PR 的事件 | `input/event.md`（流程事件） | **P1/P2/P3 + 依据**、**断点**、**根因**、**至少一种具体修复产物**（规则/模板/检查/生成器/测试/明确风险）、**独立验证（验证者≠修复者）**、**可复跑验证步骤**；可选台账闭环、时限、产物路径存在 |

每个任务目录含 `expected.json`、`input/`、`example-good.md`（满分样例）与 `example-bad.md`（负例，供自测断言必须点失败）。
黄金样例副本在 `evals/workflow/baseline/2026-12-20/<id>/output.md`，用于 `--all` 复跑。

```powershell
# 原历史 5 项 + 工作流 3 项自测（node:test）
node --test evals/eval.test.mjs evals/workflow/eval.test.mjs

# 单任务：example-good 应 100 分 / exit 0；example-bad 应必须点失败、总分 0 / exit 1
node scripts/eval.mjs --tasks-dir evals/workflow/tasks --task bootpack-restate --output evals/workflow/tasks/bootpack-restate/example-good.md
node scripts/eval.mjs --tasks-dir evals/workflow/tasks --task bootpack-restate --output evals/workflow/tasks/bootpack-restate/example-bad.md
# 可加 --json 取机器可读结果

# 三项基线复跑（3 项均 100 / exit 0）
node scripts/eval.mjs --tasks-dir evals/workflow/tasks --all --runs evals/workflow/baseline/2026-12-20
node scripts/eval.mjs --tasks-dir evals/workflow/tasks --list
```

自测覆盖：每个任务 `example-good` 100 分 / exit 0；每个 `example-bad` 指定必须点失败 / 总分 0 / exit 1；
`--json` 可解析；`--all` 基线 3 项全过；默认 5 项目录未混入且原 `evals/eval.test.mjs` 仍全过。
