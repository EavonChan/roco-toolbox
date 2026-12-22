/**
 * `scripts/workflow-health.mjs` 自测（2026-12-20，T-20261220-02）。
 *
 * 跑法：`node --test scripts/workflow-health.test.mjs`
 *
 * 全部夹具写在 `os.tmpdir()` 的临时目录里，不读真实仓库数字、不写仓库文件。
 * 覆盖：AC-10 正常 fixture 数字准确 + --json 可解析 + --write 落盘/幂等；
 *       AC-11 空目录 no_data 不崩溃、负例计数上升且不显示为健康；口径边界（超期/0 分母）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeWorkflowHealth,
  isClosedStatus,
  parseWorkflowLedger,
  renderMarkdown,
} from './workflow-health.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(here, 'workflow-health.mjs');
const DATE = '2026-12-20';

function write(root, rel, content) {
  const abs = path.join(root, ...rel.split('/'));
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, content, 'utf8');
  return abs;
}

function withTemp(fn) {
  const root = mkdtempSync(path.join(tmpdir(), 'workflow-health-test-'));
  try {
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}

function runCli(root, args = []) {
  const run = spawnSync(process.execPath, [SCRIPT, '--root', root, ...args], {
    encoding: 'utf8',
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

function taskCard({
  id,
  state = 'ready',
  owner = 'lead',
  executor = 'impl-agent',
  acceptance = 'docs/验收/治理工具-验收用例-2026-12-20.md',
  next_check = DATE,
  updated = DATE,
  omit = [],
} = {}) {
  const fields = {
    id,
    title: `夹具 ${id}`,
    type: 'M',
    state,
    priority: 'P1',
    owner,
    executor,
    acceptance,
    next_check,
    updated,
  };
  for (const key of omit) delete fields[key];
  const frontmatter = Object.entries(fields)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
  return `---\n${frontmatter}\n---\n\n# ${id} · 夹具\n\n## 目标\n- 夹具任务卡\n`;
}

const AGENTS = '# 入口\nline two\nline three\nline four\n'; // 4 行
const BOOT_PACK = '# 开工包\n- 行1\n- 行2\n'; // 3 行

/** AC-10 主夹具：3 卡（过期/缺 owner）、待决策 2 open、回执 2（1 有 task_id/交接）、WF 事件/问题单、入口。 */
function buildAc10Fixture(root) {
  write(root, 'AGENTS.md', AGENTS);
  write(root, 'docs/项目记忆/开工包.md', BOOT_PACK);
  write(root, 'docs/任务卡/T-20261220-01-good.md', taskCard({ id: 'T-20261220-01', state: 'ready' }));
  write(
    root,
    'docs/任务卡/T-20261220-02-overdue.md',
    taskCard({
      id: 'T-20261220-02',
      state: 'running',
      updated: '2026-12-10',
      next_check: '2026-12-18',
    }),
  );
  write(
    root,
    'docs/任务卡/T-20261220-03-missing-owner.md',
    taskCard({ id: 'T-20261220-03', state: 'review', omit: ['owner'] }),
  );
  write(
    root,
    'docs/待决策.md',
    [
      '# 待决策',
      '',
      '| 编号 | 日期 | 一句话问题 | 选项（推荐第一） | 影响/不做的后果 | 等谁/已等天数 | 状态 |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| Q-001 | 2026-12-10 | 是否先改入口 | A（推荐）/ B | 入口继续重 | 用户 / 10 | open |',
      '| Q-002 | 2026-12-18 | 是否新增依赖 | A（推荐）/ B | 增加维护面 | 用户 / 2 | open |',
      '| Q-003 | 2026-12-01 | 已关闭项 | A | — | 用户 | closed |',
      '',
    ].join('\n'),
  );
  write(
    root,
    'docs/汇报/回执-T-20261220-01.md',
    ['# 回执', '', '## 交接', '', '- task_id：T-20261220-01', '- 已完成：夹具回执', ''].join('\n'),
  );
  write(root, 'docs/汇报/回执-旧格式.md', '# 回执\n\n没有 task_id，也没有交接段。\n');
  write(
    root,
    'docs/流程/工作流问题台账.md',
    [
      '# 工作流问题台账',
      '',
      '## 问题单目录',
      '',
      '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| WF-2026-01 | 回执缺交接段导致重开丢状态 | P1 | closed | docs/经验/踩坑卡-2026-12-20.md + 检查脚本 | impl / lead | 2026-12-20 |',
      '| WF-2026-02 | 工具插件不兼容中断 | P1 | fixing |  | impl | 2026-12-21 |',
      '',
      '## WF-2026-01 · 回执缺交接段',
      '',
      '- **状态**：closed',
      '- **记录日 / 发现人**：2026-12-18 / lead',
      '- **优先级**：P1',
      '',
      '## 选择的修复产物（至少一种，否则不算修）',
      '- [x] 检查/测试（tools/check-receipt.mjs --strict）',
      '- [ ] 规则（canonical 文件:行号）',
      '- 修复人 / 日期：impl / 2026-12-18',
      '',
      '## 验证（验证者 ≠ 修复者）',
      '- 旧症状能否复现：能',
      '- 复核命令与输出：node --test tools/check-receipt.test.mjs',
      '- 复核人 / 日期：lead / 2026-12-20',
      '',
      '## 关闭',
      '- 关闭日 / 证据：2026-12-20 / docs/汇报/回执-T-20261220-01.md',
      '- 是否新增经验卡：是',
      '',
      '## WF-2026-02 · 工具插件不兼容中断',
      '',
      '- **状态**：fixing',
      '- **记录日 / 发现人**：2026-12-19 / lead',
      '- **优先级**：P1',
      '',
      '## 选择的修复产物（至少一种，否则不算修）',
      '- [ ] 规则（canonical 文件:行号）',
      '- [ ] 模板（文件）',
      '',
      '## 事件流水（只追加；不是每日手工表）',
      '',
      '| 日期 | 阶段 | 一句话现象 | 证据 | 影响 | 记录人 |',
      '| --- | --- | --- | --- | --- | --- |',
      '| 2026-12-18 | 交接 | 回执未写交接导致重开 | docs/汇报/回执-x.md | 返工 | lead |',
      '| 2026-12-19 | 工具 | session_send 插件不兼容 | 日志 :430 | 改用替代 | lead |',
      '| 2026-12-20 | 子代理 | 开工前漏登记 | 会话台账 | 补记 | lead |',
      '',
    ].join('\n'),
  );
}

