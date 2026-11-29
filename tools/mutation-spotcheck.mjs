/**
 * 变异抽检（mutation spot-check）· 2026-11-29
 *
 * 目的：证明「测试真的会红」。做法是把一处实现代码故意改坏，跑指定测试，
 * **期望它失败**；然后自动还原。若改坏了测试还绿 → 说明这条测试没在管这件事。
 *
 * 用法：
 *   node tools/mutation-spotcheck.mjs \
 *     --file src/ui/profile/recipes.ts \
 *     --find "when: hasData," \
 *     --replace "" \
 *     --test src/ui/profile/ProfileHome.ac.test.tsx \
 *     --label "无数据也要渲染两组卡"
 *
 * 退出码：0 = 变异体被杀死（好）；1 = 存活（测试漏洞）；2 = 用法/还原失败。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, fallback = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const file = arg('file');
const find = arg('find');
const replace = arg('replace');
const test = arg('test');
const label = arg('label', '未命名变异体');

if (!file || !find || !test) {
  console.error('用法：node tools/mutation-spotcheck.mjs --file <源文件> --find "<原文>" [--replace "<改坏后的>"] --test <测试文件> [--label 说明]');
  process.exit(2);
}

const path = resolve(file);
const original = readFileSync(path, 'utf8');
if (!original.includes(find)) {
  console.error(`✗ 变异点没找到：${file} 里没有这段原文\n  ${find}`);
  process.exit(2);
}
if (original.split(find).length - 1 > 1) {
  console.error(`✗ 变异点出现多次（${original.split(find).length - 1} 次），请给更长的上下文，避免误改`);
  process.exit(2);
}

let mutating = true;
const restore = () => {
  if (mutating) {
    writeFileSync(path, original, 'utf8');
    mutating = false;
  }
};
process.on('exit', restore);
process.on('SIGINT', () => { restore(); process.exit(2); });

writeFileSync(path, original.replace(find, replace), 'utf8');

let failed = false;
let out = '';
try {
  out = execFileSync('npx', ['vitest', 'run', test], { encoding: 'utf8', shell: true, stdio: 'pipe' });
} catch (e) {
  failed = true;
  out = `${e.stdout || ''}${e.stderr || ''}`;
} finally {
  restore();
}

const summary = (out.match(/Tests\s+[^\n]+/) || [''])[0] || (out.match(/Test Files\s+[^\n]+/) || [''])[0];
console.log(`\n变异体：${label}`);
console.log(`  文件：${file}`);
console.log(`  改坏：${JSON.stringify(find)} → ${JSON.stringify(replace)}`);
console.log(`  测试：${test}`);
console.log(`  结果：${failed ? '✗ 测试失败 → 变异体被杀死（好）' : '✓ 测试仍然通过 → 变异体存活（测试漏洞）'}`);
if (summary) console.log(`  摘要：${summary.trim()}`);
console.log('  已还原源文件。');

process.exit(failed ? 0 : 1);
