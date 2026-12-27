import { inventoryFromSnapshot } from '../../domain/eggInventory';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { SpeciesEntry } from '../../domain/types';
import { birthLogOf, type BirthRecord } from '../../shared/birthLog';
import { mergeParentsInfo } from '../../shared/eggParentInfo';
import { isDemandBody, isDemandVoice, type DemandBody, type DemandVoice } from '../../shared/collectionGroups';
import { batchLabelScope, healAutoLabeledActivityEggs, inferLabelsFromParents, needsNoPendingLabel, pendingLabelEggIds, type ManualLabelInput } from '../../shared/eggLabeling';
import { isPendingLabelEgg } from '../market/tradable';
import type { EggParentInfo, EggParentsInfo } from '../../shared/eggMatching';
import { applyCaptureSnapshot, LIST_BODY_MEDALS, LIST_VOICE_MEDALS } from '../../shared/eggStore';
import type { ManualPairRecord } from '../../api/manualPairs';
import type { ParentPoolPet } from './EggParentPicker';
import { hasAcademyParent, normalizeKnownEggCompat, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import {
  isTradableEgg,
  tradableBlockedLabel,
  tradableBlockedReason,
} from '../market/tradable';

/**
 * 蛋仓 / 生蛋记录 / 待标注的展示模型（2026-12-07，S30）。
 *
 * 只做「纯计算」：把本地采集快照叠到服务端状态上、按角色取背包蛋、算候选配对、
 * 算批量操作前的数字。页面组件只渲染与派发，方便页面级测试直接喂 S0 / S1 两份状态。
 *
 * 口径见：
 * - `docs/方案/蛋仓快照-生蛋记录-待标注-共识-v3-2026-12-06.md`
 * - `docs/方案/生蛋记录-取蛋时间-待标注候选-v4-2026-12-06.md`
 * - `docs/验收/蛋仓-生蛋记录-待标注-验收用例-2026-12-06.md`
 */

/** 奖牌列表与集市服务端共用 `shared/eggStore` 那一份，页面不再各写一遍。 */
export const BODY_MEDALS = LIST_BODY_MEDALS;
export const VOICE_MEDALS = LIST_VOICE_MEDALS;

/** 一条采集快照叠到状态上；多份快照按顺序应用，各自只覆盖自己的游戏角色。 */
export interface DerivedEggStore {
  state: EggWorkflowState;
  /** 最近一次快照无效（采集不完整）：页面提示「数据可能过期」。 */
  stale: boolean;
  /** 本次真的替换了几颗（最后一次应用的快照）。 */
  replaced: number;
  backfilled: number;
  autoLabeled: number;
  pending: number;
}

export function deriveEggStoreState(
  state: EggWorkflowState,
  snapshots: readonly AccountSnapshot[],
  accountId: string,
): DerivedEggStore {
  // 兼容旧快照/旧云端行：已知新异色活动蛋（物品 420009/420056）即使曾按活动蛋入库，展示时也恢复异色蛋。
  // 必要时才换引用：普通状态保持原引用，避免下游把每次渲染当作新状态（如角色缓存 effect）。
  const compatEggs = state.eggs.map(normalizeKnownEggCompat);
  let next = compatEggs.some((egg, index) => egg !== state.eggs[index]) ? { ...state, eggs: compatEggs } : state;
  // RV-162：旧规则误标的活动蛋同口径自愈进 base；本机没有有效快照（snapshots=[]）也生效，
  // 避免页面自愈后的状态与 derive base 不一致，把系统自愈差异当成用户改标同步给服务端。
  next = healAutoLabeledActivityEggs(next);
  let stale = state.bagSnapshotStale !== undefined;
  let replaced = 0;
  let backfilled = 0;
  let autoLabeled = 0;
  let pending = 0;
  for (const snapshot of snapshots) {
    const captured = inventoryFromSnapshot(snapshot, accountId);
    if (!captured.gameAccountKey) continue;
    const result = applyCaptureSnapshot(next, accountId, {
      gameAccountKey: captured.gameAccountKey,
      capturedAt: captured.capturedAt,
      complete: captured.complete,
      unresolvedCount: captured.unresolvedCount,
      eggs: captured.eggs,
    });
    next = result.state;
    stale = result.stale;
    replaced = result.replaced ? result.count : 0;
    backfilled += result.backfilled;
    autoLabeled += result.autoLabeled;
    pending += result.pending;
  }
  return { state: next, stale, replaced, backfilled, autoLabeled, pending };
}

/** 账号身份格式收口：`uid:2987777` 与裸数字 / UUID 与同一串都按同一账号比较。 */
export function sameAccount(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const norm = (value: string): string => value.replace(/^uid:/, '').trim().toLowerCase();
  return norm(a) === norm(b);
}

/** 当前账号 / 角色的背包蛋：不读家园蛋（AC-A8），已换出的也不显示。 */
export function stockEggsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey?: string,
): WorkflowEgg[] {
  return state.eggs.filter((egg) => {
    const accountMatch =
      sameAccount(egg.accountId, accountId) ||
      sameAccount(egg.gameAccountKey, accountId);
    const characterMatch = !gameAccountKey || sameAccount(egg.gameAccountKey, gameAccountKey);
    return (
      accountMatch &&
      characterMatch &&
      (egg.location ?? 'bag') === 'bag' &&
      egg.status !== 'transferred' &&
      // 孵化装置里的蛋不算蛋仓库存（2026-12-18 用户拍板：蛋仓 166 不含孵化 5 颗）。
      egg.incubating !== true
    );
  });
}

