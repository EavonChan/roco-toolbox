/**
 * `tools/check-gate.mjs` 自测（2026-12-06，S12 动作闸门）。
 *
 * 跑法：`node --test tools/check-gate.test.mjs`
 *
 * 用例都在 `os.tmpdir()` 里造临时 git 仓库，不改本仓库、不联网：
 *   - code：助理工作区改 src 拒绝；实现工作区带 --task 且台账有放行；台账没有 / 缺 --task 拒绝；无改动放行；
 *   - ui：缺原型 / 原型无 data-ann / 缺确认拒绝；缺共用外壳 / 未登记台账拒绝；
 *     design-assets 检查失败只警告（放行）；派实现缺验收用例表 / 用例表不全拒绝；
 *     外壳 + 锚点 + 台账 + 用例表 + 确认齐全放行；
 *   - claim：无 --approval 拒绝；有放行；
 *   - deploy：main 的 HEAD 不在 release 上拒绝；test 落后拒绝；正常放行；多个 index-* 拒绝；
 *   - --json 可被 JSON.parse（放行、拒绝两种）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const GATE = path.join(here, 'check-gate.mjs');
const RECEIPT_FIXTURE = path.join(here, 'fixtures', 'check-receipt', 'ok-01.md');

/** 跑闸门 CLI，返回 { status, stdout, stderr }。 */
function gate(args, cwd) {
  const run = spawnSync(process.execPath, [GATE, ...args], { cwd, encoding: 'utf8' });
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

/** 跑一条 git 命令，失败直接抛（夹具造不出来就别往下测）。 */
function git(args, cwd) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(run.status, 0, `git ${args.join(' ')} 失败：${run.stderr}`);
  return (run.stdout ?? '').trim();
}

/**
 * 造一个临时仓库：`<tmp>/check-gate-xxx/<workspaceName>/`，带一个 base 提交。
 * 返回 { base, root }；测试结束用 cleanup(base) 删掉。
 */
function makeRepo(workspaceName) {
  const base = mkdtempSync(path.join(tmpdir(), 'check-gate-'));
  const root = path.join(base, workspaceName);
  mkdirSync(root, { recursive: true });
  git(['init', '-q'], root);
  git(['config', 'user.email', 'gate@example.com'], root);
  git(['config', 'user.name', 'gate'], root);
  writeFileSync(path.join(root, 'README.md'), 'base\n', 'utf8');
  git(['add', '.'], root);
  git(['commit', '-qm', 'base'], root);
  return { base, root };
}

function commitAll(root, message) {
  git(['add', '-A'], root);
  git(['commit', '-qm', message], root);
  return git(['rev-parse', 'HEAD'], root);
}

function cleanup(base) {
  rmSync(base, { recursive: true, force: true, maxRetries: 3 });
}

function writeReceipt(root) {
  mkdirSync(path.join(root, 'docs', '汇报'), { recursive: true });
  writeFileSync(path.join(root, 'docs', '汇报', '回执.md'), readFileSync(RECEIPT_FIXTURE, 'utf8'), 'utf8');
  return 'docs/汇报/回执.md';
}

function writeDist(root, names = ['index-abc123.js']) {
  mkdirSync(path.join(root, 'dist'), { recursive: true });
  for (const name of names) writeFileSync(path.join(root, 'dist', name), '// built\n', 'utf8');
}

function writePrototype(root, html) {
  mkdirSync(path.join(root, '原型'), { recursive: true });
  writeFileSync(path.join(root, '原型', '页面.html'), html, 'utf8');
  return '原型/页面.html';
}

/** 造一份最小 registry.json：只把给定路径登记进 assets[].files[]。 */
function writeRegistry(root, prototypePaths) {
  mkdirSync(path.join(root, 'docs', '设计资产'), { recursive: true });
  const assets = prototypePaths.map((prototypePath, index) => ({
    id: `fixture-${index}`,
    title: `夹具 ${index}`,
    status: '评审中',
    releaseScope: '仅原型',
    scope: '测试夹具',
    files: [{ path: prototypePath, sha256: '0'.repeat(64) }],
    evidence: [{ path: prototypePath, detail: '测试夹具' }],
    supersededBy: [],
  }));
  writeFileSync(
    path.join(root, 'docs', '设计资产', 'registry.json'),
    JSON.stringify({ schemaVersion: 1, reviewedOn: '2026-12-06', assets }, null, 2),
    'utf8',
  );
}