test('AC-10：fixture 结构化数字准确（入口/任务卡/回执/待决策/WF）', () => {
  withTemp((root) => {
    buildAc10Fixture(root);
    const result = computeWorkflowHealth({ root, date: DATE });

    assert.equal(result.date, DATE);
    // 入口
    assert.equal(result.entry.agents.exists, true);
    assert.equal(result.entry.agents.lines, 4);
    assert.equal(result.entry.agents.chars, AGENTS.length);
    assert.equal(result.entry.agents.approxTokens, Math.round(AGENTS.length / 2.2));
    assert.equal(result.entry.bootPack.lines, 3);
    assert.equal(result.entry.total.lines, 7);
    assert.match(result.entry.approxMethod, /chars\/2\.2/);

    // 任务卡：3 张中 2 张完整（过期卡字段齐全，只算超期）；缺 owner 1 张；超期 1 张
    assert.equal(result.taskCards.total, 3);
    assert.equal(result.taskCards.complete, 2);
    assert.ok(Math.abs(result.taskCards.completeRate - 2 / 3) < 1e-9);
    assert.deepEqual(result.taskCards.states, {
      intake: 0,
      ready: 1,
      running: 1,
      review: 1,
      blocked: 0,
      done: 0,
      cancelled: 0,
      invalid: 0,
    });
    assert.equal(result.taskCards.overdueCount, 1);
    assert.equal(result.taskCards.overdue[0].id, 'T-20261220-02');
    assert.match(result.taskCards.overdue[0].overdueReasons.join('；'), /updated 2026-12-10/);
    assert.match(result.taskCards.overdue[0].overdueReasons.join('；'), /next_check 2026-12-18/);
    assert.equal(result.taskCards.incompleteCount, 1);
    assert.equal(result.taskCards.incomplete[0].file, 'docs/任务卡/T-20261220-03-missing-owner.md');
    assert.deepEqual(result.taskCards.incomplete[0].missing, ['owner']);

    // 回执
    assert.equal(result.receipts.total, 2);
    assert.equal(result.receipts.withTaskId, 1);
    assert.equal(result.receipts.withHandoff, 1);
    assert.equal(result.receipts.taskIdCoverage, 0.5);
    assert.equal(result.receipts.handoffCoverage, 0.5);

    // 待决策
    assert.equal(result.decisions.exists, true);
    assert.equal(result.decisions.openCount, 2);
    assert.equal(result.decisions.oldestDays, 10);
    assert.equal(result.decisions.oldest.id, 'Q-001');
    assert.equal(result.decisions.undatedOpen, 0);

    // WF / 摩擦
    assert.equal(result.workflow.ledgerExists, true);
    assert.equal(result.workflow.eventCount, 3);
    assert.equal(result.workflow.issueCount, 2);
    assert.equal(result.workflow.openIssueCount, 1);
    assert.equal(result.workflow.p1Count, 2);
    assert.equal(result.workflow.p1WithArtifact, 1);
    assert.equal(result.workflow.p1ArtifactRate, 0.5);
    assert.equal(result.workflow.p1WithIndependentReview, 1);
    assert.equal(result.workflow.p1ReviewRate, 0.5);
    assert.equal(result.workflow.closedCount, 1);
    assert.equal(result.workflow.avgCloseDays, 2);
    assert.equal(result.workflow.reviewRate, 0.5);

    assert.equal(result.summary.status, 'attention');
    assert.match(result.summary.headline, /需关注/);
    assert.ok(result.summary.actions.some((line) => /本周只改 1–2 件流程/.test(line)));
    assert.ok(result.summary.actions.some((line) => /待拍板/.test(line)));
  });
});

