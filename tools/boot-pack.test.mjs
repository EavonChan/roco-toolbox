/**
 * `tools/boot-pack.mjs` 自测（T-20261220-01；覆盖 AC-01–AC-04 + 换行/幂等/排序/截断/CLI 选项）。
 *
 * 跑法：`node --test tools/boot-pack.test.mjs`
 * 全部用 node:test + assert + os.tmpdir() 临时 fixture；每个用例结束清理临时目录。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RECAP_QUESTIONS,
  REL,
  classifyDecisionStatus,
  countLines,
  estimateTokens,
  normalizeText,
  parseDecisionTable,
  parseSnapshot,
} from './boot-pack.mjs';

const SCRIPT = fileURLToPath(new URL('./boot-pack.mjs', import.meta.url));
const BOOT_REL = REL.bootPack;
const BOARD_REL = REL.taskBoard;

function makeFixture(t, prefix = 'boot-pack-') {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function writeRel(root, rel, content) {
  const full = join(root, ...rel.split('/'));
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
  return full;
}

function readRel(root, rel) {
  return readFileSync(join(root, ...rel.split('/')), 'utf8');
}

function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    cwd: options.cwd ?? tmpdir(),
    timeout: 120000,
  });
  if (result.error) throw result.error;
  return result;
}

function taskCard({
  id,
  title,
  state = 'ready',
  priority = 'P2',
  owner = 'lead',
  executor = 'agent-a',
  nextCheck = '2026-12-21',
  updated = '2026-12-20',
  acceptance = 'docs/验收/示例.md',
  branch = 'feat/example',
  omit = [],
  extra = [],
  body = '',
}) {
  const fields = [
    ['id', id],
    ['title', title],
    ['type', 'M'],
    ['state', state],
    ['priority', priority],
    ['owner', owner],
    ['executor', executor],
    ['branch', branch],
    ['acceptance', acceptance],
    ['created', '2026-12-20'],
    ['updated', updated],
    ['next_check', nextCheck],
  ];
  const lines = ['---'];
  for (const [key, value] of fields) {
    if (omit.includes(key) || value === null || value === undefined) continue;
    lines.push(`${key}: ${value}`);
  }
  for (const line of extra) lines.push(line);
  lines.push('---', '');
  return `${lines.join('\n')}${body}`;
}

function writePending(root, rows) {
  const content = [
    '# 待决策',
    '',
    '| 编号 | 问题 | 我的建议 | 选项 | 状态 |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
  writeRel(root, REL.pending, content);
}

function writeSimpleSnapshot(
  root,
  { updated = '2026-12-20', baseline = 'origin/test@abc1234', label = '当前快照' } = {},
) {
  writeRel(
    root,
    REL.snapshot,
    [
      '# 测试项目现状',
      '',
      `> 最后更新：${updated}`,
      '> 读法：测试 fixture',
      '',
      `## ${label}`,
      `- 基线：${baseline}`,
      '- 单测：12 通过',
      '',
      '## 这是什么',
      '测试项目用来验证开工包生成器。',
      '',
    ].join('\n'),
  );
}

/** AC-01 标准 fixture：2 张卡（不同状态/owner/executor）+ 1 条 open 待决策 + 现状/决策各 1 条。 */
function buildNormalFixture(t) {
  const root = makeFixture(t, 'boot-pack-ac01-');
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-01-login.md`,
    taskCard({
      id: 'T-20261220-01',
      title: '实现登录重试',
      state: 'running',
      priority: 'P2',
      owner: 'lead',
      executor: 'agent-a',
      nextCheck: '2026-12-21',
      acceptance: 'node --test auth.test.mjs',
      body: [
        '# T-20261220-01 · 实现登录重试',
        '',
        '## 下一步（可直接执行）',
        '1. 先写重试失败的测试',
        '2. 再改实现',
        '',
        '## 未决',
        '- 无',
        '',
      ].join('\n'),
    }),
  );
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-02-guide.md`,
    taskCard({
      id: 'T-20261220-02',
      title: '补充导出说明',
      state: 'ready',
      priority: 'P1',
      owner: 'brian',
      executor: 'agent-b',
      nextCheck: '2026-12-22',
      acceptance: 'docs/验收/导出说明.md#ac-1',
      body: ['# T-20261220-02 · 补充导出说明', '', '## 验收', '- node --test export.test.mjs', ''].join('\n'),
    }),
  );
  writePending(root, [
    '| Q-20261220-01 | 是否现在发布 | 建议先验证再发 | A 现在发（推荐）, B 等验证 | 🔵 等你 |',
    '| Q-20261220-02 | 已关闭项 | 已处理 | A, B | 🟢 已关闭 |',
  ]);
  writeSimpleSnapshot(root);
  writeRel(
    root,
    REL.decisions,
    [
      '# 决策记录',
      '',
      '## 2026-12-19 10:00 · 旧决定：使用方案甲',
      '- **决定**：采用方案甲',
      '- **替代**：方案丙被否',
      '- **为什么**：甲的维护成本更低',
      '',
      '## 2026-12-20 09:30 · 新决定：改用方案乙',
      '- **决定**：改用方案乙',
      '- **替代**：方案甲被否',
      '- **为什么**：乙能覆盖中文路径',
      '',
    ].join('\n'),
  );
  return root;
}