/** 蛋仓排序方式（2026-12-18）：品质排序（默认）/ 获取时间排序。 */
export type EggStockSortMode = 'quality' | 'time';
/** 蛋仓排序方向：升序 / 降序均可与排序方式组合。 */
export type EggStockSortDir = 'asc' | 'desc';
/**
 * 品质分档（2026-12-18 00:2x 用户最终口径，5 类）：
 * 活动蛋 → 异色蛋 → 首领蛋 → 珍贵精灵蛋（特殊）→ 普通蛋（可交易）。
 */
export type EggQualityTier = 'activity' | 'shiny' | 'boss' | 'special' | 'ordinary';

const QUALITY_RANK: Record<EggQualityTier, number> = {
  activity: 0,
  shiny: 1,
  boss: 2,
  special: 3,
  ordinary: 4,
};

/**
 * 品质分档（2026-12-18 00:2x 用户最终口径）：
 * 1. 异色蛋 = 所有 `isShiny`（采集入库时已归到 `kind: 'shiny'`，含赛季异色活动蛋 / 异色活动蛋）；
 * 2. 活动蛋 = 活动来源且**非异色**（`sourceType='活动'` / `activityEggType` → `specialCategory: 'activity'`）；
 * 3. 首领蛋 = `sourceType='首领'` → `specialCategory: 'boss'`；
 * 4. 珍贵精灵蛋（特殊）= 其它特殊（`specialEggConfId`/`appearanceType`/`extensionType` 等 → `specialCategory: 'special'|'rare'`）；
 * 5. 普通蛋（可交易）= 其余（巢穴/自产 + 普通来源）。
 * 先判异色、活动、首领，再落到珍贵精灵蛋（特殊）——活动蛋的 `kind` 也是 `special`，不能混进第 4 类。
 */
export function eggQualityTierOf(egg: WorkflowEgg): EggQualityTier {
  if (egg.kind === 'shiny' || egg.specialCategory === 'shiny') return 'shiny';
  if (egg.specialCategory === 'activity') return 'activity';
  if (egg.specialCategory === 'boss') return 'boss';
  if (egg.specialCategory === 'special' || egg.specialCategory === 'rare' || egg.kind === 'special') return 'special';
  return 'ordinary';
}

