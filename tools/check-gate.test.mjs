/**
 * `tools/check-gate.mjs` 自测（2026-12-06，S12 动作闸门）。
 *
 * 跑法：`node --test tools/check-gate.test.mjs`
 *
 * 用例都在 `os.tmpdir()` 里造临时 git 仓库，不改本仓库、不联网：
 *   - code：助理工作区改 src 拒绝；实现工作区带 --task 且台账有放行；台账没有 / 缺 --task 拒绝；无改动放行；
 *   - ui：默认 existing（改已有页面）不要求原型，要测试站地址 + annotator 标记 + 用例表 + 确认；
 *     prototype 模式缺原型 / 不可标注 / 缺确认拒绝；缺共用外壳 / 自制 CSS 子集 / 未登记台账拒绝；
 *     缺横屏稿只警告（放行）；派实现缺验收用例表 / 用例表不全拒绝；
 *     真实 CSS / annotator / 外壳 / 台账 / 用例表 / 确认齐全放行；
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

const SHELL_LINK = '<link rel="stylesheet" href="shared/toolbox-shell.css">';
const CSS_LINK = '<link rel="stylesheet" href="真实构建.css">';
const ANNOTATOR = '<script src="mobile-annotator.js"></script>';
const LANDSCAPE_MEDIA = '<style>@media (min-width: 768px){.shell{display:flex}}</style>';
const ANCHORS = Array.from({ length: 40 }, (_, index) => `<div data-ann="block-${index}"></div>`).join('');
const GOOD_BODY = `${CSS_LINK}${ANNOTATOR}${LANDSCAPE_MEDIA}${ANCHORS}`;
const GOOD_PROTOTYPE = `${SHELL_LINK}${GOOD_BODY}`;

/**
 * 把 ui 的前置条件都备齐：共用外壳 / 真实构建 CSS（含 .shadow-card）/
 * 40 处 data-ann / annotator 脚本 / 横屏分支 / 台账登记。返回原型路径。
 */
function prepareUiReady(root) {
  const prototypePath = writePrototype(root, GOOD_PROTOTYPE);
  writeFileSync(
    path.join(root, '原型', '真实构建.css'),
    '.shadow-card{box-shadow:0 1px 2px rgba(0,0,0,.08)}\n',
    'utf8',
  );
  writeRegistry(root, [prototypePath]);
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

test('code：新固定目录 lead/review 改 src 拒绝；新并行工位 slot-1 带 --task 放行', () => {
  for (const name of ['lead', 'review']) {
    const { base, root } = makeRepo(name);
    try {
      mkdirSync(path.join(root, 'src'), { recursive: true });
      writeFileSync(path.join(root, 'src', '越权.ts'), 'export const x = 1;\n', 'utf8');
      const run = gate(['code'], root);
      assert.equal(run.status, 1, run.stdout + run.stderr);
      assert.match(run.stdout, /助理工作区不得改业务代码/);
    } finally {
      cleanup(base);
    }
  }
  const { base, root } = makeRepo('slot-1');
  try {
    mkdirSync(path.join(root, 'docs'), { recursive: true });
    writeFileSync(path.join(root, 'docs', '会话台账.md'), '| **S12** | 工位测试 |\n', 'utf8');
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src', 'feature.ts'), 'export const y = 2;\n', 'utf8');
    const run = gate(['code', '--task', 'S12'], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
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

test('ui：prototype 模式缺原型 → 拒绝，并提示先出原型', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const run = gate(['ui', '--target=prototype', '--approval', '用户确认这版'], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /--prototype/);
    assert.match(run.stdout, /先出原型、拿到用户确认/);
  } finally {
    cleanup(base);
  }
});

test('ui：默认 existing 模式不要求原型（测试站 + 标注 + 用例 + 确认）→ 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      [
        'ui',
        '--test-url',
        'https://test.roco-toolbox.pages.dev/my-page',
        '--annotator',
        '--acceptance',
        acceptance,
        '--approval',
        '用户确认这版',
        '--json',
      ],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.ok, true);
    const names = parsed.checks.map((item) => item.name);
    assert.ok(names.includes('test-url'), `缺少 test-url：${names.join(',')}`);
    assert.ok(names.includes('annotator'), `缺少 annotator：${names.join(',')}`);
    assert.ok(!names.includes('prototype'), `existing 模式不应要求原型：${names.join(',')}`);
  } finally {
    cleanup(base);
  }
});