test('AC-01 正常生成：两卡/待决策/现状/决策/下一步 3 件/复述 7 问齐全，头部与行数正确', (t) => {
  const root = buildNormalFixture(t);
  const run = runCli(['--root', root]);
  assert.equal(run.status, 0, `生成应 exit 0；stderr=${run.stderr}`);
  assert.match(run.stdout, /已生成：docs\/项目记忆\/开工包\.md/);
  assert.match(run.stdout, /已生成：docs\/项目记忆\/任务看板\.md/);

  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  const bootLines = countLines(boot);
  assert.ok(bootLines <= 150, `开工包 ${bootLines} 行，应 ≤150`);
  assert.ok(boot.includes('生成物，勿手改；重跑 node tools/boot-pack.mjs'));
  assert.ok(board.includes('生成物，勿手改；重跑 node tools/boot-pack.mjs'));

  // 两张卡的字段（在开工包 + 看板都能找到对应 ID/标题/状态/owner/executor/next_check）。
  for (const text of [boot, board]) {
    for (const needle of [
      'T-20261220-01',
      '实现登录重试',
      'running',
      'lead',
      'agent-a',
      '2026-12-21',
      'T-20261220-02',
      '补充导出说明',
      'ready',
      'brian',
      'agent-b',
      '2026-12-22',
    ]) {
      assert.ok(text.includes(needle), `生成物应包含 ${needle}`);
    }
  }

  // 下一步：正文「## 下一步」首条；无下一步时 acceptance 兜底。
  assert.ok(boot.includes('先写重试失败的测试'), '应从 ## 下一步 取首条');
  assert.ok(!boot.includes('再改实现'), '只取首条，不把第二条塞进表');
  assert.ok(boot.includes('验收：docs/验收/导出说明.md#ac-1'), '无下一步应回退到验收指针');

  // 状态摘要。
  assert.match(boot, /状态摘要：在跑 1 · 待办 1 · 复核 0 · 阻塞 0/);
  assert.match(board, /合计 2/);

  // 待拍板：只列 open 项。
  assert.ok(boot.includes('Q-20261220-01'));
  assert.ok(boot.includes('是否现在发布'));
  assert.ok(boot.includes('🔵 等你'));
  assert.ok(!boot.includes('Q-20261220-02'), '已关闭项不应进入开工包待拍板');
  assert.match(boot, /## 3\. 待拍板[\s\S]*?\n\|\s*Q-20261220-01\s*\|/);

  // 现状快照 / 决策最近项（日期新的在前）。
  assert.ok(boot.includes('origin/test@abc1234'));
  assert.ok(boot.includes('测试项目用来验证开工包生成器'));
  const idxNew = boot.indexOf('新决定：改用方案乙');
  const idxOld = boot.indexOf('旧决定：使用方案甲');
  assert.ok(idxNew >= 0 && idxOld >= 0 && idxNew < idxOld, '最近决策应按日期倒序');
  assert.ok(boot.includes('乙能覆盖中文路径'));

  // 下一步 3 件：2 张卡 + 1 条待拍板。
  const nextSection = boot.split('## 6. 下一步 3 件')[1].split('## 7.')[0];
  const numbered = nextSection.split('\n').filter((line) => /^\d+\.\s/.test(line));
  assert.equal(numbered.length, 3, `下一步应 3 条，实际：\n${nextSection}`);
  assert.ok(numbered[0].includes('T-20261220-01') && numbered[0].includes('验收 node --test auth.test.mjs'));
  assert.ok(numbered[1].includes('T-20261220-02'));
  assert.ok(numbered[2].includes('Q-20261220-01'));

  // 标准指针 + 复述 7 问。
  for (const pointer of [
    'docs/任务卡/',
    'docs/方案/',
    'docs/验收/',
    'docs/流程/规则索引.md',
    'docs/经验/README.md',
    'docs/项目记忆/历史/',
    'docs/项目记忆/任务看板.md',
    'docs/流程/新项目启动包/开工包.template.md',
  ]) {
    assert.ok(boot.includes(pointer), `标准指针缺 ${pointer}`);
  }
  const recapSection = boot.split('## 8. 复述题')[1];
  const recapLines = recapSection.split('\n').filter((line) => /^\d+\.\s/.test(line));
  assert.equal(recapLines.length, 7);
  assert.deepEqual(
    recapLines.map((line) => line.replace(/^\d+\.\s/, '')),
    [...RECAP_QUESTIONS],
  );
  // 输出统一 LF、无 BOM。
  assert.ok(!boot.includes('\r') && !board.includes('\r'));
  assert.notEqual(boot.charCodeAt(0), 0xfeff);
  assert.notEqual(board.charCodeAt(0), 0xfeff);
});

test('AC-02 --check：新鲜 exit 0；手改生成物 exit 1、指出重跑且不回写；缺失输出 exit 1', (t) => {
  const root = buildNormalFixture(t);

  // 未生成时 --check：缺失 exit 1，且不创建输出目录（不写）。
  const before = runCli(['--root', root, '--check']);
  assert.equal(before.status, 1, '未生成时 --check 应 exit 1');
  assert.match(before.stdout, /重跑 node tools\/boot-pack\.mjs/);
  assert.match(before.stdout, /生成物不存在/);
  assert.equal(existsSync(join(root, ...BOOT_REL.split('/'))), false, '--check 不得写出开工包');
  assert.equal(existsSync(join(root, ...BOARD_REL.split('/'))), false, '--check 不得写出看板');

  assert.equal(runCli(['--root', root]).status, 0);
  const bootPath = join(root, ...BOOT_REL.split('/'));
  const boardPath = join(root, ...BOARD_REL.split('/'));
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);

  const fresh = runCli(['--root', root, '--check']);
  assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
  assert.match(fresh.stdout, /最新/);
  assert.ok(!/过期/.test(fresh.stdout));

  // 手改开工包一个字符：过期 exit 1；--check 不覆盖手改文件。
  const handEdited = boot.replace('一页现状', '一页现壮');
  assert.notEqual(handEdited, boot);
  writeFileSync(bootPath, handEdited, 'utf8');
  const stale = runCli(['--root', root, '--check']);
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /重跑 node tools\/boot-pack\.mjs/);
  assert.match(stale.stdout, /过期或缺失/);
  assert.match(stale.stdout, /开工包\.md：内容与源文件不一致/);
  assert.equal(readFileSync(bootPath, 'utf8'), handEdited, '--check 不得写回生成物');

  // 写模式重跑会恢复生成物；再手改看板一个字符，同样过期。
  assert.equal(runCli(['--root', root]).status, 0);
  assert.equal(readRel(root, BOOT_REL), boot);
  writeFileSync(boardPath, `${board}\n手改`, 'utf8');
  const staleBoard = runCli(['--root', root, '--check']);
  assert.equal(staleBoard.status, 1);
  assert.match(staleBoard.stdout, /任务看板\.md：内容与源文件不一致/);
  assert.equal(readRel(root, BOARD_REL), `${board}\n手改`);
});

