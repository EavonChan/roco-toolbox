/**
 * 指标统计脚本自测（2026-12-06，S14）。
 *
 * 跑法：`node --test scripts/metrics.test.mjs`
 *
 * 用临时目录造最小仓库（回执 / 审阅 / 待修表 / 现状），断言四件事：
 *   ① 回执通过率真的去跑 `tools/check-receipt.mjs`（合格 1 / 不合格 1 → 0.5）；
 *   ② P1/P2 计数会剔掉「P1=0」「P1 清零」「没发现 P1」这类零断言；
 *   ③ 返工率只认两张表里「已修 / 已完成」，`待修清单` §5/§6/§7 的 ID 表不算条目；
 *   ④ 回滚/误发按日期去重、零断言剔除、无日期单列；`--json` 可解析、空目录不崩、
 *      `--since` 真的过滤、上一期从机器可读块读回并算变化。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as metrics from './metrics.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(REPO_ROOT, 'scripts', 'metrics.mjs');

/** 临时仓库根，测试结束删掉。 */
function tempRoot(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'metrics-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function write(root, rel, text) {
  const abs = path.join(root, ...rel.split('/'));
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, text, 'utf8');
}

function read(root, rel) {
  return readFileSync(path.join(root, ...rel.split('/')), 'utf8');
}

/** 跑 CLI 但吞掉 stdout，免得测试输出里混进汇报行。 */
function runMain(argv) {
  const chunks = [];
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk) => {
    chunks.push(String(chunk));
    return true;
  };
  try {
    return { code: metrics.main(argv), output: chunks.join('') };
  } finally {
    process.stdout.write = original;
  }
}

/** 能过 check-receipt 的最小回执。 */
const GOOD_RECEIPT = `# 回执 · 夹具

## 改了什么

- \`docs/汇报/夹具.md\` 新增 1 段

## 命令 + 输出

\`\`\`
$ node --test scripts/metrics.test.mjs
ok 1
\`\`\`

## 没做什么

- 没有改 \`src/\`（0 个文件）
`;

/** 缺「命令 + 输出」「改了什么」「边界」三段，必然不合格。 */
const BAD_RECEIPT = `# 回执 · 夹具

随便写两句，没有证据。
`;

test('回执一次通过率：逐份跑 check-receipt，合格 1 / 不合格 1 = 0.5', (t) => {
  const root = tempRoot(t);
  write(root, 'docs/汇报/回执-a-2026-12-05.md', GOOD_RECEIPT);
  write(root, 'docs/汇报/回执-b-2026-12-06.md', BAD_RECEIPT);
  write(root, 'docs/汇报/提测-2026-12-06.md', GOOD_RECEIPT); // 名字不带「回执」，不该被扫进来

  const result = metrics.computeReceipts({ root });

  assert.equal(result.total, 2, '只统计文件名含「回执」的文档');
  assert.equal(result.passed, 1);
  assert.equal(result.rate, 0.5);
  assert.deepEqual(
    result.files.map((file) => [path.basename(file.file), file.ok]),
    [
      ['回执-a-2026-12-05.md', true],
      ['回执-b-2026-12-06.md', false],
    ],
  );
  assert.ok(result.files[1].issues.some((issue) => issue.includes('证据块')), '不合格要带缺什么');
});

test('P1/P2 计数：零断言不算提及，正常提及分等级', () => {
  const text = [
    '| OV-1 | **P1** | 真机未验 |',
    '| OV-2 | P2 | 缺审阅记录 |',
    '结论：P1=0，另有 2 条 P2',
    '本轮没发现代码级 P1，风险在别处',
    'P1 清零；余 2 条 P2 流程债',
    '| 4 | 采集卡有一行 | 没有 | P1 |', // 表格里的「没有」是内容，不是零断言
  ].join('\n');

  assert.deepEqual(metrics.countSeverities(text), { p1: 2, p2: 3 });
});

test('P1/P2 密度：次数 ÷ 报告份数', (t) => {
  const root = tempRoot(t);
  write(
    root,
    'docs/汇报/审阅-2026-12-05.md',
    '# 审阅 · 2026-12-05\n\n| 编号 | 级别 | 问题 |\n| --- | --- | --- |\n| RV-1 | P1 | 缺证据 |\n| RV-2 | P2 | 文档没更正 |\n',
  );
  write(
    root,
    'docs/汇报/审阅-2026-12-06.md',
    '# 审阅 · 2026-12-06\n\n结论：P1 清零；余 2 条 P2。\n',
  );
  write(root, 'docs/汇报/汇报-2026-12-06.md', '这里也写了 P1，但文件名不是审阅-，不统计。\n');

  const result = metrics.computeReviews({ root });

  assert.equal(result.reports, 2);
  assert.equal(result.p1, 1);
  assert.equal(result.p2, 2);
  assert.equal(result.p1PerReport, 0.5);
  assert.equal(result.p2PerReport, 1);
});

