#!/usr/bin/env node
/**
 * 本地工作树工位管理工具（3 个固定目录 + 6 个循环并行工位 + 1 份共享依赖）。
 *
 * 目录约定（默认根目录 D:\roco-build，可用 --root 或 ROCO_WT_ROOT 覆盖）：
 *   固定目录（3）：
 *     - lead     主控专用（改文档、管任务卡、合并、发测试站）
 *     - review   只读审查 & 定时任务专用（始终跟 origin/test，永不合业务代码）
 *     - release  正式站构建专用（始终干净对着 origin/release）
 *   并行工位（6）：
 *     - slot-1 ~ slot-6  常规/复杂任务并行用；空闲时停在 detached origin/test，不锁任何分支
 *   共享依赖（1）：
 *     - _deps\node_modules  所有受管目录通过 NTFS junction 统一链接到这里
 *     - _deps\.lock-hash    安装时对应的 package-lock.json SHA-256（前 12 位）
 *   状态文件：
 *     - _wt-state.json      记录各工位占用状态、任务卡、分支、负责人、领取时间
 *
 * 常用命令：
 *   node tools/wt.mjs init [--deps-source <dir> | --move-source <dir> | --skip-deps] [--dry-run]
 *   node tools/wt.mjs status [--json]
 *   node tools/wt.mjs claim <branch> [--task T-xxx] [--owner name] [--base origin/test] [--slot slot-N] [--existing] [--isolated-deps] [--no-fetch]
 *   node tools/wt.mjs release <slot-N> [--keep-branch] [--force] [--no-fetch]
 *   node tools/wt.mjs deps-sync [--source <dir> | --move-source <dir> | --install | --relink]
 *   node tools/wt.mjs audit [--stale-days 3] [--json]
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ROOT = process.env.ROCO_WT_ROOT || 'D:\\roco-build';
export const DEFAULT_SLOT_COUNT = 6;
export const FIXED_ROLES = ['lead', 'review', 'release'];
export const SLOT_NAMES = Array.from({ length: DEFAULT_SLOT_COUNT }, (_, i) => `slot-${i + 1}`);
export const MANAGED_NAMES = [...FIXED_ROLES, ...SLOT_NAMES];
export const PROTECTED_BRANCHES = new Set(['main', 'master', 'test', 'release', 'lead/test']);

const DEPS_DIR_NAME = '_deps';
const STATE_FILE_NAME = '_wt-state.json';

/** 解析命令行参数：支持 --key value、--key=value、--flag。 */
export function parseArgs(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 2) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
        continue;
      }
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (
        next !== undefined &&
        !next.startsWith('--') &&
        !['json', 'dry-run', 'no-fetch', 'force', 'keep-branch', 'isolated-deps', 'existing', 'skip-deps', 'install', 'relink', 'help'].includes(key)
      ) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
      continue;
    }
    flags._.push(arg);
  }
  return flags;
}

function normPath(p) {
  const abs = resolve(p);
  try {
    return realpathSync.native(abs).replace(/\//g, '\\').toLowerCase();
  } catch {
    try {
      const parentReal = realpathSync.native(dirname(abs));
      return join(parentReal, basename(abs)).replace(/\//g, '\\').toLowerCase();
    } catch {
      return abs.replace(/\//g, '\\').toLowerCase();
    }
  }
}

function gitRun(cwd, args, { allowFail = false } = {}) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  if (res.error) throw res.error;
  if (res.status !== 0 && !allowFail) {
    const detail = (res.stderr || res.stdout || '').trim();
    throw new Error(`git ${args.join(' ')} 失败（exit ${res.status}）：${detail}`);
  }
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
  };
}

/** 推算当前脚本所在仓库根路径（可被 --repo 覆盖）。 */
export function resolveRepo(flags) {
  if (typeof flags.repo === 'string' && flags.repo.trim()) {
    return resolve(flags.repo.trim());
  }
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const probe = gitRun(scriptDir, ['rev-parse', '--show-toplevel'], { allowFail: true });
  if (probe.ok && probe.stdout) return resolve(probe.stdout);
  const cwdProbe = gitRun(process.cwd(), ['rev-parse', '--show-toplevel'], { allowFail: true });
  if (cwdProbe.ok && cwdProbe.stdout) return resolve(cwdProbe.stdout);
  throw new Error('找不到 git 仓库，请用 --repo 指定仓库路径');
}

export function resolveRoot(flags) {
  return resolve(typeof flags.root === 'string' && flags.root.trim() ? flags.root.trim() : DEFAULT_ROOT);
}

/** 解析 `git worktree list --porcelain`。 */
export function listGitWorktrees(repo) {
  const res = gitRun(repo, ['worktree', 'list', '--porcelain']);
  const items = [];
  let cur = null;
  for (const rawLine of res.stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      if (cur) items.push(cur);
      cur = null;
      continue;
    }
    if (line.startsWith('worktree ')) {
      if (cur) items.push(cur);
      cur = { path: line.slice('worktree '.length).trim(), head: '', branch: null, detached: false, prunable: false };
    } else if (cur && line.startsWith('HEAD ')) {
      cur.head = line.slice('HEAD '.length).trim();
    } else if (cur && line.startsWith('branch ')) {
      cur.branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
    } else if (cur && line === 'detached') {
      cur.detached = true;
    } else if (cur && line === 'prunable') {
      cur.prunable = true;
    }
  }
  if (cur) items.push(cur);
  return items;
}

