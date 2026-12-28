import { allNatureNames } from '../data/catalog';
import type { AccountSnapshot } from './parseBackup';
import type { OwnedPet } from './types';

/**
 * 精灵赐福（2026-12-28）
 *
 * 用户口径：
 * - 异色精灵可以赐福异色蛋，一次消耗 3 个祝福项坠；普通精灵只能赐福普通蛋，一次 1 个，不能赐福异色蛋；
 * - 赐福复制：性格、三维（个体资质种类）、特长；
 * - 传说精灵、通行证精灵不能赐福，统计与发布时整条进化链排除；
 * - 抓包分辨不出性格是否用道具改过：发布时允许手动改性格，改了自动标注「使用道具修改」；
 * - 可赐福精灵只由发布者手动发出（云端公共池），不同登录账号发布的互相可见。
 */

export interface BlessingBonus {
  name: string;
  value: number;
}

/** 服务端 `/api/blessings` 返回的一条可赐福精灵。 */
export interface BlessingItem {
  id: string;
  ownerId: string;
  ownerName: string;
  petKey: string;
  gameAccount: string;
  speciesId: number;
  speciesName: string;
  isShiny: boolean;
  nature: string;
  /** true = 性格是发布者手动改的（使用道具修改） */
  natureByItem: boolean;
  speciality: string;
  specialityId: number | null;
  bonuses: BlessingBonus[];
  note: string;
  createdAt: number;
  updatedAt: number;
  mine: boolean;
}

/** 发布请求的单条内容（`POST /api/blessings` 的 items[]）。 */
export interface BlessingPublishInput {
  petKey: string;
  gameAccount: string;
  speciesId: number;
  speciesName: string;
  isShiny: boolean;
  nature: string;
  natureByItem: boolean;
  speciality: string;
  specialityId: number | null;
  bonuses: BlessingBonus[];
  note: string;
}

/** 本机按采集快照整理出的「可发布精灵」。 */
export interface BlessablePet {
  petKey: string;
  account: string;
  speciesId: number;
  name: string;
  isShiny: boolean;
  /** 抓包里的性格（未手动修改前） */
  originalNature: string;
  /** 当前生效性格：手动改过后 = 改后的性格 */
  nature: string;
  natureByItem: boolean;
  speciality: string;
  specialityId: number | null;
  bonuses: BlessingBonus[];
  boxGroup?: string;
  boxNumber?: number;
  slotOrder?: number;
}

/**
 * 不能赐福的物种（整条进化链，共 41 个）。与 `functions/_lib/blessings.ts` 同一份名单，改动两边同步：
 * - 传说（来自传说挑战）：诅咒狼灵/新月狼灵/银月狼王、小帕尔/帕尔萨斯/龙息帕尔、里奥/灵羽勇士/圣羽翼王、
 *   凡雀/紫翎鹰/凡鹰、加灵/加益、黑化加尔；
 * - 通行证：绒绒/小绒茧/绒仙子、犀角鸟/光纤兽/疾光千兽、小雪人/雪怪、爆焰仔/爆焰喷喷、
 *   咬咬小子/胡桃王子、足尖元件/离心舞者、热团团/焰米龙/圣凯布米龙、新月鹭/月辉鹭/月使鹭纳、
 *   地银链/地底银鳞/地绡银龙、沉金兽/龙头金/龙嵴金脉。
 */
export const BLESSING_EXCLUDED_SPECIES: ReadonlySet<number> = new Set([
  3761, 3762, 3763, 3180, 3181, 3182, 3395, 3396, 3397, 3392, 3393, 3394, 3230, 3231, 3233,
  3244, 3245, 3246, 3309, 3310, 3311, 3531, 3532, 3572, 3573, 3710, 3711, 3718, 3719,
  3574, 3575, 3576, 3764, 3765, 3766, 3799, 3800, 3801, 3802, 3803, 3804,
]);

/** 特长筛选的展示顺序（前 9 个是游戏里已有的；其它/未收录的排在后面）。 */
export const BLESSING_SPECIALITY_ORDER = [
  '同乘', '疾行', '奇袭', '灵巧', '无畏', '亲密', '家里蹲', '爱分享', '热心教', '慈悲为怀',
];

/** 筛选值：特长「无」 */
export const NO_SPECIALITY = '__none__';

export function isBlessExcluded(speciesId: number): boolean {
  return BLESSING_EXCLUDED_SPECIES.has(speciesId);
}

/** 赐福目标 / 消耗：异色精灵 → 异色蛋 3 个项坠；普通精灵 → 普通蛋 1 个项坠。 */
export function blessingCostOf(isShiny: boolean): { target: string; cost: number; label: string } {
  return isShiny
    ? { target: '异色蛋', cost: 3, label: '可赐福异色蛋 · 3 个祝福项坠' }
    : { target: '普通蛋', cost: 1, label: '可赐福普通蛋 · 1 个祝福项坠' };
}

export function blessingSpeciesKey(speciesId: number, isShiny: boolean): string {
  return `${speciesId}:${isShiny ? 's' : 'n'}`;
}

const bonusKey = (bonuses: readonly BlessingBonus[]): BlessingBonus[] =>
  bonuses
    .filter((bonus) => typeof bonus?.name === 'string' && Number.isFinite(bonus.value))
    .slice(0, 3)
    .map((bonus) => ({ name: bonus.name, value: Math.round(bonus.value) }));

export function formatBlessingBonuses(bonuses: readonly BlessingBonus[]): string {
  if (bonuses.length === 0) return '—';
  return bonuses.map((bonus) => `${bonus.name}+${bonus.value}`).join(' · ');
}