test('返工率：只认两张表的状态列，其他 ID 表不算条目', (t) => {
  const root = tempRoot(t);
  write(
    root,
    'docs/待修.md',
    [
      '# 待修清单',
      '',
      '| 编号 | 级别 | 问题 | 定位 | 状态 |',
      '| --- | --- | --- | --- | --- |',
      '| OV-1 | P1 | 真机未验 | `docs/方案.md` | 待真机验收 |',
      '| OV-2 | P2 | 缺审阅 | 流程 | 待补流程约束 |',
      '',
      '| RV-1 | P2 | 缺原型 | `docs/原型.html` | 已留替代证据 |',
      '| RV-2 | P2 | 列数不更新 | `src/ui/MotherView.tsx:214` | 已修 `b3f4a51` |',
    ].join('\n'),
  );
  write(
    root,
    'docs/待修清单.md',
    [
      '# 待修清单（唯一主表）',
      '',
      '## 2. 主表',
      '',
      '| ID | 来源 | 页面 | 问题 | 严重度 | 成本 | 批次 | 状态 | 备注 |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      '| RUI-H01 | 手感 | 我的 | 伪同步 | P1 | S | B1 | 已修 `7a3d28e` | — |',
      '| RUI-01 | 全站 | 我的 | 首屏没数字 | P0 | M | B2 | 在修（AV1） | — |',
      '| D01 | 审查 | 我的 | 导入按钮 | P2 | S | — | 不做 | 见 §5 |',
      '| MISC-02 | 杂项 | 蛋仓 | 品种后缀 | P2 | S | — | 已完成 | — |',
      '',
      '## 5. 不做清单',
      '',
      '| ID | 条目 | 为什么不做 | 以后什么条件再议 |',
      '| --- | --- | --- | --- |',
      '| D01 / UI-07 | 导入按钮位置 | 路径要删 | 保留兜底再议 |',
      '| PERF-09 | 性能锁 | 测试设施 | 换测量体系 |',
      '',
      '## 7. 验收方式',
      '',
      '| ID | 怎么验 |',
      '| --- | --- |',
      '| RUI-H01 | 没有同步按钮 |',
    ].join('\n'),
  );

  const result = metrics.computeRework({ root });

  assert.equal(result.total, 8, '待修 4 条 + 主表 4 条（§5/§7 的 ID 表不算）');
  assert.equal(result.done, 3, 'RV-2 已修、RUI-H01 已修、MISC-02 已完成');
  assert.equal(result.rate.toFixed(4), '0.3750');
});

test('回滚/误发：按日期去重、零断言剔除、无日期单列', (t) => {
  const root = tempRoot(t);
  write(
    root,
    'docs/项目记忆/现状.md',
    [
      '# 项目现状',
      '',
      '| 坑 | 说明 |',
      '| --- | --- |',
      '| 正式站必须从 release 构建 | 2026-12-06 误发 test 构建到 main，5 分钟内用 release 重建恢复 |',
      '| 本季度 | 0 次回滚 |',
      '',
      '## 2026-12-05 10:20 正式发版 1.6.4 / 49',
      '',
      '| 项 | 值 |',
      '| --- | --- |',
      '| 回滚 | 网页回 1.6.3 部署；三份清单回 1.6.3 / 48 |',
      '',
      '## 杂项（没有日期的小节）',
      '',
      '- 宿主恢复后延迟投递',
      '- 不要求回滚',
    ].join('\n'),
  );
  write(root, 'docs/汇报/2026-12-03.md', '- 定时任务三条恢复投递（无日期）\n');
  // 回执会复述口径（「回滚 / 误发 / 恢复」），扫进来就是自己数自己 → 不纳入事故扫描
  write(root, 'docs/汇报/回执-x-2026-12-06.md', '- 2026-12-06 回滚、误发、恢复各一次\n');

  const result = metrics.computeIncidents({ root });

  assert.deepEqual(result.dates, ['2026-12-05', '2026-12-06']);
  assert.equal(result.count, 2);
  assert.equal(result.byKeyword['回滚'], 1, '「0 次回滚」「不要求回滚」「回执里的复述」都不算');
  assert.equal(result.byKeyword['误发'], 1);
  assert.equal(result.byKeyword['恢复'], 3, '12-06 那条 + 两处无日期叙述');
  assert.equal(result.undated, 2, '无小节日期的那两条不进主指标');
  assert.deepEqual(result.releaseDates, ['2026-12-05', '2026-12-06']);
});

