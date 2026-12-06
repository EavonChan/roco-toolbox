#!/usr/bin/env node
/**
 * evals 打分脚本（2026-12-06，S13 自迭代 L1）。
 *
 * 背景：改 prompt / 改流程之后，我们只能凭感觉说「好像好一点」。这个脚本把
 * `evals/tasks/<id>/expected.json` 里的期望要点变成机械检查，对一份产出逐条
 * ✅/❌ 并给分，用来做「改前 / 改后」的回归（见 `docs/汇报/Agent自迭代-对照与改进-2026-12-06.md` §4④）。
 *
 * 用法：
 *   node scripts/eval.mjs --task receipt-review --output out.md
 *   node scripts/eval.mjs --task receipt-review --output out.md --json
 *   node scripts/eval.mjs --all --runs evals/baseline/2026-12-06
 *   node scripts/eval.mjs --all --runs evals/baseline/2026-12-06 --json
 *   node scripts/eval.mjs --list
 *
 * 计分：
 *   - 每条要点要么过要么不过；`must: true` 是必须点。
 *   - 任何必须点不过 → 总分 0（缺 must 点 = 这份产出不能算过）。
 *   - 否则 score = round(100 × 过点数 / 总点数)。
 *
 * 退出码：0 必须点全过；1 有必须点未过（`--all` 时含产出缺失）；2 用法 / 读取 / 配置错误。
 *
 * 边界：
 *   - 只读本地文件，不联网；
 *   - 检查是启发式的（正则 / 子串 / 文件存在 / 本地命令），判的是「有没有写到」，
 *     不判「结论对不对」——语义正确性仍要人看；
 *   - `command` 检查不做 shell 解析、不联网，只用于可离线复跑的小命令。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 仓库根（scripts/eval.mjs 的上一级）。 */
export const REPO_ROOT = resolve(HERE, '..');

/** 默认任务目录。 */
export const DEFAULT_TASKS_DIR = join(REPO_ROOT, 'evals', 'tasks');

/** 支持的检查类型。 */
export const CHECK_TYPES = ['regex', 'contains', 'file-exists', 'command'];

const TASK_ID_RE = /^[a-z0-9][a-z0-9-]*$/;

class EvalConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EvalConfigError';
  }
}

export { EvalConfigError };

function readUtf8(file) {
  return readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

/**
 * 列出任务 id（目录里含 expected.json 的）。
 * @param {string} [tasksDir]
 * @returns {string[]}
 */
export function listTaskIds(tasksDir = DEFAULT_TASKS_DIR) {
  if (!existsSync(tasksDir)) return [];
  return readdirSync(tasksDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(tasksDir, entry.name, 'expected.json')))
    .map((entry) => entry.name)
    .sort();
}

/**
 * 读取并校验一个任务配置。
 * @param {string} id
 * @param {string} [tasksDir]
 */
export function loadTask(id, tasksDir = DEFAULT_TASKS_DIR) {
  if (!TASK_ID_RE.test(id)) {
    throw new EvalConfigError(`任务 id 不合法：${id}（只允许小写字母、数字、连字符）`);
  }
  const dir = join(tasksDir, id);
  const file = join(dir, 'expected.json');
  if (!existsSync(file)) {
    const known = listTaskIds(tasksDir);
    throw new EvalConfigError(`没有任务 ${id}（${file} 不存在）；可选：${known.join('、') || '(空)'}`);
  }
  let task;
  try {
    task = JSON.parse(readUtf8(file));
  } catch (error) {
    throw new EvalConfigError(`任务 ${id} 的 expected.json 不是合法 JSON：${error.message}`);
  }
  validateTask(task, id, file);
  return { ...task, id, dir };
}

