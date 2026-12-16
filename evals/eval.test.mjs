/**
 * `scripts/eval.mjs` 自测（2026-12-06，S13 自迭代 L1）。
 *
 * 跑法：`node --test evals/eval.test.mjs`
 *
 * 覆盖：五份示例产出全过、缺证据必失败、缺 must 点置 0、--json 可解析、
 * --all 汇总条数、四种 check 类型、退出码、真实基线目录可跑。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_TASKS_DIR,
  REPO_ROOT,
  evaluateTask,
  listTaskIds,
  loadTask,
  runCheck,
  validateTask,
} from '../scripts/eval.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVAL_SCRIPT = path.join(REPO_ROOT, 'scripts', 'eval.mjs');
const TASK_IDS = ['diagnose', 'plan-review', 'pr-intake', 'receipt-review', 'release-check'];

function cli(args) {
  return spawnSync(process.execPath, [EVAL_SCRIPT, ...args], { encoding: 'utf8', cwd: REPO_ROOT });
}

function tempDir(prefix) {
  return mkdtempSync(path.join(tmpdir(), `roco-eval-${prefix}-`));
}

/** 在临时目录里造一组任务（expected.json）+ 一组产出（<task>/output.md）。 */
function makeTasks(specs) {
  const dir = tempDir('tasks');
  for (const spec of specs) {
    const taskDir = path.join(dir, spec.id);
    mkdirSync(taskDir, { recursive: true });
    writeFileSync(path.join(taskDir, 'expected.json'), JSON.stringify(spec, null, 2), 'utf8');
  }
  return dir;
}

function writeRun(runsDir, id, text) {
  mkdirSync(path.join(runsDir, id), { recursive: true });
  writeFileSync(path.join(runsDir, id, 'output.md'), text, 'utf8');
}

const receiptGood = readFileSync(path.join(DEFAULT_TASKS_DIR, 'receipt-review', 'example-good.md'), 'utf8');

test('五种任务的示例产出都是满分（评测集自身可满足）', () => {
  for (const id of TASK_IDS) {
    const task = loadTask(id);
    const text = readFileSync(path.join(task.dir, 'example-good.md'), 'utf8');
    const result = evaluateTask(task, text);
    const failed = result.failed.map((item) => `${item.id}(${item.reason})`).join('、');
    assert.equal(result.score, 100, `${id} 未满分：${failed}`);
    assert.deepEqual(result.failed, [], `${id} 有未过点：${failed}`);
  }
});

test('CLI 合格产出：退出码 0 且逐条打印 ✅', () => {
  const run = cli([
    '--task',
    'receipt-review',
    '--output',
    path.join(DEFAULT_TASKS_DIR, 'receipt-review', 'example-good.md'),
  ]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /总分 100\/100/);
  assert.equal((run.stdout.match(/✅/g) ?? []).length, 7);
});

test('缺证据：去掉「文件:行」后必须点失败、总分 0、退出码 1', () => {
  const withoutEvidence = receiptGood.replace(/[\w./\\-]+\.(?:ts|tsx|md|mjs):\d+/g, '（证据略）');
  assert.notEqual(withoutEvidence, receiptGood, '夹具里应该有 文件:行');
  const runDir = tempDir('runs');
  const output = path.join(runDir, 'output.md');
  writeFileSync(output, withoutEvidence, 'utf8');

  const run = cli(['--task', 'receipt-review', '--output', output]);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /❌ \[必须\] p2/);
  assert.match(run.stdout, /总分 0\/100/);
});

test('缺 must 点：只有可选点过也必须是 0 分', () => {
  const task = {
    id: 'tmp-gate',
    points: [
      { id: 'must-1', must: true, desc: '必须点没写', check: { type: 'regex', pattern: '必须存在' } },
      { id: 'opt-1', must: false, desc: '可选点写了', check: { type: 'regex', pattern: 'P1' } },
    ],
  };
  const result = evaluateTask(task, '这里只有 P1');
  assert.equal(result.score, 0);
  assert.equal(result.mustPassed, 0);
  assert.deepEqual(result.passed, ['opt-1']);
});

test('可选点未过但 must 全过：分数按比例、退出码 0', () => {
  const tasksDir = makeTasks([
    {
      id: 'tmp-optional',
      points: [
        { id: 'p1', must: true, desc: '写了 P1', check: { type: 'regex', pattern: 'P1' } },
        { id: 'p2', must: false, desc: '永远不写', check: { type: 'regex', pattern: '不可能出现的词' } },
      ],
    },
  ]);
  const runsDir = tempDir('runs');
  writeRun(runsDir, 'tmp-optional', 'P1');
  const run = cli(['--all', '--runs', runsDir, '--tasks-dir', tasksDir, '--json']);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const json = JSON.parse(run.stdout);
  assert.equal(json.tasks[0].score, 50);
  assert.equal(json.tasks[0].gated, false);
});

