import { describe, expect, test } from 'vitest';
import catalog from '../pcap-decoder/tools/pcap-json-app/src/generated/catalog.json';
import { species } from '../data/catalog';
import { classifyBodySize, parseWeightRange, weightRangeOf } from './bodySizeClass';

/**
 * AC-55 实现侧单测（2026-11-29）。
 *
 * 游戏规则（candymo 反推，petId 3209 小翼龙）：阈值 = 区间两端各内缩 2%，
 * 体重与身高**同时**到顶 / 到底才算大块头 / 小不点。
 */

/** petId 3209 小翼龙：25.100~36.500kg → 25.328 / 36.272；身高 0.61~0.87m → 0.6152 / 0.8648。 */
const XIAOYILONG = {
  adultSmallWeight: 25.328,
  adultBigWeight: 36.272,
  heightMin: 0.61,
  heightMax: 0.87,
};

const classify = (overrides: Partial<Parameters<typeof classifyBodySize>[0]> = {}) =>
  classifyBodySize({ ...XIAOYILONG, weightKg: 30, heightM: 0.7, ...overrides });

describe('AC-55 体重阈值：25.328 / 36.272', () => {
  test('25.33kg 不是小不点（用户实机抓到的那只）', () => {
    expect(classify({ weightKg: 25.33, heightM: 0.61 })).toEqual([]);
  });

  test('25.32kg 才是小不点（还没到阈值）', () => {
    expect(classify({ weightKg: 25.32, heightM: 0.61 })).toEqual(['small']);
  });

  test('36.28kg 是大块头，36.27kg 不是', () => {
    expect(classify({ weightKg: 36.28, heightM: 0.87 })).toEqual(['big']);
    expect(classify({ weightKg: 36.27, heightM: 0.87 })).toEqual([]);
  });

  test('只有体重到底 / 到顶、身高正常时不挂体型牌', () => {
    expect(classify({ weightKg: 25.32, heightM: 0.7 })).toEqual([]);
    expect(classify({ weightKg: 36.28, heightM: 0.7 })).toEqual([]);
  });
});

describe('AC-55 身高阈值：区间两端各 2%（体重也要同时到顶 / 到底）', () => {
  // 0.61 + 0.02×0.26 = 0.6152；0.87 − 0.0052 = 0.8648
  test.each([
    [0.61, ['small']],
    [0.6152, ['small']],
    [0.6153, []],
  ] as const)('体重 25.328kg + 身高 %s 米 → %j', (heightM, expected) => {
    expect(classify({ weightKg: 25.328, heightM })).toEqual(expected);
  });

  test.each([
    [0.87, ['big']],
    [0.8648, ['big']],
    [0.8647, []],
  ] as const)('体重 36.272kg + 身高 %s 米 → %j', (heightM, expected) => {
    expect(classify({ weightKg: 36.272, heightM })).toEqual(expected);
  });

  test('身高到底 / 到顶但体重在中间 → 不挂体型牌（体重与身高必须同时满足）', () => {
    expect(classify({ weightKg: 30, heightM: 0.61 })).toEqual([]);
    expect(classify({ weightKg: 30, heightM: 0.87 })).toEqual([]);
  });
});

describe('大块头 / 小不点互斥且不猜', () => {
  test('小体重 + 大身高不算小不点，大体重 + 小身高不算大块头', () => {
    expect(classify({ weightKg: 25.32, heightM: 0.87 })).toEqual([]);
    expect(classify({ weightKg: 36.28, heightM: 0.61 })).toEqual([]);
  });

  test('数据缺失 / 非法时不判定，不误判成小不点', () => {
    expect(classify({ weightKg: 0 })).toEqual([]);
    expect(classify({ heightM: 0 })).toEqual([]);
    expect(classify({ weightKg: Number.NaN })).toEqual([]);
    expect(classify({ adultSmallWeight: Number.POSITIVE_INFINITY })).toEqual([]);
    expect(classify({ adultSmallWeight: 36, adultBigWeight: 25 })).toEqual([]);
    expect(classify({ heightMin: 0.87, heightMax: 0.61 })).toEqual([]);
    expect(classify({ heightMin: 0.7, heightMax: 0.7 })).toEqual([]);
  });
});

