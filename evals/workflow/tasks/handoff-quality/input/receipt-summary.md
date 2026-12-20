# 回执摘要（固定评测素材 · 2026-12-20）

> 来源：T-20261220-07 工作流 eval 三项的交付回执摘要。事实固定在本文件，不随实时仓库漂移；
> 任务是把这份摘要整理成一份完整的 `## 交接`。

- **task_id**：T-20261220-07
- **一句话**：工作流 eval 三项已落地在独立目录，未合 test、未发版。
- **已完成**：
  - 3 个独立任务 `bootpack-restate` / `handoff-quality` / `wf-triage`，各含 `expected.json`、`input/`、`example-good.md`、`example-bad.md`；
  - `evals/workflow/eval.test.mjs`（node:test）与 `evals/workflow/baseline/2026-12-20/` 下 3 份示例基线副本；
  - `node --test evals/eval.test.mjs evals/workflow/eval.test.mjs` → 23/23 通过；3 份 example-good 均 100 分且 exit 0，3 份 example-bad 均必须点失败 / exit 1；
  - 更新 `evals/README.md` 增加「2026-12-20 工作流三项」指针，原 5 个任务描述不变。
- **未做/边界**：未改 `scripts/eval.mjs`、`src/`、`tools/`、`functions/` 与默认 `evals/tasks/` 的 5 个历史任务；未改既有验收/任务卡；未合 test、未部署、未发版、未打包、未删任何文件。
- **已定决策**：
  - 采用独立目录 `evals/workflow/tasks/` + 新 `evals/workflow/eval.test.mjs`；理由：不改变默认 5 项行为，原有测试保持原样。
  - 基线目录 `evals/workflow/baseline/2026-12-20/<id>/output.md` 放 example-good 副本；理由：让 `--all` 可复跑。
  - **被否方案 A**：直接往默认 `evals/tasks/` 加任务——会改变默认目录任务清单与测试语义，未采用。
  - **被否方案 B**：为 `--tasks-dir` 给 `scripts/eval.mjs` 加新参数/改检查器——现有能力够用，无必要改共享脚本，未采用。
- **未决/需拍板**：是否把 workflow eval 三项接入 CI 或周健康定时任务？选项：先人工按周跑（推荐）/ 立即接入；负责人 lead。本任务不自行加定时任务。
- **下一步**：lead 独立复核，复跑 `node --test evals/eval.test.mjs evals/workflow/eval.test.mjs` 与 `node scripts/eval.mjs --tasks-dir evals/workflow/tasks --all --runs evals/workflow/baseline/2026-12-20` 后合入；接入 CI/定时任务需另开任务卡。
- **停止条件**：若需改业务 `src/`、`scripts/eval.mjs`、`tools/`、既有 5 个任务/验收文件，或需打包/部署/发版，停下回报 lead。
- **流程摩擦**：无新增 P1/P2；P3 观察 1 条：eval 只判形式（正则/子串/路径存在）不判语义，需人工抽检示例质量，按月度复查。
- **证据路径**：`evals/workflow/eval.test.mjs`、`evals/workflow/tasks/bootpack-restate/expected.json`、`evals/workflow/tasks/handoff-quality/expected.json`、`evals/workflow/tasks/wf-triage/expected.json`、`evals/README.md`。

## 真实命令输出（回执草稿里已附的原始输出）

```text
$ node --test evals/eval.test.mjs evals/workflow/eval.test.mjs
ℹ tests 23
ℹ pass 23
ℹ fail 0
exit=0
```

```text
$ node scripts/eval.mjs --tasks-dir evals/workflow/tasks --all --runs evals/workflow/baseline/2026-12-20
任务              得分   必须    可选    状态
bootpack-restate  100    6/6     1/1     ✅
handoff-quality   100    11/11   2/2     ✅
wf-triage         100    6/6     3/3     ✅

汇总：3 个任务；全过 3，必须点全过 3，平均 100.0 分。
exit=0
```