test('ui：existing 模式缺 --test-url → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=existing', '--annotator', '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /--test-url/);
  } finally {
    cleanup(base);
  }
});

test('ui：existing 模式 --test-url 指向正式站 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      [
        'ui',
        '--target=existing',
        '--test-url',
        'https://roco-toolbox.pages.dev/my-page',
        '--annotator',
        '--acceptance',
        acceptance,
        '--approval',
        '用户确认这版',
      ],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /不是测试站/);
  } finally {
    cleanup(base);
  }
});

test('ui：existing 模式没有 --annotator 标记 → 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      [
        'ui',
        '--target=existing',
        '--test-url',
        'https://test.roco-toolbox.pages.dev/my-page',
        '--acceptance',
        acceptance,
        '--approval',
        '用户确认这版',
      ],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /--annotator/);
    assert.match(run.stdout, /VITE_ANNOTATOR/);
  } finally {
    cleanup(base);
  }
});

test('ui：原型不可标注（无 annotator / data-ann 不足 40）→ 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writePrototype(root, `${SHELL_LINK}${CSS_LINK}${LANDSCAPE_MEDIA}<div data-ann="only"></div>`);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /不可标注/);
    assert.match(run.stdout, /annotator/);
    assert.match(run.stdout, /data-ann 只有 1 处/);
  } finally {
    cleanup(base);
  }
});

test('ui：可标注（annotator 脚本 + 40 处 data-ann）→ 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /可标注：引用 mobile-annotator\.js/);
    assert.match(run.stdout, /data-ann 40 处/);
  } finally {
    cleanup(base);
  }
});

test('ui：本地 CSS 不足 100KB 且没有 .shadow-card → 拒绝（自制子集）', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writeFileSync(path.join(root, '原型', '真实构建.css'), '.card{color:red}\n', 'utf8');
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /用的是自制 CSS 子集，会退化成框线/);
  } finally {
    cleanup(base);
  }
});

test('ui：本地 CSS ≥100KB → 放行（真实构建产物）', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writeFileSync(path.join(root, '原型', '真实构建.css'), `.pad{content:"${'x'.repeat(100 * 1024)}"}\n`, 'utf8');
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /引用真实构建 CSS：真实构建\.css（100KB/);
  } finally {
    cleanup(base);
  }
});

test('ui：缺横屏稿（没有 *844*.png，也没有 768px 分支）→ 放行，只打印警告', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writePrototype(root, `${SHELL_LINK}${CSS_LINK}${ANNOTATOR}${ANCHORS}`);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
    assert.match(run.stdout, /没有横屏稿/);
    assert.match(run.stdout, /⚠️ 没有横屏稿（不阻止本次派活）/);
  } finally {
    cleanup(base);
  }
});

test('ui：缺横屏稿的警告进 --json warnings，不影响 ok', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writePrototype(root, `${SHELL_LINK}${CSS_LINK}${ANNOTATOR}${ANCHORS}`);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版', '--json'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.checks.find((item) => item.name === 'landscape')?.ok, true);
    assert.ok(
      parsed.warnings.some((warning) => warning.includes('没有横屏稿（不阻止本次派活）')),
      `实际 warnings：${JSON.stringify(parsed.warnings)}`,
    );
  } finally {
    cleanup(base);
  }
});

test('ui：同目录有 *844*.png 横屏稿 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    writePrototype(root, `${SHELL_LINK}${CSS_LINK}${ANNOTATOR}${ANCHORS}`);
    writeFileSync(path.join(root, '原型', '页面-844.png'), 'png\n', 'utf8');
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /横屏截图：页面-844\.png/);
  } finally {
    cleanup(base);
  }
});