/** 造一个假的 design-assets 脚本：exit 0 表示检查通过，exit 1 表示台账未同步。 */
function writeDesignAssetsScript(root, source) {
  mkdirSync(path.join(root, 'scripts'), { recursive: true });
  writeFileSync(path.join(root, 'scripts', 'design-assets.mjs'), source, 'utf8');
}

/** 写一份验收用例表到 docs/验收/，返回仓库相对路径。 */
function writeAcceptance(root, content) {
  mkdirSync(path.join(root, 'docs', '验收'), { recursive: true });
  writeFileSync(path.join(root, 'docs', '验收', '我的页-验收用例-2026-12-06.md'), content, 'utf8');
  return 'docs/验收/我的页-验收用例-2026-12-06.md';
}

const GOOD_ACCEPTANCE = [
  '# 我的页 - 验收用例',
  '',
  '## 结构用例',
  '',
  '| 编号 | 断言 |',
  '| --- | --- |',
  '| AC-01 | 有数据时显示身份卡 |',
  '| AC-02 | 无数据时显示引导 |',
  '| AC-03 | 点检查更新有反馈 |',
  '',
  '## 反向用例',
  '',
  '- AC-04：原型里没有的旧卡片必须不存在',
].join('\n');

const SHELL_LINK = '<link rel="stylesheet" href="docs/prototypes/shared/toolbox-shell.css">';
const GOOD_PROTOTYPE = `${SHELL_LINK}<div data-ann="header"></div><div data-ann="card"></div>`;

/** 把 ui 的五项前置条件都备齐（外壳 / 锚点 / 台账 / 资产检查），返回原型路径。 */
function prepareUiReady(root) {
  const prototypePath = writePrototype(root, GOOD_PROTOTYPE);
  writeRegistry(root, [prototypePath]);
  writeDesignAssetsScript(root, 'process.exit(0);\n');
  return prototypePath;
}

// ---------------------------------------------------------------- code

test('code：助理工作区（wt-phase15）改 src → 拒绝', () => {
  const { base, root } = makeRepo('wt-phase15');
  try {
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src', '越权.ts'), 'export const x = 1;\n', 'utf8');
    const run = gate(['code'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /助理工作区不得改业务代码/);
    assert.match(run.stdout, /交给实现会话/);
  } finally {
    cleanup(base);
  }
});

test('code：实现工作区 + --task 且台账有该代号 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    mkdirSync(path.join(root, 'docs'), { recursive: true });
    writeFileSync(
      path.join(root, 'docs', '会话台账.md'),
      '# 会话台账\n\n| 代号 | 工作区 |\n| --- | --- |\n| **S12** | 动作闸门 |\n',
      'utf8',
    );
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src', 'feature.ts'), 'export const y = 2;\n', 'utf8');
    const run = gate(['code', '--task', 'S12'], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
    assert.match(run.stdout, /S12/);
  } finally {
    cleanup(base);
  }
});

test('code：实现工作区带 --task 但台账没有该代号 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    mkdirSync(path.join(root, 'docs'), { recursive: true });
    writeFileSync(path.join(root, 'docs', '会话台账.md'), '| **S11** | 验证基建 |\n', 'utf8');
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src', 'feature.ts'), 'export const y = 2;\n', 'utf8');
    const run = gate(['code', '--task', 'S12'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /台账/);
    assert.match(run.stdout, /S12/);
  } finally {
    cleanup(base);
  }
});

test('code：实现工作区改业务代码但没带 --task → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src', 'feature.ts'), 'export const y = 2;\n', 'utf8');
    const run = gate(['code'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /--task/);
  } finally {
    cleanup(base);
  }
});

test('code：没有任何业务代码改动 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['code'], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /无业务代码改动/);
  } finally {
    cleanup(base);
  }
});

// ---------------------------------------------------------------- ui

test('ui：缺原型 → 拒绝，并提示先出原型', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['ui', '--approval', '用户确认这版'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /--prototype/);
    assert.match(run.stdout, /先出原型、拿到用户确认/);
  } finally {
    cleanup(base);
  }
});