test('AC-10：--json stdout 是纯可解析 JSON；Markdown 数字与 fixture 一致', () => {
  withTemp((root) => {
    buildAc10Fixture(root);
    const jsonRun = runCli(root, ['--date', DATE, '--json']);
    assert.equal(jsonRun.status, 0, jsonRun.stdout + jsonRun.stderr);
    assert.equal(jsonRun.stderr, '', `--json 不应混日志到 stderr：${jsonRun.stderr}`);
    const parsed = JSON.parse(jsonRun.stdout);
    assert.equal(parsed.taskCards.total, 3);
    assert.equal(parsed.receipts.taskIdCoverage, 0.5);
    assert.equal(parsed.decisions.oldestDays, 10);
    assert.equal(parsed.workflow.p1ArtifactRate, 0.5);
    assert.equal(parsed.summary.status, 'attention');

    const mdRun = runCli(root, ['--date', DATE]);
    assert.equal(mdRun.status, 0, mdRun.stdout + mdRun.stderr);
    const md = mdRun.stdout;
    assert.match(md, /# 工作流健康 · 2026-12-20/);
    assert.match(md, /## 摘要/);
    assert.match(md, /AGENTS\.md/);
    // 入口行数 / 粗估 token
    assert.ok(md.includes(`| AGENTS | \`AGENTS.md\` | 有 | 4 | ${AGENTS.length} | ${Math.round(AGENTS.length / 2.2)} |`), md);
    assert.match(md, /粗估口径：token ≈ 字符数 ÷ 2\.2/);
    // 任务卡完整率 / 状态 / 超期 / 缺字段
    assert.ok(md.includes('完整率：66.7%（2/3）'), md);
    assert.match(md, /ready 1、running 1、review 1/);
    assert.match(md, /超期卡：1 张/);
    assert.match(md, /T-20261220-02/);
    assert.match(md, /缺：owner/);
    // 回执覆盖率
    assert.ok(md.includes('task_id 覆盖率：50.0%（1/2）'), md);
    assert.ok(md.includes('`## 交接` 覆盖率：50.0%（1/2）'), md);
    // 待决策
    assert.match(md, /open 项：2/);
    assert.ok(md.includes('最老天数：10 天（Q-001，日期 2026-12-10）'), md);
    // WF
    assert.match(md, /事件流水：3 条/);
    assert.match(md, /P1 问题数：2；P1 有产物率：50\.0%（1\/2）；P1 独立复核率：50\.0%（1\/2）/);
    assert.ok(md.includes('平均关闭天数：2.0 天'), md);
    assert.match(md, /既有四项指标.*scripts\/metrics\.mjs/);
    assert.match(md, /本周只改 1–2 件流程/);
  });
});

test('AC-10：--write 写 docs/汇报/工作流健康-YYYY-MM-DD.md，重复运行幂等，--json --write 仍为纯 JSON', () => {
  withTemp((root) => {
    buildAc10Fixture(root);
    const outRel = `docs/汇报/工作流健康-${DATE}.md`;
    const outAbs = path.join(root, 'docs', '汇报', `工作流健康-${DATE}.md`);
    const first = runCli(root, ['--date', DATE, '--write']);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.match(first.stdout, /已写 docs\/汇报\/工作流健康-2026-12-20\.md/);
    assert.equal(existsSync(outAbs), true);
    const content1 = readFileSync(outAbs, 'utf8');
    assert.match(content1, /生成物，勿手改/);
    assert.ok(content1.includes('完整率：66.7%（2/3）'));

    const second = runCli(root, ['--date=' + DATE, '--write']);
    assert.equal(second.status, 0, second.stdout + second.stderr);
    const content2 = readFileSync(outAbs, 'utf8');
    assert.equal(content2, content1, '同样输入重复 --write 应逐字节一致（幂等）');

    const jsonRun = runCli(root, ['--date', DATE, '--json', '--write']);
    assert.equal(jsonRun.status, 0, jsonRun.stdout + jsonRun.stderr);
    const parsed = JSON.parse(jsonRun.stdout);
    assert.equal(parsed.written, outRel);
    assert.equal(parsed.taskCards.total, 3);
    assert.equal(readFileSync(outAbs, 'utf8'), content1);
    assert.equal(existsSync(outAbs), true);
  });
});

test('AC-11：空目录不崩溃 → no_data / 0 / null，不当成健康', () => {
  withTemp((root) => {
    const jsonRun = runCli(root, ['--date', DATE, '--json']);
    assert.equal(jsonRun.status, 0, jsonRun.stdout + jsonRun.stderr);
    const parsed = JSON.parse(jsonRun.stdout);
    assert.equal(parsed.entry.agents.exists, false);
    assert.equal(parsed.entry.agents.lines, null);
    assert.equal(parsed.entry.agents.approxTokens, null);
    assert.equal(parsed.entry.total.lines, null);
    assert.equal(parsed.taskCards.total, 0);
    assert.equal(parsed.taskCards.completeRate, null);
    assert.equal(parsed.taskCards.overdueCount, 0);
    assert.equal(parsed.receipts.total, 0);
    assert.equal(parsed.receipts.taskIdCoverage, null);
    assert.equal(parsed.receipts.handoffCoverage, null);
    assert.equal(parsed.decisions.exists, false);
    assert.equal(parsed.decisions.openCount, 0);
    assert.equal(parsed.decisions.oldestDays, null);
    assert.equal(parsed.workflow.ledgerExists, false);
    assert.equal(parsed.workflow.eventCount, 0);
    assert.equal(parsed.workflow.p1ArtifactRate, null);
    assert.equal(parsed.workflow.p1ReviewRate, null);
    assert.equal(parsed.workflow.avgCloseDays, null);
    assert.equal(parsed.summary.status, 'no_data');
    assert.match(parsed.summary.headline, /无数据/);
    assert.match(parsed.summary.headline, /不代表健康/);
    assert.equal(parsed.summary.missingSources.length, 6);

    const mdRun = runCli(root, ['--date', DATE]);
    assert.equal(mdRun.status, 0, mdRun.stdout + mdRun.stderr);
    assert.match(mdRun.stdout, /状态：`no_data`/);
    assert.match(mdRun.stdout, /缺失来源（6）/);
    assert.match(mdRun.stdout, /—（无任务卡）/);
    assert.match(mdRun.stdout, /task_id 覆盖率：—（分母 0 \/ 无数据）/);
    assert.match(mdRun.stdout, /最老天数 —/);
    assert.match(mdRun.stdout, /台账缺失：无数据/);
    assert.match(mdRun.stdout, /无数据不能记为健康/);
  });
});

test('AC-11：负例（缺 owner + 超期卡 + P1 无产物无独立复核）→ 计数上升、0 而不是 null、不显示健康', () => {
  withTemp((root) => {
    write(
      root,
      'docs/任务卡/T-20261220-09-bad.md',
      taskCard({
        id: 'T-20261220-09',
        state: 'running',
        omit: ['owner'],
        updated: '2026-12-01',
        next_check: '2026-12-15',
      }),
    );
    write(
      root,
      'docs/流程/工作流问题台账.md',
      [
        '# 工作流问题台账',
        '',
        '## 问题单目录',
        '',
        '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        '| WF-2026-09 | 测试 P1 无产物无复核 | P1 | open | — | impl | 2026-12-21 |',
        '',
      ].join('\n'),
    );
    const result = computeWorkflowHealth({ root, date: DATE });
    assert.equal(result.taskCards.total, 1);
    assert.equal(result.taskCards.complete, 0);
    assert.equal(result.taskCards.completeRate, 0);
    assert.equal(result.taskCards.incompleteCount, 1);
    assert.deepEqual(result.taskCards.incomplete[0].missing, ['owner']);
    assert.equal(result.taskCards.overdueCount, 1);
    assert.match(result.taskCards.overdue[0].overdueReasons.join('；'), /updated 2026-12-01 距今 19 天/);
    // 有 1 个 P1：率的分母非 0，应为 0 而不是 null/100%
    assert.equal(result.workflow.p1Count, 1);
    assert.equal(result.workflow.p1ArtifactRate, 0);
    assert.equal(result.workflow.p1ReviewRate, 0);
    assert.equal(result.workflow.avgCloseDays, null);
    assert.equal(result.summary.status, 'attention');
    assert.notEqual(result.summary.status, 'ok');
    assert.match(result.summary.headline, /P1 无修复产物/);
    assert.match(result.summary.headline, /P1 无独立复核/);
    assert.ok(result.summary.missingSources.includes('AGENTS.md'));
    assert.ok(result.summary.actions.some((line) => /P1\/P2 关闭必须有产物且验证者≠修复者/.test(line)));

    const mdRun = runCli(root, ['--date', DATE]);
    assert.equal(mdRun.status, 0, mdRun.stdout + mdRun.stderr);
    assert.match(mdRun.stdout, /完整率：0\.0%（0\/1）/);
    assert.ok(mdRun.stdout.includes('P1 有产物率：0.0%（0/1）；P1 独立复核率：0.0%（0/1）'), mdRun.stdout);
    assert.doesNotMatch(mdRun.stdout, /状态：`ok`/);
  });
});

test('口径边界：仅活跃状态算超期；超过 2 天 / next_check 早于报告日任一命中；done 不算', () => {
  withTemp((root) => {
    // 2 天整不算超过 2 天；next_check 当天也不算早于
    write(
      root,
      'docs/任务卡/T-20261220-01-edge.md',
      taskCard({ id: 'T-20261220-01', state: 'running', updated: '2026-12-18', next_check: DATE }),
    );
    // next_check 早于报告日 → 算超期（updated 当天）
    write(
      root,
      'docs/任务卡/T-20261220-02-next.md',
      taskCard({ id: 'T-20261220-02', state: 'ready', updated: DATE, next_check: '2026-12-19' }),
    );
    // 完成态即使 updated 很老也不算超期
    write(
      root,
      'docs/任务卡/T-20261220-03-done.md',
      taskCard({ id: 'T-20261220-03', state: 'done', updated: '2026-11-01', next_check: '2026-11-02' }),
    );
    const result = computeWorkflowHealth({ root, date: DATE });
    assert.equal(result.taskCards.total, 3);
    assert.equal(result.taskCards.overdueCount, 1);
    assert.equal(result.taskCards.overdue[0].id, 'T-20261220-02');
    assert.equal(result.taskCards.states.done, 1);
  });
});

test('WF：详情节与目录表合并；只有 P1 无样本时率为 null，勾选 [x] 才算修复产物', () => {
  const ledger = [
    '## 问题单目录',
    '',
    '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| WF-2026-11 | 只有目录没有详情 | P2 | closed |  | impl | 2026-12-20 |',
    '',
    '## 事件流水（只追加；不是每日手工表）',
    '',
    '| 日期 | 阶段 | 一句话现象 | 证据 | 影响 | 记录人 |',
    '| --- | --- | --- | --- | --- | --- |',
    '| 2026-12-20 | 测试 | 事件一 | 证据一 | 无 | lead |',
    '',
  ].join('\n');
  const parsed = parseWorkflowLedger(ledger);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.issues.length, 1);
  assert.equal(parsed.issues[0].id, 'WF-2026-11');
  assert.equal(parsed.issues[0].hasArtifact, false);
  assert.equal(parsed.issues[0].independentReview, false);

  withTemp((root) => {
    write(root, 'docs/流程/工作流问题台账.md', ledger);
    const result = computeWorkflowHealth({ root, date: DATE });
    assert.equal(result.workflow.p1Count, 0);
    assert.equal(result.workflow.p1ArtifactRate, null);
    assert.equal(result.workflow.p1ReviewRate, null);
    assert.equal(result.workflow.closedCount, 1);
    assert.equal(result.workflow.avgCloseDays, null);
    assert.equal(result.workflow.eventCount, 1);
  });

  // 自定义详情：只写详情节（无目录行）也能解析；P1 写“接受风险”不算有产物
  const detailOnly = [
    '## WF-2026-12 · 只写详情',
    '',
    '- **状态**：closed',
    '- **记录日 / 发现人**：2026-12-18 / lead',
    '- **优先级**：P1',
    '',
    '## 选择的修复产物（至少一种，否则不算修）',
    '- [ ] 规则（canonical 文件:行号）',
    '- 修复产物：接受风险',
    '- 修复人 / 日期：impl / 2026-12-18',
    '',
    '## 验证（验证者 ≠ 修复者）',
    '- 复核人 / 日期：impl / 2026-12-20',
    '',
    '## 关闭',
    '- 关闭日 / 证据：2026-12-20 / docs/汇报/回执-x.md',
    '',
  ].join('\n');
  const parsed2 = parseWorkflowLedger(detailOnly);
  assert.equal(parsed2.issues.length, 1);
  assert.equal(parsed2.issues[0].priority, 'P1');
  assert.equal(parsed2.issues[0].hasArtifact, false, 'P1 的“接受风险”不算修复产物');
  assert.equal(parsed2.issues[0].independentReview, false, '复核人与修复人相同不算独立复核');
  assert.equal(parsed2.issues[0].closeDays, 2);
});

test('CLI 参数：未知参数 / 非法日期 exit 2；--help exit 0', () => {
  const unknown = spawnSync(process.execPath, [SCRIPT, '--bogus'], { encoding: 'utf8' });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /不认识的参数/);
  const badDate = spawnSync(process.execPath, [SCRIPT, '--date', '2026-13-40', '--json'], {
    encoding: 'utf8',
  });
  assert.equal(badDate.status, 2);
  assert.match(badDate.stderr, /--date/);
  const help = spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--write/);
  assert.match(help.stdout, /--json/);
});