test('AC-02 换行/编码：CRLF 与 BOM 输入可解析；CRLF 生成物 --check 不过期；输出无 BOM + LF', (t) => {
  const root = makeFixture(t, 'boot-pack-crlf-');
  const card = taskCard({
    id: 'T-20261220-01',
    title: '中文路径与换行',
    state: 'running',
    owner: 'lead',
    executor: 'agent-crlf',
    body: '## 下一步\n- 检查 CRLF 读取\n',
  });
  // 任务卡写成 BOM + CRLF。
  writeRel(root, `${REL.taskDir}/T-20261220-01-crlf.md`, `\uFEFF${card.replace(/\n/g, '\r\n')}`);
  writePending(root, ['| Q-20261220-01 | 中文问题 | 中文建议 | A（推荐）, B | 🔵 等你 |']);
  writeSimpleSnapshot(root);
  writeRel(
    root,
    REL.decisions,
    '\uFEFF# 决策记录\r\n\r\n## 2026-12-20 09:30 · 中文决定\r\n- **决定**：按中文路径处理\r\n- **替代**：无\r\n',
  );

  assert.equal(runCli(['--root', root]).status, 0);
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  assert.ok(boot.includes('中文路径与换行') && boot.includes('检查 CRLF 读取'));
  assert.ok(boot.includes('Q-20261220-01') && board.includes('agent-crlf'));
  assert.ok(!boot.includes('\r') && !board.includes('\r'), '生成物应为 LF');
  assert.notEqual(boot.charCodeAt(0), 0xfeff);
  assert.notEqual(board.charCodeAt(0), 0xfeff);

  // 模拟 git checkout autocrlf 把生成物转成 CRLF（其中一份还带 BOM）：--check 仍应新鲜。
  writeFileSync(join(root, ...BOOT_REL.split('/')), boot.replace(/\n/g, '\r\n'), 'utf8');
  writeFileSync(
    join(root, ...BOARD_REL.split('/')),
    `\uFEFF${board.replace(/\n/g, '\r\n')}`,
    'utf8',
  );
  const check = runCli(['--root', root, '--check']);
  assert.equal(check.status, 0, `CRLF/BOM 不应导致误报：${check.stdout}${check.stderr}`);

  // 写模式会把 CRLF 归一成 LF 落盘。
  assert.equal(runCli(['--root', root]).status, 0);
  assert.ok(!readRel(root, BOOT_REL).includes('\r'));
  assert.ok(!readRel(root, BOARD_REL).includes('\r'));
});

test('AC-03 空输入：无 docs/任务卡/待决策/现状/决策也安全空状态；生成后 --check 0', (t) => {
  const root = makeFixture(t, 'boot-pack-empty-');
  const missingCheck = runCli(['--root', root, '--check']);
  assert.equal(missingCheck.status, 1, '空目录且未生成：--check 有定义地 exit 1');
  assert.equal(existsSync(join(root, 'docs')), false, '--check 不创建 docs');

  const gen = runCli(['--root', root]);
  assert.equal(gen.status, 0, gen.stderr);
  assert.equal(gen.stderr.trim(), '', '空输入不是错误，不应有警告');
  assert.ok(existsSync(join(root, ...BOOT_REL.split('/'))));
  assert.ok(existsSync(join(root, ...BOARD_REL.split('/'))));
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  assert.ok(countLines(boot) <= 150);
  assert.ok(boot.includes('生成物，勿手改；重跑 node tools/boot-pack.mjs'));
  assert.match(boot, /状态摘要：在跑 0 · 待办 0 · 复核 0 · 阻塞 0 · 完成 0 · 取消 0 · 状态非法 0 · 合计 0/);
  assert.ok(boot.includes('无（docs/任务卡/ 缺失或为空）'));
  assert.ok(boot.includes('无（docs/待决策.md 缺失）'));
  assert.ok(boot.includes('无（docs/项目记忆/现状.md 缺失）'));
  assert.ok(boot.includes('无（docs/项目记忆/决策.md 缺失）'));
  assert.ok(board.includes('合计 0') && board.includes('无（docs/任务卡/ 缺失或为空）'));
  // 7 问仍在，且下一步 3 个槽位有可执行占位。
  assert.equal(boot.split('## 8. 复述题')[1].split('\n').filter((l) => /^\d+\.\s/.test(l)).length, 7);
  assert.equal(
    boot.split('## 6. 下一步 3 件')[1].split('## 7.')[0].split('\n').filter((l) => /^\d+\.\s/.test(l)).length,
    3,
  );

  const fresh = runCli(['--root', root, '--check']);
  assert.equal(fresh.status, 0, fresh.stdout);
  assert.match(fresh.stdout, /最新/);
});