const petKeyOf = (account: string, pet: OwnedPet): string => {
  const captureId = typeof pet.captureId === 'string' && pet.captureId.trim() ? pet.captureId.trim() : '';
  const fallback = [
    pet.gameId,
    pet.boxGroup ?? '',
    pet.boxNumber ?? '',
    pet.slotOrder ?? '',
    pet.obtainedAt ?? '',
    pet.name,
  ].join('-');
  return `${account}:${captureId || fallback}`;
};

/**
 * 本机快照 → 可发布的可赐福精灵（自动剔除传说 / 通行证整条进化链）。
 * 老备份没有 captureId 时用 物种+盒子+槽位+获得时间+名字 生成稳定 key。
 */
export function blessablePetsOf(snapshots: readonly AccountSnapshot[]): BlessablePet[] {
  const map = new Map<string, BlessablePet>();
  for (const snap of snapshots) {
    for (const pet of snap.pets) {
      const speciesId = Number(pet.gameId) || 0;
      if (speciesId <= 0 || isBlessExcluded(speciesId)) continue;
      const name = (pet.name ?? '').trim();
      if (!name) continue;
      const petKey = petKeyOf(snap.accountName, pet);
      if (map.has(petKey)) continue;
      const specialityText = (pet.specialityText ?? '').trim();
      const speciality = specialityText === '无' ? '' : specialityText;
      const specialityId = typeof pet.specialityId === 'number' && pet.specialityId > 1 ? pet.specialityId : null;
      map.set(petKey, {
        petKey,
        account: snap.accountName,
        speciesId,
        name,
        isShiny: pet.isShiny === true,
        originalNature: pet.nature ?? '',
        nature: pet.nature ?? '',
        natureByItem: false,
        speciality,
        specialityId,
        bonuses: bonusKey(pet.individualBonuses ?? []),
        boxGroup: pet.boxGroup,
        boxNumber: pet.boxNumber,
        slotOrder: pet.slotOrder,
      });
    }
  }
  return [...map.values()];
}

export function toBlessingPublishInput(pet: BlessablePet): BlessingPublishInput {
  return {
    petKey: pet.petKey,
    gameAccount: pet.account,
    speciesId: pet.speciesId,
    speciesName: pet.name,
    isShiny: pet.isShiny,
    nature: pet.nature,
    natureByItem: pet.natureByItem,
    speciality: pet.speciality,
    specialityId: pet.specialityId,
    bonuses: pet.bonuses,
    note: '',
  };
}

export interface BlessingFilter {
  nature?: string;
  speciality?: string;
  /** `${speciesId}:s|n`；空 = 全部 */
  species?: string;
}

export function filterBlessings(items: readonly BlessingItem[], filter: BlessingFilter): BlessingItem[] {
  const nature = filter.nature ?? '';
  const speciality = filter.speciality ?? '';
  const species = filter.species ?? '';
  return items.filter((item) => {
    if (nature && item.nature !== nature) return false;
    if (speciality === NO_SPECIALITY) {
      if (item.speciality) return false;
    } else if (speciality && item.speciality !== speciality) {
      return false;
    }
    if (species && blessingSpeciesKey(item.speciesId, item.isShiny) !== species) return false;
    return true;
  });
}

export interface BlessingSpeciesOption {
  key: string;
  speciesId: number;
  speciesName: string;
  isShiny: boolean;
  count: number;
}

/** 精灵筛选项：同一种精灵的异色 / 原色分开两条（各自用自己的头像）。 */
export function blessingSpeciesOptions(items: readonly BlessingItem[]): BlessingSpeciesOption[] {
  const map = new Map<string, BlessingSpeciesOption>();
  for (const item of items) {
    const key = blessingSpeciesKey(item.speciesId, item.isShiny);
    const existing = map.get(key);
    if (existing) existing.count += 1;
    else {
      map.set(key, {
        key,
        speciesId: item.speciesId,
        speciesName: item.speciesName,
        isShiny: item.isShiny,
        count: 1,
      });
    }
  }
  return [...map.values()].sort((a, b) => (
    b.count - a.count
    || a.speciesName.localeCompare(b.speciesName, 'zh-Hans-CN')
    || Number(a.isShiny) - Number(b.isShiny)
  ));
}

export function blessingNatureOptions(items: readonly BlessingItem[]): string[] {
  const present = new Set(items.map((item) => item.nature).filter(Boolean));
  const ordered = allNatureNames.filter((name) => present.has(name));
  const extra = [...present].filter((name) => !allNatureNames.includes(name)).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  return [...ordered, ...extra];
}

export function blessingSpecialityOptions(items: readonly BlessingItem[]): string[] {
  const present = new Set(items.map((item) => item.speciality).filter(Boolean));
  const ordered = BLESSING_SPECIALITY_ORDER.filter((name) => present.has(name));
  const extra = [...present]
    .filter((name) => !BLESSING_SPECIALITY_ORDER.includes(name))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  return [...ordered, ...extra];
}

export function blessingHasNoSpeciality(items: readonly BlessingItem[]): boolean {
  return items.some((item) => !item.speciality);
}

/** 筛选按钮上的中文摘要（null = 全部）。 */
export function blessingSpeciesFilterLabel(options: readonly BlessingSpeciesOption[], key: string): string {
  const found = options.find((option) => option.key === key);
  if (!found) return '全部精灵';
  return `${found.speciesName}（${found.isShiny ? '异色' : '原色'}）`;
}