test('ui：缺用户确认原话 → 拒绝；待评审阶段用例表只警告', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = writePrototype(root, '<div data-ann="header"></div>');
    const run = gate(['ui', '--target=prototype', '--prototype', proto, '--json'], root);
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

test('ui：真实 CSS + 横屏 + 可标注 + 外壳 + 已登记 + 用例表 + 确认 → 放行', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const proto = prepareUiReady(root);
    const acceptance = writeAcceptance(root, GOOD_ACCEPTANCE);
    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版，可以落代码'],
      root,
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /放行/);
    assert.match(run.stdout, /引用真实构建 CSS/);
    assert.match(run.stdout, /横屏分支/);
    assert.match(run.stdout, /可标注/);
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
    const run = gate(['ui', '--target=prototype', '--prototype', proto, '--approval', '用户确认这版'], root);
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
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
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
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', acceptance, '--approval', '用户确认这版'],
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
    const proto = prepareUiReady(root);
    writePrototype(root, GOOD_BODY);

    const run = gate(['ui', '--target=prototype', '--prototype', proto, '--acceptance', writeAcceptance(root, GOOD_ACCEPTANCE), '--approval', '用户确认这版'], root);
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
    const proto = prepareUiReady(root);
    writeRegistry(root, []);

    const run = gate(
      ['ui', '--target=prototype', '--prototype', proto, '--acceptance', writeAcceptance(root, GOOD_ACCEPTANCE), '--approval', '用户确认这版'],
      root,
    );
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /registry\.json/);
    assert.match(run.stdout, /未登记/);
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

    const run = gate(['deploy', '--branch', 'main', '--expect-commit', headSha, '--receipt', receipt, '--json'], root);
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

test('deploy：release 祖先与批准 SHA 不同 → 拒绝并显示两个 SHA', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const actual = git(['rev-parse', 'HEAD'], root);
    writeFileSync(path.join(root, 'note.txt'), 'later\n', 'utf8');
    const expected = commitAll(root, 'approved');
    git(['update-ref', 'refs/remotes/origin/release', expected], root);
    git(['update-ref', 'refs/remotes/origin/test', expected], root);
    git(['checkout', '--detach', actual], root);
    writeDist(root);
    const receipt = writeReceipt(root);

    const run = gate(['deploy', '--branch', 'main', '--expect-commit', expected, '--receipt', receipt], root);
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /expect-commit/);
    assert.ok(run.stdout.includes(actual) && run.stdout.includes(expected), run.stdout);
  } finally {
    cleanup(base);
  }
});