/** 校验任务配置结构。 */
export function validateTask(task, expectedId, file = 'expected.json') {
  if (!task || typeof task !== 'object') throw new EvalConfigError(`${file}：顶层必须是对象`);
  if (expectedId && task.id !== expectedId) {
    throw new EvalConfigError(`${file}：id 应为 "${expectedId}"，实际 "${task.id}"`);
  }
  if (!Array.isArray(task.points) || task.points.length === 0) {
    throw new EvalConfigError(`${file}：points 必须是非空数组`);
  }
  const seen = new Set();
  for (const point of task.points) {
    if (!point || typeof point !== 'object') throw new EvalConfigError(`${file}：point 必须是对象`);
    if (!point.id || typeof point.id !== 'string') throw new EvalConfigError(`${file}：point 缺 id`);
    if (seen.has(point.id)) throw new EvalConfigError(`${file}：point id 重复：${point.id}`);
    seen.add(point.id);
    if (!point.desc || typeof point.desc !== 'string') {
      throw new EvalConfigError(`${file}：point ${point.id} 缺 desc`);
    }
    const check = point.check;
    if (!check || typeof check !== 'object') {
      throw new EvalConfigError(`${file}：point ${point.id} 缺 check`);
    }
    if (!CHECK_TYPES.includes(check.type)) {
      throw new EvalConfigError(
        `${file}：point ${point.id} 的 check.type 是 "${check.type}"，只支持 ${CHECK_TYPES.join(' / ')}`,
      );
    }
    if (check.type === 'regex' && typeof check.pattern !== 'string') {
      throw new EvalConfigError(`${file}：point ${point.id} 的 regex 缺 pattern`);
    }
    if (check.type === 'contains' && typeof check.text !== 'string') {
      throw new EvalConfigError(`${file}：point ${point.id} 的 contains 缺 text`);
    }
    if (check.type === 'file-exists' && !check.path && !check.fromRegex) {
      throw new EvalConfigError(`${file}：point ${point.id} 的 file-exists 需要 path 或 fromRegex`);
    }
    if (check.type === 'command' && !Array.isArray(check.command)) {
      throw new EvalConfigError(`${file}：point ${point.id} 的 command 需要数组，例如 ["node","-e","process.exit(0)"]`);
    }
  }
  return true;
}

/** 去掉换行差异后的文本，用于 contains。 */
function normalizeSpace(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/\s+/g, ' ');
}

/**
 * 执行一条检查。
 * @param {{type: string, [key: string]: any}} check
 * @param {string} text 产出全文
 * @param {{taskDir?: string, repoRoot?: string, cwd?: string}} [ctx]
 * @returns {{ok: boolean, detail: string}}
 */