test('周报只用报告日及前六天的新协议回执提示补缺，历史汇总保留', () => {
  withTemp((root) => {
    const empty = '# 回执\n\n旧内容或缺字段。\n';
    const present = '# 回执\n\n## 交接\n\n- task_id：T-20261222-01\n';
    for (const [name, contents] of [
      ['上线前-2026-12-20', empty],
      ['首日-2026-12-21', empty],
      ['下界-2026-12-22', present],
      ['报告日-2026-12-28', empty],
      ['未来-2026-12-29', empty],
      ['非法日期-2026-12-00', empty],
      ['名称日期非末尾-2026-12-23-补充', empty],
      ['无日期', empty],
    ]) {
      write(root, `docs/汇报/回执-${name}.md`, contents);
    }

    const run = runCli(root, ['--date', '2026-12-28', '--json']);
    assert.equal(run.status, 0, run.stderr);
    const current = JSON.parse(run.stdout);
    assert.equal(current.receipts.total, 8);
    assert.equal(current.receipts.taskIdCoverage, 1 / 8);
    assert.equal(current.receipts.handoffCoverage, 1 / 8);
    assert.equal(current.receipts.protocolWindow.total, 2);
    assert.equal(current.receipts.protocolWindow.taskIdCoverage, 0.5);
    assert.equal(current.receipts.protocolWindow.handoffCoverage, 0.5);
    assert.match(current.summary.headline, /近七日适用回执缺 task_id 1 份/);
    assert.ok(current.summary.actions.includes('补齐近七日适用回执的 task_id（缺 1/2 份）。'));

    const markdown = runCli(root, ['--date', '2026-12-28']);
    assert.equal(markdown.status, 0, markdown.stderr);
    assert.match(markdown.stdout, /近七日适用回执 task_id 覆盖率为 50\.0%（1\/2）/);
    assert.match(markdown.stdout, /历史审计/);
    assert.match(markdown.stdout, /node tools\/check-receipt\.mjs --strict/);

    const cutover = computeWorkflowHealth({ root, date: '2026-12-22' });
    assert.equal(cutover.receipts.protocolWindow.total, 2, '纳入首个执行日，排除上线前');
    assert.equal(cutover.receipts.protocolWindow.withTaskId, 1);

    const before = computeWorkflowHealth({ root, date: '2026-12-20' });
    assert.equal(before.receipts.protocolWindow.total, 0);
    assert.equal(before.receipts.protocolWindow.taskIdCoverage, null);
    assert.equal(before.receipts.protocolWindow.handoffCoverage, null);
    assert.doesNotMatch(before.summary.actions.join('\n'), /补齐近七日适用回执/);
    assert.match(renderMarkdown(before), /近七日适用回执 task_id 覆盖率为 —（分母 0 \/ 无数据）/);
  });
});

