/**
 * `tools/wt.mjs` 自测（六并行工位 + 三固定目录 + 统一共享依赖）。
 *
 * 跑法：`node --test tools/wt.test.mjs`
 * 使用 os.tmpdir() 临时 git 裸仓库与模拟 worktree 根目录，互不干扰真实 D:\roco-build。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./wt.mjs', import.meta.url));

function git(cwd, args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${res.status}): ${res.stdout}\n${res.stderr}`);
  }
  return (res.stdout || '').trim();
}

function runWt(args, cwd) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 60000,
  });
  if (res.error) throw res.error;
  return res;
}

/** 创建带 origin(bare) + mainRepo(含 test & release 分支) + 空 wtRoot 的完整测试夹具。 */
function makeEnv(t) {
  const base = mkdtempSync(join(tmpdir(), 'wt-mgr-'));
  t.after(() => {
    try {
      rmSync(base, { recursive: true, force: true });
    } catch {
      // Windows 偶尔句柄延迟释放，忽略清理告警
    }
  });
  const bare = join(base, 'origin.git');
  const mainRepo = join(base, 'main-repo');
  const wtRoot = join(base, 'roco-build');
  mkdirSync(bare, { recursive: true });
  mkdirSync(mainRepo, { recursive: true });
  mkdirSync(wtRoot, { recursive: true });

  git(bare, ['init', '--bare']);
  git(mainRepo, ['init']);
  git(mainRepo, ['config', 'user.email', 'test@example.com']);
  git(mainRepo, ['config', 'user.name', 'Test User']);
  git(mainRepo, ['checkout', '-b', 'test']);
  writeFileSync(join(mainRepo, '.gitignore'), 'node_modules/\n', 'utf8');
  writeFileSync(join(mainRepo, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0' }), 'utf8');
  writeFileSync(join(mainRepo, 'package-lock.json'), JSON.stringify({ name: 'fixture', lockfileVersion: 3 }), 'utf8');
  writeFileSync(join(mainRepo, 'README.md'), '# fixture\n', 'utf8');
  git(mainRepo, ['add', '.']);
  git(mainRepo, ['commit', '-m', 'init']);
  git(mainRepo, ['branch', 'release']);
  git(mainRepo, ['remote', 'add', 'origin', bare]);
  git(mainRepo, ['push', '-u', 'origin', 'test']);
  git(mainRepo, ['push', '-u', 'origin', 'release']);

  // 造一份假依赖目录用于 --deps-source 迁移测试
  const fakeDeps = join(base, 'fake-nm');
  mkdirSync(join(fakeDeps, 'vitest'), { recursive: true });
  writeFileSync(join(fakeDeps, 'vitest', 'package.json'), '{"name":"vitest"}', 'utf8');

  return { base, bare, mainRepo, wtRoot, fakeDeps };
}

test('init：创建 3 个固定目录 + 6 个并行工位 + 共享 _deps，且幂等可重复运行', (t) => {
  const { mainRepo, wtRoot, fakeDeps } = makeEnv(t);
  const res = runWt(
    ['init', '--root', wtRoot, '--repo', mainRepo, '--deps-source', fakeDeps],
    mainRepo,
  );
  assert.equal(res.status, 0, res.stdout + res.stderr);

  for (const name of ['lead', 'review', 'release', 'slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5', 'slot-6']) {
    const dir = join(wtRoot, name);
    assert.ok(existsSync(dir), `应创建 ${name}`);
    const nm = join(dir, 'node_modules');
    assert.ok(existsSync(nm), `${name} 应挂好 node_modules`);
    assert.ok(lstatSync(nm).isSymbolicLink(), `${name}/node_modules 应是软链接/junction`);
  }
  assert.ok(existsSync(join(wtRoot, '_deps', 'node_modules', 'vitest', 'package.json')));
  assert.ok(existsSync(join(wtRoot, '_deps', '.lock-hash')));

  // 重复执行 init 幂等成功
  const res2 = runWt(['init', '--root', wtRoot, '--repo', mainRepo], mainRepo);
  assert.equal(res2.status, 0, res2.stdout + res2.stderr);

  // status --json 核对
  const st = runWt(['status', '--root', wtRoot, '--repo', mainRepo, '--json'], mainRepo);
  assert.equal(st.status, 0, st.stdout + st.stderr);
  const data = JSON.parse(st.stdout);
  assert.equal(data.fixed.length, 3);
  assert.equal(data.slots.length, 6);
  assert.ok(data.slots.every((s) => s.state === 'idle' && s.depsStatus === 'OK'));
});

test('claim 与 release：按顺序分配 6 个工位，第 7 个拒绝；未提交或未合入时拦住 release', (t) => {
  const { mainRepo, wtRoot, fakeDeps } = makeEnv(t);
  assert.equal(
    runWt(['init', '--root', wtRoot, '--repo', mainRepo, '--deps-source', fakeDeps], mainRepo).status,
    0,
  );

  // 连续领满 6 个工位
  for (let i = 1; i <= 6; i += 1) {
    const r = runWt(
      ['claim', `feat/task-${i}`, '--task', `T-20261227-0${i}`, '--owner', 'ds-1', '--root', wtRoot, '--repo', mainRepo, '--no-fetch'],
      mainRepo,
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`slot-${i}`));
  }

  // 第 7 个必须拒绝
  const r7 = runWt(
    ['claim', 'feat/task-7', '--root', wtRoot, '--repo', mainRepo, '--no-fetch'],
    mainRepo,
  );
  assert.equal(r7.status, 1);
  assert.match(r7.stdout + r7.stderr, /全满|没有空闲/);

  // 固定目录不允许 release
  const relLead = runWt(['release', 'lead', '--root', wtRoot, '--repo', mainRepo], mainRepo);
  assert.equal(relLead.status, 1);

  // slot-1 有未提交改动时拦住 release
  const s1 = join(wtRoot, 'slot-1');
  writeFileSync(join(s1, 'draft.txt'), 'uncommitted\n', 'utf8');
  const dirtyRel = runWt(['release', 'slot-1', '--root', wtRoot, '--repo', mainRepo], mainRepo);
  assert.equal(dirtyRel.status, 1);
  assert.match(dirtyRel.stdout + dirtyRel.stderr, /未提交/);

  // 提交到分支但未合入 origin/test 时拦住 release
  git(s1, ['add', 'draft.txt']);
  git(s1, ['commit', '-m', 'wip']);
  const unmergedRel = runWt(['release', 'slot-1', '--root', wtRoot, '--repo', mainRepo], mainRepo);
  assert.equal(unmergedRel.status, 1);
  assert.match(unmergedRel.stdout + unmergedRel.stderr, /未合入/);

  // 推远端后允许用 --keep-branch 归还工位且保留分支
  git(s1, ['push', '-u', 'origin', 'feat/task-1']);
  const keepRel = runWt(
    ['release', 'slot-1', '--keep-branch', '--root', wtRoot, '--repo', mainRepo],
    mainRepo,
  );
  assert.equal(keepRel.status, 0, keepRel.stdout + keepRel.stderr);
  assert.ok(git(mainRepo, ['branch', '--list', 'feat/task-1']).includes('feat/task-1'));

  // slot-2 没有新提交（已合入 origin/test）直接 release 并删除本地分支
  const cleanRel = runWt(['release', 'slot-2', '--root', wtRoot, '--repo', mainRepo], mainRepo);
  assert.equal(cleanRel.status, 0, cleanRel.stdout + cleanRel.stderr);
  assert.equal(git(mainRepo, ['branch', '--list', 'feat/task-2']), '');
});

test('isolated-deps 与 deps-sync：隔离工位释放后自动恢复共享软链接；锁文件变化能识别 OUTDATED', (t) => {
  const { mainRepo, wtRoot, fakeDeps } = makeEnv(t);
  assert.equal(
    runWt(['init', '--root', wtRoot, '--repo', mainRepo, '--deps-source', fakeDeps], mainRepo).status,
    0,
  );

  // 申请带 --isolated-deps 的 slot-3
  const r = runWt(
    ['claim', 'feat/dep-upgrade', '--slot', 'slot-3', '--isolated-deps', '--root', wtRoot, '--repo', mainRepo, '--no-fetch'],
    mainRepo,
  );
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const s3nm = join(wtRoot, 'slot-3', 'node_modules');
  assert.equal(existsSync(s3nm), false, '隔离模式应先移除共享软链接');

  // 模拟工位里自己装了独立 node_modules
  mkdirSync(join(s3nm, 'custom-pkg'), { recursive: true });
  writeFileSync(join(s3nm, 'custom-pkg', 'index.js'), '', 'utf8');

  const st1 = JSON.parse(
    runWt(['status', '--root', wtRoot, '--repo', mainRepo, '--json'], mainRepo).stdout,
  );
  const slot3 = st1.slots.find((s) => s.name === 'slot-3');
  assert.equal(slot3.depsStatus, 'ISOLATED');

  // release 后应清掉独立目录并恢复共享 junction
  const rel = runWt(['release', 'slot-3', '--root', wtRoot, '--repo', mainRepo], mainRepo);
  assert.equal(rel.status, 0, rel.stdout + rel.stderr);
  assert.ok(lstatSync(s3nm).isSymbolicLink(), '释放后应恢复共享软链接');

  // 修改 _deps/.lock-hash 模拟过期依赖
  writeFileSync(join(wtRoot, '_deps', '.lock-hash'), '000000000000', 'utf8');
  const st2 = JSON.parse(
    runWt(['status', '--root', wtRoot, '--repo', mainRepo, '--json'], mainRepo).stdout,
  );
  assert.equal(st2.fixed[0].depsStatus, 'OUTDATED');
});

test('audit：干净环境返回 0；发现私建 wt-* 或超时占用工位返回 1', (t) => {
  const { mainRepo, wtRoot, fakeDeps } = makeEnv(t);
  assert.equal(
    runWt(['init', '--root', wtRoot, '--repo', mainRepo, '--deps-source', fakeDeps], mainRepo).status,
    0,
  );

  const okAudit = runWt(['audit', '--root', wtRoot, '--repo', mainRepo, '--json'], mainRepo);
  assert.equal(okAudit.status, 0, okAudit.stdout + okAudit.stderr);
  assert.equal(JSON.parse(okAudit.stdout).ok, true);

  // 私建一个旧风格 wt-rogue 工作树
  git(mainRepo, ['worktree', 'add', '-b', 'feat/rogue', join(wtRoot, 'wt-rogue'), 'origin/test']);
  const badAudit = runWt(['audit', '--root', wtRoot, '--repo', mainRepo, '--json'], mainRepo);
  assert.equal(badAudit.status, 1, badAudit.stdout + badAudit.stderr);
  const parsed = JSON.parse(badAudit.stdout);
  assert.equal(parsed.ok, false);
  assert.ok(parsed.unmanagedWorktrees.some((w) => w.name === 'wt-rogue'));

  // 写一个超期 5 天的 claimedAt
  const statePath = join(wtRoot, '_wt-state.json');
  const st = JSON.parse(readFileSync(statePath, 'utf8'));
  st.slots['slot-1'] = {
    state: 'claimed',
    task: 'T-20261220-99',
    branch: 'feat/old',
    owner: 'ds',
    claimedAt: new Date(Date.now() - 5 * 86400_000).toISOString(),
  };
  writeFileSync(statePath, JSON.stringify(st, null, 2), 'utf8');

  const staleAudit = runWt(['audit', '--stale-days', '3', '--root', wtRoot, '--repo', mainRepo, '--json'], mainRepo);
  assert.equal(staleAudit.status, 1);
  const parsed2 = JSON.parse(staleAudit.stdout);
  assert.ok(parsed2.staleSlots.some((s) => s.name === 'slot-1'));
});