/** 读取主仓库路径（`git worktree list` 第一项即主仓）。 */
function getMainWorktreePath(repo) {
  const list = listGitWorktrees(repo);
  return list[0]?.path ? resolve(list[0].path) : resolve(repo);
}

export function lockHashOf(dir) {
  const lockFile = join(dir, 'package-lock.json');
  if (!existsSync(lockFile)) return null;
  const buf = readFileSync(lockFile);
  return createHash('sha256').update(buf).digest('hex').slice(0, 12);
}

function readDepsLockHash(root) {
  const hashFile = join(root, DEPS_DIR_NAME, '.lock-hash');
  if (!existsSync(hashFile)) return null;
  return readFileSync(hashFile, 'utf8').trim() || null;
}

function writeDepsLockHash(root, hash) {
  const depsDir = join(root, DEPS_DIR_NAME);
  mkdirSync(depsDir, { recursive: true });
  writeFileSync(join(depsDir, '.lock-hash'), `${hash}\n`, 'utf8');
}

export function readState(root) {
  const file = join(root, STATE_FILE_NAME);
  const empty = { version: 1, slotCount: DEFAULT_SLOT_COUNT, slots: {} };
  for (const name of SLOT_NAMES) {
    empty.slots[name] = { state: 'idle' };
  }
  if (!existsSync(file)) return empty;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    const merged = { ...empty, ...parsed, slots: { ...empty.slots, ...(parsed.slots || {}) } };
    return merged;
  } catch {
    return empty;
  }
}

export function writeState(root, state) {
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, STATE_FILE_NAME), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function removeNodeModulesEntry(nmPath) {
  if (!existsSync(nmPath)) {
    // 坏掉的 symlink 在 existsSync 下为 false，但 lstatSync 仍存在
    try {
      lstatSync(nmPath);
    } catch {
      return;
    }
  }
  const st = lstatSync(nmPath);
  if (st.isSymbolicLink()) {
    unlinkSync(nmPath);
  } else {
    rmSync(nmPath, { recursive: true, force: true });
  }
}

/** 把目标工作树的 node_modules 挂到 <root>/_deps/node_modules（Windows NTFS junction）。 */
export function linkSharedDeps(root, wtPath) {
  const target = join(root, DEPS_DIR_NAME, 'node_modules');
  if (!existsSync(target)) return false;
  const nmPath = join(wtPath, 'node_modules');
  try {
    const st = lstatSync(nmPath);
    if (st.isSymbolicLink()) {
      const currentTarget = readlinkSync(nmPath);
      if (normPath(currentTarget) === normPath(target)) return true;
      unlinkSync(nmPath);
    } else {
      rmSync(nmPath, { recursive: true, force: true });
    }
  } catch {
    // 不存在，直接建
  }
  symlinkSync(target, nmPath, process.platform === 'win32' ? 'junction' : 'dir');
  return true;
}

/** 检查单个工作树的 node_modules 状态。 */
export function inspectDeps(root, wtPath, isolatedFlag = false) {
  const nmPath = join(wtPath, 'node_modules');
  const sharedTarget = join(root, DEPS_DIR_NAME, 'node_modules');
  let st;
  try {
    st = lstatSync(nmPath);
  } catch {
    return isolatedFlag ? 'ISOLATED(空)' : 'MISSING';
  }
  if (!st.isSymbolicLink()) {
    return isolatedFlag ? 'ISOLATED' : 'LOCAL_COPY';
  }
  let target = '';
  try {
    target = readlinkSync(nmPath);
  } catch {
    return 'BROKEN';
  }
  if (!existsSync(target)) return 'BROKEN';
  if (normPath(target) !== normPath(sharedTarget)) return 'WRONG_TARGET';

  const expectedHash = lockHashOf(wtPath);
  const actualHash = readDepsLockHash(root);
  if (expectedHash && actualHash && expectedHash !== actualHash) {
    return 'OUTDATED';
  }
  return 'OK';
}