const catalogNumberOf = (species: readonly SpeciesEntry[], gameId: number): number | undefined => {
  const raw = species.find((entry) => entry.gameId === gameId)?.number;
  if (raw == null || String(raw).trim() === '') return undefined;
  const number = Number(raw);
  return Number.isFinite(number) ? number : undefined;
};

const obtainedAtMs = (value?: string): number | undefined => {
  if (!value) return undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
};

/**
 * 蛋仓列表排序（2026-12-18）：只用于蛋仓「全部 / 自产 / 特殊」列表。
 *
 * - 品质排序：活动蛋 → 异色蛋 → 首领蛋 → 珍贵精灵蛋（特殊）→ 普通蛋（可交易）；同档按图鉴编号
 *   （`species[].number` 数值）升序；降序整体反过来（档位与同档编号都反）。
 * - 获取时间排序：按 `obtainedAt`；缺失时间的蛋升序 / 降序都排最后。
 * - 图鉴编号缺失的蛋同样排最后（不让未收录精灵插到已知编号中间）。
 * - 完全并列时按 id 升序，保证重复渲染顺序稳定。
 */
export function sortStockEggs<T extends WorkflowEgg>(
  eggs: readonly T[],
  species: readonly SpeciesEntry[],
  mode: EggStockSortMode = 'quality',
  dir: EggStockSortDir = 'asc',
): T[] {
  const sign = dir === 'desc' ? -1 : 1;
  const tierByEgg = new Map<T, EggQualityTier>();
  const numberByEgg = new Map<T, number | undefined>();
  for (const egg of eggs) {
    tierByEgg.set(egg, eggQualityTierOf(egg));
    numberByEgg.set(egg, catalogNumberOf(species, egg.eggGameId));
  }
  return [...eggs].sort((a, b) => {
    if (mode === 'quality') {
      const tierDiff = QUALITY_RANK[tierByEgg.get(a)!] - QUALITY_RANK[tierByEgg.get(b)!];
      if (tierDiff !== 0) return tierDiff * sign;
      const numberA = numberByEgg.get(a);
      const numberB = numberByEgg.get(b);
      if (numberA !== numberB) {
        if (numberA === undefined) return 1;
        if (numberB === undefined) return -1;
        return (numberA - numberB) * sign;
      }
    } else {
      const timeA = obtainedAtMs(a.obtainedAt);
      const timeB = obtainedAtMs(b.obtainedAt);
      if (timeA !== timeB) {
        if (timeA === undefined) return 1;
        if (timeB === undefined) return -1;
        return (timeA - timeB) * sign;
      }
    }
    return a.id.localeCompare(b.id);
  });
}

export function isAnnotated(egg: WorkflowEgg): boolean {
  return !!egg.nature.trim() &&
    BODY_MEDALS.includes(egg.body) &&
    VOICE_MEDALS.includes(egg.voice);
}

/** 蛋高：`(cm / 100).toFixed(3) m`（用户 2026-12-06 口径，不省略小数位）。 */
export function formatHeight(heightCm?: number): string {
  return typeof heightCm === 'number' && Number.isFinite(heightCm) && heightCm > 0
    ? `${(heightCm / 100).toFixed(3)} m`
    : '未采集';
}

/** 蛋重：克 → kg，同样保留三位小数。 */
export function formatWeight(weightGrams?: number): string {
  return typeof weightGrams === 'number' && Number.isFinite(weightGrams) && weightGrams > 0
    ? `${(weightGrams / 1000).toFixed(3)} kg`
    : '未采集';
}

export function sourceLabelsOf(egg: WorkflowEgg): string[] {
  const labels: string[] = [];
  if (egg.provenance === 'self-bred') labels.push('自产');
  const green = egg.greenNest === true || (egg.greenNest === undefined && hasAcademyParent(egg.parents));
  if (green) labels.push('绿窝');
  return labels;
}