test('AC-04 负例/非法卡：缺 owner、非法 state、缺验收、无 frontmatter 均保留并警告/标记，不伪造状态', (t) => {
  const root = makeFixture(t, 'boot-pack-bad-');
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-01-good.md`,
    taskCard({
      id: 'T-20261220-01',
      title: '正常卡',
      state: 'running',
      priority: 'P1',
      owner: 'lead',
      executor: 'agent-good',
      nextCheck: '2026-12-21',
      body: '## 下一步\n- 正常继续\n',
    }),
  );
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-02-no-owner.md`,
    taskCard({
      id: 'T-20261220-02',
      title: '缺 owner 的卡',
      state: 'ready',
      priority: 'P1',
      omit: ['owner'],
      executor: 'agent-no-owner',
    }),
  );
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-03-bad-state.md`,
    taskCard({
      id: 'T-20261220-03',
      title: '状态写错的卡',
      state: 'doing',
      priority: 'P1',
      owner: 'lead',
      executor: 'agent-bad-state',
    }),
  );
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-04-no-acceptance.md`,
    taskCard({
      id: 'T-20261220-04',
      title: '没有验收命令的卡',
      state: 'blocked',
      priority: 'P2',
      owner: 'lead',
      executor: 'agent-no-acceptance',
      omit: ['acceptance'],
      body: '# T-20261220-04 · 没有验收命令的卡\n\n只有目标，没有验收/下一步/未决。\n',
    }),
  );
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-05-broken.md`,
    '# 只有标题的坏卡\n\n没有 frontmatter，也没有任何字段。\n',
  );
  writePending(root, []);
  writeSimpleSnapshot(root);

  const gen = runCli(['--root', root]);
  assert.equal(gen.status, 0, '有非法卡也不崩、不拒绝生成');
  const combined = `${gen.stdout}\n${gen.stderr}`;
  for (const needle of [
    'T-20261220-02',
    '缺 owner',
    'T-20261220-03',
    '非法 state「doing」',
    'T-20261220-04',
    '缺 acceptance/验收命令',
    'T-20261220-05-broken',
    '缺 YAML frontmatter',
  ]) {
    assert.ok(combined.includes(needle), `警告/输出应包含：${needle}\n${combined}`);
  }

  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  // 5 张卡全部保留（含完全无 frontmatter 的坏卡），没被静默丢掉。
  for (const id of ['T-20261220-01', 'T-20261220-02', 'T-20261220-03', 'T-20261220-04', 'T-20261220-05-broken']) {
    assert.ok(boot.includes(id), `开工包不应丢卡 ${id}`);
    assert.ok(board.includes(id), `看板不应丢卡 ${id}`);
  }
  // 缺 owner 显示 ⚠缺失（不伪造 owner）；非法 state 保留原值并标 ⚠非法。
  assert.match(board, /\| T-20261220-02 \| 缺 owner 的卡 \| ready \| P1 \| ⚠缺失 \| agent-no-owner \|/);
  assert.match(board, /\| T-20261220-03 \| 状态写错的卡 \| doing（⚠非法） \| P1 \|/);
  assert.match(board, /\| T-20261220-04 \| 没有验收命令的卡 \| blocked \| P2 \| lead \| agent-no-acceptance \|/);
  assert.ok(!board.includes('| T-20261220-02 | 缺 owner 的卡 | ready | P1 | lead |'), '不得伪造 owner=lead');
  assert.ok(board.includes('缺 acceptance/验收命令'));
  assert.ok(board.includes('只有标题的坏卡'));
  assert.match(board, /数据警告 4 张/);
  assert.match(boot, /数据警告 4 张/);
  assert.ok(boot.includes('⚠ 数据警告（4）'));

  // --json 中警告可解析、计数真实。
  const jsonRun = runCli(['--root', root, '--json']);
  assert.equal(jsonRun.status, 0);
  const data = JSON.parse(jsonRun.stdout);
  assert.equal(data.ok, true);
  assert.equal(data.summary.total, 5);
  assert.equal(data.summary.warningCards, 4);
  assert.equal(data.summary.invalidState, 2, 'doing + 缺 state 两张');
  assert.ok(data.warnings.some((w) => w.includes('T-20261220-02') && w.includes('缺 owner')));
  assert.ok(data.warnings.some((w) => w.includes('T-20261220-03') && w.includes('非法 state「doing」')));
  assert.ok(data.warnings.some((w) => w.includes('T-20261220-04') && w.includes('缺 acceptance/验收命令')));
});

test('行数上限：220 张任务 + 40 条 open 待决策时开工包截断到 ≤150 行 / ≤8k token 且警告，看板不丢卡', (t) => {
  const root = makeFixture(t, 'boot-pack-limit-');
  for (let i = 1; i <= 220; i += 1) {
    const id = `T-20261220-${String(i).padStart(3, '0')}`;
    const states = ['ready', 'running', 'done'];
    writeRel(
      root,
      `${REL.taskDir}/${id}-bulk.md`,
      taskCard({
        id,
        title: `批量任务 ${i}：带一段足够长的标题验证截断与一页上限`,
        state: states[i % 3],
        priority: `P${(i % 3) + 1}`,
        owner: 'lead',
        executor: `agent-${i}`,
        nextCheck: `2026-12-${String((i % 20) + 1).padStart(2, '0')}`,
        acceptance: `node --test tools/boot-pack-bulk-${i}.test.mjs`,
      }),
    );
  }
  writePending(
    root,
    Array.from({ length: 40 }, (_, idx) => {
      const n = String(idx + 1).padStart(2, '0');
      return `| Q-20261220-${n} | 待拍板问题 ${n}：这是一条足够长的问题描述用于触发截断 | 建议 ${n} | A 方案（推荐）, B 方案 | 🔵 等你 |`;
    }),
  );
  writeSimpleSnapshot(root, { baseline: 'origin/test@limit-test' });
  // 写一大段现状，确认快照只节选前几条。
  const extras = Array.from({ length: 30 }, (_, idx) => `- 额外现状 ${idx + 1}：不应整篇照抄进开工包`).join('\n');
  writeRel(
    root,
    REL.snapshot,
    [
      '# 超大现状',
      '',
      '> 最后更新：2026-12-20',
      '',
      '## 当前快照',
      '- 首条基线：limit',
      extras,
      '',
      '## 1. 版本 / 分支 / 环境',
      '- 基线一：origin/test@limit-test',
      '- 基线二：origin/release 未发版',
      '- 基线三：测试站/正式站未变更',
      '- 基线四：工具链 limit',
      '',
      '## 4. 最近决定（完整见 docs/项目记忆/决策.md）',
      '- 12-20：决定一：保持单一来源',
      '- 12-20：决定二：不伪造状态',
      '- 12-20：决定三：先验证再发布',
      '- 12-20：决定四：警告不阻断',
      '- 12-20：决定五：独立复核',
      '',
    ].join('\n'),
  );

  const gen = runCli(['--root', root]);
  assert.equal(gen.status, 0, gen.stderr);
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  const bootLines = countLines(boot);
  assert.ok(bootLines <= 150, `开工包应 ≤150 行，实际 ${bootLines}`);
  assert.ok(estimateTokens(boot) <= 8000, `粗估 token 应 ≤8000，实际 ${estimateTokens(boot)}`);
  assert.match(boot, /截断/);
  assert.match(boot, /150 行 \/ 约 8k token/);
  assert.match(boot, /任务表仅显示前 \d+\/220 张/);
  assert.match(boot, /待拍板仅显示前 \d+\/40 条/);
  assert.match(boot, /现状快照仅节选 \d+\/31 条/);
  assert.match(boot, /基线节选（版本 \/ 分支 \/ 环境）/);
  assert.match(boot, /最近决定摘要/);
  // 汇总仍反映全量源文件，而不是截断后的行数。
  assert.match(boot, /合计 220/);
  assert.match(boot, /在跑 74/);
  assert.ok(boot.includes('T-20261220-'));
  // 一页的关键部分不能因为截断丢失。
  assert.ok(boot.includes('## 8. 复述题'));
  assert.ok(boot.includes('## 7. 按需读的指针'));
  assert.equal(boot.split('## 8. 复述题')[1].split('\n').filter((l) => /^\d+\.\s/.test(l)).length, 7);
  assert.equal(
    boot.split('## 6. 下一步 3 件')[1].split('## 7.')[0].split('\n').filter((l) => /^\d+\.\s/.test(l)).length,
    3,
  );
  // 看板不截断：220 张卡全部在。
  const boardRows = board.split('\n').filter((line) => /^\|\s*T-20261220-\d{3}\s*\|/.test(line));
  assert.equal(boardRows.length, 220);
  assert.ok(board.includes('T-20261220-220'));
  assert.equal(readRel(root, BOARD_REL), board);
  // 截断后的生成物仍然是新鲜的（幂等、--check 0）。
  const check = runCli(['--root', root, '--check']);
  assert.equal(check.status, 0, check.stdout);
});

test('幂等：重复运行输出字节一致且第二次不改写；--check 保持 0', (t) => {
  const root = buildNormalFixture(t);
  assert.equal(runCli(['--root', root]).status, 0);
  const boot1 = readFileSync(join(root, ...BOOT_REL.split('/')));
  const board1 = readFileSync(join(root, ...BOARD_REL.split('/')));
  const second = runCli(['--root', root]);
  assert.equal(second.status, 0);
  assert.match(second.stdout, /已是最新（未改写）：docs\/项目记忆\/开工包\.md/);
  const boot2 = readFileSync(join(root, ...BOOT_REL.split('/')));
  const board2 = readFileSync(join(root, ...BOARD_REL.split('/')));
  assert.ok(boot1.equals(boot2), '开工包两次输出应字节一致');
  assert.ok(board1.equals(board2), '看板两次输出应字节一致');
  assert.equal(runCli(['--root', root, '--check']).status, 0);
});

test('排序与下一步兜底：状态优先、同状态按 priority；正文首条/未决/验收指针', (t) => {
  const root = makeFixture(t, 'boot-pack-sort-');
  const cards = [
    { id: 'T-20261220-01', title: '甲：ready P1', state: 'ready', priority: 'P1', nextCheck: '2026-12-20', body: '## 下一步\n- 甲首条动作\n- 甲第二条动作\n' },
    { id: 'T-20261220-02', title: '乙：running P2', state: 'running', priority: 'P2', nextCheck: '2026-12-21', body: '## 未决\n- 等接口评审结论\n' },
    { id: 'T-20261220-03', title: '丙：running P1', state: 'running', priority: 'P1', nextCheck: '2026-12-22', body: '## 下一步\n1. 丙首条动作\n2. 丙第二条动作\n' },
    { id: 'T-20261220-04', title: '丁：review P3', state: 'review', priority: 'P3', nextCheck: '2026-12-20', acceptance: 'docs/验收/丁.md#ac-9', body: '# 丁\n\n无下一步无未决，只有验收指针。\n' },
  ];
  for (const c of cards) {
    writeRel(
      root,
      `${REL.taskDir}/${c.id}.md`,
      taskCard({ ...c, owner: 'lead', executor: `agent-${c.id.slice(-2)}`, acceptance: c.acceptance ?? 'docs/验收/示例.md' }),
    );
  }
  writePending(root, []);
  writeSimpleSnapshot(root);
  assert.equal(runCli(['--root', root]).status, 0);
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  const table = board.split('|---|---|---|---|---|---|---|')[1];
  const order = [...table.matchAll(/^\|\s*(T-[0-9-]+)\s*\|/gm)].map((m) => m[1]);
  assert.deepEqual(order, ['T-20261220-03', 'T-20261220-02', 'T-20261220-04', 'T-20261220-01']);
  // 开工包表同序。
  const bootOrder = [...boot.matchAll(/^\|\s*(T-[0-9-]+)\s*\|/gm)].map((m) => m[1]);
  assert.deepEqual(bootOrder.slice(0, 4), ['T-20261220-03', 'T-20261220-02', 'T-20261220-04', 'T-20261220-01']);
  // 下一步取首条；未决兜底；验收指针兜底。
  assert.ok(boot.includes('丙首条动作'));
  assert.ok(!boot.includes('丙第二条动作'));
  assert.ok(boot.includes('甲首条动作'));
  assert.ok(!boot.includes('甲第二条动作'));
  assert.ok(boot.includes('等接口评审结论'));
  assert.ok(boot.includes('验收：docs/验收/丁.md#ac-9'));
});

test('待决策解析：重复编号后者覆盖、同一行两条脏数据、🟢/🔵/🟡 状态分类', () => {
  const raw = [
    '| 编号 | 问题 | 我的建议 | 选项 | 状态 |',
    '| --- | --- | --- | --- | --- |',
    '| Q-1 | 先开后关的问题 | 旧建议 | A, B | 🔵 等你 |',
    '| Q-2 | 合并行甲 | 🟢 12-06 已清 || Q-3 | 合并行乙 | 已上正式站 | A 现在验（推荐）, B 等下一班 | 🔵 等你 |',
    '| Q-4 | 已关闭项 | 已定 | A, B | 🟢 12-06 已定 |',
    '| Q-1 | 已关闭覆盖 | 已处理 | A, B | 🟢 已关闭 |',
    '',
    '## 另一张模板表',
    '| 编号 | 日期 | 一句话问题 | 选项（推荐第一） | 影响/不做的后果 | 等谁/已等天数 | 状态 |',
    '|---|---|---|---|---|---|---|',
    '| Q-20261220-05 | 2026-12-20 | 模板待定问题 | A（推荐）/ B | 会阻塞发布 | 用户 / 3 | open |',
    '| Q-20261220-06 | 2026-12-19 | 模板已关闭 | A | 无 | 用户 / 1 | closed |',
  ].join('\n');
  const records = parseDecisionTable(raw);
  assert.deepEqual(records.map((r) => r.id), ['Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-20261220-05', 'Q-20261220-06']);
  const byId = Object.fromEntries(records.map((r) => [r.id, r]));
  assert.equal(byId['Q-1'].statusKind, 'closed', '后出现的 🟢 覆盖早期 open');
  assert.equal(byId['Q-1'].question, '已关闭覆盖');
  assert.equal(byId['Q-2'].statusKind, 'closed', '缺状态列时从 🟢 兜底判定');
  assert.equal(byId['Q-3'].statusKind, 'open');
  assert.equal(byId['Q-3'].question, '合并行乙');
  assert.equal(byId['Q-3'].options, 'A 现在验（推荐）, B 等下一班');
  assert.equal(byId['Q-4'].statusKind, 'closed');
  assert.equal(byId['Q-20261220-05'].statusKind, 'open');
  assert.equal(byId['Q-20261220-05'].question, '模板待定问题');
  assert.equal(byId['Q-20261220-05'].options, 'A（推荐）/ B');
  assert.equal(byId['Q-20261220-05'].wait, '用户 / 3');
  assert.equal(byId['Q-20261220-05'].impact, '会阻塞发布');
  assert.equal(byId['Q-20261220-06'].statusKind, 'closed');
  assert.equal(classifyDecisionStatus('🔵 等你'), 'open');
  assert.equal(classifyDecisionStatus('🟡 进行中（等朋友）'), 'open');
  assert.equal(classifyDecisionStatus('⚪ 待回传'), 'open');
  assert.equal(classifyDecisionStatus('🟢 已定'), 'closed');
  assert.equal(classifyDecisionStatus('open'), 'open');
  assert.equal(classifyDecisionStatus('closed'), 'closed');
  assert.equal(classifyDecisionStatus('???'), 'unknown');
});

test('--json / --stdout：JSON 可解析、stdout 不写文件；--check --json 过期 exit 1', (t) => {
  const root = buildNormalFixture(t);
  const stdoutRun = runCli(['--root', root, '--stdout', '--json']);
  assert.equal(stdoutRun.status, 0, stdoutRun.stderr);
  const printed = JSON.parse(stdoutRun.stdout);
  assert.equal(printed.ok, true);
  assert.equal(printed.mode, 'stdout');
  assert.equal(printed.files.length, 2);
  assert.equal(printed.files[0].path, BOOT_REL);
  assert.equal(printed.files[1].path, BOARD_REL);
  assert.ok(printed.outputs[BOOT_REL].includes('生成物，勿手改；重跑 node tools/boot-pack.mjs'));
  assert.ok(printed.outputs[BOARD_REL].includes('T-20261220-02'));
  assert.equal(existsSync(join(root, ...BOOT_REL.split('/'))), false, '--stdout 不写开工包');
  assert.equal(existsSync(join(root, ...BOARD_REL.split('/'))), false, '--stdout 不写看板');

  const plainStdout = runCli(['--root', root, '--stdout']);
  assert.equal(plainStdout.status, 0);
  assert.ok(plainStdout.stdout.startsWith('# 开工包'));
  assert.ok(plainStdout.stdout.includes('## 8. 复述题'));
  assert.equal(existsSync(join(root, ...BOOT_REL.split('/'))), false);
  assert.equal(existsSync(join(root, ...BOARD_REL.split('/'))), false);

  const writeJson = runCli(['--root', root, '--json']);
  assert.equal(writeJson.status, 0);
  const written = JSON.parse(writeJson.stdout);
  assert.equal(written.mode, 'write');
  assert.equal(written.ok, true);
  assert.ok(written.files.every((f) => f.action === 'written'));
  assert.ok(written.files[0].lines <= 150);
  assert.ok(existsSync(join(root, ...BOOT_REL.split('/'))));

  const checkJson = runCli(['--root', root, '--check', '--json']);
  assert.equal(checkJson.status, 0);
  const freshJson = JSON.parse(checkJson.stdout);
  assert.equal(freshJson.ok, true);
  assert.equal(freshJson.mode, 'check');
  assert.ok(freshJson.files.every((f) => f.action === 'fresh'));

  writeFileSync(join(root, ...BOOT_REL.split('/')), `${readRel(root, BOOT_REL)}手改`, 'utf8');
  const staleJsonRun = runCli(['--root', root, '--check', '--json']);
  assert.equal(staleJsonRun.status, 1);
  const staleJson = JSON.parse(staleJsonRun.stdout);
  assert.equal(staleJson.ok, false);
  assert.equal(staleJson.files[0].action, 'stale');
  assert.equal(staleJson.files[1].action, 'fresh');
});

test('CLI 健壮性：--root=<dir> 等价写法、--help 0、未知参数/冲突选项 exit 2', (t) => {
  const root = buildNormalFixture(t);
  const run = runCli([`--root=${root}`]);
  assert.equal(run.status, 0);
  assert.ok(existsSync(join(root, ...BOOT_REL.split('/'))));
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--check/);
  assert.match(help.stdout, /--root/);
  const bad = runCli(['--root', root, '--nope']);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /未知参数/);
  const conflict = runCli(['--root', root, '--check', '--stdout']);
  assert.equal(conflict.status, 2);
  assert.match(conflict.stderr, /不能同时使用/);
  const missingRoot = runCli(['--root']);
  assert.equal(missingRoot.status, 2);
  assert.match(missingRoot.stderr, /--root 缺少目录参数/);
});

test('冷启动修正：现状.md 基线节（版本/分支/环境/基线）取至多 4 条 bullet、每条 ≤220 字，保留最后更新', (t) => {
  const root = makeFixture(t, 'boot-pack-baseline-');
  const longBaseline = '`origin/test`：' + '甲'.repeat(210) + 'BASE_TAIL';
  const snapshotText = [
    '# 冷启动项目现状快照（2026-12-20 13:25）',
    '',
    '## 0. 当前最重要',
    '- 当前事实一：正在落地治理。',
    '',
    '## 1. 版本 / 分支 / 环境（2026-12-20 13:25 前后）',
    `- ${longBaseline}`,
    '- `origin/release`：`2707bbd0`（未动）；未发测试站/正式站、未打包。',
    '- 正式站：Cloudflare `roco-toolbox.pages.dev`，上次正式部署 `ddc8fb7e`。',
    '- 工具链：DSH NEXT `2.0.29-next`；`session_send` 插件因 engines 不兼容被跳过。',
    '- 第五条基线：BASELINE_5TH 不应出现。',
    '',
    '## 4. 最近决定（完整见 docs/项目记忆/决策.md）',
    '- 12-20：摘要节不应混入基线测试。',
    '',
  ].join('\n');
  writeRel(root, REL.snapshot, snapshotText);

  const snap = parseSnapshot(snapshotText);
  assert.equal(snap.updated, '2026-12-20 13:25', '无“最后更新”行时从标题括号里的日期兜底');
  assert.equal(snap.baselineItems.length, 4, '至多取 4 条有效 bullet');
  assert.match(snap.baselineTitle, /版本 \/ 分支 \/ 环境/);
  assert.ok(snap.baselineItems[0].includes('BASE_TAIL'), '解析层保留原文，渲染层才 clip');

  // 标题关键词匹配：只有「当前基线」/「分支」也要能选对节。
  const alt = parseSnapshot(
    '# 标题\n\n> 最后更新：2026-12-19\n\n## 当前基线\n- A 基线\n- B 基线\n\n## 环境\n- 环境不应优先于基线\n',
  );
  assert.equal(alt.updated, '2026-12-19');
  assert.equal(alt.baselineTitle, '当前基线');
  assert.deepEqual(alt.baselineItems, ['A 基线', 'B 基线']);

  const gen = runCli(['--root', root]);
  assert.equal(gen.status, 0, gen.stderr);
  const boot = readRel(root, BOOT_REL);
  assert.ok(boot.includes('## 1. 当前基线'));
  assert.ok(boot.includes('- 最后更新：2026-12-20 13:25'));
  const baselineBlock = boot.split('**基线节选')[1].split('**快照节选')[0];
  assert.ok(baselineBlock.includes('版本 / 分支 / 环境'), '应展示匹配到的基线节标题');
  const baselineBullets = baselineBlock.split('\n').filter((line) => line.startsWith('- '));
  assert.equal(baselineBullets.length, 4, `基线节应只保留 4 条 bullet：\n${baselineBlock}`);
  assert.ok(baselineBlock.includes('origin/test'));
  assert.ok(baselineBlock.includes('origin/release'));
  assert.ok(baselineBlock.includes('正式站'));
  assert.ok(baselineBlock.includes('工具链'));
  assert.ok(!baselineBlock.includes('BASE_TAIL'), '超 220 字的尾部应被 clip 掉');
  assert.ok(!baselineBlock.includes('BASELINE_5TH'), '第 5 条基线不应进入开工包');
  assert.ok(baselineBullets[0].endsWith('…'), '超长基线 bullet 应以省略号结束');
  assert.ok(baselineBullets[0].length <= 2 + 220, '基线 bullet clip 上限约 220 字');
  assert.ok(countLines(boot) <= 150);
});

test('冷启动修正：现状.md 最近决定摘要节取至多 5 条 bullet、每条 ≤220 字，追加在决策表后', (t) => {
  const root = makeFixture(t, 'boot-pack-recent-');
  const longSummary =
    '12-20 13:20：用户批准 D1–D7 并要完整推进：' +
    '任务卡/短入口/规则索引/归档/开工包/回执校验/WF/经验闭环、'.repeat(4) +
    'SUMMARY1_END';
  assert.ok(longSummary.length <= 220 && longSummary.includes('SUMMARY1_END'));
  const longTail = '12-20 11:00：超长摘要' + '长'.repeat(230) + 'SUMMARY4_TAIL';
  const snapshotText = [
    '# 项目现状快照（2026-12-20 13:25）',
    '',
    '## 0. 当前最重要',
    '- 当前事实一。',
    '',
    '## 4. 最近决定（完整见 docs/项目记忆/决策.md）',
    `- ${longSummary}`,
    '- 12-20 12:44：朋友 PR 是提意见，合理就合。',
    '- 12-20 12:0x：用户批准 #125+动效底座。',
    `- ${longTail}`,
    '- 12-20 10:00：第五条摘要。',
    '- 12-20 09:00：第六条不应出现 RECENT_6TH_SHOULD_NOT_APPEAR',
    '',
  ].join('\n');
  writeRel(root, REL.snapshot, snapshotText);
  writeRel(
    root,
    REL.decisions,
    '# 决策记录\n\n## 2026-12-20 09:00 · 旧表决定\n- **决定**：旧表决定摘要\n- **为什么**：用于定位摘要应追加在表后\n',
  );

  const snap = parseSnapshot(snapshotText);
  assert.match(snap.recentSummaryTitle, /最近决定/);
  assert.equal(snap.recentSummaryItems.length, 5, '至多取 5 条 bullet');

  const gen = runCli(['--root', root]);
  assert.equal(gen.status, 0, gen.stderr);
  const boot = readRel(root, BOOT_REL);
  assert.ok(boot.includes('旧表决定摘要'), '决策表仍应存在');
  const tableIdx = boot.indexOf('| 日期 | 决定 | 为什么/否掉什么 | 来源 |');
  const summaryIdx = boot.indexOf('**最近决定摘要');
  assert.ok(tableIdx >= 0 && summaryIdx > tableIdx, '最近决定摘要必须追加在决策表之后');
  const summaryBlock = boot.split('**最近决定摘要')[1].split('## 5.')[0];
  const summaryBullets = summaryBlock.split('\n').filter((line) => line.startsWith('- '));
  assert.equal(summaryBullets.length, 5, `摘要节应只保留 5 条 bullet：\n${summaryBlock}`);
  assert.ok(summaryBlock.includes('D1–D7') && summaryBlock.includes('SUMMARY1_END'), '220 字以内的摘要应完整保留');
  assert.ok(summaryBlock.includes('朋友 PR 是提意见'));
  assert.ok(summaryBlock.includes('第五条摘要'));
  assert.ok(!summaryBlock.includes('RECENT_6TH_SHOULD_NOT_APPEAR'), '第 6 条不应进入开工包');
  assert.ok(!summaryBlock.includes('SUMMARY4_TAIL'), '超 220 字的尾部应被 clip 掉');
  for (const line of summaryBullets) {
    assert.ok(line.length <= 2 + 220, `摘要 bullet 应 ≤220 字，实际 ${line.length}`);
  }
  assert.ok(countLines(boot) <= 150);
});

test('冷启动修正：任务表 title/executor/nextStep 放宽到 100/120/140，待决策问题/选项/影响放宽到 160 且保留正文验收细节', (t) => {
  const root = makeFixture(t, 'boot-pack-wide-');
  const longTitle = `长标题${'甲'.repeat(80)}TITLE_END`;
  const longExecutor = `执行器${'乙'.repeat(100)}EXEC_END`;
  const longNext = `第一步${'丙'.repeat(120)}NEXT_END`;
  assert.ok(longTitle.length <= 100 && longExecutor.length <= 120 && longNext.length <= 140);
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-01-wide.md`,
    taskCard({
      id: 'T-20261220-01',
      title: longTitle,
      state: 'running',
      priority: 'P1',
      owner: 'lead',
      executor: longExecutor,
      nextCheck: '2026-12-21',
      acceptance: 'docs/验收/宽字段.md',
      body: `# ${longTitle}\n\n## 下一步（可直接执行）\n1. ${longNext}\n2. 第二步END_SHOULD_NOT_APPEAR\n`,
    }),
  );
  writeRel(
    root,
    `${REL.taskDir}/T-20261220-02-bridge.md`,
    taskCard({
      id: 'T-20261220-02',
      title: '验收细节并入下一步',
      state: 'ready',
      priority: 'P2',
      owner: 'lead',
      executor: 'agent-bridge',
      nextCheck: '2026-12-22',
      acceptance: 'docs/验收/桥接.md#ac-7',
      body: '# 验收细节并入下一步\n\n## 验收\n- 至少执行 node --test bridge.test.mjs 并核对 bridge 输出完成\n',
    }),
  );
  const longQuestion = `问题${'问'.repeat(140)}Q_END`;
  const longOptions = `选项A（推荐）${'选'.repeat(130)}OPT_END`;
  const longImpact = `影响${'影'.repeat(140)}IMPACT_END`;
  const overQuestion = `超长问题${'超'.repeat(180)}CLIP_Q_TAIL`;
  assert.ok(longQuestion.length <= 160 && longOptions.length <= 160 && longImpact.length <= 160);
  writeRel(
    root,
    REL.pending,
    [
      '# 待决策',
      '',
      '| 编号 | 问题 | 选项 | 影响 | 状态 |',
      '| --- | --- | --- | --- | --- |',
      `| Q-20261220-01 | ${longQuestion} | ${longOptions} | ${longImpact} | open |`,
      `| Q-20261220-02 | ${overQuestion} | A（推荐）/ B | 短影响 | open |`,
      '',
    ].join('\n'),
  );
  writeSimpleSnapshot(root);

  const gen = runCli(['--root', root]);
  assert.equal(gen.status, 0, gen.stderr);
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  assert.ok(countLines(boot) <= 150, '放宽关键字段后开工包仍应 ≤150 行');

  // title 100 / executor 120 / nextStep 140：不截断末尾标记；只取 ## 下一步 首条。
  for (const text of [boot, board]) {
    assert.ok(text.includes(longTitle), `title 应完整保留（≤100 字）\n${text}`);
    assert.ok(text.includes(longExecutor), 'executor 应完整保留（≤120 字）');
  }
  assert.ok(boot.includes(longNext), 'nextStep 应完整保留（≤140 字）');
  assert.ok(!boot.includes('第二步END_SHOULD_NOT_APPEAR'), '下一步仍只取首条');
  assert.ok(!boot.includes('TITLE_END…') && !boot.includes('EXEC_END…') && !boot.includes('NEXT_END…'));

  // 没有 ## 下一步 / ## 未决 时，验收兜底不只给指针：frontmatter 指针 + 正文验收细节都保留。
  const bridgeRow = boot.split('\n').find((line) => line.startsWith('| T-20261220-02 '));
  assert.ok(bridgeRow, '应有 T-20261220-02 任务行');
  assert.ok(bridgeRow.includes('docs/验收/桥接.md#ac-7'), '应保留 acceptance 指针');
  assert.ok(bridgeRow.includes('node --test bridge.test.mjs'), '应并入正文 ## 验收 里的可执行细节');
  assert.ok(bridgeRow.includes('核对 bridge 输出完成'));

  // 待决策：问题/选项/影响均放宽到 160，160 字以内完整；超 160 才截断。
  const pendingRow = boot.split('\n').find((line) => line.startsWith('| Q-20261220-01 '));
  assert.ok(pendingRow, '应有 Q-20261220-01 待决策行');
  assert.ok(pendingRow.includes(longQuestion) && pendingRow.includes('Q_END'));
  assert.ok(pendingRow.includes(longOptions) && pendingRow.includes('OPT_END'));
  assert.ok(pendingRow.includes(longImpact) && pendingRow.includes('IMPACT_END'));
  const clippedRow = boot.split('\n').find((line) => line.startsWith('| Q-20261220-02 '));
  assert.ok(clippedRow && !clippedRow.includes('CLIP_Q_TAIL'), '超 160 字的问题尾部应被 clip');
});