function inspectWorktreeGit(wtPath, baseRef = 'origin/test') {
  if (!existsSync(wtPath)) {
    return { exists: false, branch: null, head: null, dirtyCount: 0, untrackedCount: 0, ahead: 0, behind: 0 };
  }
  const head = gitRun(wtPath, ['rev-parse', '--short', 'HEAD'], { allowFail: true }).stdout || null;
  const branchRaw = gitRun(wtPath, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }).stdout || '';
  const branch = branchRaw === 'HEAD' ? '(detached)' : branchRaw || null;
  const st = gitRun(wtPath, ['status', '--porcelain'], { allowFail: true }).stdout;
  const lines = st
    ? st
        .split(/\r?\n/)
        .filter(Boolean)
        .filter((l) => !/^\?\?\s+node_modules\/?$/.test(l))
    : [];
  const untrackedCount = lines.filter((l) => l.startsWith('??')).length;
  const dirtyCount = lines.length - untrackedCount;
  let ahead = 0;
  let behind = 0;
  if (head) {
    const rev = gitRun(wtPath, ['rev-list', '--left-right', '--count', `${baseRef}...HEAD`], { allowFail: true });
    if (rev.ok && rev.stdout) {
      const [b, a] = rev.stdout.split(/\s+/).map((n) => Number(n) || 0);
      behind = b;
      ahead = a;
    }
  }
  return { exists: true, branch, head, dirtyCount, untrackedCount, ahead, behind };
}

function refExists(repo, ref) {
  return gitRun(repo, ['rev-parse', '--verify', '--quiet', ref], { allowFail: true }).ok;
}

function isMergedInto(repo, ref, targetRef) {
  return gitRun(repo, ['merge-base', '--is-ancestor', ref, targetRef], { allowFail: true }).ok;
}

function isPushedToRemote(repo, headRef) {
  const res = gitRun(repo, ['branch', '-r', '--contains', headRef], { allowFail: true });
  return res.ok && Boolean(res.stdout.trim());
}

/** `deps-sync`：同步唯一共享依赖库并重新挂接软链接。 */
export function cmdDepsSync(flags, repo, root) {
  const depsDir = join(root, DEPS_DIR_NAME);
  const depsNm = join(depsDir, 'node_modules');
  const lockSourceDir = existsSync(join(root, 'lead')) ? join(root, 'lead') : repo;
  const lockHash = lockHashOf(lockSourceDir);

  if (flags['move-source'] && typeof flags['move-source'] === 'string') {
    const src = resolve(flags['move-source']);
    if (!existsSync(src)) throw new Error(`找不到依赖源目录：${src}`);
    mkdirSync(depsDir, { recursive: true });
    if (existsSync(depsNm)) rmSync(depsNm, { recursive: true, force: true });
    renameSync(src, depsNm);
    console.log(`已移动共享依赖：${src} -> ${depsNm}`);
  } else if (flags.source && typeof flags.source === 'string') {
    const src = resolve(flags.source);
    if (!existsSync(src)) throw new Error(`找不到依赖源目录：${src}`);
    mkdirSync(depsDir, { recursive: true });
    if (existsSync(depsNm)) rmSync(depsNm, { recursive: true, force: true });
    cpSync(src, depsNm, { recursive: true });
    console.log(`已复制共享依赖：${src} -> ${depsNm}`);
  } else if (flags.install) {
    mkdirSync(depsDir, { recursive: true });
    const pkg = join(lockSourceDir, 'package.json');
    const lock = join(lockSourceDir, 'package-lock.json');
    if (!existsSync(pkg) || !existsSync(lock)) {
      throw new Error(`找不到 package.json 或 package-lock.json（${lockSourceDir}）`);
    }
    cpSync(pkg, join(depsDir, 'package.json'));
    cpSync(lock, join(depsDir, 'package-lock.json'));
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const res = spawnSync(npmCmd, ['ci'], { cwd: depsDir, encoding: 'utf8', stdio: 'inherit' });
    if (res.status !== 0) throw new Error(`npm ci 失败（exit ${res.status}）`);
  }

  if (existsSync(depsNm) && lockHash) {
    writeDepsLockHash(root, lockHash);
  }

  const state = readState(root);
  let linked = 0;
  for (const name of MANAGED_NAMES) {
    const wtPath = join(root, name);
    if (!existsSync(wtPath)) continue;
    if (state.slots[name]?.isolatedDeps) continue;
    if (linkSharedDeps(root, wtPath)) linked += 1;
  }
  console.log(`共享依赖同步完成：lock=${lockHash || '(无)'}，已链接 ${linked} 个受管工作树。`);
}