/**
 * 蛋仓卡片的状态文案：不可交易的蛋写原因（「不可交易（异色）」），
 * 可交易的才按挂出标记写「已上架 / 未上架」。判定统一走 `market/tradable`。
 */
export function statusTextOf(egg: WorkflowEgg): string {
  const blocked = tradableBlockedReason(egg);
  if (blocked) return tradableBlockedLabel(blocked, egg);
  return egg.listed ? '已上架' : '未上架';
}

/** 蛋仓徽标 / 页面标题共用：当前角色在蛋仓里的总颗数（快照派生后的背包蛋）。 */
export function eggStockCountOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey: string,
): number {
  return stockEggsOf(state, accountId, gameAccountKey).length;
}

export function pendingEggsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey: string,
): WorkflowEgg[] {
  const ids = new Set(pendingLabelEggIds(state, accountId, gameAccountKey));
  return stockEggsOf(state, accountId, gameAccountKey).filter(
    (egg) => !needsNoPendingLabel(egg) && (ids.has(egg.id) || isPendingLabelEgg(egg)),
  );
}

/** 串窝蛋单独一区：不可勾、标「串窝」。 */
export function chuanwoEggsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey: string,
): WorkflowEgg[] {
  return stockEggsOf(state, accountId, gameAccountKey).filter((egg) => egg.chuanwo === true);
}

export interface CandidatePair {
  key: string;
  eggGameId: number;
  parents: EggParentsInfo;
  mother: EggParentInfo;
  fathers: EggParentInfo[];
  records: BirthRecord[];
  greenNest?: boolean;
  nature: string;
  body: DemandBody | 'unknown';
  voice: DemandVoice | 'unknown';
  lastSeenAt: number;
  /** 来自服务端手动配对；home 记录不写这个字段。 */
  source?: 'manual';
  /** 服务端 manual_pairs.id（删除 / 同步用）。 */
  manualPairId?: string;
}

const pairKeyOf = (parents: EggParentsInfo): string => JSON.stringify([
  parents.mother?.id ?? '',
  ...(parents.fathers ?? []).map((father) => father.id).sort(),
]);

const eggGroupsOf = (gameId: number, species: readonly SpeciesEntry[]): number[] =>
  species.find((entry) => entry.gameId === gameId)?.eggGroups ?? [];

function shareEggGroup(motherGameId: number, fatherGameId: number, species: readonly SpeciesEntry[]): boolean {
  const mother = eggGroupsOf(motherGameId, species);
  const father = eggGroupsOf(fatherGameId, species);
  return mother.length > 0 && father.length > 0 && mother.some((group) => father.includes(group));
}

/**
 * 待标注「父母—蛋」体型比较的归一档（2026-12-22 T-20261222-02，口径同 `demandCriteria.ts:78-92`）：
 * 满体重 → 大块头、零体重 → 小不点，其余原样。只用于这一处匹配比较，不改蛋自身标签。
 */
const parentGradeBodyOf = (body: string): string =>
  body === '满体重' ? '大块头' : body === '零体重' ? '小不点' : body;

/**
 * 一对父母能不能产出这颗蛋（v4 §4 四条筛选）：
 * 母物种 = 蛋物种；父与母共蛋组；父母体型一致且（极端档归一后）= 蛋体型（蛋体型已知时必须）；
 * 声音**不**参与筛选。
 */
export function pairCanProduce(
  parents: EggParentsInfo,
  egg: WorkflowEgg,
  species: readonly SpeciesEntry[],
): boolean {
  const mother = parents.mother;
  const fathers = parents.fathers ?? [];
  if (!mother || !fathers.length) return false;
  if (mother.gameId !== egg.eggGameId) return false;
  if (!fathers.every((father) => shareEggGroup(mother.gameId, father.gameId, species))) return false;
  const inferred = inferLabelsFromParents(parents);
  if (egg.body && egg.body !== 'unknown' &&
    (inferred.body === 'unknown' ||
      parentGradeBodyOf(inferred.body) !== parentGradeBodyOf(egg.body))) return false;
  return true;
}

