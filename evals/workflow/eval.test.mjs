/**
 * 工作流 eval 三项自测（2026-12-20，T-20261220-07）。
 *
 * 跑法：`node --test evals/eval.test.mjs evals/workflow/eval.test.mjs`
 *
 * 覆盖：3 个独立任务（bootpack-restate / handoff-quality / wf-triage）配置合法、
 * example-good 满分 100 且 exit 0、example-bad 必须点失败且 exit 1、`--json` 可解析、
 * baseline 目录 `--all` 复跑 3 项全过、默认历史 5 项与 `evals/eval.test.mjs` 不受影响。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_TASKS_DIR,
  REPO_ROOT,
  evaluateTask,
  listTaskIds,
  loadTask,
} from '../../scripts/eval.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TASKS_DIR = path.join(HERE, 'tasks');
const BASELINE_DIR = path.join(HERE, 'baseline', '2026-12-20');
const EVAL_SCRIPT = path.join(REPO_ROOT, 'scripts', 'eval.mjs');

const WORKFLOW_IDS = ['bootpack-restate', 'handoff-quality', 'wf-triage'];
const HISTORY_IDS = ['diagnose', 'plan-review', 'pr-intake', 'receipt-review', 'release-check'];

/** 每份 example-bad 预期失败的必须点（防止负例只是碰巧失败，或只挂可选点）。 */
const EXPECTED_BAD_MUST = {
  'bootpack-restate': ['p1', 'p4', 'p5', 'p6'],
  'handoff-quality': ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11'],
  'wf-triage': ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
};

function cli(args, options = {}) {
  return spawnSync(process.execPath, [EVAL_SCRIPT, ...args], {
    encoding: 'utf8',
    cwd: REPO_ROOT,
    ...options,
  });
}

function taskFile(id, name) {
  return path.join(TASKS_DIR, id, name);
}

function formatFailed(result) {
  return result.failed.map((item) => `${item.id}(${item.reason})`).join('、');
}

test('工作流三项：独立目录配置合法、输入与正负例齐全', () => {
  assert.deepEqual(listTaskIds(TASKS_DIR), WORKFLOW_IDS);
  for (const id of WORKFLOW_IDS) {
    const task = loadTask(id, TASKS_DIR);
    assert.equal(task.id, id);
    assert.ok(task.points.filter((point) => point.must).length >= 1, `${id} 至少要有一条必须点`);
    assert.ok(Array.isArray(task.input) && task.input.length >= 1, `${id} 要声明 input`);
    for (const rel of task.input) {
      assert.ok(existsSync(path.join(task.dir, rel)), `${id} 缺固定输入 ${rel}`);
    }
    assert.ok(existsSync(taskFile(id, 'example-good.md')), `${id} 缺 example-good.md`);
    assert.ok(existsSync(taskFile(id, 'example-bad.md')), `${id} 缺 example-bad.md`);
  }
});

for (const id of WORKFLOW_IDS) {
  test(`${id} example-good：满分 100、exit 0、--json 有效`, () => {
    const task = loadTask(id, TASKS_DIR);
    const output = taskFile(id, 'example-good.md');
    const result = evaluateTask(task, readFileSync(output, 'utf8'));
    assert.equal(result.score, 100, `${id} 未满分：${formatFailed(result)}`);
    assert.deepEqual(result.failed, [], `${id} 有未过点：${formatFailed(result)}`);
    assert.equal(result.mustPassed, result.mustTotal);
    assert.equal(result.passed.length, task.points.length);

    const run = cli(['--task', id, '--output', output, '--tasks-dir', TASKS_DIR, '--json']);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const json = JSON.parse(run.stdout);
    assert.equal(json.task, id);
    assert.equal(json.score, 100);
    assert.deepEqual(json.failed, []);
    assert.deepEqual(json.passed, task.points.map((point) => point.id));

    const human = cli(['--task', id, '--output', output, '--tasks-dir', TASKS_DIR]);
    assert.equal(human.status, 0, human.stdout + human.stderr);
    assert.match(human.stdout, /总分 100\/100/);
    assert.ok(!human.stdout.includes('❌'), `${id} 人读报告不应有 ❌`);
  });

  test(`${id} example-bad：必须点失败、总分 0、exit 1`, () => {
    const task = loadTask(id, TASKS_DIR);
    const output = taskFile(id, 'example-bad.md');
    const result = evaluateTask(task, readFileSync(output, 'utf8'));
    const failedMust = result.failed.filter((item) => item.must).map((item) => item.id);
    assert.deepEqual(failedMust, EXPECTED_BAD_MUST[id], `${id} 负例应挂的必须点不符`);
    assert.equal(result.gated, true);
    assert.equal(result.score, 0);

    const run = cli(['--task', id, '--output', output, '--tasks-dir', TASKS_DIR, '--json']);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    const json = JSON.parse(run.stdout);
    assert.equal(json.task, id);
    assert.equal(json.score, 0);
    assert.ok(json.failed.some((item) => item.must), `${id} 负例 JSON 里应有 must 点失败`);

    const human = cli(['--task', id, '--output', output, '--tasks-dir', TASKS_DIR]);
    assert.equal(human.status, 1, human.stdout + human.stderr);
    assert.match(human.stdout, /总分 0\/100/);
    assert.match(human.stdout, /❌ \[必须\]/);
  });
}

test('工作流基线 --all：3 项全部 100、exit 0、JSON 汇总可读', () => {
  const run = cli(['--all', '--runs', BASELINE_DIR, '--tasks-dir', TASKS_DIR, '--json']);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const json = JSON.parse(run.stdout);
  assert.equal(json.tasks.length, 3);
  assert.deepEqual(json.tasks.map((row) => row.task), WORKFLOW_IDS);
  for (const row of json.tasks) {
    assert.notEqual(row.missing, true, `${row.task} 缺基线产出`);
    assert.equal(row.gated, false);
    assert.equal(row.score, 100);
    assert.equal(row.mustPassed, row.mustTotal);
  }
  assert.equal(json.fullyPassed, 3);
  assert.equal(json.mustPassed, 3);
  assert.equal(json.avgScore, 100);

  const human = cli(['--all', '--runs', BASELINE_DIR, '--tasks-dir', TASKS_DIR]);
  assert.equal(human.status, 0, human.stdout + human.stderr);
  assert.match(human.stdout, /汇总：3 个任务；全过 3，必须点全过 3，平均 100\.0 分。/);
});

test('--list --tasks-dir：只列工作流三项任务', () => {
  const run = cli(['--list', '--tasks-dir', TASKS_DIR]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  for (const id of WORKFLOW_IDS) assert.match(run.stdout, new RegExp(`^${id}\\s`, 'm'));
  for (const id of HISTORY_IDS) assert.ok(!run.stdout.includes(id), `不应混入历史任务 ${id}`);
});

test('默认历史 5 项未变，原 evals/eval.test.mjs 仍全过', () => {
  assert.deepEqual(listTaskIds(DEFAULT_TASKS_DIR), HISTORY_IDS);
  for (const id of HISTORY_IDS) {
    const task = loadTask(id);
    const text = readFileSync(path.join(task.dir, 'example-good.md'), 'utf8');
    const result = evaluateTask(task, text);
    assert.equal(result.score, 100, `默认任务 ${id} 未满分：${formatFailed(result)}`);
  }

  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', path.join(REPO_ROOT, 'evals', 'eval.test.mjs')], {
    encoding: 'utf8',
    cwd: REPO_ROOT,
    env,
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /fail 0/);
});
