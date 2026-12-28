import { describe, expect, test } from 'vitest';
import type { AccountSnapshot } from './parseBackup';
import type { OwnedPet } from './types';
import {
  BLESSING_EXCLUDED_SPECIES,
  NO_SPECIALITY,
  blessablePetsOf,
  blessingCostOf,
  blessingNatureOptions,
  blessingSpeciesOptions,
  filterBlessings,
  formatBlessingBonuses,
  isBlessExcluded,
  toBlessingPublishInput,
  type BlessingItem,
} from './blessing';

const pet = (over: Partial<OwnedPet> = {}): OwnedPet => ({
  gameId: 3457,
  name: '月牙雪熊',
  captureId: 'capture_7033299_1',
  gender: '母',
  nature: '勇敢',
  voiceDb: 0,
  medalBody: '',
  isShiny: true,
  account: '哈基米',
  ...over,
});

const snap = (accountName: string, pets: OwnedPet[]): AccountSnapshot => ({
  accountName,
  gameId: 1001,
  exportedAt: '2026-12-28T00:00:00.000Z',
  importedAt: '2026-12-28T00:00:00.000Z',
  pets,
  eggs: [],
});

const item = (over: Partial<BlessingItem> = {}): BlessingItem => ({
  id: 'b1',
  ownerId: 'acc-a',
  ownerName: '阿甲',
  petKey: 'k1',
  gameAccount: '哈基米',
  speciesId: 3457,
  speciesName: '月牙雪熊',
  isShiny: true,
  nature: '勇敢',
  natureByItem: false,
  speciality: '同乘',
  specialityId: 402,
  bonuses: [{ name: '物攻', value: 8 }, { name: '速度', value: 10 }],
  note: '',
  createdAt: 1000,
  updatedAt: 1000,
  mine: false,
  ...over,
});

describe('赐福消耗与目标（异色 3 个 / 普通 1 个）', () => {
  test('异色精灵 → 异色蛋 3 个祝福项坠；普通精灵 → 普通蛋 1 个', () => {
    expect(blessingCostOf(true)).toMatchObject({ target: '异色蛋', cost: 3 });
    expect(blessingCostOf(true).label).toContain('异色蛋');
    expect(blessingCostOf(true).label).toContain('3');
    expect(blessingCostOf(false)).toMatchObject({ target: '普通蛋', cost: 1 });
    expect(blessingCostOf(false).label).toContain('普通蛋');
    expect(blessingCostOf(false).label).toContain('1');
  });
});

describe('传说精灵 / 通行证精灵排除（整条进化链）', () => {
  test('传说链与通行证链全部排除，普通精灵不排除', () => {
    expect(BLESSING_EXCLUDED_SPECIES.size).toBe(41);
    // 传说：圣羽翼王 / 里奥 / 小帕尔 / 龙息帕尔 / 凡雀 / 加益 / 黑化加尔
    for (const id of [3397, 3395, 3180, 3182, 3392, 3231, 3233]) expect(isBlessExcluded(id)).toBe(true);
    // 通行证：绒仙子 / 绒绒 / 离心舞者 / 足尖元件 / 疾光千兽 / 犀角鸟
    for (const id of [3246, 3244, 3719, 3718, 3311, 3309]) expect(isBlessExcluded(id)).toBe(true);
    // 普通：月牙雪熊 / 可爱猿 / 帽兜娃娃
    for (const id of [3457, 3083, 3122]) expect(isBlessExcluded(id)).toBe(false);
  });

  test('blessablePetsOf 剔除传说/通行证、无名条目，并保留特长与三维', () => {
    const pets = blessablePetsOf([
      snap('哈基米', [
        pet({ captureId: 'c1', specialityId: 402, specialityText: '同乘', individualBonuses: [{ name: '物攻', value: 10 }] }),
        pet({ captureId: 'c2', name: '绒仙子', gameId: 3246 }), // 通行证 → 排除
        pet({ captureId: 'c3', name: '圣羽翼王', gameId: 3397 }), // 传说 → 排除
        pet({ captureId: 'c4', name: '' }), // 无名 → 排除
      ]),
      snap('千度月', [pet({ captureId: 'c5', account: '千度月', isShiny: false, nature: '固执', specialityId: 401, specialityText: '疾行' })]),
    ]);
    expect(pets.map((p) => p.petKey)).toEqual(['哈基米:c1', '千度月:c5']);
    const first = pets[0];
    expect(first).toMatchObject({
      speciesId: 3457,
      name: '月牙雪熊',
      isShiny: true,
      originalNature: '勇敢',
      nature: '勇敢',
      natureByItem: false,
      speciality: '同乘',
      specialityId: 402,
      bonuses: [{ name: '物攻', value: 10 }],
      account: '哈基米',
    });
    expect(pets[1]).toMatchObject({ isShiny: false, nature: '固执', speciality: '疾行', specialityId: 401 });
  });

  test('特长为「无」视为无特长（空字符串 + null）', () => {
    const [plain] = blessablePetsOf([snap('哈基米', [pet({ specialityId: 1, specialityText: '无' })])]);
    expect(plain.speciality).toBe('');
    expect(plain.specialityId).toBeNull();
  });

  test('老备份没有 captureId 时生成稳定的 petKey（同输入同 key）', () => {
    const legacy = pet({ captureId: undefined, boxGroup: '盒子01', boxNumber: 1, slotOrder: 8 });
    const a = blessablePetsOf([snap('哈基米', [legacy])]);
    const b = blessablePetsOf([snap('哈基米', [legacy])]);
    expect(a[0].petKey).toBe(b[0].petKey);
    expect(a[0].petKey).toContain('哈基米:');
    expect(a[0].petKey).toContain('盒子01');
  });

  test('toBlessingPublishInput 使用手动改后的性格并带 natureByItem', () => {
    const [bear] = blessablePetsOf([snap('哈基米', [pet({ specialityId: 402, specialityText: '同乘' })])]);
    const edited = { ...bear, nature: '固执', natureByItem: true };
    const payload = toBlessingPublishInput(edited);
    expect(payload).toMatchObject({
      petKey: '哈基米:capture_7033299_1',
      gameAccount: '哈基米',
      speciesId: 3457,
      speciesName: '月牙雪熊',
      isShiny: true,
      nature: '固执',
      natureByItem: true,
      speciality: '同乘',
      specialityId: 402,
    });
    expect(toBlessingPublishInput(bear).natureByItem).toBe(false);
  });
});