/** `init`：幂等创建 3 个固定目录 + 6 个并行工位 + 共享 _deps。 */
export function cmdInit(flags, repo, root) {
  const dryRun = Boolean(flags['dry-run']);
  const testRef = refExists(repo, 'origin/test') ? 'origin/test' : 'HEAD';
  const relRef = refExists(repo, 'origin/release') ? 'origin/release' : testRef;

  if (!flags['no-fetch'] && !dryRun && refExists(repo, 'origin/test')) {
    gitRun(repo, ['fetch', 'origin'], { allowFail: true });
  }

  const actions = [];
  if (!dryRun) mkdirSync(root, { recursive: true });

  // 1. 准备共享 _deps
  const depsSource = flags['deps-source'] || flags.source;
  const moveSource = flags['move-source'];
  const depsNm = join(root, DEPS_DIR_NAME, 'node_modules');
  if (!flags['skip-deps'] && !existsSync(depsNm)) {
    if (dryRun) {
      actions.push(`准备共享依赖：${depsNm}`);
    } else if (moveSource || depsSource) {
      cmdDepsSync({ source: depsSource, 'move-source': moveSource }, repo, root);
    } else {
      mkdirSync(join(root, DEPS_DIR_NAME), { recursive: true });
    }
  }

  const existingWts = listGitWorktrees(repo);
  const checkedOutBranches = new Set(existingWts.map((w) => w.branch).filter(Boolean));
  const registeredPaths = new Set(existingWts.map((w) => normPath(w.path)));

  // 2. 创建固定目录
  const fixedSpecs = [
    { name: 'lead', mode: 'lead', ref: testRef },
    { name: 'review', mode: 'detach', ref: testRef },
    { name: 'release', mode: 'detach', ref: relRef },
  ];

  for (const spec of fixedSpecs) {
    const wtPath = join(root, spec.name);
    if (existsSync(wtPath) && registeredPaths.has(normPath(wtPath))) {
      actions.push(`保留已有固定目录：${spec.name}`);
      if (!dryRun && !flags['skip-deps']) linkSharedDeps(root, wtPath);
      continue;
    }
    if (dryRun) {
      actions.push(`新建固定目录：${spec.name} (${spec.ref})`);
      continue;
    }
    if (spec.mode === 'lead') {
      const leadBranch = checkedOutBranches.has('test') ? 'lead/test' : 'test';
      if (refExists(repo, `refs/heads/${leadBranch}`) && !checkedOutBranches.has(leadBranch)) {
        gitRun(repo, ['worktree', 'add', wtPath, leadBranch]);
      } else {
        gitRun(repo, ['worktree', 'add', '-B', leadBranch, wtPath, spec.ref]);
      }
      checkedOutBranches.add(leadBranch);
    } else {
      gitRun(repo, ['worktree', 'add', '--detach', wtPath, spec.ref]);
    }
    if (!flags['skip-deps']) linkSharedDeps(root, wtPath);
    actions.push(`已创建固定目录：${spec.name} -> ${wtPath}`);
  }

  // 3. 创建 6 个并行工位（空闲时统一 detached at origin/test）
  const state = readState(root);
  for (const name of SLOT_NAMES) {
    const wtPath = join(root, name);
    if (existsSync(wtPath) && registeredPaths.has(normPath(wtPath))) {
      actions.push(`保留已有工位：${name}`);
      if (!dryRun && !flags['skip-deps'] && !state.slots[name]?.isolatedDeps) {
        linkSharedDeps(root, wtPath);
      }
      continue;
    }
    if (dryRun) {
      actions.push(`新建并行工位：${name} (detach ${testRef})`);
      continue;
    }
    gitRun(repo, ['worktree', 'add', '--detach', wtPath, testRef]);
    if (!flags['skip-deps']) linkSharedDeps(root, wtPath);
    if (!state.slots[name]) state.slots[name] = { state: 'idle' };
    actions.push(`已创建并行工位：${name} -> ${wtPath}`);
  }

  if (!dryRun) {
    const lockHash = lockHashOf(existsSync(join(root, 'lead')) ? join(root, 'lead') : repo);
    if (existsSync(depsNm) && lockHash && !readDepsLockHash(root)) {
      writeDepsLockHash(root, lockHash);
    }
    writeState(root, state);
  }

  for (const line of actions) console.log(line);
  console.log(dryRun ? '[dry-run] 未实际改动磁盘。' : `初始化完成：3 个固定目录 + ${DEFAULT_SLOT_COUNT} 个并行工位就绪（${root}）。`);
}