export function runCheck(check, text, ctx = {}) {
  const repoRoot = ctx.repoRoot ?? REPO_ROOT;
  const cwd = ctx.cwd ?? repoRoot;
  switch (check.type) {
    case 'regex': {
      let re;
      try {
        re = new RegExp(check.pattern, check.flags ?? 'm');
      } catch (error) {
        return { ok: false, detail: `正则本身不合法：${error.message}` };
      }
      const match = re.exec(text);
      if (!match) return { ok: false, detail: `未匹配 /${check.pattern}/${check.flags ?? 'm'}` };
      const hit = match[0].replace(/\s+/g, ' ').trim();
      return { ok: true, detail: `命中「${hit.length > 60 ? `${hit.slice(0, 60)}…` : hit}」` };
    }

    case 'contains': {
      const compactHay = normalizeSpace(text).replace(/\s/g, '');
      const compactNeedle = normalizeSpace(check.text).replace(/\s/g, '');
      if (compactHay.includes(compactNeedle)) return { ok: true, detail: `包含「${check.text}」` };
      return { ok: false, detail: `没找到「${check.text}」` };
    }

    case 'file-exists': {
      const root = check.root === 'task' ? (ctx.taskDir ?? cwd) : repoRoot;
      const cleanedOf = (value) => String(value).replace(/\\/g, '/').replace(/^\.\//, '').trim();
      const isRepoPath = (value) =>
        /^(?:src|docs|tools|scripts|functions|evals|data|public|desktop|android-shell)\//.test(value) ||
        isAbsolute(value);
      const checkOne = (value) => {
        const cleaned = cleanedOf(value);
        const abs = isAbsolute(cleaned) ? cleaned : resolve(root, cleaned);
        return { cleaned, abs, ok: existsSync(abs) };
      };

      if (check.path && !check.fromRegex) {
        const one = checkOne(check.path);
        return one.ok
          ? { ok: true, detail: `${relative(repoRoot, one.abs) || one.abs} 存在` }
          : { ok: false, detail: `${relative(repoRoot, one.abs) || one.abs} 不存在` };
      }

      let re;
      try {
        const baseFlags = check.flags ?? 'm';
        re = new RegExp(check.fromRegex, baseFlags.includes('g') ? baseFlags : `${baseFlags}g`);
      } catch (error) {
        return { ok: false, detail: `fromRegex 不合法：${error.message}` };
      }
      const hits = [...text.matchAll(re)]
        .map((match) => match[Number(check.pathGroup ?? 1)] ?? match[0])
        .filter(Boolean)
        .map(cleanedOf)
        .filter(isRepoPath);
      if (hits.length === 0) {
        return { ok: false, detail: `产出里没找到可检查的仓库路径（/${check.fromRegex}/）` };
      }
      const checked = hits.map(checkOne);
      const found = checked.filter((item) => item.ok);
      const shouldPass = check.requireAll ? found.length === checked.length : found.length > 0;
      if (shouldPass) {
        const sample = relative(repoRoot, found[0].abs) || found[0].abs;
        return { ok: true, detail: `${found.length}/${checked.length} 个引用路径存在（如 ${sample}）` };
      }
      const missing = checked.find((item) => !item.ok);
      return {
        ok: false,
        detail: check.requireAll
          ? `有 ${checked.length - found.length} 个引用路径不存在（如 ${relative(repoRoot, missing.abs) || missing.abs}）`
          : `引用的 ${checked.length} 个路径都不存在（如 ${relative(repoRoot, missing.abs) || missing.abs}）`,
      };
    }

    case 'command': {
      const argv = check.command.map(String);
      const exe = argv[0] === 'node' ? process.execPath : argv[0];
      const runCwd = check.cwd
        ? (isAbsolute(check.cwd) ? check.cwd : resolve(cwd, check.cwd))
        : cwd;
      const run = spawnSync(exe, argv.slice(1), {
        cwd: runCwd,
        encoding: 'utf8',
        timeout: check.timeoutMs ?? 20000,
        windowsHide: true,
      });
      const expected = check.expectExit ?? 0;
      const status = run.status;
      const tail = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim().split('\n').slice(-2).join(' | ');
      if (status === expected) {
        return { ok: true, detail: `exit ${status}${tail ? `：${tail.slice(0, 80)}` : ''}` };
      }
      if (run.error) return { ok: false, detail: `命令跑不起来：${run.error.message}` };
      return { ok: false, detail: `expected exit ${expected}，实际 ${status ?? '(被超时终止)'}` };
    }

    default:
      return { ok: false, detail: `未知 check 类型：${check.type}` };
  }
}

/**
 * 对一份产出打分。
 * @param {ReturnType<typeof loadTask>} task
 * @param {string} text
 * @param {{repoRoot?: string}} [ctx]
 */
export function evaluateTask(task, text, ctx = {}) {
  const repoRoot = ctx.repoRoot ?? REPO_ROOT;
  /** @type {Array<{id: string, desc: string, must: boolean, ok: boolean, reason: string}>} */
  const results = [];
  for (const point of task.points) {
    let outcome;
    try {
      outcome = runCheck(point.check, text, { repoRoot, taskDir: task.dir });
    } catch (error) {
      outcome = { ok: false, detail: `检查抛错：${error.message}` };
    }
    results.push({
      id: point.id,
      desc: point.desc,
      must: point.must === true,
      ok: outcome.ok,
      reason: outcome.detail,
    });
  }

  const passed = results.filter((item) => item.ok).map((item) => item.id);
  const failed = results
    .filter((item) => !item.ok)
    .map((item) => ({ id: item.id, desc: item.desc, must: item.must, reason: item.reason }));
  const mustTotal = results.filter((item) => item.must).length;
  const mustPassed = results.filter((item) => item.must && item.ok).length;
  const gated = mustPassed < mustTotal;
  const score = gated ? 0 : Math.round((100 * passed.length) / results.length);

  return {
    task: task.id,
    score,
    passed,
    failed,
    results,
    total: results.length,
    passedCount: passed.length,
    mustTotal,
    mustPassed,
    gated,
  };
}

/** 单份产出的人读报告。 */
export function formatTaskReport(result, outputPath = '') {
  const lines = [`评测 ${result.task}${outputPath ? `  ← ${outputPath}` : ''}`];
  for (const item of result.results) {
    const mark = item.ok ? '✅' : '❌';
    const tag = item.must ? '[必须] ' : '';
    const why = item.ok ? '' : `  ← ${item.reason}`;
    lines.push(`  ${mark} ${tag}${item.id} ${item.desc}${why}`);
  }
  const optionalTotal = result.total - result.mustTotal;
  const optionalPassed = result.passedCount - result.mustPassed;
  const head = result.gated
    ? `总分 0/100（必须点 ${result.mustPassed}/${result.mustTotal} 过 → 置 0）`
    : `总分 ${result.score}/100（必须点 ${result.mustPassed}/${result.mustTotal}；可选点 ${optionalPassed}/${optionalTotal}）`;
  lines.push(head);
  return lines.join('\n');
}

function padDisplay(value, width) {
  const text = String(value);
  // 中日韩字符按 2 列估算，让表头大致对齐（不追求像素级）
  let widthUsed = 0;
  for (const char of text) widthUsed += /[\u4e00-\u9fff]/.test(char) ? 2 : 1;
  return `${text}${' '.repeat(Math.max(0, width - widthUsed))}`;
}

/** `--all` 的人读汇总表。 */
export function formatSummary(summary) {
  const lines = [
    `${padDisplay('任务', 18)}${padDisplay('得分', 7)}${padDisplay('必须', 8)}${padDisplay('可选', 8)}状态`,
  ];
  for (const row of summary.tasks) {
    let status = '✅';
    if (row.missing) status = '⚠️ 缺产出';
    else if (row.gated) status = '❌ 必须点未过';
    else if (row.score === 100) status = '✅';
    else status = '🟡 可选点未过';
    const optionalTotal = row.total - row.mustTotal;
    const optionalPassed = row.passedCount - row.mustPassed;
    lines.push(
      `${padDisplay(row.task, 18)}${padDisplay(`${row.score}`, 7)}${padDisplay(`${row.mustPassed}/${row.mustTotal}`, 8)}${padDisplay(`${optionalPassed}/${optionalTotal}`, 8)}${status}`,
    );
  }
  lines.push('');
  lines.push(
    `汇总：${summary.tasks.length} 个任务；全过 ${summary.fullyPassed}，必须点全过 ${summary.mustPassed}，平均 ${summary.avgScore.toFixed(1)} 分。`,
  );
  return lines.join('\n');
}

function usage() {
  return [
    '用法：',
    '  node scripts/eval.mjs --task <id> --output <产出文件> [--json]',
    '  node scripts/eval.mjs --all --runs <目录> [--json]     # 目录下按 <task>/output.md 找产出',
    '  node scripts/eval.mjs --list',
    '选项：--tasks-dir <目录>（默认 evals/tasks）',
    '退出码：0 必须点全过；1 有必须点未过；2 用法 / 读取 / 配置错误。',
  ].join('\n');
}

function parseArgs(argv) {
  const options = {
    task: '',
    output: '',
    all: false,
    runs: '',
    json: false,
    list: false,
    tasksDir: DEFAULT_TASKS_DIR,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      index += 1;
      const value = argv[index];
      if (value === undefined || value.startsWith('--')) throw new EvalConfigError(`选项 ${arg} 缺参数值`);
      return value;
    };
    switch (arg) {
      case '--task':
        options.task = next();
        break;
      case '--output':
        options.output = next();
        break;
      case '--all':
        options.all = true;
        break;
      case '--runs':
        options.runs = next();
        break;
      case '--json':
        options.json = true;
        break;
      case '--list':
        options.list = true;
        break;
      case '--tasks-dir':
        options.tasksDir = resolve(next());
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new EvalConfigError(`未知参数：${arg}`);
    }
  }
  return options;
}