// ---------------------------------------------------------------- 复核修正（2026-12-20 独立复核）

test('复核修正：占位复核人（待/待定/待复核/待独立复核/待冷启动复核/未复核/待补/无/—/-/空/TODO/TBD/pending/<…>）一律不算独立复核；真实复核人才算', () => {
  const placeholders = [
    '',
    '待',
    '待定',
    '待复核',
    '待独立复核',
    '待冷启动复核',
    '未复核',
    '未验证',
    '待补',
    '无',
    '—',
    '-',
    '空',
    'TODO',
    'TBD',
    'pending',
    '<待定>',
    '待独立复核（等 lead）',
  ];
  for (const placeholder of placeholders) {
    const ledger = [
      '## 问题单目录',
      '',
      '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      `| WF-2026-20 | 占位复核人 | P2 | verifying | docs/经验/踩坑卡-2026-12-20.md | lead / ${placeholder} | 2026-12-21 |`,
      '',
    ].join('\n');
    const { issues } = parseWorkflowLedger(ledger);
    assert.equal(issues.length, 1, `占位用例解析失败：${JSON.stringify(placeholder)}`);
    assert.equal(
      issues[0].independentReview,
      false,
      `占位 reviewer 不应算独立复核：${JSON.stringify(placeholder)}（实际 reviewer=${JSON.stringify(issues[0].reviewer)}）`,
    );
  }
  for (const reviewer of ['gov-review', '复核子代理', 'review-bot', '自测日志（安装器日志+exe 版本实测）']) {
    const ledger = [
      '## 问题单目录',
      '',
      '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      `| WF-2026-21 | 真实复核人 | P2 | closed | docs/经验/踩坑卡-2026-12-20.md | lead / ${reviewer} | 2026-12-21 |`,
      '',
    ].join('\n');
    const { issues } = parseWorkflowLedger(ledger);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].independentReview, true, `真实复核人应算独立复核：${reviewer}`);
  }
  // 修复人=复核人（同名）仍不算独立复核；占位复核人写在详情节也一样
  const samePerson = parseWorkflowLedger(
    [
      '## WF-2026-22 · 同名与详情占位',
      '- **状态**：closed',
      '- **优先级**：P2',
      '- **记录日 / 发现人**：2026-12-19 / lead',
      '- 修复产物：docs/经验/踩坑卡-2026-12-20.md',
      '- 修复人 / 日期：impl / 2026-12-19',
      '- 复核人 / 日期：impl / 2026-12-20',
      '- 关闭日 / 证据：2026-12-20 / docs/汇报/回执-x.md',
      '',
    ].join('\n'),
  ).issues[0];
  assert.equal(samePerson.independentReview, false);
  const detailPlaceholder = parseWorkflowLedger(
    [
      '## WF-2026-23 · 详情占位',
      '- **状态**：closed',
      '- **优先级**：P2',
      '- **记录日 / 发现人**：2026-12-19 / lead',
      '- 修复产物：docs/经验/踩坑卡-2026-12-20.md',
      '- 修复人 / 日期：impl / 2026-12-19',
      '- 复核人 / 日期：待独立复核 / 2026-12-20',
      '- 关闭日 / 证据：2026-12-20 / docs/汇报/回执-x.md',
      '',
    ].join('\n'),
  ).issues[0];
  assert.equal(detailPlaceholder.independentReview, false);
});