test('deploy：完整批准 SHA 放行，缺少或不完整的批准 SHA 拒绝', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    const head = git(['rev-parse', 'HEAD'], root);
    git(['update-ref', 'refs/remotes/origin/release', head], root);
    git(['update-ref', 'refs/remotes/origin/test', head], root);
    writeDist(root);
    const receipt = writeReceipt(root);
    const args = ['deploy', '--branch', 'main', '--receipt', receipt];

    const allowed = gate([...args, '--expect-commit', head], root);
    assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
    for (const invalid of [
      [],
      ['--expect-commit', head.slice(0, 12)],
      ['--expect-commit', 'z'.repeat(40)],
      ['--expect-commit', head, '--expect-commit', head],
    ]) {
      const run = gate([...args, ...invalid], root);
      assert.equal(run.status, 1, run.stdout + run.stderr);
      assert.match(run.stdout, /expect-commit/);
    }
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

// ---------------------------------------------------------------- 任务卡校验（2026-12-20 --task T-…|路径）

function taskCardText(overrides = {}, options = {}) {
  const base = {
    id: 'T-20261220-02',
    title: '夹具任务卡',
    type: 'M',
    state: 'ready',
    priority: 'P1',
    owner: 'lead',
    executor: 'impl-agent',
    acceptance: 'docs/验收/治理工具-验收用例-2026-12-20.md',
    next_check: '2026-12-20',
    updated: '2026-12-20',
  };
  const data = { ...base, ...overrides };
  const frontmatter = Object.entries(data)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
  const body =
    options.body ??
    '\n# 夹具卡\n\n## 验收命令 / 证据\n- `node --test tools/check-gate.test.mjs`\n';
  return `---\n${frontmatter}\n---\n${body}`;
}

function writeTaskCard(root, name, text) {
  mkdirSync(path.join(root, 'docs', '任务卡'), { recursive: true });
  writeFileSync(path.join(root, 'docs', '任务卡', name), text, 'utf8');
  return `docs/任务卡/${name}`;
}

function dirtyCode(root) {
  mkdirSync(path.join(root, 'src'), { recursive: true });
  writeFileSync(path.join(root, 'src', 'feature.ts'), 'export const z = 3;\n', 'utf8');
}

test('任务卡：合法卡（空格/等号/路径 + strict）→ 放行并显示卡状态', () => {
  const { base, root } = makeRepo('wt-task');
  try {
    dirtyCode(root);
    const cardPath = writeTaskCard(root, 'T-20261220-02-demo.md', taskCardText());

    const spaced = gate(['code', '--task', 'T-20261220-02'], root);
    assert.equal(spaced.status, 0, spaced.stdout + spaced.stderr);
    assert.match(spaced.stdout, /放行/);
    assert.match(spaced.stdout, /任务卡有效：T-20261220-02/);
    assert.match(spaced.stdout, /state=ready/);

    const equalJson = gate(['code', '--task=T-20261220-02', '--json'], root);
    assert.equal(equalJson.status, 0, equalJson.stdout + equalJson.stderr);
    const parsed = JSON.parse(equalJson.stdout);
    assert.equal(parsed.ok, true);
    const cardCheck = parsed.checks.find((item) => item.name === 'task-card');
    assert.ok(cardCheck, `缺少 task-card 检查：${JSON.stringify(parsed.checks)}`);
    assert.equal(cardCheck.ok, true);
    assert.match(cardCheck.detail, /state=ready/);

    const strict = gate(['code', '--task', 'T-20261220-02', '--strict'], root);
    assert.equal(strict.status, 0, strict.stdout + strict.stderr);
    assert.match(strict.stdout, /任务卡有效：T-20261220-02/);

    const byPath = gate(['code', '--task', cardPath, '--strict'], root);
    assert.equal(byPath.status, 0, byPath.stdout + byPath.stderr);
    assert.match(byPath.stdout, /放行/);
  } finally {
    cleanup(base);
  }
});

test('任务卡：不存在 → 默认 warning 放行；--strict 拒绝（ID 与路径两种）', () => {
  const { base, root } = makeRepo('wt-task');
  try {
    dirtyCode(root);
    const soft = gate(['code', '--task', 'T-20261220-99', '--json'], root);
    assert.equal(soft.status, 0, soft.stdout + soft.stderr);
    const parsed = JSON.parse(soft.stdout);
    assert.equal(parsed.ok, true);
    assert.ok(
      parsed.warnings.some((warning) => warning.includes('任务卡不存在：T-20261220-99')),
      `实际 warnings：${JSON.stringify(parsed.warnings)}`,
    );
    assert.equal(parsed.checks.find((item) => item.name === 'task-card')?.ok, true);

    const strict = gate(['code', '--task', 'T-20261220-99', '--strict'], root);
    assert.equal(strict.status, 1, strict.stdout + strict.stderr);
    assert.match(strict.stdout, /任务卡不存在：T-20261220-99/);

    const missingPath = gate(['code', '--task', 'docs/任务卡/missing.md', '--strict'], root);
    assert.equal(missingPath.status, 1, missingPath.stdout + missingPath.stderr);
    assert.match(missingPath.stdout, /任务卡不存在：docs\/任务卡\/missing\.md/);
  } finally {
    cleanup(base);
  }
});

test('任务卡：缺 owner → 默认 warning 放行；--strict 拒绝并指出 owner', () => {
  const { base, root } = makeRepo('wt-task');
  try {
    dirtyCode(root);
    writeTaskCard(
      root,
      'T-20261220-03-missing-owner.md',
      taskCardText({ id: 'T-20261220-03', owner: undefined }),
    );
    const soft = gate(['code', '--task', 'T-20261220-03'], root);
    assert.equal(soft.status, 0, soft.stdout + soft.stderr);
    assert.match(soft.stdout, /放行/);
    assert.match(soft.stdout, /默认仅 warning/);
    assert.match(soft.stdout, /缺少 owner/);

    const strict = gate(['code', '--task', 'T-20261220-03', '--strict'], root);
    assert.equal(strict.status, 1, strict.stdout + strict.stderr);
    assert.match(strict.stdout, /拒绝/);
    assert.match(strict.stdout, /缺少 owner/);
  } finally {
    cleanup(base);
  }
});

test('任务卡：id 不匹配 / state 非法 / 缺验收命令 / next_check 非法 → strict 全列出', () => {
  const { base, root } = makeRepo('wt-task');
  try {
    dirtyCode(root);
    writeTaskCard(
      root,
      'T-20261220-04-bad.md',
      taskCardText(
        {
          id: 'T-20261220-99',
          state: 'bogus',
          acceptance: undefined,
          next_check: '2026-13-40',
        },
        { body: '\n# 坏卡\n\n## 目标\n- 没有验收命令段\n' },
      ),
    );
    const strict = gate(['code', '--task', 'T-20261220-04', '--strict', '--json'], root);
    assert.equal(strict.status, 1, strict.stdout + strict.stderr);
    const parsed = JSON.parse(strict.stdout);
    assert.equal(parsed.ok, false);
    const cardCheck = parsed.checks.find((item) => item.name === 'task-card');
    assert.equal(cardCheck?.ok, false);
    assert.match(cardCheck.detail, /id 不匹配：期望 T-20261220-04，卡内 id=T-20261220-99/);
    assert.match(cardCheck.detail, /state 非法：bogus/);
    assert.match(cardCheck.detail, /缺少验收命令/);
    assert.match(cardCheck.detail, /next_check 格式不合法/);
  } finally {
    cleanup(base);
  }
});

test('任务卡：acceptance 为空但正文含「验收命令 / 测试命令」段 → 有效', () => {
  const { base, root } = makeRepo('wt-task');
  try {
    dirtyCode(root);
    writeTaskCard(
      root,
      'T-20261220-05-body-acceptance.md',
      taskCardText(
        { id: 'T-20261220-05', acceptance: undefined },
        {
          body:
            '\n# 正文验收\n\n## 测试命令\n\n- 运行 `node --test tools/check-gate.test.mjs`，预期全部通过\n',
        },
      ),
    );
    const strict = gate(['code', '--task', 'T-20261220-05', '--strict'], root);
    assert.equal(strict.status, 0, strict.stdout + strict.stderr);
    assert.match(strict.stdout, /任务卡有效：T-20261220-05/);
  } finally {
    cleanup(base);
  }
});

test('任务卡：旧会话代号 --task S12 仍走会话台账，不追加 task-card 检查', () => {
  const { base, root } = makeRepo('wt-s12');
  try {
    mkdirSync(path.join(root, 'docs'), { recursive: true });
    writeFileSync(
      path.join(root, 'docs', '会话台账.md'),
      '# 会话台账\n\n| 代号 | 工作区 |\n| --- | --- |\n| **S12** | 动作闸门 |\n',
      'utf8',
    );
    dirtyCode(root);
    const run = gate(['code', '--task', 'S12', '--json'], root);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const parsed = JSON.parse(run.stdout);
    assert.equal(parsed.ok, true);
    assert.ok(
      !parsed.checks.some((item) => item.name === 'task-card'),
      `旧代号不应触发任务卡校验：${JSON.stringify(parsed.checks)}`,
    );
    assert.equal(parsed.warnings.length, 0);
  } finally {
    cleanup(base);
  }
});

test('任务卡：owner/executor/acceptance 为占位值（待定/待派（…）/—/待补/待补命令）→ strict 拒绝', () => {
  const { base, root } = makeRepo('wt-task');
  try {
    dirtyCode(root);
    writeTaskCard(
      root,
      'T-20261220-06-placeholder.md',
      taskCardText(
        {
          id: 'T-20261220-06',
          owner: '待定',
          executor: '待派（实现子代理，按 D7 临时回退并登记）',
          acceptance: undefined,
        },
        { body: '\n# 占位卡\n\n## 验收命令 / 证据\n- 待补\n' },
      ),
    );
    const soft = gate(['code', '--task', 'T-20261220-06'], root);
    assert.equal(soft.status, 0, soft.stdout + soft.stderr);
    assert.match(soft.stdout, /默认仅 warning/);
    assert.match(soft.stdout, /缺少 owner/);
    assert.match(soft.stdout, /缺少 executor/);
    assert.match(soft.stdout, /缺少验收命令/);

    const strict = gate(['code', '--task', 'T-20261220-06', '--strict', '--json'], root);
    assert.equal(strict.status, 1, strict.stdout + strict.stderr);
    const parsed = JSON.parse(strict.stdout);
    const cardCheck = parsed.checks.find((item) => item.name === 'task-card');
    assert.equal(cardCheck?.ok, false);
    assert.match(cardCheck.detail, /缺少 owner/);
    assert.match(cardCheck.detail, /缺少 executor/);
    assert.match(cardCheck.detail, /缺少验收命令/);
  } finally {
    cleanup(base);
  }
});
