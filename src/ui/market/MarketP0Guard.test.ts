import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * 集市 P0 止血 · 源码反向守卫（AC-MP0-R1/R2）：
 * 只扫生产源码（*.test.* 除外），测试里的反向断言不算。
 */
const dir = join(process.cwd(), 'src', 'ui', 'market');
const productionFiles = readdirSync(dir)
  .filter((name) => /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name))
  .map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));

describe('集市 P0 止血 · 源码反向守卫', () => {
  test('AC-MP0-R1 生产源码不再出现假购物车入口/提示/测试 id', () => {
    for (const { name, text } of productionFiles) {
      for (const banned of ['加入购物车', '购物车暂未开放', 'market-add-cart', 'market-cart']) {
        expect(text.includes(banned), `${name} 不应再出现 ${banned}`).toBe(false);
      }
    }
  });

  test('AC-MP0-R2 生产源码不再出现「48h 未交付退款」旧承诺', () => {
    for (const { name, text } of productionFiles) {
      for (const banned of ['48 小时内未交付', '未交付会自动退回', '48 小时内未交付会自动退回']) {
        expect(text.includes(banned), `${name} 不应再出现 ${banned}`).toBe(false);
      }
    }
  });
});
