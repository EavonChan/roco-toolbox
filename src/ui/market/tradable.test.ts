import { describe, expect, test } from 'vitest';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import {
  countOnShelf,
  countTradable,
  isEggOnShelf,
  isTradableEgg,
  isValidPrice,
  pricedEggIdsOf,
  shelfBlockedReason,
  tradableBlockedLabel,
  tradableBlockedReason,
} from './tradable';

/**
 * S34（2026-12-08）：可交易判定是集市 / 货架 / 蛋仓 / 批量挂出候选的唯一口径。
 * 每条原因码一条用例 + 一条可交易，另接受价格与「已上架」计数。
 */
const egg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'me',
  gameAccountKey: 'uid:me',
  eggGameId: 3227,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'system',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  labelSource: 'system',
  ...patch,
});

describe('tradableBlockedReason：按用户口径的优先级返回原因码', () => {
  test('可交易 → null', () => {
    expect(tradableBlockedReason(egg('ok'))).toBeNull();
    expect(isTradableEgg(egg('ok'))).toBe(true);
  });

  test('异色蛋 → SHINY（优先于串窝 / 奖牌）', () => {
    const shiny = egg('shiny', { kind: 'shiny', chuanwo: true, voice: 'unknown' });
    expect(tradableBlockedReason(shiny)).toBe('SHINY');
    expect(isTradableEgg(shiny)).toBe(false);
  });

  test('首领 / 活动 / 稀有（special）→ SPECIAL', () => {
    expect(tradableBlockedReason(egg('special', { kind: 'special', specialCategory: 'boss' }))).toBe('SPECIAL');
    expect(tradableBlockedReason(egg('activity', { kind: 'special', specialCategory: 'activity' }))).toBe('SPECIAL');
    expect(tradableBlockedReason(egg('rare', { kind: 'special', specialCategory: 'rare' }))).toBe('SPECIAL');
  });

  test('串窝蛋 → CHUANWO', () => {
    expect(tradableBlockedReason(egg('chuanwo', { chuanwo: true }))).toBe('CHUANWO');
  });

  test('缺体型或声音奖牌 → MEDAL', () => {
    expect(tradableBlockedReason(egg('no-body', { body: 'unknown' }))).toBe('MEDAL');
    expect(tradableBlockedReason(egg('no-voice', { voice: 'unknown' }))).toBe('MEDAL');
  });

  test('未标注（labelSource 不是手动 / 系统）→ UNLABELED', () => {
    expect(tradableBlockedReason(egg('unknown', { labelSource: 'unknown' }))).toBe('UNLABELED');
    expect(tradableBlockedReason(egg('missing', { labelSource: undefined }))).toBe('UNLABELED');
  });

  test('换蛋中 / 已换出 / 在家园 → UNAVAILABLE', () => {
    expect(tradableBlockedReason(egg('reserved', { status: 'reserved' }))).toBe('UNAVAILABLE');
    expect(tradableBlockedReason(egg('transferred', { status: 'transferred' }))).toBe('UNAVAILABLE');
    expect(tradableBlockedReason(egg('home', { location: 'home' }))).toBe('UNAVAILABLE');
  });

  test('页面提示文案统一为「不可交易（分类名）」：异色蛋 / 活动蛋 / 首领蛋 / 珍贵精灵蛋（特殊）', () => {
    expect(tradableBlockedLabel('SHINY')).toBe('不可交易（异色蛋）');
    expect(tradableBlockedLabel('SPECIAL')).toBe('不可交易（珍贵精灵蛋（特殊））');
    expect(tradableBlockedLabel('SPECIAL', egg('activity', { kind: 'special', specialCategory: 'activity' })))
      .toBe('不可交易（活动蛋）');
    expect(tradableBlockedLabel('SPECIAL', egg('boss', { kind: 'special', specialCategory: 'boss' })))
      .toBe('不可交易（首领蛋）');
    expect(tradableBlockedLabel('SPECIAL', egg('rare', { kind: 'special', specialCategory: 'rare' })))
      .toBe('不可交易（珍贵精灵蛋（特殊））');
    expect(tradableBlockedLabel('CHUANWO')).toBe('不可交易（串窝）');
    expect(tradableBlockedLabel('MEDAL')).toBe('不可交易（奖牌不齐）');
    expect(tradableBlockedLabel('UNLABELED')).toBe('不可交易（未标注）');
  });
});

describe('价格与「已上架」', () => {
  test('价格必须是 1~999 的整数', () => {
    expect(isValidPrice(1)).toBe(true);
    expect(isValidPrice(999)).toBe(true);
    expect(isValidPrice(0)).toBe(false);
    expect(isValidPrice(1000)).toBe(false);
    expect(isValidPrice(1.5)).toBe(false);
    expect(isValidPrice(undefined)).toBe(false);
  });

  test('无价格 → UNPRICED，不算已上架；可交易候选仍成立', () => {
    const unpriced = egg('unpriced', { listed: true });
    expect(isTradableEgg(unpriced)).toBe(true);
    expect(shelfBlockedReason(unpriced, undefined)).toBe('UNPRICED');
    expect(isEggOnShelf(unpriced, undefined)).toBe(false);
    expect(isEggOnShelf(unpriced, 30)).toBe(true);
  });

  test('不可交易的蛋即使有价格、挂了牌也不算已上架', () => {
    expect(isEggOnShelf(egg('shiny', { kind: 'shiny' }), 30)).toBe(false);
    expect(isEggOnShelf(egg('chuanwo', { chuanwo: true }), 30)).toBe(false);
  });
});

describe('计数（页面与 selector 对比用）', () => {
  const eggs = [
    egg('ok-1'),
    egg('ok-2', { accountId: 'other' }),
    egg('shiny', { kind: 'shiny' }),
    egg('chuanwo', { chuanwo: true }),
  ];

  test('countTradable 不数异色 / 串窝；可按账号过滤', () => {
    expect(countTradable(eggs)).toBe(2);
    expect(countTradable(eggs, 'me')).toBe(1);
  });

  test('countOnShelf 只数「可交易 + 已挂出 + 已定价」', () => {
    const priced = pricedEggIdsOf({ 'ok-1': { price: 30 }, shiny: { price: 10 }, chuanwo: { price: 20 } });
    expect(countOnShelf(eggs, priced, 'me')).toBe(1);
    // 没定价 → 不在售
    expect(countOnShelf(eggs, pricedEggIdsOf({}), 'me')).toBe(0);
  });
});
