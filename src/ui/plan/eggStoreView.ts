import { inventoryFromSnapshot } from '../../domain/eggInventory';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { SpeciesEntry } from '../../domain/types';
import { birthLogOf, type BirthRecord } from '../../shared/birthLog';
import { isDemandBody, isDemandVoice, type DemandBody, type DemandVoice } from '../../shared/collectionGroups';
import { batchLabelScope, inferLabelsFromParents, pendingLabelEggIds, type ManualLabelInput } from '../../shared/eggLabeling';
import type { EggParentInfo, EggParentsInfo } from '../../shared/eggMatching';
import { applyCaptureSnapshot, LIST_BODY_MEDALS, LIST_VOICE_MEDALS } from '../../shared/eggStore';
import { hasAcademyParent, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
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
  let next = state;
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

/**
 * 角色筛选参数：新调用方传 `readonly string[]`（多选），只传字符串的旧调用也兼容（2026-12-08）。
 * undefined / 空数组都表示「不限角色」（与旧接口不传 gameAccountKey 同义）。
 */
export type GameAccountKeys = readonly string[] | string | undefined;

const keysOf = (keys: GameAccountKeys): readonly string[] | undefined => {
  if (keys === undefined || keys === '') return undefined;
  const list = typeof keys === 'string' ? [keys] : keys;
  return list.length ? list : undefined;
};

const matchesKeys = (key: string | undefined, keys: GameAccountKeys): boolean => {
  const list = keysOf(keys);
  return !list || (!!key && list.includes(key));
};

/** 当前账号 / 角色的背包蛋：不读家园蛋（AC-A8），已换出的也不显示。 */
export function stockEggsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKeys?: GameAccountKeys,
): WorkflowEgg[] {
  return state.eggs.filter((egg) =>
    egg.accountId === accountId &&
    (egg.location ?? 'bag') === 'bag' &&
    egg.status !== 'transferred' &&
    matchesKeys(egg.gameAccountKey, gameAccountKeys),
  );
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
  if (blocked) return tradableBlockedLabel(blocked);
  return egg.listed ? '已上架' : '未上架';
}

/** 蛋仓徽标 / 页面标题共用：当前角色在蛋仓里的总颗数（快照派生后的背包蛋）。 */
export function eggStockCountOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKeys?: GameAccountKeys,
): number {
  return stockEggsOf(state, accountId, gameAccountKeys).length;
}

export function pendingEggsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKeys?: GameAccountKeys,
): WorkflowEgg[] {
  const ids = new Set(pendingLabelEggIdsOf(state, accountId, gameAccountKeys));
  return stockEggsOf(state, accountId, gameAccountKeys).filter((egg) => ids.has(egg.id));
}

/** 串窝蛋单独一区：不可勾、标「串窝」。 */
export function chuanwoEggsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKeys?: GameAccountKeys,
): WorkflowEgg[] {
  return stockEggsOf(state, accountId, gameAccountKeys).filter((egg) => egg.chuanwo === true);
}

/**
 * 待标注 id：逐个角色算完合并（2026-12-08 多选口径）。兼容字符串旧调用。
 */
export function pendingLabelEggIdsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKeys?: GameAccountKeys,
): string[] {
  const list = keysOf(gameAccountKeys);
  // 没有选中角色就没有待标注（不会出现「不限角色」的调用：多选模式下选中集合至少一颗）
  if (!list) return [];
  const result = new Set<string>();
  for (const key of list) {
    for (const id of pendingLabelEggIds(state, accountId, key)) result.add(id);
  }
  return [...result];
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
 * 一对父母能不能产出这颗蛋（v4 §4 四条筛选）：
 * 母物种 = 蛋物种；父与母共蛋组；父母体型一致且 = 蛋体型（蛋体型已知时必须）；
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
    (inferred.body === 'unknown' || inferred.body !== egg.body)) return false;
  return true;
}

/**
 * 待标注左列：家园记录里「有可能生出右列这些蛋」的父母配对。
 * 不限颗数；同一对父母的多条记录合成一张卡。
 */
export function candidatePairsOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKeys: GameAccountKeys,
  species: readonly SpeciesEntry[],
): CandidatePair[] {
  const pending = pendingEggsOf(state, accountId, gameAccountKeys);
  if (!pending.length) return [];
  const groups = new Map<string, { parents: EggParentsInfo; records: BirthRecord[] }>();
  for (const record of birthLogOf(state, accountId)) {
    if (!matchesKeys(record.gameAccountKey, gameAccountKeys)) continue;
    if (record.takenAt === undefined) continue;
    if (!record.parents.mother) continue;
    const key = pairKeyOf(record.parents);
    const current = groups.get(key);
    if (current) current.records.push(record);
    else groups.set(key, { parents: record.parents, records: [record] });
  }
  const pairs: CandidatePair[] = [];
  for (const [key, group] of groups) {
    if (!pending.some((egg) => pairCanProduce(group.parents, egg, species))) continue;
    const mother = group.parents.mother;
    if (!mother) continue;
    const inferred = inferLabelsFromParents(group.parents);
    const knownGreen = [...group.records].reverse().find((record) => record.greenNest !== undefined)?.greenNest;
    pairs.push({
      key,
      eggGameId: mother.gameId,
      parents: group.parents,
      mother,
      fathers: [...(group.parents.fathers ?? [])],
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

/** 一对父母 → 选中蛋的标注值；拿不到的项留空，不猜。 */
export function labelInputOfPair(pair: CandidatePair, egg: WorkflowEgg): ManualLabelInput {
  return {
    nature: pair.nature,
    body: pair.body !== 'unknown' ? pair.body : (isDemandBody(egg.body) ? egg.body : ''),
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
  gameAccountKeys: GameAccountKeys,
  eggGameId: number,
): BatchLabelConfirm {
  const list = keysOf(gameAccountKeys);
  // 逐角色算作用域再合计数（2026-12-08 多选口径）
  let editable = 0;
  let labeled = 0;
  let pending = 0;
  for (const key of list ?? []) {
    const scope = batchLabelScope(state, accountId, key, eggGameId);
    editable += scope.editable.length;
    labeled += scope.skipped.labeled;
    pending += scope.skipped.pending;
  }
  return {
    editable,
    skipped: labeled + pending,
    annotated: labeled,
    pending,
  };
}
