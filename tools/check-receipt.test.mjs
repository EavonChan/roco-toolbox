/**
 * `tools/check-receipt.mjs` 自测（2026-12-06，S11 验证基建）。
 *
 * 跑法：`node --test tools/check-receipt.test.mjs`
 *
 * 夹具在 `tools/fixtures/check-receipt/`：2 份合格样例 + 2 份缺证据样例。
 * 除了跑夹具，还单独测判定函数与 CLI 退出码（0 合格 / 1 不合格）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkReceipt,
  extractHandoff,
  formatReport,
  hasConcreteAnchor,
  isAdjectiveOnly,
} from './check-receipt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = (name) => path.join(here, 'fixtures', 'check-receipt', name);
const fixture = (name) => readFileSync(fixturePath(name), 'utf8');

test('合格样例 1：证据块 / 改了什么 / 边界齐全 → 合格', () => {
  const result = checkReceipt(fixture('ok-01.md'));
  assert.equal(result.ok, true, formatReport(result));
  assert.deepEqual(result.issues, []);
});

test('合格样例 2：粗体小标题 + 多条命令块 → 合格', () => {
  const result = checkReceipt(fixture('ok-02.md'));
  assert.equal(result.ok, true, formatReport(result));
});

test('不合格样例 1：缺证据块、缺边界段、结论只有形容词', () => {
  const result = checkReceipt(fixture('bad-01.md'));
  assert.equal(result.ok, false);
  const codes = result.issues.map((issue) => issue.code);
  assert.ok(codes.includes('no-evidence-block'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('no-changed-section') || codes.includes('vague-changed-item'));
  assert.ok(codes.includes('no-boundary-section'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('adjective-only'), `实际：${codes.join(',')}`);
});

test('不合格样例 2：有命令块，但改了什么都只写形容词 / 结论空口', () => {
  const result = checkReceipt(fixture('bad-02.md'));
  assert.equal(result.ok, false);
  const codes = result.issues.map((issue) => issue.code);
  assert.ok(codes.includes('vague-changed-item'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('adjective-only'), `实际：${codes.join(',')}`);
  assert.ok(!codes.includes('no-evidence-block'), '这份样例是有证据块的');
});

test('形容词判定：纯形容词 / 副词组合命中，带对象的不命中', () => {
  assert.equal(isAdjectiveOnly('- 已完成'), true);
  assert.equal(isAdjectiveOnly('- **一切正常，可以**'), true);
  assert.equal(isAdjectiveOnly('- 稳定性良好'), true);
  assert.equal(isAdjectiveOnly('- 修好了字体'), false);
  assert.equal(isAdjectiveOnly('- 新增 `src/ui/market/MarketPage.tsx`，14 条测试绿'), false);
});

test('具体对象判定：路径 / 行内代码 / 数字 / 命令都算', () => {
  assert.equal(hasConcreteAnchor('见 src/App.tsx:292'), true);
  assert.equal(hasConcreteAnchor('新增 `MarketPage`'), true);
  assert.equal(hasConcreteAnchor('补了 2 条用例'), true);
  assert.equal(hasConcreteAnchor('跑 npx tsc -b 通过'), true);
  assert.equal(hasConcreteAnchor('文案更顺了'), false);
});

test('CLI：合格样例 exit 0 且打印 ✅', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-receipt.mjs'), fixturePath('ok-01.md')], {
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /✅ 回执合格/);
});

test('CLI：不合格样例 exit 1 且打印缺什么', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-receipt.mjs'), fixturePath('bad-01.md')], {
    encoding: 'utf8',
  });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /❌ 回执不合格/);
  assert.match(run.stdout, /命令 \+ 输出/);
});

test('CLI：不给文件时 exit 2（用法错误，不是不合格）', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-receipt.mjs')], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /用法/);
});

// ---------------------------------------------------------------- `## 交接`（2026-12-20 新协议）

const HANDOFF_COMPLETE = [
  '## 交接',
  '',
  '- task_id：T-20261220-02',
  '- 已完成：实现 `tools/check-receipt.mjs` 交接段校验并补 9 条用例',
  '- 未做 / 边界：未改 `src/` 与 `docs/验收/`（0 个越界文件）',
  '- 已定决策（含被否方案）：默认 warning 兼容旧回执，`--strict` 才失败（被否：直接硬拦截）',
  '- 未决 / 需拍板：无',
  '- 下一步（可执行）：lead 运行 `node --test tools/check-receipt.test.mjs`',
  '- 停止条件：需要改白名单外文件时停下报告',
  '- 流程摩擦：无',
  '- 证据路径：`docs/汇报/回执-T-20261220-02-gates-health-2026-12-20.md`',
  '',
].join('\n');

function withTempReceipt(content, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'check-receipt-test-'));
  const file = path.join(dir, 'receipt.md');
  writeFileSync(file, content, 'utf8');
  try {
    return fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('交接：旧回执无 `## 交接` → 默认 ok 且给出 warning，不破坏 R1–R4', () => {
  const result = checkReceipt(fixture('ok-01.md'));
  assert.equal(result.ok, true, formatReport(result));
  assert.deepEqual(result.issues, []);
  assert.equal(result.handoff.present, false);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /缺少「## 交接」段/);
  assert.match(formatReport(result), /⚠️ 警告/);
  assert.match(formatReport(result), /--strict/);
  const strict = checkReceipt(fixture('ok-01.md'), { strict: true });
  assert.equal(strict.ok, false);
  assert.ok(strict.issues.some((issue) => issue.code === 'handoff-missing'));
});

test('交接：完整字段（中文键）→ 默认与 strict 都通过，无 warning', () => {
  const text = `${fixture('ok-01.md')}\n${HANDOFF_COMPLETE}`;
  const result = checkReceipt(text, { strict: true });
  assert.equal(result.ok, true, formatReport(result));
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.handoff.present, true);
  assert.deepEqual(result.handoff.missing, []);
  assert.equal(result.handoff.fields.task_id, 'T-20261220-02');
  assert.match(formatReport(result), /「## 交接」齐全：9 个最小字段/);
});

test('交接：英文键别名 + 带编号前缀的二级标题也识别', () => {
  const handoff = [
    '## 7. 交接（必填）',
    '',
    '- task_id: T-20261220-02',
    '- done: `tools/check-receipt.mjs` 完成',
    '- boundary: 未改 `src/`',
    '- decisions: 保留旧 R1–R4',
    '- pending: 无',
    '- next_step: 运行 `node --test tools/check-receipt.test.mjs`',
    '- stop_condition: 白名单外改动即停',
    '- friction: 无',
    '- evidence: `tools/check-receipt.test.mjs`',
    '',
  ].join('\n');
  const parsed = extractHandoff(`${fixture('ok-01.md')}\n${handoff}`);
  assert.equal(parsed.present, true);
  assert.deepEqual(parsed.missing, []);
  assert.equal(parsed.fields.done, '`tools/check-receipt.mjs` 完成');
  const result = checkReceipt(`${fixture('ok-01.md')}\n${handoff}`, { strict: true });
  assert.equal(result.ok, true, formatReport(result));
});

test('交接：缺字段（删「未决」与「停止条件」）→ 默认 exit 0 warning；strict exit 1 列出缺失项', () => {
  const incomplete = HANDOFF_COMPLETE.split('\n')
    .filter((line) => !line.startsWith('- 未决') && !line.startsWith('- 停止条件'))
    .join('\n');
  const text = `${fixture('ok-01.md')}\n${incomplete}`;
  const soft = checkReceipt(text);
  assert.equal(soft.ok, true, formatReport(soft));
  assert.deepEqual(soft.issues, []);
  assert.equal(soft.warnings.length, 1);
  assert.match(soft.warnings[0], /未决或需拍板/);
  assert.match(soft.warnings[0], /停止条件/);
  const strict = checkReceipt(text, { strict: true });
  assert.equal(strict.ok, false);
  const message = strict.issues.map((issue) => issue.message).join('\n');
  assert.match(message, /未决或需拍板/);
  assert.match(message, /停止条件/);

  withTempReceipt(text, (file) => {
    const softRun = spawnSync(process.execPath, [path.join(here, 'check-receipt.mjs'), file], {
      encoding: 'utf8',
    });
    assert.equal(softRun.status, 0, softRun.stdout + softRun.stderr);
    assert.match(softRun.stdout, /✅ 回执合格/);
    assert.match(softRun.stdout, /⚠️ 警告/);
    assert.match(softRun.stdout, /未决或需拍板/);
    assert.match(softRun.stdout, /停止条件/);

    const strictRun = spawnSync(
      process.execPath,
      [path.join(here, 'check-receipt.mjs'), file, '--strict'],
      { encoding: 'utf8' },
    );
    assert.equal(strictRun.status, 1, strictRun.stdout + strictRun.stderr);
    assert.match(strictRun.stdout, /❌ 回执不合格/);
    assert.match(strictRun.stdout, /未决或需拍板/);
    assert.match(strictRun.stdout, /停止条件/);
  });
});

test('交接：CLI 旧回执默认 warning exit 0；完整 `## 交接` 在 strict 下 exit 0', () => {
  withTempReceipt(fixture('ok-02.md'), (file) => {
    const softRun = spawnSync(process.execPath, [path.join(here, 'check-receipt.mjs'), file], {
      encoding: 'utf8',
    });
    assert.equal(softRun.status, 0, softRun.stdout + softRun.stderr);
    assert.match(softRun.stdout, /缺少「## 交接」段/);
    const strictRun = spawnSync(
      process.execPath,
      [path.join(here, 'check-receipt.mjs'), '--strict', file],
      { encoding: 'utf8' },
    );
    assert.equal(strictRun.status, 1, strictRun.stdout + strictRun.stderr);
    assert.match(strictRun.stdout, /缺少「## 交接」段/);
  });
  withTempReceipt(`${fixture('ok-02.md')}\n${HANDOFF_COMPLETE}`, (file) => {
    const strictRun = spawnSync(
      process.execPath,
      [path.join(here, 'check-receipt.mjs'), file, '--strict'],
      { encoding: 'utf8' },
    );
    assert.equal(strictRun.status, 0, strictRun.stdout + strictRun.stderr);
    assert.match(strictRun.stdout, /✅ 回执合格/);
  });
});

test('交接：strict 不掩盖原有 R1–R4 失败', () => {
  const result = checkReceipt(fixture('bad-01.md'), { strict: true });
  assert.equal(result.ok, false);
  const codes = result.issues.map((issue) => issue.code);
  assert.ok(codes.includes('no-evidence-block'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('no-boundary-section'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('adjective-only'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('handoff-missing'), `实际：${codes.join(',')}`);
});

test('CLI：--help 打印交接段与 --strict 说明并 exit 0', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-receipt.mjs'), '--help'], {
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /--strict/);
  assert.match(run.stdout, /## 交接/);
});
