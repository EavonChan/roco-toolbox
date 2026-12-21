import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * 集市 P1 返工（T-20261220-23）源码复用/反向守卫。
 *
 * 只读 `src/ui/market/MarketBuyerP1.tsx` / `.css`，不跑业务逻辑：
 * - AC-MP1R-01：筛选必须复用精灵背包那套共享组件，不再保留自造选项组；
 * - AC-MP1R-02：比较卡不再输出蛋重/重复奖牌文字；
 * - AC-MP1R-03：详情奖牌不再另起一行；
 * - AC-MP1R-04：亲本头像用共享 PetAvatar 真图，不再首字占位 div。
 */
const src = readFileSync(join(process.cwd(), 'src', 'ui', 'market', 'MarketBuyerP1.tsx'), 'utf8');
const css = readFileSync(join(process.cwd(), 'src', 'ui', 'market', 'MarketBuyerP1.css'), 'utf8');

const importPattern = (name: string, from: string): RegExp => {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*'${escaped}'`);
};

describe('集市 P1 返工 · 源码守卫（AC-MP1R-01 / 02 / 03 / 04 / R1–R4）', () => {
  test('AC-MP1R-01 筛选复用精灵背包共享组件，不再自造 mp1-panel / mp1-opt 选项组', () => {
    expect(src).toMatch(importPattern('FilterPanel', '../primitives/FilterPanel'));
    expect(src).toMatch(importPattern('FilterOptionRow', '../primitives/FilterOptionRow'));
    expect(src).toMatch(importPattern('NatureFilterPanel', '../primitives/NatureFilterPanel'));
    expect(src).toMatch(importPattern('FilterAccordion', '../FilterAccordion'));
    expect(src).toContain('<FilterPanel');
    expect(src).toContain('<FilterOptionRow');
    expect(src).toContain('<NatureFilterPanel');
    expect(src).toContain('<FilterAccordion');
    expect(src).not.toMatch(/\bmp1-panel\b/);
    expect(src).not.toMatch(/\bmp1-opt\b/);
    expect(css).not.toMatch(/\.mp1-panel\b/);
    expect(css).not.toMatch(/\.mp1-opt\b/);
    expect(src).not.toContain('market-filter-opt-');
  });

  test('AC-MP1R-02 比较卡奖牌只用图标、不输出蛋重文字；保留详情蛋重/奖牌名称', () => {
    expect(src).not.toContain('mp1-cc-weight');
    expect(src).not.toContain('groupWeightText(group)');
    expect(css).not.toContain('.mp1-cc-weight');
    // 详情仍有体重（蛋重）与奖牌名称文本
    expect(src).toContain('weightTextOf(row.egg)');
    expect(src).toContain('egg-info-medal-body');
    expect(src).toContain('egg-info-medal-voice');
  });

  test('AC-MP1R-03 详情奖牌并入 hero-chips 同一容器，不再另起 mp1-hero-medals 行', () => {
    expect(src).not.toContain('mp1-hero-medals');
    expect(css).not.toContain('.mp1-hero-medals');
  });

  test('AC-MP1R-04 亲本头像用共享 PetAvatar 真图，不再用首字占位 div', () => {
    expect(src).toMatch(/import\s*\{\s*PetAvatar\s*\}\s*from\s*'\.\.\/PetAvatar'/);
    expect(src).toContain('<PetAvatar');
    expect(src).not.toMatch(/className="mp1-pc-avatar"[^>]*>\s*\{\(pet\.name/);
    expect(src).not.toContain("{(pet.name || '?').slice(0, 1)}");
  });
});
