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
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReceipt, formatReport, hasConcreteAnchor, isAdjectiveOnly } from './check-receipt.mjs';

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