test('ui：原型没有 data-ann → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = writePrototype(root, '<html><body><div>没有锚点</div></body></html>');
    const run = gate(['ui', '--prototype', proto, '--approval', '用户确认这版'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /data-ann/);
  } finally {
    cleanup(base);
  }
});

test('ui：缺用户确认原话 → 拒绝；待评审阶段用例表只警告', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = writePrototype(root, '<div data-ann="header"></div>');
    const run = gate(['ui', '--prototype', proto, '--json'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    const approval = parsed.checks.find((item) => item.name === 'approval');
    assert.equal(approval?.ok, false);
    const acceptance = parsed.checks.find((item) => item.name === 'acceptance');
    assert.ok(acceptance, `缺少 acceptance 检查：${JSON.stringify(parsed.checks)}`);
    assert.equal(acceptance.ok, true);
    assert.ok(
      parsed.warnings.some((warning) => warning.includes('待评审阶段未提供验收用例表')),
      `实际 warnings：${JSON.stringify(parsed.warnings)}`,
    );
  } finally {
    cleanup(base);
  }
});

test('ui：锚点 + 共用外壳 + 已登记 + 资产检查通过 + 验收用例表 + 确认 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版，可以落代码'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
    assert.match(run.stdout, /2 处 data-ann/);
    assert.match(run.stdout, /toolbox-shell/);
    assert.match(run.stdout, /registry\.json 登记/);
  } finally {
    cleanup(base);
  }
});

test('ui：带 --approval 但缺验收用例表 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    const run = gate(['ui', '--prototype', proto, '--approval', '用户确认这版'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /--acceptance/);
    assert.match(run.stdout, /验收用例表/);
  } finally {
    cleanup(base);
  }
});

test('ui：验收用例表缺反向用例 / AC- 不足 3 条 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    const acceptance = writeAcceptance(root, '# 用例\n\n| AC-01 | a |\n| AC-02 | b |\n');
    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /反向用例/);
    assert.match(run.stdout, /AC- 条目只有 2 条/);
  } finally {
    cleanup(base);
  }
});

test('ui：验收用例表含反向用例 + 3 条以上 AC- → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
    assert.match(run.stdout, /验收用例表齐全/);
    assert.match(run.stdout, /AC- 条目 4 条/);
  } finally {
    cleanup(base);
  }
});

test('ui：原型没引用共用外壳 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = writePrototype(root, '<div data-ann="header"></div>');
    writeRegistry(root, [proto]);
    writeDesignAssetsScript(root, 'process.exit(0);\n');
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);

    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /toolbox-shell/);
    assert.match(run.stdout, /共用外壳/);
  } finally {
    cleanup(base);
  }
});

test('ui：原型没登记设计资产台账 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = writePrototype(root, GOOD_PROTOTYPE);
    writeRegistry(root, []);
    writeDesignAssetsScript(root, 'process.exit(0);\n');
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);

    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /registry\.json/);
    assert.match(run.stdout, /未登记/);
  } finally {
    cleanup(base);
  }
});

test('ui：design-assets --check 失败 → 放行，但打印 ⚠️ 警告', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writeDesignAssetsScript(root, "console.error('Error: 未登记：docs/preview/新原型.html');\nprocess.exit(1);\n");
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);

    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
    assert.match(
      run.stdout,
      /⚠️ 设计资产台账有存量漂移（不阻止本次派活）：Error: 未登记：docs\/preview\/新原型\.html/,
    );
  } finally {
    cleanup(base);
  }
});

test('ui：design-assets 警告不影响退出码，--json 的 warnings 带原文', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writeDesignAssetsScript(root, "console.error('Error: 未登记：docs/preview/新原型.html');\nprocess.exit(1);\n");
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);

    const run = gate(
      ['ui', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版', '--json'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.ok, true);
    assert.ok(
      parsed.warnings.some((warning) => warning.includes('设计资产台账有存量漂移（不阻止本次派活）')),
      `实际 warnings：${JSON.stringify(parsed.warnings)}`,
    );
    assert.ok(parsed.checks.every((item) => item.ok), JSON.stringify(parsed.checks));
  } finally {
    cleanup(base);
  }
});