function scoreMissingTask(task) {
  const results = task.points.map((point) => ({
    id: point.id,
    desc: point.desc,
    must: point.must === true,
    ok: false,
    reason: '产出文件缺失',
  }));
  return {
    task: task.id,
    score: 0,
    passed: [],
    failed: results.map((item) => ({ id: item.id, desc: item.desc, must: item.must, reason: item.reason })),
    results,
    total: results.length,
    passedCount: 0,
    mustTotal: results.filter((item) => item.must).length,
    mustPassed: 0,
    gated: true,
    missing: true,
  };
}

/**
 * CLI 入口。
 * @param {string[]} [argv]
 * @returns {number} 退出码
 */
export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n${usage()}\n`);
    return 2;
  }

  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  if (options.list) {
    let ids;
    try {
      ids = listTaskIds(options.tasksDir);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      return 2;
    }
    if (ids.length === 0) {
      process.stdout.write(`（${options.tasksDir} 下没有任务）\n`);
      return 0;
    }
    for (const id of ids) {
      let task;
      try {
        task = loadTask(id, options.tasksDir);
      } catch (error) {
        process.stderr.write(`${error.message}\n`);
        return 2;
      }
      const must = task.points.filter((point) => point.must).length;
      process.stdout.write(
        `${padDisplay(id, 18)}${task.points.length} 点（必须 ${must}）  ${task.title ?? ''}\n`,
      );
    }
    return 0;
  }

  if (options.all) {
    if (!options.runs) {
      process.stderr.write(`--all 需要 --runs <目录>\n${usage()}\n`);
      return 2;
    }
    const runsDir = resolve(options.runs);
    let ids;
    try {
      ids = listTaskIds(options.tasksDir);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      return 2;
    }
    if (ids.length === 0) {
      process.stderr.write(`没有找到任何任务：${options.tasksDir}\n`);
      return 2;
    }
    const rows = [];
    for (const id of ids) {
      let task;
      try {
        task = loadTask(id, options.tasksDir);
      } catch (error) {
        process.stderr.write(`${error.message}\n`);
        return 2;
      }
      const outputPath = join(runsDir, id, 'output.md');
      if (!existsSync(outputPath)) {
        rows.push(scoreMissingTask(task));
        continue;
      }
      const result = evaluateTask(task, readUtf8(outputPath));
      rows.push({ ...result, output: outputPath });
    }
    const summary = {
      runs: runsDir,
      tasks: rows,
      fullyPassed: rows.filter((row) => !row.missing && row.score === 100).length,
      mustPassed: rows.filter((row) => !row.missing && !row.gated).length,
      avgScore: rows.reduce((sum, row) => sum + row.score, 0) / rows.length,
    };
    if (options.json) {
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatSummary(summary)}\n`);
    }
    const bad = rows.some((row) => row.missing || row.gated);
    return bad ? 1 : 0;
  }

  if (!options.task) {
    process.stderr.write(`需要 --task <id> 或 --all\n${usage()}\n`);
    return 2;
  }
  if (!options.output) {
    process.stderr.write(`--task 需要 --output <产出文件>\n${usage()}\n`);
    return 2;
  }

  let task;
  try {
    task = loadTask(options.task, options.tasksDir);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  const outputPath = resolve(options.output);
  if (!existsSync(outputPath)) {
    process.stderr.write(`读不到产出文件：${outputPath}\n`);
    return 2;
  }
  const result = evaluateTask(task, readUtf8(outputPath));
  if (options.json) {
    process.stdout.write(
      `${JSON.stringify({ task: result.task, score: result.score, passed: result.passed, failed: result.failed }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(`${formatTaskReport(result, options.output)}\n`);
  }
  return result.gated ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
