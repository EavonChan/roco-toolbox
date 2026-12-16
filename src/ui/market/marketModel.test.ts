import { describe, expect, test } from 'vitest';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { species } from '../../data/catalog';
import { emptyFilters, emptyMarketData, isGreenNest, matchesFilters, type MarketData } from './marketModel';

/**
 * 绿窝筛选（2026-12-08 晚标注）：matchesFilters 只看逐颗 greenNest=true，
 * 口径与蛋仓 groupFacts.isGreenNest 一致；关掉时不过滤。
 */
const egg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'me',
  gameAccountKey: 'uid:me',
  accountName: '我',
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
  lastConfirmedAt: 1,
  ...patch,
});

const data: MarketData = emptyMarketData();

describe('matchesFilters：绿窝筛选', () => {
  test('isGreenNest 只认逐颗标记 true', () => {
    expect(isGreenNest(egg('a', { greenNest: true }))).toBe(true);
    expect(isGreenNest(egg('b'))).toBe(false);
    expect(isGreenNest(egg('c', { greenNest: false }))).toBe(false);
  });

  test('greenNest 关闭时不过滤；开启时只留绿窝蛋', () => {
    const green = egg('g', { greenNest: true });
    const plain = egg('p');
    expect(matchesFilters(green, data, { ...emptyFilters(), greenNest: false })).toBe(true);
    expect(matchesFilters(plain, data, { ...emptyFilters(), greenNest: false })).toBe(true);

    const filters = { ...emptyFilters(), greenNest: true };
    expect(matchesFilters(green, data, filters)).toBe(true);
    expect(matchesFilters(plain, data, filters)).toBe(false);
  });

  test('greenNest 与其它维度是「与」关系', () => {
    const green = egg('g', { greenNest: true, nature: '平和' });
    const filters = { ...emptyFilters(), greenNest: true, natures: ['冷静'] };
    expect(matchesFilters(green, data, filters)).toBe(false);
  });

  test('emptyFilters 默认 greenNest=false', () => {
    expect(emptyFilters().greenNest).toBe(false);
  });

  test('蛋组双组模式：两个选中蛋组必须同时命中；多选只要命中一个', () => {
    const entry = species.find((item) => (item.eggGroups?.length ?? 0) >= 2);
    expect(entry).toBeTruthy();
    const [first, second] = (entry!.eggGroups ?? []).map(String);
    const target = egg('dual', { eggGameId: entry!.gameId });

    expect(
      matchesFilters(target, data, { ...emptyFilters(), eggGroups: [first, second], eggGroupMode: 'dual' }),
    ).toBe(true);
    // 其中一个不是该物种的蛋组 → 双组不命中
    expect(
      matchesFilters(target, data, { ...emptyFilters(), eggGroups: [first, '9999'], eggGroupMode: 'dual' }),
    ).toBe(false);
    // 多选：命中一个即可
    expect(
      matchesFilters(target, data, { ...emptyFilters(), eggGroups: [first, '9999'], eggGroupMode: 'multi' }),
    ).toBe(true);
  });
});