describe('筛选：性格 / 特长 / 精灵（按外观区分）', () => {
  const items: BlessingItem[] = [
    item({ id: 'a', petKey: 'k1', speciesId: 3457, speciesName: '月牙雪熊', isShiny: true, nature: '勇敢', speciality: '同乘' }),
    item({ id: 'b', petKey: 'k2', speciesId: 3457, speciesName: '月牙雪熊', isShiny: false, nature: '固执', speciality: '疾行' }),
    item({ id: 'c', petKey: 'k3', speciesId: 3083, speciesName: '可爱猿', isShiny: false, nature: '勇敢', speciality: '' }),
  ];

  test('按性格筛选', () => {
    expect(filterBlessings(items, { nature: '勇敢' }).map((x) => x.id)).toEqual(['a', 'c']);
    expect(filterBlessings(items, { nature: '固执' }).map((x) => x.id)).toEqual(['b']);
  });

  test('按特长筛选（含「无特长」）', () => {
    expect(filterBlessings(items, { speciality: '同乘' }).map((x) => x.id)).toEqual(['a']);
    expect(filterBlessings(items, { speciality: NO_SPECIALITY }).map((x) => x.id)).toEqual(['c']);
    expect(filterBlessings(items, { speciality: '疾行' }).map((x) => x.id)).toEqual(['b']);
  });

  test('按精灵筛选：同种精灵的异色 / 原色分开，可以只筛异色', () => {
    expect(filterBlessings(items, { species: '3457:s' }).map((x) => x.id)).toEqual(['a']);
    expect(filterBlessings(items, { species: '3457:n' }).map((x) => x.id)).toEqual(['b']);
    expect(filterBlessings(items, { species: '3083:n' }).map((x) => x.id)).toEqual(['c']);
    // 组合筛选
    expect(filterBlessings(items, { nature: '勇敢', speciality: '同乘', species: '3457:s' }).map((x) => x.id)).toEqual(['a']);
    expect(filterBlessings(items, { nature: '固执', species: '3457:s' })).toEqual([]);
  });

  test('精灵筛选项按 物种+外观 去重计数（异色 / 原色各一条）', () => {
    const options = blessingSpeciesOptions(items);
    expect(options).toEqual(expect.arrayContaining([
      { key: '3457:s', speciesId: 3457, speciesName: '月牙雪熊', isShiny: true, count: 1 },
      { key: '3457:n', speciesId: 3457, speciesName: '月牙雪熊', isShiny: false, count: 1 },
      { key: '3083:n', speciesId: 3083, speciesName: '可爱猿', isShiny: false, count: 1 },
    ]));
    expect(options).toHaveLength(3);
  });

  test('性格筛选项按 30 种性格的标准顺序排，不出现未发布的性格', () => {
    expect(blessingNatureOptions(items)).toEqual(['固执', '勇敢']);
  });

  test('三维格式化：物攻+8 · 速度+10；空为 —', () => {
    expect(formatBlessingBonuses([{ name: '物攻', value: 8 }, { name: '速度', value: 10 }])).toBe('物攻+8 · 速度+10');
    expect(formatBlessingBonuses([])).toBe('—');
  });
});