test('复核修正：混合占位/真实复核人与产物 → P1/P2/全部独立复核率与 P1/P2 产物率分子分母准确，不出现假绿', () => {
  withTemp((root) => {
    const ledger = [
      '# 工作流问题台账',
      '',
      '## 问题单目录',
      '',
      '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| WF-2026-01 | P1 真实复核+真实产物 | P1 | closed | docs/经验/踩坑卡-2026-12-20.md | lead / gov-review | 2026-12-21 |',
      '| WF-2026-02 | P1 占位复核+占位产物 | P1 | closed | 待补 | lead / 待独立复核 | 2026-12-21 |',
      '| WF-2026-03 | P2 占位复核+占位产物 | P2 | closed | 待补产物 | lead / 待冷启动复核 | 2026-12-21 |',
      '| WF-2026-04 | P2 占位复核+破折号产物 | P2 | closed | — | lead / TODO | 2026-12-21 |',
      '| WF-2026-05 | P2 真实复核+真实产物 | P2 | closed | 检查脚本 | lead / 复核子代理 | 2026-12-21 |',
      '| WF-2026-06 | P2 无复核+模板占位产物 | P2 | closed | 规则 / 模板 / 检查/测试 / 生成器/自动化 / 接受风险（仅 P3） | lead / 无 | 2026-12-21 |',
      '',
    ].join('\n');
    write(root, 'docs/流程/工作流问题台账.md', ledger);
    const result = computeWorkflowHealth({ root, date: DATE });
    const wf = result.workflow;
    assert.equal(wf.issueCount, 6);
    assert.equal(wf.p1Count, 2);
    assert.equal(wf.p1WithArtifact, 1);
    assert.equal(wf.p1ArtifactRate, 0.5);
    assert.equal(wf.p1WithIndependentReview, 1);
    assert.equal(wf.p1ReviewRate, 0.5);
    assert.equal(wf.p2Count, 4);
    assert.equal(wf.p2WithArtifact, 1);
    assert.equal(wf.p2ArtifactRate, 0.25);
    assert.equal(wf.p2WithIndependentReview, 1);
    assert.equal(wf.p2ReviewRate, 0.25);
    assert.equal(wf.reviewedCount, 2);
    assert.equal(wf.issueCount, 6);
    assert.ok(Math.abs(wf.reviewRate - 2 / 6) < 1e-9);

    const byId = Object.fromEntries(wf.issues.map((issue) => [issue.id, issue]));
    assert.equal(byId['WF-2026-02'].hasArtifact, false, '「待补」产物不算产物');
    assert.equal(byId['WF-2026-03'].hasArtifact, false, '「待补产物」不算产物');
    assert.equal(byId['WF-2026-04'].hasArtifact, false, '「—」产物不算产物');
    assert.equal(byId['WF-2026-06'].hasArtifact, false, '模板产物清单照抄不算产物');
    assert.equal(byId['WF-2026-02'].independentReview, false);
    assert.equal(byId['WF-2026-03'].independentReview, false);
    assert.equal(byId['WF-2026-04'].independentReview, false);
    assert.equal(byId['WF-2026-06'].independentReview, false);
    assert.equal(byId['WF-2026-01'].independentReview, true);
    assert.equal(byId['WF-2026-05'].independentReview, true);

    assert.equal(result.summary.status, 'attention');
    assert.match(result.summary.headline, /P1 无修复产物 1 个/);
    assert.match(result.summary.headline, /P1 无独立复核 1 个/);
    assert.match(result.summary.headline, /已关闭 P2 缺产物或独立复核 3 个/);
    assert.match(result.summary.headline, /P2 4 个（有产物 25\.0%、独立复核 25\.0%）/);
    assert.match(result.summary.headline, /全部独立复核 33\.3%（2\/6）/);

    const md = renderMarkdown(result);
    assert.match(md, /P1 有产物率：50\.0%（1\/2）；P1 独立复核率：50\.0%（1\/2）/);
    assert.match(md, /P2 问题数：4；P2 有产物率：25\.0%（1\/4）；P2 独立复核率：25\.0%（1\/4）/);
    assert.match(md, /独立复核（全部问题单）：33\.3%（2\/6）/);
    assert.doesNotMatch(md, /独立复核（全部问题单）：100\.0%/);

    const jsonRun = runCli(root, ['--date', DATE, '--json']);
    assert.equal(jsonRun.status, 0, jsonRun.stdout + jsonRun.stderr);
    const parsed = JSON.parse(jsonRun.stdout);
    assert.equal(parsed.workflow.p1ReviewRate, 0.5);
    assert.equal(parsed.workflow.p2ArtifactRate, 0.25);
    assert.equal(parsed.workflow.p2ReviewRate, 0.25);
    assert.equal(parsed.workflow.reviewedCount, 2);
    assert.equal(parsed.workflow.reviewRate, 2 / 6);
  });
});

