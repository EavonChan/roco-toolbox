/**
 * 标注工具构建开关 / 发版断言（S22，2026-12-06）。
 *
 * 跑法：`node --test tools/test/annotator-injection.test.mjs`
 *
 * 真构建两次（`vite build` 到临时目录，不碰仓库 dist）：
 *   ① VITE_ANNOTATOR=1 → 产物里能找到 annotator.js 的标记，且是动态 chunk；
 *   ② 不带变量        → 产物里一处标注工具都没有（含 public/annotator.js 的旧副本）；
 * 再跑 deploy-web.mjs 的断言：
 *   ③ 正式站（main）遇到含标注工具的 dist → 拒绝，并在 stderr 指出是标注工具；
 *   ④ test 通道遇到不含标注工具的 dist → 拒绝，并给出 VITE_ANNOTATOR=1 的构建命令；
 *   ⑤ test 通道 + 含标注工具的 dist → 放行（dry-run）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const VITE_BIN = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const DEPLOY = join(ROOT, 'scripts', 'deploy-web.mjs');
const MARKERS = ['MobileAnnotator', 'roco.annot.test.v1', 'ma-root'];
const PAGES_APK = 'https://roco-toolbox-downloads.pages.dev/android/roco-toolbox-latest.apk';

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** 真跑一次 vite build；返回产物目录。 */
function build({ annotator }) {
  const outDir = tempDir('roco-annotator-build-');
  const env = { ...process.env };
  if (annotator) env.VITE_ANNOTATOR = '1';
  else delete env.VITE_ANNOTATOR;
  const run = spawnSync(
    process.execPath,
    [VITE_BIN, 'build', '--outDir', outDir, '--emptyOutDir'],
    { cwd: ROOT, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 },
  );
  assert.equal(run.status, 0, `vite build 失败（annotator=${annotator}）：\n${run.stdout}\n${run.stderr}`);
  return outDir;
}

function scan(dir) {
  const hits = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(js|mjs|html|css)$/i.test(entry.name)) continue;
      const text = readFileSync(full, 'utf8');
      const markers = MARKERS.filter((marker) => text.includes(marker));
      if (markers.length) hits.push({ file: full, markers });
    }
  };
  walk(dir);
  return hits;
}

function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

test('① VITE_ANNOTATOR=1 构建：产物含标注工具，且是动态 chunk', { timeout: 300000 }, () => {
  const out = build({ annotator: true });
  try {
    const hits = scan(out);
    assert.ok(hits.length > 0, '带变量的构建产物里必须能找到标注工具');
    const chunk = hits.find((hit) => /_virtual_roco-annotator/.test(hit.file));
    assert.ok(chunk, `应由虚拟模块切成独立 chunk，实际命中：${hits.map((hit) => hit.file).join('、')}`);
    assert.ok(
      readFileSync(chunk.file, 'utf8').includes('挪动'),
      'chunk 里应是手机版脚本（含「挪动」）',
    );
    const served = readFileSync(join(out, 'annotator.js'), 'utf8');
    assert.match(served, /S10 mobile-annotator\.js sha256=/i, '书签副本应注明 S10 源哈希');
    assert.ok(served.includes('MobileAnnotator'), '书签副本应包含 S10 脚本');
    assert.match(served, /roco\.annot\.test\.v1/, '书签副本应包含注入胶水（独立 storage key）');
    assert.ok(existsSync(join(out, 'mobile-annotator.css')), 'S10 的样式要一起进 dist');
  } finally {
    cleanup(out);
  }
});

test('② 不带 VITE_ANNOTATOR 构建：产物一处标注工具都没有', { timeout: 300000 }, () => {
  const out = build({ annotator: false });
  try {
    const hits = scan(out);
    assert.deepEqual(hits, [], `正式构建不允许出现标注工具，实际命中：${JSON.stringify(hits)}`);
    assert.equal(existsSync(join(out, 'annotator.js')), false, 'public/annotator.js 的旧副本也不能进产物');
    assert.equal(existsSync(join(out, 'mobile-annotator.css')), false, '标注样式也不能进产物');
    const named = readdirSync(out, { recursive: true })
      .filter((name) => typeof name === 'string' && /annotator/i.test(name));
    assert.deepEqual(named, [], `产物里不应有 annotator 相关文件名：${named.join('、')}`);
  } finally {
    cleanup(out);
  }
});

/** 造一个最小 dist（可带 / 不带标注工具），返回跑 deploy-web 的函数。 */
function deployFixture({ annotator, text = 'RocoServer' }) {
  const root = tempDir('roco-deploy-');
  const dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<script src="/assets/index-QA123.js"></script>');
  const marker = 'window.MobileAnnotator = { count: 0 };\n';
  writeFileSync(
    join(dist, 'assets', 'index-QA123.js'),
    text + (annotator ? '\n' + marker : ''),
  );
  if (annotator) {
    writeFileSync(join(dist, 'annotator.js'), marker);
  }
  mkdirSync(join(dist, 'android'), { recursive: true });
  const manifest = JSON.stringify({ versionCode: 40, versionName: '1.5.6', apkUrl: PAGES_APK });
  for (const name of ['version.json', 'version-18.json']) {
    writeFileSync(join(dist, 'android', name), manifest);
  }
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '-q');
  git('-c', 'user.email=deploy@example.com', '-c', 'user.name=deploy', 'commit', '--allow-empty', '-qm', 'fixture');
  const head = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/release', head);
  const run = (args) => {
    const expectCommit = args[args.indexOf('--branch') + 1] === 'main' ? ['--expect-commit', head] : [];
    return spawnSync(process.execPath, [DEPLOY, ...args, '--dist', dist, '--dry-run', ...expectCommit], {
      cwd: root,
      encoding: 'utf8',
    });
  };
  return { root, dist, run };
}

test('③ main 部署断言：产物含标注工具 → 拒绝，并指出是标注工具', () => {
  const fixture = deployFixture({ annotator: true });
  try {
    const run = fixture.run(['--branch', 'main', '--approve-production']);
    assert.notEqual(run.status, 0, '含标注工具的 dist 不能发正式站');
    assert.match(run.stderr, /正式站禁止标注工具/);
    assert.match(run.stderr, /annotator\.js|_virtual_roco-annotator/);
    assert.doesNotMatch(run.stdout, /开始部署/);
  } finally {
    cleanup(fixture.root);
  }
});

test('④ test 通道断言：产物不含标注工具 → 拒绝，并给出构建命令', () => {
  const fixture = deployFixture({ annotator: false });
  try {
    const run = fixture.run(['--branch', 'test']);
    assert.notEqual(run.status, 0, 'test 通道默认要求带标注工具');
    assert.match(run.stderr, /没有标注工具/);
    assert.match(run.stderr, /VITE_ANNOTATOR=1 npm run build/);
    assert.match(run.stderr, /--no-annotator/);
  } finally {
    cleanup(fixture.root);
  }
});

test('⑤ test 通道 + 含标注工具的 dist → 放行（dry-run 不部署）', () => {
  const fixture = deployFixture({ annotator: true });
  try {
    const run = fixture.run(['--branch', 'test', '--annotator']);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /产物含标注工具/);
    assert.match(run.stdout, /演练通过/);
  } finally {
    cleanup(fixture.root);
  }
});