describe('展示用体重区间（只影响「体重 xx%」，不参与判牌）', () => {
  test('weight 字符串解析', () => {
    expect(parseWeightRange('25.1~36.5KG')).toEqual({ min: 25.1, max: 36.5 });
    expect(parseWeightRange(' 6.5 ~ 7.8kg ')).toEqual({ min: 6.5, max: 7.8 });
    expect(parseWeightRange('')).toBeNull();
    expect(parseWeightRange('未知')).toBeNull();
    expect(parseWeightRange('3~1KG')).toBeNull();
    expect(parseWeightRange('0~2KG')).toBeNull();
    expect(parseWeightRange(undefined)).toBeNull();
  });

  const entryOf = (petId: number) => catalog.pets.find((pet) => pet.petId === petId);

  test('小翼龙：阈值反推区间 = 字符串区间 25.1~36.5', () => {
    expect(weightRangeOf(entryOf(3209))).toEqual({ min: 25.1, max: 36.5 });
  });

  test('没有专用阈值的物种按 weight 字符串给区间（布灵 1~2.9）', () => {
    const buling = entryOf(3775)!;
    expect(buling.adultSmallWeight).toBeNull();
    expect(weightRangeOf(buling)).toEqual({ min: 1, max: 2.9 });
  });

  test('字符串与阈值矛盾的 4 只首领形态以阈值为准（7.8~10.5，不是 13.5~17.8）', () => {
    for (const petId of [5025, 5026, 5027, 5028]) {
      const entry = entryOf(petId)!;
      expect(entry.weight).toBe('13.5~17.8KG');
      const range = weightRangeOf(entry)!;
      expect(range.min).toBeCloseTo(7.8, 2);
      expect(range.max).toBeCloseTo(10.5, 2);
    }
  });

  test('没数据时返回 null', () => {
    expect(weightRangeOf(null)).toBeNull();
    expect(weightRangeOf({})).toBeNull();
  });
});

describe('全图鉴：阈值与区间自洽', () => {
  interface SizedPet { petId: number; name: string; weight: string; adultSmallWeight: number; adultBigWeight: number }
  const withThresholds = catalog.pets.filter(
    (pet) => typeof pet.adultSmallWeight === 'number' && typeof pet.adultBigWeight === 'number',
  ) as unknown as SizedPet[];
  const heightByGameId = new Map(species.map((entry) => [entry.gameId, entry.heightSize]));

  test('样本不是空的', () => {
    expect(withThresholds.length).toBeGreaterThan(500);
  });

  test('每个物种在阈值点必定命中，且阈值内 0.01kg 就不命中', () => {
    for (const pet of withThresholds) {
      const heightSize = heightByGameId.get(pet.petId);
      if (!heightSize) continue;
      const base = {
        adultSmallWeight: pet.adultSmallWeight,
        adultBigWeight: pet.adultBigWeight,
        heightMin: heightSize.min,
        heightMax: heightSize.max,
      };
      expect(classifyBodySize({ ...base, weightKg: pet.adultSmallWeight, heightM: heightSize.min }), pet.name).toEqual(['small']);
      expect(classifyBodySize({ ...base, weightKg: pet.adultSmallWeight + 0.01, heightM: heightSize.min }), pet.name).toEqual([]);
      expect(classifyBodySize({ ...base, weightKg: pet.adultBigWeight, heightM: heightSize.max }), pet.name).toEqual(['big']);
      expect(classifyBodySize({ ...base, weightKg: pet.adultBigWeight - 0.01, heightM: heightSize.max }), pet.name).toEqual([]);
    }
  });

  test('体重区间总能反推出这两个阈值（字符串与阈值矛盾时以阈值为准）', () => {
    for (const pet of withThresholds) {
      const range = weightRangeOf(pet)!;
      const span = range.max - range.min;
      expect(range.min + span * 0.02, `${pet.name} 小阈值`).toBeCloseTo(pet.adultSmallWeight, 2);
      expect(range.max - span * 0.02, `${pet.name} 大阈值`).toBeCloseTo(pet.adultBigWeight, 2);
    }
  });
});