test('复核修正：任务卡 owner/executor/acceptance 占位值（待定/待派（…）/—/待补）不算完整', () => {
  withTemp((root) => {
    write(
      root,
      'docs/任务卡/T-20261220-01-ok.md',
      taskCard({ id: 'T-20261220-01', executor: 'impl-agent（子代理，D7，已登记）' }),
    );
    write(root, 'docs/任务卡/T-20261220-02-owner.md', taskCard({ id: 'T-20261220-02', owner: '待定' }));
    write(
      root,
      'docs/任务卡/T-20261220-03-executor.md',
      taskCard({
        id: 'T-20261220-03',
        executor: '待派（实现子代理，按 D7 临时回退并登记）',
      }),
    );
    write(root, 'docs/任务卡/T-20261220-04-dash.md', taskCard({ id: 'T-20261220-04', executor: '—' }));
    write(root, 'docs/任务卡/T-20261220-05-acceptance.md', taskCard({ id: 'T-20261220-05', acceptance: '待补' }));
    write(root, 'docs/任务卡/T-20261220-06-todo.md', taskCard({ id: 'T-20261220-06', owner: 'TODO' }));

    const result = computeWorkflowHealth({ root, date: DATE });
    assert.equal(result.taskCards.total, 6);
    assert.equal(result.taskCards.complete, 1, '只有带真实 owner/executor/acceptance 的卡算完整');
    assert.equal(result.taskCards.completeRate, 1 / 6);
    assert.equal(result.taskCards.incompleteCount, 5);
    const missingByFile = Object.fromEntries(
      result.taskCards.incomplete.map((item) => [item.file.split('/').pop(), item.missing]),
    );
    assert.deepEqual(missingByFile['T-20261220-02-owner.md'], ['owner']);
    assert.deepEqual(missingByFile['T-20261220-03-executor.md'], ['executor']);
    assert.deepEqual(missingByFile['T-20261220-04-dash.md'], ['executor']);
    assert.deepEqual(missingByFile['T-20261220-05-acceptance.md'], ['acceptance']);
    assert.deepEqual(missingByFile['T-20261220-06-todo.md'], ['owner']);
    assert.equal(
      result.taskCards.items.find((item) => item.id === 'T-20261220-01').complete,
      true,
      '真实 executor 带括注说明（子代理，D7，已登记）仍算完整',
    );
  });
});