// ---------------------------------------------------------------- claim

test('claim：没有 --approval → 拒绝，并让写进待决策', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['claim'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /docs\/待决策\.md/);
  } finally {
    cleanup(base);
  }
});

test('claim：带用户原话 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['claim', '--approval', '用户同意按这个口径做'], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
  } finally {
    cleanup(base);
  }
});

// ---------------------------------------------------------------- deploy

test('deploy：branch=main 但 HEAD 不在 origin/release 上 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const baseSha = git(['rev-parse', 'HEAD'], root);
    writeFileSync(path.join(root, 'note.txt'), 'later\n', 'utf8');
    const headSha = commitAll(root, 'later');
    // origin/release 停在 base，HEAD 在 later → origin/release..HEAD = 1
    git(['update-ref', 'refs/remotes/origin/release', baseSha], root);
    git(['update-ref', 'refs/remotes/origin/test', headSha], root);
    writeDist(root);
    const receipt = writeReceipt(root);

    const run = gate(['deploy', '--branch', 'main', '--receipt', receipt, '--json'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.ok, false);
    const release = parsed.checks.find((item) => item.name === 'release-relation');
    assert.ok(release, `缺少 release-relation：${JSON.stringify(parsed.checks)}`);
    assert.equal(release.ok, false);
    assert.match(release.detail, /origin\/release/);
    // 其余检查都过了，说明拒绝原因确实是分支关系
    assert.equal(parsed.checks.filter((item) => !item.ok).length, 1, JSON.stringify(parsed.checks));
  } finally {
    cleanup(base);
  }
});

test('deploy：branch=test 但 HEAD 落后 origin/test → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const baseSha = git(['rev-parse', 'HEAD'], root);
    writeFileSync(path.join(root, 'note.txt'), 'later\n', 'utf8');
    const headSha = commitAll(root, 'later');
    git(['reset', '--hard', baseSha], root);
    git(['update-ref', 'refs/remotes/origin/test', headSha], root);
    writeDist(root);
    const receipt = writeReceipt(root);

    const run = gate(['deploy', '--branch', 'test', '--receipt', receipt], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /落后 origin\/test/);
  } finally {
    cleanup(base);
  }
});

test('deploy：branch=test、HEAD 不落后、回执合格、dist 唯一 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    git(['update-ref', 'refs/remotes/origin/test', git(['rev-parse', 'HEAD'], root)], root);
    writeDist(root);
    const receipt = writeReceipt(root);

    const run = gate(['deploy', '--branch', 'test', '--receipt', receipt], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
  } finally {
    cleanup(base);
  }
});

test('deploy：dist 里有多个 index-*.js → 拒绝（旧产物混杂）', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    git(['update-ref', 'refs/remotes/origin/test', git(['rev-parse', 'HEAD'], root)], root);
    writeDist(root, ['index-old.js', 'index-new.js']);
    const receipt = writeReceipt(root);

    const run = gate(['deploy', '--branch', 'test', '--receipt', receipt], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /旧产物混杂/);
  } finally {
    cleanup(base);
  }
});

// ---------------------------------------------------------------- --json

test('--json：放行结果是合法 JSON（action / ok / checks）', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['code', '--json'], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.action, 'code');
    assert.equal(parsed.ok, true);
    assert.ok(Array.isArray(parsed.checks));
    assert.ok(parsed.checks.every((item) => typeof item.name === 'string' && typeof item.detail === 'string'));
  } finally {
    cleanup(base);
  }
});

test('--json：拒绝结果同样是合法 JSON', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['ui', '--json'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.action, 'ui');
    assert.equal(parsed.ok, false);
    assert.ok(parsed.checks.some((item) => !item.ok));
  } finally {
    cleanup(base);
  }
});

test('未知动作 / 缺动作 → 拒绝（exit 1）并给出用法', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const unknown = gate(['bogus'], root);
    assert.equal(unknown.status, 1, unknown.stdout + unknown.stderr);
    assert.match(unknown.stdout, /未知动作/);

    const missing = gate([], root);
    assert.equal(missing.status, 1, missing.stdout + missing.stderr);
    assert.match(missing.stdout, /缺少动作/);
  } finally {
    cleanup(base);
  }
});
