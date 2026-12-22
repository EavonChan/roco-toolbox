import { spawnSync } from 'node:child_process';

const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;

/** Read a single target using the same option syntax at both entry points. */
export function readExpectedCommit(args) {
  const values = [];
  for (const [index, arg] of args.entries()) {
    if (arg === '--expect-commit') values.push(args[index + 1]);
    else if (arg.startsWith('--expect-commit=')) values.push(arg.slice('--expect-commit='.length));
  }
  return values.length === 1 ? values[0] : undefined;
}

function git(cwd, args) {
  return spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
}

function readCommit(cwd, name) {
  const run = git(cwd, ['rev-parse', '--verify', '--quiet', name + '^{commit}']);
  const sha = run.stdout?.trim();
  return run.status === 0 && FULL_SHA.test(sha ?? '') ? sha.toLowerCase() : null;
}

/** A production deploy needs both the explicitly approved commit and release ancestry. */
export function checkReleaseCommit(cwd, expected) {
  const head = readCommit(cwd, 'HEAD');
  const release = readCommit(cwd, 'refs/remotes/origin/release');
  const validExpected = typeof expected === 'string' && FULL_SHA.test(expected);
  const matches = validExpected && head === expected.toLowerCase();
  const expectedCheck = {
    name: 'expected-commit',
    ok: matches,
    detail: !validExpected
      ? '正式发版必须恰好提供一次 --expect-commit <已批准的完整提交 SHA>'
      : !head
        ? '无法读取 HEAD，不能核对 --expect-commit'
        : matches
          ? 'HEAD 与 --expect-commit 一致：' + head
          : '--expect-commit 与 HEAD 不一致：期望 ' + expected + '，实际 ' + head,
  };

  const ancestry = head && release
    ? git(cwd, ['merge-base', '--is-ancestor', head, release]).status
    : null;
  const releaseCheck = {
    name: 'release-relation',
    ok: ancestry === 0,
    detail: !head
      ? '无法读取 HEAD，不能校验 origin/release 血缘'
      : !release
        ? '无法读取 origin/release：先 git fetch origin release'
        : ancestry === 0
          ? 'HEAD 在 origin/release 历史上'
          : ancestry === 1
            ? 'HEAD 含有 origin/release 没有的提交：正式站必须从 release 构建，先把改动合进 release 再发'
            : '无法校验 HEAD 与 origin/release 的血缘',
  };
  return [expectedCheck, releaseCheck];
}