test('P3 复核修正：isClosedStatus 只认明确关闭词；未关闭 / not done / not closed / 待关闭等不算 closed', () => {
  for (const status of [
    'closed',
    'CLOSED',
    'done',
    'completed',
    '已关闭',
    '已解决',
    '已完成',
    '已修复',
    'closed（已验证）',
    '**已关闭**',
  ]) {
    assert.equal(isClosedStatus(status), true, `应判 closed：${status}`);
  }
  for (const status of [
    '未关闭',
    '未完成',
    '未解决',
    'not done',
    'not closed',
    'not completed',
    'unclosed',
    'pending',
    'verifying',
    '待关闭',
    '进行中',
    'open',
    '',
  ]) {
    assert.equal(isClosedStatus(status), false, `不应判 closed：${status}`);
  }
});

test('P3 复核修正：合成台账状态「未关闭」「not done」不计入 closed/关闭天数；明确 closed 才计', () => {
  const ledger = [
    '## 问题单目录',
    '',
    '| WF 编号 | 一句话问题 | 级别 | 状态 | 修复产物/验证 | 负责/复核人 | 复查日 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| WF-2026-31 | 未关闭 | P2 | 未关闭 | docs/经验/踩坑卡-2026-12-20.md | lead / gov-review | 2026-12-21 |',
    '| WF-2026-32 | not done | P2 | not done | docs/经验/踩坑卡-2026-12-20.md | lead / gov-review | 2026-12-21 |',
    '| WF-2026-33 | 真关闭 | P2 | closed | docs/经验/踩坑卡-2026-12-20.md | lead / gov-review | 2026-12-21 |',
    '',
  ].join('\n');
  const { issues } = parseWorkflowLedger(ledger);
  assert.equal(issues.length, 3);
  const byId = Object.fromEntries(issues.map((issue) => [issue.id, issue]));
  assert.equal(byId['WF-2026-31'].closed, false);
  assert.equal(byId['WF-2026-32'].closed, false);
  assert.equal(byId['WF-2026-33'].closed, true);
  assert.equal(byId['WF-2026-31'].status, '未关闭');
  assert.equal(byId['WF-2026-32'].status, 'not done');
});
