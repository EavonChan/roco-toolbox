import { describe, expect, test } from 'vitest';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import {
  countOnShelf,
  countTradable,
  eggTradability,
  isEggOnShelf,
  isPendingLabelEgg,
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

test('2026-12-18 统一口径：系统标注与手动同等可信；完整=已标注+双奖牌+父母；不完整仍待标注', () => {
  const parents = {
    mother: { id: 'm', gameId: 3227, name: '母', nature: '平和', body: '大块头', voice: '婉转声' },
  };
  const sysComplete = egg('sys-complete', { labelSource: 'system', parents });
  const manualComplete = egg('manual-complete', { labelSource: 'manual', parents });
  const sysNoParents = egg('sys-no-parents', { labelSource: 'system', listed: false });
  const sysNoVoice = egg('sys-no-voice', { labelSource: 'system', voice: 'unknown', listed: false, parents });
  const sysNoBody = egg('sys-no-body', { labelSource: 'system', body: 'unknown', listed: false, parents });
  const unknownComplete = egg('unknown-complete', { labelSource: 'unknown', listed: false, parents });
  const manualNoParents = egg('manual-no-parents', { labelSource: 'manual', listed: false });
  const listedNoParents = egg('listed-no-parents', { labelSource: 'system', listed: true });

  expect(eggTradability(sysComplete)).toBe('listable');
  expect(eggTradability(manualComplete)).toBe('listable');
  expect(isPendingLabelEgg(sysComplete)).toBe(false);
  expect(isTradableEgg(sysComplete)).toBe(true);
  // 系统标注但不完整：缺父母 / 缺声音 / 缺体型都仍 labelable，不能上架。
  expect(eggTradability(sysNoParents)).toBe('labelable');
  expect(eggTradability(sysNoVoice)).toBe('labelable');
  expect(eggTradability(sysNoBody)).toBe('labelable');
  expect(eggTradability(unknownComplete)).toBe('labelable');
  expect(eggTradability(manualNoParents)).toBe('labelable');
  expect(isPendingLabelEgg(sysNoParents)).toBe(true);
  expect(isPendingLabelEgg(sysNoVoice)).toBe(true);
  expect(isPendingLabelEgg(unknownComplete)).toBe(true);
  // 已上架优先「已上架」，不回去当待标注；特殊/异色/串窝不受影响。
  expect(eggTradability(listedNoParents)).toBe('listable');
  expect(isPendingLabelEgg(listedNoParents)).toBe(false);
  // RV-125：孵化中的蛋（即便完整/已带 listed 旧数据）不可交易、不可待标注。
  const incubatingComplete = egg('incubating', { incubating: true, labelSource: 'system', parents });
  expect(tradableBlockedReason(incubatingComplete)).toBe('UNAVAILABLE');
  expect(eggTradability(incubatingComplete)).toBe('untradable');
  expect(isPendingLabelEgg(incubatingComplete)).toBe(false);
  expect(eggTradability({ ...incubatingComplete, listed: true })).toBe('untradable');
  expect(eggTradability(egg('special', { kind: 'special', labelSource: 'system', parents }))).toBe('untradable');
  expect(eggTradability(egg('shiny', { kind: 'shiny', labelSource: 'system', parents }))).toBe('untradable');
  expect(eggTradability(egg('chuanwo', { chuanwo: true, labelSource: 'system', parents }))).toBe('untradable');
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
