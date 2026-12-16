import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// S27 验收辅助：统计两个构建目录里「测试站地址 / 设置行锚点 / 编辑器锚点」出现次数。
const DIRS = ['dist-s27-test-final', 'dist-s27-prod-final'];
const NEEDLES = [
  'https://test.roco-toolbox.pages.dev',
  'profile-settings-server',
  'server-address-editor',
];

function count(dir, needle) {
  let total = 0;
  const walk = (current) => {
    for (const name of readdirSync(current)) {
      const file = join(current, name);
      if (statSync(file).isDirectory()) {
        walk(file);
        continue;
      }
      if (!/\.(js|mjs|html|json|css)$/.test(name)) continue;
      total += readFileSync(file, 'utf8').split(needle).length - 1;
    }
  };
  walk(dir);
  return total;
}

for (const needle of NEEDLES) {
  const row = DIRS.map((dir) => `${dir}=${count(dir, needle)}`).join('  ');
  console.log(`${needle}  ${row}`);
}