function collectStatus(repo, root) {
  const state = readState(root);
  const allWts = listGitWorktrees(repo);
  const mainPath = getMainWorktreePath(repo);
  const managedSet = new Set(MANAGED_NAMES.map((n) => normPath(join(root, n))));

  const fixed = FIXED_ROLES.map((name) => {
    const wtPath = join(root, name);
    const baseRef = name === 'release' ? 'origin/release' : 'origin/test';
    const gitInfo = inspectWorktreeGit(wtPath, refExists(repo, baseRef) ? baseRef : 'HEAD');
    const depsStatus = gitInfo.exists ? inspectDeps(root, wtPath, false) : 'MISSING';
    return { name, path: wtPath, ...gitInfo, depsStatus };
  });

  const slots = SLOT_NAMES.map((name) => {
    const wtPath = join(root, name);
    const meta = state.slots[name] || { state: 'idle' };
    const gitInfo = inspectWorktreeGit(wtPath, refExists(repo, 'origin/test') ? 'origin/test' : 'HEAD');
    const depsStatus = gitInfo.exists ? inspectDeps(root, wtPath, Boolean(meta.isolatedDeps)) : 'MISSING';
    const ageDays = meta.claimedAt
      ? Number(((Date.now() - Date.parse(meta.claimedAt)) / 86400_000).toFixed(1))
      : null;
    // 如果元数据写空闲但实际切了分支或脏了，标出异常方便排查
    const effectiveState =
      meta.state === 'claimed'
        ? 'claimed'
        : gitInfo.exists && gitInfo.branch && gitInfo.branch !== '(detached)'
          ? 'claimed(未登记)'
          : 'idle';
    return {
      name,
      path: wtPath,
      state: effectiveState,
      task: meta.task || null,
      owner: meta.owner || null,
      claimedAt: meta.claimedAt || null,
      ageDays,
      isolatedDeps: Boolean(meta.isolatedDeps),
      ...gitInfo,
      depsStatus,
    };
  });

  const unmanagedWorktrees = allWts
    .filter((w) => normPath(w.path) !== normPath(mainPath) && !managedSet.has(normPath(w.path)))
    .map((w) => ({
      name: basename(w.path),
      path: resolve(w.path),
      branch: w.branch || '(detached)',
      head: w.head ? w.head.slice(0, 8) : '',
    }));

  return { root, mainRepo: mainPath, depsLockHash: readDepsLockHash(root), fixed, slots, unmanagedWorktrees };
}

