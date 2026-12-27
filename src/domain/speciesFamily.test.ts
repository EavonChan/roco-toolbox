import { describe, expect, test } from 'vitest';
import { species } from '../data/catalog';
import { groupSpeciesFamilies } from './speciesFamily';

function familyKeysOf(gameId: number): string[] {
  for (const family of groupSpeciesFamilies(species)) {
    if (family.some((entry) => entry.gameId === gameId)) {
      return family.map((entry) => entry.key).sort();
    }
  }
  return [];
}

describe('groupSpeciesFamilies', () => {
  test('魔法书泡沫形态合入点点泡沫链，且不混进本来的样子链', () => {
    const family = familyKeysOf(3907);
    expect(family).toEqual(['pet_000725', 'pet_000726']);
    expect(family).not.toContain('pet_000528');
  });

  test('魔法书冲浪形态整链（含首领神谕鲨）归为一族', () => {
    expect(familyKeysOf(3909)).toEqual([
      'pet_000727',
      'pet_000728',
      'pet_000729',
      'pet_000730',
    ]);
  });

  test('陪伴阿布首领形态并入已有陪伴链', () => {
    expect(familyKeysOf(5078)).toEqual(
      expect.arrayContaining(['pet_000715', 'pet_000716', 'pet_000717', 'pet_000731', 'pet_000734']),
    );
    expect(familyKeysOf(5079)).toEqual(
      expect.arrayContaining(['pet_000718', 'pet_000719', 'pet_000720', 'pet_000732']),
    );
    expect(familyKeysOf(5080)).toEqual(
      expect.arrayContaining(['pet_000721', 'pet_000722', 'pet_000723', 'pet_000733']),
    );
  });

  test('涟漪白发路路独立成族', () => {
    expect(familyKeysOf(3831)).toEqual(['pet_000724']);
  });
});
