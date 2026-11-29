import { describe, expect, test } from 'vitest';
import { isRare, kindsOf, rareAlertReason, rareAlertTitle, weightPercentile, type RareKind } from './rareRules';

const kind = (overrides: Partial<{
  mutation: number; glassType: number; small: boolean; big: boolean; voiceDb: number;
}> = {}) =>
  kindsOf({ mutation: 0, glassType: 0, small: false, big: false, voiceDb: 0, ...overrides });

describe('体重百分位（只用于显示）', () => {
  test('区间内线性计算并夹取 0..100', () => {
    expect(weightPercentile({ weightKg: 4, lowKg: 3, highKg: 5 })).toBe(50);
    expect(weightPercentile({ weightKg: 2, lowKg: 3, highKg: 5 })).toBe(0);
    expect(weightPercentile({ weightKg: 6, lowKg: 3, highKg: 5 })).toBe(100);
  });
  test('区间无效时返回 null，不做除法兜底', () => {
    expect(weightPercentile({ weightKg: 4, lowKg: 5, highKg: 5 })).toBeNull();
    expect(weightPercentile({ weightKg: 4, lowKg: 5, highKg: 3 })).toBeNull();
    expect(weightPercentile({ weightKg: NaN, lowKg: 3, highKg: 5 })).toBeNull();
  });
});

describe('牌子判定', () => {
  test('异色 / 炫彩 / 污染位掩码', () => {
    expect(kind({ mutation: 1 })).toEqual<RareKind[]>(['shiny']);
    expect(kind({ mutation: 8 })).toEqual<RareKind[]>(['colorful']);
    expect(kind({ glassType: 1 })).toEqual<RareKind[]>(['colorful']);
    expect(kind({ mutation: 166 })).toEqual<RareKind[]>(['pollution']);
  });
  test('体型牌只认显式判定（2026-11-29 AC-55：不再用百分位 ≥98 / ≤2 反推）', () => {
    expect(kind({ big: true })).toEqual<RareKind[]>(['big']);
    expect(kind({ small: true })).toEqual<RareKind[]>(['small']);
    expect(kind()).toEqual<RareKind[]>([]);
  });
  test('大块头 / 小不点互斥：同时为 true 时只挂大块头（调用方不应给两个）', () => {
    expect(kind({ big: true, small: true })).toEqual<RareKind[]>(['big']);
  });
  test('体型牌与声音牌可以叠加', () => {
    expect(kind({ big: true, voiceDb: 96 })).toEqual<RareKind[]>(['big', 'high']);
    expect(kind({ small: true, voiceDb: -100 })).toEqual<RareKind[]>(['small', 'low']);
  });
  test('声音牌边界 96', () => {
    expect(kind({ voiceDb: 95 })).toEqual<RareKind[]>([]);
    expect(kind({ voiceDb: 96 })).toEqual<RareKind[]>(['high']);
    expect(kind({ voiceDb: -95 })).toEqual<RareKind[]>([]);
    expect(kind({ voiceDb: -96 })).toEqual<RareKind[]>(['low']);
  });
  test('只有任意一个牌子就算 rare', () => {
    expect(isRare(kind({ mutation: 1 }))).toBe(true);
    expect(isRare(kind())).toBe(false);
  });
});

describe('主动提醒判定', () => {
  test('±100dB 单独成立，文案只写分贝', () => {
    expect(rareAlertReason({ voiceDb: 100, kinds: kind({ voiceDb: 100 }) })).toBe('+100dB');
    expect(rareAlertReason({ voiceDb: -100, kinds: kind({ voiceDb: -100 }) })).toBe('-100dB');
  });
  test('96~99dB 必须叠加体型牌', () => {
    expect(rareAlertReason({ voiceDb: 99, kinds: kind({ voiceDb: 99 }) })).toBeNull();
    expect(rareAlertReason({ voiceDb: 99, kinds: kind({ voiceDb: 99, big: true }) })).toBe('大块头 · +99dB');
    expect(rareAlertReason({ voiceDb: -99, kinds: kind({ voiceDb: -99, small: true }) })).toBe('小不点 · -99dB');
  });
  test('只有体型牌或只有声音牌都不提醒', () => {
    expect(rareAlertReason({ voiceDb: 0, kinds: kind({ big: true }) })).toBeNull();
    expect(rareAlertReason({ voiceDb: 97, kinds: kind({ voiceDb: 97 }) })).toBeNull();
  });
  test('±100dB 已经单独成立，不再重复叠加体型牌', () => {
    expect(rareAlertReason({ voiceDb: 100, kinds: kind({ voiceDb: 100, big: true }) })).toBe('+100dB');
  });
  test('多只时标题带数量', () => {
    expect(rareAlertTitle(1)).toBe('稀有精灵出现！');
    expect(rareAlertTitle(3)).toBe('稀有精灵 ×3');
  });
});