/** `status`：查看全部固定目录与 6 个工位状态。 */
export function cmdStatus(flags, repo, root) {
  const data = collectStatus(repo, root);
  if (flags.json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  console.log(`工作树根目录：${data.root}  （共享依赖 lock=${data.depsLockHash || '未初始化'}）\n`);
  console.log('【固定目录（3）】');
  for (const f of data.fixed) {
    if (!f.exists) {
      console.log(`  ${f.name.padEnd(8)} [未创建]`);
      continue;
    }
    const cleanStr = f.dirtyCount + f.untrackedCount === 0 ? '干净' : `改${f.dirtyCount}/新${f.untrackedCount}`;
    console.log(`  ${f.name.padEnd(8)} 分支=${String(f.branch).padEnd(14)} HEAD=${f.head}  工作区=${cleanStr.padEnd(8)} 依赖=${f.depsStatus}`);
  }
  console.log(`\n【并行工位（${DEFAULT_SLOT_COUNT}）】`);
  for (const s of data.slots) {
    if (!s.exists) {
      console.log(`  ${s.name.padEnd(8)} [未创建]`);
      continue;
    }
    const cleanStr = s.dirtyCount + s.untrackedCount === 0 ? '干净' : `改${s.dirtyCount}/新${s.untrackedCount}`;
    const stateLabel = s.state === 'idle' ? '空闲  ' : '占用  ';
    const extra =
      s.state === 'idle'
        ? ''
        : ` 任务=${s.task || '-'} 分支=${s.branch} 领先=${s.ahead} 占用=${s.ageDays ?? '?'}天`;
    console.log(`  ${s.name.padEnd(8)} ${stateLabel} 工作区=${cleanStr.padEnd(8)} 依赖=${s.depsStatus.padEnd(9)}${extra}`);
  }
  if (data.unmanagedWorktrees.length > 0) {
    console.log(`\n⚠ 发现 ${data.unmanagedWorktrees.length} 个未纳管工作树（运行 node tools/wt.mjs audit 查看明细）。`);
  }
}

/** `claim`：领取一个空闲干净工位并切出新分支。 */
export function cmdClaim(flags, repo, root) {
  const branch = flags._[1];
  if (!branch) {
    throw new Error('缺少分支名，用法：node tools/wt.mjs claim <分支名> [--task T-xxx] [--owner ds]');
  }
  const baseRef = typeof flags.base === 'string' && flags.base.trim() ? flags.base.trim() : 'origin/test';
  const task = typeof flags.task === 'string' ? flags.task.trim() : null;
  const owner = typeof flags.owner === 'string' ? flags.owner.trim() : null;
  const isolatedDeps = Boolean(flags['isolated-deps']);

  if (!flags['no-fetch'] && refExists(repo, 'origin/test')) {
    gitRun(repo, ['fetch', 'origin'], { allowFail: true });
  }

  const state = readState(root);
  const candidates = flags.slot ? [String(flags.slot).trim()] : SLOT_NAMES;

  if (flags.slot && !SLOT_NAMES.includes(candidates[0])) {
    throw new Error(`无效工位名：${candidates[0]}（可选：${SLOT_NAMES.join(', ')}）`);
  }

  let chosen = null;
  for (const name of candidates) {
    const wtPath = join(root, name);
    if (!existsSync(wtPath)) {
      if (flags.slot) throw new Error(`工位 ${name} 尚未初始化，请先运行 node tools/wt.mjs init`);
      continue;
    }
    const meta = state.slots[name] || { state: 'idle' };
    const gitInfo = inspectWorktreeGit(wtPath);
    const isBusy = meta.state === 'claimed' || (gitInfo.branch && gitInfo.branch !== '(detached)');
    if (isBusy) {
      if (flags.slot) throw new Error(`工位 ${name} 已被占用（分支=${gitInfo.branch}，任务=${meta.task || '-'}）`);
      continue;
    }
    if (gitInfo.dirtyCount + gitInfo.untrackedCount > 0) {
      if (flags.slot) throw new Error(`工位 ${name} 有未提交文件，拒绝分配`);
      continue;
    }
    chosen = { name, path: wtPath };
    break;
  }

  if (!chosen) {
    throw new Error(`全部 ${DEFAULT_SLOT_COUNT} 个并行工位已全满（或有未清理脏文件），请先用 status/release 归还已完成工位`);
  }

  const existingLocal = refExists(repo, `refs/heads/${branch}`);
  if (existingLocal && !flags.existing) {
    throw new Error(`本地分支 ${branch} 已存在；若要检出已有分支，请加 --existing`);
  }

  if (existingLocal) {
    gitRun(chosen.path, ['checkout', branch]);
  } else {
    const startRef = refExists(repo, baseRef) ? baseRef : 'HEAD';
    gitRun(chosen.path, ['checkout', '-b', branch, startRef]);
  }

  if (isolatedDeps) {
    removeNodeModulesEntry(join(chosen.path, 'node_modules'));
  } else {
    linkSharedDeps(root, chosen.path);
  }

  state.slots[chosen.name] = {
    state: 'claimed',
    task,
    owner,
    branch,
    base: baseRef,
    isolatedDeps,
    claimedAt: new Date().toISOString(),
  };
  writeState(root, state);

  const depsStatus = inspectDeps(root, chosen.path, isolatedDeps);
  console.log(`已领取工位：${chosen.name}`);
  console.log(`  路径：${chosen.path}`);
  console.log(`  分支：${branch}（基线 ${baseRef}）`);
  if (task) console.log(`  任务：${task}`);
  console.log(`  依赖：${depsStatus}${depsStatus === 'OUTDATED' ? '（提示：package-lock.json 有变化，建议运行 node tools/wt.mjs deps-sync --install）' : ''}`);
}

/** `release`：安全归还一个并行工位，清理已合并分支并恢复共享依赖。 */
export function cmdRelease(flags, repo, root) {
  const slotName = flags._[1];
  if (!slotName) {
    throw new Error('缺少工位名，用法：node tools/wt.mjs release <slot-N>');
  }
  if (FIXED_ROLES.includes(slotName)) {
    throw new Error(`${slotName} 是固定角色目录，不允许 release`);
  }
  if (!SLOT_NAMES.includes(slotName)) {
    throw new Error(`无效工位名：${slotName}（可选：${SLOT_NAMES.join(', ')}）`);
  }

  const wtPath = join(root, slotName);
  if (!existsSync(wtPath)) {
    throw new Error(`工位目录不存在：${wtPath}`);
  }

  if (!flags['no-fetch'] && refExists(repo, 'origin/test')) {
    gitRun(repo, ['fetch', 'origin'], { allowFail: true });
  }

  const state = readState(root);
  const meta = state.slots[slotName] || {};
  const gitInfo = inspectWorktreeGit(wtPath);
  const force = Boolean(flags.force);
  const keepBranch = Boolean(flags['keep-branch']);
  const testRef = refExists(repo, 'origin/test') ? 'origin/test' : 'HEAD';

  // 安全检查 1：有未提交或未跟踪文件直接拦住
  if (!force && gitInfo.dirtyCount + gitInfo.untrackedCount > 0) {
    throw new Error(
      `拒绝归还 ${slotName}：检测到未提交改动（已跟踪 ${gitInfo.dirtyCount} / 未跟踪 ${gitInfo.untrackedCount}）。请先提交或备份，确实放弃再加 --force`,
    );
  }

  // 安全检查 2：有未合入 origin/test 的提交直接拦住
  const oldBranch = gitInfo.branch && gitInfo.branch !== '(detached)' ? gitInfo.branch : null;
  const mergedIntoTest = isMergedInto(repo, gitInfo.head, testRef);
  const mergedIntoRelease = refExists(repo, 'origin/release') && isMergedInto(repo, gitInfo.head, 'origin/release');
  const merged = mergedIntoTest || mergedIntoRelease;

  if (!force && !merged) {
    const pushed = isPushedToRemote(repo, gitInfo.head);
    if (keepBranch && pushed) {
      // 已推远端且明确保留分支，允许归还工位
    } else {
      throw new Error(
        `拒绝归还 ${slotName}：当前分支 ${oldBranch || gitInfo.head} 有 ${gitInfo.ahead} 个提交未合入 ${testRef}（远端已推送=${pushed ? '是' : '否'}）。` +
          (pushed
            ? '若要保留该分支并先腾出工位，请加 --keep-branch；若确认放弃请加 --force'
            : '请先合并或 push 到远端，避免丢失代码'),
      );
    }
  }

  if (force && gitInfo.dirtyCount + gitInfo.untrackedCount > 0) {
    gitRun(wtPath, ['reset', '--hard', 'HEAD']);
    gitRun(wtPath, ['clean', '-fd']);
  }

  // 复位到 detached origin/test
  gitRun(wtPath, ['checkout', '--detach', testRef]);

  // 清理独立依赖并恢复共享软链接
  if (meta.isolatedDeps) {
    removeNodeModulesEntry(join(wtPath, 'node_modules'));
  }
  linkSharedDeps(root, wtPath);

  // 若已合入且未要求保留分支，删掉临时本地分支
  let deletedBranch = null;
  if (oldBranch && !keepBranch && !PROTECTED_BRANCHES.has(oldBranch)) {
    if (merged) {
      gitRun(repo, ['branch', '-d', oldBranch], { allowFail: true });
      deletedBranch = oldBranch;
    } else if (force) {
      gitRun(repo, ['branch', '-D', oldBranch], { allowFail: true });
      deletedBranch = oldBranch;
    }
  }

  state.slots[slotName] = { state: 'idle' };
  writeState(root, state);

  console.log(
    `已归还工位：${slotName}（已复位到 detached ${testRef}` +
      (deletedBranch ? `，已删除已合并分支 ${deletedBranch}` : oldBranch ? `，已保留分支 ${oldBranch}` : '') +
      '）',
  );
}

/** `audit`：巡检私建工作树、超时占用工位、坏依赖、已合并冗余分支。 */
export function cmdAudit(flags, repo, root) {
  const staleDays = Number(flags['stale-days'] ?? 3);
  const data = collectStatus(repo, root);
  const managedSet = new Set(MANAGED_NAMES.map((n) => n.toLowerCase()));

  // 检查磁盘上脱离 git 的孤儿 wt-* 目录
  const orphanWtDirs = [];
  if (existsSync(root)) {
    const regNames = new Set(listGitWorktrees(repo).map((w) => normPath(w.path)));
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (!/^\.?wt-/i.test(entry.name)) continue;
      const full = join(root, entry.name);
      if (!regNames.has(normPath(full)) && !managedSet.has(entry.name.toLowerCase())) {
        orphanWtDirs.push({ name: entry.name, path: full });
      }
    }
  }

  const staleSlots = data.slots.filter(
    (s) => s.state !== 'idle' && s.ageDays !== null && s.ageDays >= staleDays,
  );
  const badDeps = [...data.fixed, ...data.slots].filter(
    (w) => w.exists && !['OK', 'ISOLATED'].includes(w.depsStatus),
  );

  // 已合入 origin/test 的多余本地分支
  const testRef = refExists(repo, 'origin/test') ? 'origin/test' : 'HEAD';
  const mergedRaw = gitRun(repo, ['branch', '--merged', testRef, '--format=%(refname:short)'], {
    allowFail: true,
  }).stdout;
  const checkedOut = new Set(listGitWorktrees(repo).map((w) => w.branch).filter(Boolean));
  const mergedLocalBranches = mergedRaw
    ? mergedRaw
        .split(/\r?\n/)
        .map((b) => b.trim())
        .filter((b) => b && !PROTECTED_BRANCHES.has(b) && !checkedOut.has(b))
    : [];

  const ok =
    data.unmanagedWorktrees.length === 0 &&
    orphanWtDirs.length === 0 &&
    staleSlots.length === 0 &&
    badDeps.length === 0 &&
    mergedLocalBranches.length === 0;

  const report = {
    ok,
    staleDays,
    unmanagedWorktrees: data.unmanagedWorktrees,
    orphanWtDirs,
    staleSlots: staleSlots.map((s) => ({ name: s.name, task: s.task, branch: s.branch, ageDays: s.ageDays })),
    badDeps: badDeps.map((w) => ({ name: w.name, depsStatus: w.depsStatus })),
    mergedLocalBranchCount: mergedLocalBranches.length,
    mergedLocalBranches: mergedLocalBranches.slice(0, 30),
  };

  if (flags.json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (ok) {
    console.log('✅ 工作树巡检通过：无私建目录、无超期工位、依赖全部正常、无已合并残留分支。');
  } else {
    console.log('⚠ 工作树巡检发现以下待处理项：');
    if (report.unmanagedWorktrees.length > 0) {
      console.log(`  - 未纳管工作树：${report.unmanagedWorktrees.length} 个（前 10：${report.unmanagedWorktrees.slice(0, 10).map((w) => w.name).join(', ')}）`);
    }
    if (report.orphanWtDirs.length > 0) {
      console.log(`  - 脱离 git 的孤儿 wt-* 目录：${report.orphanWtDirs.map((d) => d.name).join(', ')}`);
    }
    if (report.staleSlots.length > 0) {
      console.log(`  - 占用超过 ${staleDays} 天的工位：${report.staleSlots.map((s) => `${s.name}(${s.task || s.branch}, ${s.ageDays}天)`).join(', ')}`);
    }
    if (report.badDeps.length > 0) {
      console.log(`  - 依赖异常：${report.badDeps.map((w) => `${w.name}=${w.depsStatus}`).join(', ')}`);
    }
    if (report.mergedLocalBranchCount > 0) {
      console.log(`  - 已合入 ${testRef} 的冗余本地分支：${report.mergedLocalBranchCount} 个`);
    }
  }
  return ok ? 0 : 1;
}

function printHelp() {
  console.log(`用法：node tools/wt.mjs <命令> [选项]

命令：
  init        创建 3 个固定目录(lead/review/release) + 6 个并行工位(slot-1..6) + 共享 _deps
  status      查看所有固定目录与 6 个工位状态（加 --json 输出 JSON）
  claim       领取空闲工位并切出新分支：claim <branch> [--task T-xxx] [--owner ds] [--slot slot-N] [--isolated-deps]
  release     归还工位并清理已合并分支：release <slot-N> [--keep-branch] [--force]
  deps-sync   同步唯一共享依赖 _deps/node_modules（--source / --move-source / --install / --relink）
  audit       巡检私建 wt-*、超期工位、坏依赖、已合并冗余分支（加 --stale-days N / --json）
`);
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  const cmd = flags._[0];
  if (!cmd || flags.help || cmd === 'help') {
    printHelp();
    process.exit(0);
  }
  const repo = resolveRepo(flags);
  const root = resolveRoot(flags);

  try {
    if (cmd === 'init') {
      cmdInit(flags, repo, root);
    } else if (cmd === 'status') {
      cmdStatus(flags, repo, root);
    } else if (cmd === 'claim') {
      cmdClaim(flags, repo, root);
    } else if (cmd === 'release') {
      cmdRelease(flags, repo, root);
    } else if (cmd === 'deps-sync') {
      cmdDepsSync(flags, repo, root);
    } else if (cmd === 'audit') {
      const code = cmdAudit(flags, repo, root);
      process.exit(code);
    } else {
      throw new Error(`未知命令：${cmd}（运行 node tools/wt.mjs --help 查看用法）`);
    }
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }
}

const isEntry = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isEntry) {
  main();
}