test('--json 输出可解析，且是一份完整结果', (t) => {
  const root = tempRoot(t);
  write(root, 'docs/汇报/回执-a-2026-12-06.md', GOOD_RECEIPT);

  const run = spawnSync(process.execPath, [SCRIPT, '--root', root, '--json'], {
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  const parsed = JSON.parse(run.stdout);

  assert.equal(parsed.date.length, 10);
  assert.equal(parsed.receipts.total, 1);
  assert.equal(parsed.receipts.rate, 1);
  assert.equal(parsed.reviews.reports, 0);
  assert.equal(parsed.reviews.p1PerReport, null);
  assert.equal(parsed.rework.total, 0);
  assert.equal(parsed.rework.rate, null);
  assert.equal(parsed.incidents.count, 0);
  assert.equal(parsed.previous, null);
  assert.equal(parsed.deltas, null);
});

test('空目录不崩：四项都是空值，仍能出 Markdown', (t) => {
  const root = tempRoot(t);
  const run = runMain(['--root', root, '--date', '2026-12-06']);

  assert.equal(run.code, 0);
  const markdown = read(root, 'docs/汇报/指标-2026-12-06.md');
  assert.ok(markdown.startsWith('# 指标 · 2026-12-06'));
  assert.equal((markdown.match(/\| 指标 \| 本期 \| 上期 \| 变化 \|/g) ?? []).length, 1);
  assert.ok(markdown.includes('—（无回执）'));
  assert.ok(markdown.includes('本期没有审阅报告'));
  const embedded = metrics.parseEmbeddedMetrics(markdown);
  assert.equal(embedded.summary.receipts.rate, null);
  assert.equal(embedded.summary.incidents.count, 0);
});

test('--since 只统计该日期之后的文档（待修表是存量，不受影响）', (t) => {
  const root = tempRoot(t);
  write(root, 'docs/汇报/回执-旧-2026-11-20.md', GOOD_RECEIPT);
  write(root, 'docs/汇报/回执-新-2026-12-06.md', GOOD_RECEIPT);
  write(root, 'docs/汇报/回执-无日期.md', GOOD_RECEIPT); // 没有日期 → 限定区间时无法证明在区间内，不统计
  write(root, 'docs/汇报/审阅-2026-11-20.md', '旧：1 条 P1\n');
  write(root, 'docs/汇报/审阅-2026-12-06.md', '新：1 条 P1\n');
  write(
    root,
    'docs/待修.md',
    '| 编号 | 级别 | 问题 | 定位 | 状态 |\n| --- | --- | --- | --- | --- |\n| OV-1 | P1 | 旧事 | 流程 | 已修 `abc1234` |\n',
  );

  const all = metrics.computeMetrics({ root });
  const filtered = metrics.computeMetrics({ root, since: '2026-12-01' });

  assert.equal(all.receipts.total, 3);
  assert.equal(filtered.receipts.total, 1);
  assert.equal(filtered.receipts.files[0].date, '2026-12-06');
  assert.equal(all.reviews.reports, 2);
  assert.equal(filtered.reviews.reports, 1);
  assert.equal(filtered.rework.total, 1, '待修表没有逐条日期，--since 不切它');
});

test('上一期：写两期，第二期读回机器可读块并给变化', (t) => {
  const root = tempRoot(t);
  write(root, 'docs/汇报/回执-a-2026-12-05.md', BAD_RECEIPT);

  const first = runMain(['--root', root, '--date', '2026-12-05']);
  assert.equal(first.code, 0);

  write(root, 'docs/汇报/回执-b-2026-12-06.md', GOOD_RECEIPT);
  const second = runMain(['--root', root, '--date', '2026-12-06']);
  assert.equal(second.code, 0);

  const markdown = read(root, 'docs/汇报/指标-2026-12-06.md');
  assert.ok(markdown.includes('`docs/汇报/指标-2026-12-05.md`'));
  assert.ok(markdown.includes('| 回执一次通过率 | 50.0%（1/2） | 0.0%（0/1） | +50.0pp |'));

  const parsed = metrics.parseEmbeddedMetrics(markdown);
  assert.equal(parsed.summary.receipts.passed, 1);
  assert.equal(parsed.summary.receipts.total, 2);

  const result = metrics.computeMetrics({ root, date: '2026-12-06' });
  assert.equal(result.previous.date, '2026-12-05');
  assert.equal(result.deltas.receiptRate, 0.5);
  assert.equal(result.deltas.incidentCount, 0);
});

test('参数解析：不认识的选项 / 坏日期都报错，不是静默忽略', () => {
  assert.throws(() => metrics.parseArgs(['--nope']), /不认识的参数/);
  assert.throws(() => metrics.parseArgs(['--since']), /缺少参数/);
  assert.throws(() => metrics.parseArgs(['--since', '2026/12/01']), /YYYY-MM-DD/);
  const options = metrics.parseArgs(['--json', '--since', '2026-12-01', '--root', 'x']);
  assert.equal(options.json, true);
  assert.equal(options.since, '2026-12-01');
  assert.equal(options.root, 'x');
});