/**
 * 待标注左列：家园记录里「有可能生出右列这些蛋」的父母配对。
 * 不限颗数；同一对父母的多条记录合成一张卡。
 */
export function candidatePairsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey: string,
  species: readonly SpeciesEntry[],
): CandidatePair[] {
  const pending = pendingEggsOf(state, accountId, gameAccountKey);
  if (!pending.length) return [];
  const recordTime = (record: BirthRecord): number =>
    Math.max(record.lastConfirmedAt ?? 0, record.takenAt ?? 0, record.firstSeenAt ?? 0);
  const groups = new Map<string, { records: BirthRecord[] }>();
  // 2026-12-19：按同一对父母 key 收集全部记录（含未取走 open 记录）补缺合并父母；
  // 用户清除旧脏 taken 记录后，保留的 open 完整记录同样可作为候选项。
  for (const record of birthLogOf(state, accountId, gameAccountKey)) {
    if (!record.parents.mother) continue;
    const key = pairKeyOf(record.parents);
    const current = groups.get(key);
    if (current) current.records.push(record);
    else groups.set(key, { records: [record] });
  }
  const pairs: CandidatePair[] = [];
  for (const [key, group] of groups) {
    // 旧记录在前、新记录在后按时间稳定合并；mergeParentsInfo 只补缺，空字段不会覆盖满字段。
    const orderedRecords = [...group.records].sort((a, b) => (
      recordTime(a) - recordTime(b) || a.id.localeCompare(b.id)
    ));
    let parents = orderedRecords[0].parents;
    for (const record of orderedRecords.slice(1)) {
      const merged = mergeParentsInfo(parents, record.parents);
      if (merged) parents = merged;
    }
    if (!pending.some((egg) => pairCanProduce(parents, egg, species))) continue;
    const mother = parents.mother;
    if (!mother) continue;
    const inferred = inferLabelsFromParents(parents);
    const knownGreen = [...orderedRecords].reverse()
      .find((record) => record.greenNest !== undefined)?.greenNest;
    pairs.push({
      key,
      eggGameId: mother.gameId,
      parents,
      mother,
      fathers: [...(parents.fathers ?? [])],
      records: [...group.records].sort((a, b) => a.firstSeenAt - b.firstSeenAt),
      greenNest: inferred.greenNest ?? knownGreen,
      nature: inferred.nature,
      body: inferred.body,
      voice: inferred.voice,
      lastSeenAt: group.records.reduce((max, record) => Math.max(max, record.firstSeenAt), 0),
    });
  }
  return pairs.sort((a, b) => b.lastSeenAt - a.lastSeenAt || a.key.localeCompare(b.key));
}

/**
 * 服务端手动配对 → 待标注左列卡片（Q-122 / AC-B4 / B14）。
 *
 * 只保留「当前本机还能解析出父母、且能孵出右列至少一颗待标注蛋」的配对；
 * 不能孵出任何待标注蛋的手动配对直接不显示，但服务端记录不动。
 */
export function manualCandidatePairsOf(
  manualPairs: readonly ManualPairRecord[],
  parentPool: readonly ParentPoolPet[],
  pending: readonly WorkflowEgg[],
  species: readonly SpeciesEntry[],
): CandidatePair[] {
  if (!manualPairs.length || !pending.length) return [];
  const poolById = new Map(parentPool.map((pet) => [pet.id, pet] as const));
  const pairs: CandidatePair[] = [];
  for (const record of manualPairs) {
    if (record.deletedAt != null) continue;
    const mother = poolById.get(record.motherPetId);
    const father = poolById.get(record.fatherPetId);
    if (!mother || !father) continue;
    if (mother.gender !== '母' || father.gender !== '公') continue;
    const parents: EggParentsInfo = { mother, fathers: [father] };
    if (!pending.some((egg) => pairCanProduce(parents, egg, species))) continue;
    const inferred = inferLabelsFromParents(parents);
    pairs.push({
      key: `manual:${record.id}`,
      eggGameId: record.eggGameId,
      parents,
      mother,
      fathers: [father],
      records: [],
      greenNest: inferred.greenNest,
      nature: inferred.nature,
      body: inferred.body,
      voice: inferred.voice,
      lastSeenAt: record.updatedAt,
      source: 'manual',
      manualPairId: record.id,
    });
  }
  return pairs.sort((a, b) => b.lastSeenAt - a.lastSeenAt || a.key.localeCompare(b.key));
}