test('开工任务表包含在办任务和状态异常，终态只留计数与完整看板', (t) => {
  const root = makeFixture(t);
  for (const [id, title, state, priority] of [
    ['T-20261222-01', '当前事故', 'running', 'P0'],
    ['T-20261222-02', '等待验收', 'review', 'P1'],
    ['T-20261222-03', '错误状态', 'typo', 'P1'],
    ['T-20261222-04', '历史完成', 'done', 'P1'],
    ['T-20261222-05', '历史取消', 'cancelled', 'P2'],
  ]) {
    writeRel(root, `${REL.taskDir}/${id}-example.md`, taskCard({
      id, title, state, priority,
      body: '## 下一步\n- 用真实样本复核。\n',
    }));
  }
  writePending(root, ['| Q-20261222-01 | 待确认排期 | 推荐本周 | 本周 / 下周 | open |']);

  const generated = runCli(['--root', root]);
  assert.equal(generated.status, 0, generated.stderr);
  const boot = readRel(root, BOOT_REL);
  const board = readRel(root, BOARD_REL);
  assert.match(boot, /^- 当前最重要目标：T-20261222-01 当前事故$/m);
  assert.match(boot, /^\| Q-20261222-01 \| 待确认排期 /m);
  assert.match(boot, /完成 1 · 取消 1 · 状态非法 1 · 合计 5/);
  for (const id of ['T-20261222-01', 'T-20261222-02', 'T-20261222-03']) {
    assert.match(boot, new RegExp(`^\\| ${id} \\|`, 'm'));
  }
  assert.match(boot, /^\| T-20261222-01 \|.*用真实样本复核/m);
  for (const id of ['T-20261222-04', 'T-20261222-05']) {
    assert.doesNotMatch(boot, new RegExp(`^\\| ${id} \\|`, 'm'));
    assert.match(board, new RegExp(`^\\| ${id} \\|`, 'm'));
  }
  assert.doesNotMatch(boot, /任务表仅显示前/);
});