test('--json 输出可解析，含 task / score / passed / failed', () => {
  const run = cli([
    '--task',
    'pr-intake',
    '--output',
    path.join(DEFAULT_TASKS_DIR, 'pr-intake', 'example-good.md'),
    '--json',
  ]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const json = JSON.parse(run.stdout);
  assert.equal(json.task, 'pr-intake');
  assert.equal(json.score, 100);
  assert.equal(json.passed.length, 6);
  assert.deepEqual(json.failed, []);
});

test('--all：汇总条数与任务数一致', () => {
  const tasksDir = makeTasks([
    {
      id: 'tmp-a',
      points: [{ id: 'p1', must: true, desc: '写 A', check: { type: 'regex', pattern: 'A' } }],
    },
    {
      id: 'tmp-b',
      points: [{ id: 'p1', must: true, desc: '写 B', check: { type: 'regex', pattern: 'B' } }],
    },
  ]);
  const runsDir = tempDir('runs');
  writeRun(runsDir, 'tmp-a', 'A');
  writeRun(runsDir, 'tmp-b', 'B');
  const run = cli(['--all', '--runs', runsDir, '--tasks-dir', tasksDir, '--json']);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const json = JSON.parse(run.stdout);
  assert.equal(json.tasks.length, 2);
  assert.deepEqual(json.tasks.map((row) => row.task), ['tmp-a', 'tmp-b']);
  assert.equal(json.fullyPassed, 2);
});

test('--all：缺产出记 0，整体退出码 1', () => {
  const tasksDir = makeTasks([
    {
      id: 'tmp-a',
      points: [{ id: 'p1', must: true, desc: '写 A', check: { type: 'regex', pattern: 'A' } }],
    },
    {
      id: 'tmp-b',
      points: [{ id: 'p1', must: true, desc: '写 B', check: { type: 'regex', pattern: 'B' } }],
    },
  ]);
  const runsDir = tempDir('runs');
  writeRun(runsDir, 'tmp-a', 'A');
  const run = cli(['--all', '--runs', runsDir, '--tasks-dir', tasksDir, '--json']);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  const json = JSON.parse(run.stdout);
  const missing = json.tasks.find((row) => row.task === 'tmp-b');
  assert.equal(missing.missing, true);
  assert.equal(missing.score, 0);
  assert.match(missing.failed[0].reason, /缺失/);
});

test('check 类型：regex / contains / file-exists / command', () => {
  assert.equal(runCheck({ type: 'regex', pattern: 'P1' }, '结论 P1').ok, true);
  assert.equal(runCheck({ type: 'regex', pattern: 'P0' }, '结论 P1').ok, false);

  assert.equal(runCheck({ type: 'contains', text: '每条结论 带证据' }, '每条结论\n带证据').ok, true);
  assert.equal(runCheck({ type: 'contains', text: '不存在的句子' }, '别的').ok, false);

  assert.equal(runCheck({ type: 'file-exists', path: 'docs/流程/功能地图.md' }, '').ok, true);
  assert.equal(runCheck({ type: 'file-exists', path: 'docs/没有这个文件.md' }, '').ok, false);

  const okCommand = runCheck(
    { type: 'command', command: [process.execPath, '-e', 'process.exit(0)'] },
    '',
  );
  assert.equal(okCommand.ok, true, okCommand.detail);
  const badCommand = runCheck(
    { type: 'command', command: [process.execPath, '-e', 'process.exit(3)'], expectExit: 0 },
    '',
  );
  assert.equal(badCommand.ok, false);
});

test('file-exists fromRegex：产出引用的路径要真实存在', () => {
  const check = {
    type: 'file-exists',
    fromRegex: '([\\w./-]+\\.(?:ts|tsx|md)):\\d+',
    pathGroup: 1,
  };
  assert.equal(runCheck(check, '证据：src/ui/MotherView.tsx:214-215').ok, true);
  const missing = runCheck(check, '证据：src/ui/NotThere.tsx:1').ok;
  assert.equal(missing, false);
  assert.equal(runCheck(check, '没有路径').ok, false);
});

test('用法错误：缺参数 / 未知任务 / 读不到产出都退出 2', () => {
  assert.equal(cli([]).status, 2);
  assert.equal(cli(['--task', 'receipt-review']).status, 2);
  assert.equal(cli(['--task', '../etc', '--output', 'x']).status, 2);
  const run = cli(['--task', 'receipt-review', '--output', path.join(tempDir('runs'), 'nope.md')]);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /读不到产出文件/);
});

test('真实基线：--all 覆盖 5 个任务、JSON 汇总可读', () => {
  const runsDir = path.join(HERE, 'baseline', '2026-12-06');
  const run = cli(['--all', '--runs', runsDir, '--json']);
  // 基线里有一条必须点未过（release-check），所以退出码应是 1，但汇总必须完整。
  assert.equal(run.status, 1, run.stdout + run.stderr);
  const json = JSON.parse(run.stdout);
  assert.equal(json.tasks.length, 5);
  assert.deepEqual(json.tasks.map((row) => row.task), TASK_IDS);
  assert.equal(typeof json.fullyPassed, 'number');
  assert.ok(typeof json.avgScore === 'number');
});

test('expected.json 合法：五个任务可加载、点 id 唯一、check 类型受支持', () => {
  const ids = listTaskIds();
  assert.deepEqual(ids, TASK_IDS);
  for (const id of ids) {
    const task = loadTask(id);
    assert.equal(validateTask(task, id), true);
    assert.ok(task.points.filter((point) => point.must).length >= 1, `${id} 至少要有一条必须点`);
  }
});