/** 一对父母 → 选中蛋的标注值；拿不到的项留空，不猜。 */
export function labelInputOfPair(pair: CandidatePair, egg: WorkflowEgg): ManualLabelInput {
  return {
    nature: pair.nature,
    // 蛋自身已知体型（含满体重 / 零体重）优先保留；只有蛋未知 / 空才用配对推断值。
    body: isDemandBody(egg.body) && egg.body !== ''
      ? egg.body
      : (pair.body !== 'unknown' ? pair.body : ''),
    voice: pair.voice !== 'unknown' ? pair.voice : (isDemandVoice(egg.voice) ? egg.voice : ''),
    parents: pair.parents,
    ...(pair.greenNest === undefined ? {} : { greenNest: pair.greenNest }),
  };
}

export interface BatchListConfirm {
  total: number;
  /** 本次会新挂出的蛋 id。 */
  listable: string[];
  skipped: number;
  /** 跳过里已标注（手动/系统）的颗数。 */
  annotated: number;
  /** 跳过里待标注的颗数。 */
  pending: number;
  chuanwo: number;
  medal: number;
  unlabeled: number;
  shiny: number;
  special: number;
  alreadyListed: number;
  unavailable: number;
}

/**
 * 批量挂出确认数字：走 `market/tradable` 的同一个 `isTradableEgg`（= 服务端上架口径），
 * 已上架的不重复算「改」。异色 / 特殊蛋按用户 2026-12-08 口径单列，不再混进「其它」。
 */
export function batchListConfirmOf(eggs: readonly WorkflowEgg[]): BatchListConfirm {
  const result: BatchListConfirm = {
    total: eggs.length,
    listable: [],
    skipped: 0,
    annotated: 0,
    pending: 0,
    chuanwo: 0,
    medal: 0,
    unlabeled: 0,
    shiny: 0,
    special: 0,
    alreadyListed: 0,
    unavailable: 0,
  };
  for (const egg of eggs) {
    if (isTradableEgg(egg) && egg.listed !== true) {
      result.listable.push(egg.id);
      continue;
    }
    result.skipped += 1;
    if (isAnnotated(egg)) result.annotated += 1;
    else result.pending += 1;
    if (egg.listed === true) result.alreadyListed += 1;
    else {
      switch (tradableBlockedReason(egg)) {
        case 'CHUANWO':
          result.chuanwo += 1;
          break;
        case 'MEDAL':
          result.medal += 1;
          break;
        case 'SHINY':
          result.shiny += 1;
          break;
        case 'SPECIAL':
          result.special += 1;
          break;
        case 'UNLABELED':
          result.unlabeled += 1;
          break;
        default:
          result.unavailable += 1;
      }
    }
  }
  return result;
}

export interface BatchLabelConfirm {
  editable: number;
  skipped: number;
  annotated: number;
  pending: number;
}

/** 批量标注确认数字：只改未标注/系统标注，跳过手动与待标注清单。 */
export function batchLabelConfirmOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey: string,
  eggGameId: number,
): BatchLabelConfirm {
  const scope = batchLabelScope(state, accountId, gameAccountKey, eggGameId);
  return {
    editable: scope.editable.length,
    skipped: scope.skipped.labeled + scope.skipped.pending,
    annotated: scope.skipped.labeled,
    pending: scope.skipped.pending,
  };
}