test('排到将来的复查日保留在任务行，开工包和看板日期取源文件更新时间', (t) => {
  const root = makeFixture(t);
  const id = 'T-20261222-01';
  writeRel(root, `${REL.taskDir}/${id}-example.md`, taskCard({
    id, title: '周观察', state: 'running', updated: '2026-12-21', nextCheck: '2026-12-27',
  }));
  writeSimpleSnapshot(root, { updated: '2026-12-22' });
  writeRel(root, REL.decisions, '# 决策记录\n\n## 2026-12-23 · 观察计划\n- **决定**：按原计划复查\n');

  const generated = runCli(['--root', root]);
  assert.equal(generated.status, 0, generated.stderr);
  for (const rel of [BOOT_REL, BOARD_REL]) {
    const view = readRel(root, rel);
    assert.match(view, /^# [^\n]+ · 2026-12-23$/m);
    assert.match(view, /^\| T-20261222-01 \|.*\| 2026-12-27 \|/m);
  }
});

test('规范换行工具：CRLF/BOM 归一，估算公式 chars/2.2', () => {
  assert.equal(normalizeText('\uFEFFa\r\nb\rc\n'), 'a\nb\nc\n');
  assert.equal(countLines('a\nb\n'), 2);
  assert.equal(countLines(''), 0);
  assert.equal(estimateTokens('a'.repeat(220)), 100);
  assert.equal(estimateTokens(''), 0);
});
