/**
 * `tools/check-review.mjs` 自测（2026-12-06，S11 验证基建）。
 *
 * 跑法：`node --test tools/check-review.test.mjs`
 *
 * 夹具在 `tools/fixtures/check-review/`：2 份合格样例 + 2 份缺证据样例。
 * 另外单测证据判定与 CLI 退出码（0 合格 / 1 不合格 / 2 用法错误）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReview, formatReport, hasEvidence } from './check-review.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = (name) => path.join(here, 'fixtures', 'check-review', name);
const fixture = (name) => readFileSync(fixturePath(name), 'utf8');

test('合格样例 1（表格 + 打回清单 + 漏审自评）→ 合格', () => {
  const result = checkReview(fixture('ok-01.md'));
  assert.equal(result.ok, true, formatReport(result));
  assert.deepEqual(result.issues, []);
  assert.ok(result.stats.conclusions > 0);
});

test('合格样例 2（列表版）→ 合格，且每条结论都算到证据', () => {
  const result = checkReview(fixture('ok-02.md'));
  assert.equal(result.ok, true, formatReport(result));
  assert.equal(result.stats.evidenced, result.stats.conclusions);
});

test('不合格样例 1：没有漏审自评，结论全是空口', () => {
  const result = checkReview(fixture('bad-01.md'));
  assert.equal(result.ok, false);
  const codes = result.issues.map((issue) => issue.code);
  assert.ok(codes.includes('no-self-audit'), `实际：${codes.join(',')}`);
  assert.ok(codes.includes('no-evidence'), `实际：${codes.join(',')}`);
});

test('不合格样例 2：有漏审自评，但关键结论没有文件:行号 / 命令', () => {
  const result = checkReview(fixture('bad-02.md'));
  assert.equal(result.ok, false);
  const codes = result.issues.map((issue) => issue.code);
  assert.ok(!codes.includes('no-self-audit'), '这份样例有漏审自评');
  assert.equal(result.issues.filter((issue) => issue.code === 'no-evidence').length, 3);
});

test('证据判定：文件:行号 / 测试文件 / 命令 / 哈希 / URL 都算，形容词不算', () => {
  assert.equal(hasEvidence('`src/ui/MotherView.tsx:214`'), true);
  assert.equal(hasEvidence('复跑 `eggStockGroups.test.ts` 全绿'), true);
  assert.equal(hasEvidence('命令 `npx vitest run x` 通过'), true);
  assert.equal(hasEvidence('已合入 `0b0b375`'), true);
  assert.equal(hasEvidence('见 https://example.com/report'), true);
  assert.equal(hasEvidence('整体质量不错'), false);
  assert.equal(hasEvidence('测试都过了'), false);
});

test('CLI：合格样例 exit 0 且打印 ✅', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-review.mjs'), fixturePath('ok-01.md')], {
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /✅ 审阅报告合格/);
});

test('CLI：不合格样例 exit 1 且打印漏审自评 / 证据要求', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-review.mjs'), fixturePath('bad-01.md')], {
    encoding: 'utf8',
  });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /❌ 审阅报告不合格/);
  assert.match(run.stdout, /漏审自评/);
});

test('CLI：不给文件时 exit 2（用法错误，不是不合格）', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'check-review.mjs')], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /用法/);
});
