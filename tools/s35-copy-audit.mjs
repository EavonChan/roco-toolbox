#!/usr/bin/env node
/**
 * 小组下线文案审计（2026-12-08 S35）
 *
 * 目的：回答「grep 到几百处，到底哪些是用户能看到的」。
 * 口径（可复跑，不靠人工挑）：
 *   - 词表：「小组」「组内广场」；
 *   - 扫描 `git ls-files src`；
 *   - **剥掉注释**（`//` 与 `/* … *\/`，含 JSX 的 `{/* … *\/}`）后仍出现 = 会进入渲染或逻辑的字符串；
 *   - 再按文件分组：生产源码 / 测试 / dev 假后端 / 历史更新日志 / 净化器白名单。
 *
 * **「用户可见」必须为 0**，否则退出码 1。
 *
 * 用法：
 *   node tools/s35-copy-audit.mjs          # 报表 + 判定
 *   node tools/s35-copy-audit.mjs --json   # 机器可读
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const WORDS = ['小组', '组内广场'];
const WORD_RE = new RegExp(WORDS.join('|'));

/** 净化器本身要包含这些词，属于「反而不该删」的白名单。 */
const SANITIZER_FILES = ['src/shared/neutralCopy.ts'];
/** 清理键清单是规则文件，comment 字段不参与渲染。 */
const RULES_FILE = 'src/data/groupsLegacyStorageKeys.json';

function trackedFiles() {
  // 含未提交的新文件：只算 git ls-files 会让刚加的净化器漏检
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], {
    encoding: 'utf8',
  });
  return [...new Set(out.split(/\r?\n/).filter(Boolean))];
}

function bucketOf(file) {
  if (/\.test\.tsx?$/.test(file)) return 'tests';
  if (file.startsWith('src/dev/')) return 'dev';
  if (file === 'src/data/changelog.json') return 'changelog';
  if (file === RULES_FILE) return 'rules';
  return 'production';
}

/** 去掉注释后的代码文本（逐行），保留行号。 */
function stripComments(text) {
  const lines = text.split(/\r?\n/);
  const kept = [];
  let inBlock = false;
  for (const raw of lines) {
    let line = raw;
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end === -1) {
        kept.push('');
        continue;
      }
      line = line.slice(end + 2);
      inBlock = false;
    }
    // 块注释：可能一行里有多段
    for (;;) {
      const start = line.indexOf('/*');
      if (start === -1) break;
      const end = line.indexOf('*/', start + 2);
      if (end === -1) {
        line = line.slice(0, start);
        inBlock = true;
        break;
      }
      line = line.slice(0, start) + line.slice(end + 2);
    }
    // 行注释：只处理不在引号里的 `//`（够用；本仓库没有含「小组」的 URL）
    let cut = -1;
    let quote = '';
    for (let index = 0; index < line.length; index += 1) {
      const ch = line[index];
      if (quote) {
        if (ch === quote && line[index - 1] !== '\\') quote = '';
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '/' && line[index + 1] === '/') {
        cut = index;
        break;
      }
    }
    kept.push(cut >= 0 ? line.slice(0, cut) : line);
  }
  return kept;
}

const rows = [];
for (const file of trackedFiles()) {
  const text = fs.readFileSync(file, 'utf8');
  if (!WORD_RE.test(text)) continue;
  const bucket = bucketOf(file);
  const code = stripComments(text);
  text.split(/\r?\n/).forEach((line, index) => {
    if (!WORD_RE.test(line)) return;
    const stillInCode = WORD_RE.test(code[index] ?? '');
    const isSanitizer = SANITIZER_FILES.includes(file);
    rows.push({
      file,
      line: index + 1,
      bucket,
      kind: isSanitizer ? 'sanitizer' : stillInCode ? 'visible' : 'comment',
      text: line.trim().slice(0, 120),
    });
  });
}

const visible = rows.filter((row) => row.bucket === 'production' && row.kind === 'visible');
const byBucket = {
  production: rows.filter((row) => row.bucket === 'production'),
  tests: rows.filter((row) => row.bucket === 'tests'),
  dev: rows.filter((row) => row.bucket === 'dev'),
  changelog: rows.filter((row) => row.bucket === 'changelog'),
  rules: rows.filter((row) => row.bucket === 'rules'),
};
const comments = byBucket.production.filter((row) => row.kind === 'comment');
const sanitizer = byBucket.production.filter((row) => row.kind === 'sanitizer');

const report = {
  words: WORDS,
  totals: {
    lines: rows.length,
    occurrences: rows.reduce(
      (sum, row) => sum + (row.text.match(new RegExp(WORDS.join('|'), 'g')) ?? []).length,
      0,
    ),
  },
  buckets: {
    '1-user-visible': visible.length,
    '2-comments-in-production': comments.length,
    '3-tests': byBucket.tests.length,
    '4-dev-mock': byBucket.dev.length,
    '5-changelog-history': byBucket.changelog.length,
    '6-sanitizer-whitelist': sanitizer.length,
    '7-rules-file': byBucket.rules.length,
  },
  userVisible: visible.map(({ file, line, text }) => ({ file, line, text })),
  samples: Object.fromEntries(
    Object.entries({
      comments,
      tests: byBucket.tests,
      dev: byBucket.dev,
      changelog: byBucket.changelog,
      rules: byBucket.rules,
      sanitizer,
    }).map(([key, list]) => [
      key,
      list.slice(0, 3).map(({ file, line, text }) => ({ file, line, text })),
    ]),
  ),
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('小组下线文案审计（2026-12-08 S35）');
  console.log(`口径：git ls-files src；剔除注释后仍出现 = 会进入渲染或逻辑的字符串。词表：${WORDS.join(' / ')}`);
  console.log('');
  console.log(`总命中：${report.totals.lines} 行 / ${report.totals.occurrences} 次`);
  console.log('');
  console.log('分类：');
  console.log(`  1) 用户可见（生产源码、非注释）      ${visible.length}   ← 必须 0`);
  console.log(`  2) 注释（生产源码）                  ${comments.length}`);
  console.log(`  3) 测试（*.test.*）                  ${byBucket.tests.length}`);
  console.log(`  4) dev 假后端（src/dev/**）           ${byBucket.dev.length}`);
  console.log(`  5) 历史更新日志（changelog.json）      ${byBucket.changelog.length}`);
  console.log(`  6) 服务端话术净化器白名单             ${sanitizer.length}`);
  console.log(`  7) 清理键规则文件（不渲染）           ${byBucket.rules.length}`);
  console.log('');
  for (const [name, list] of Object.entries(report.samples)) {
    if (!list.length) continue;
    console.log(`  ${name} 示例：`);
    for (const row of list) console.log(`    ${row.file}:${row.line}  ${row.text}`);
    console.log('');
  }
  if (visible.length) {
    console.log(`✖ 用户可见文案还剩 ${visible.length} 处：`);
    for (const row of report.userVisible) console.log(`  ${row.file}:${row.line}  ${row.text}`);
  } else {
    console.log('✔ 用户可见文案：0 处（页面文本 / 空态 / 教程 / 提示都不含这些词）');
  }
}

process.exit(visible.length === 0 ? 0 : 1);
