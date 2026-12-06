import type { EggParentsInfo } from './eggMatching';
import type { PatrolEgg, PatrolObservation, PatrolTask } from './eggPatrol';
import { isGreenNestEgg, parentsInfo, type EggLabelIndex } from './eggPatrolStock';
import type { EggWorkflowState } from './eggWorkflow';

/**
 * 一条生蛋记录（2026-12-06）：家园巡查看到过的一颗蛋，独立于蛋仓、只增不减。
 *
 * 口径见 `docs/方案/生蛋记录-取蛋时间-待标注候选-v4-2026-12-06.md`：
 * - 同一颗蛋多次巡查只刷新「最近确认」；
 * - 蛋被取走不删记录，取蛋时间先用巡查发现时间，采集到实值后覆盖；
 * - 同一窝位再下一颗 → 新增一条。
 */
export interface BirthRecord {
  id: string;
  accountId: string;
  gameAccountKey: string;
  eggGameId: number;
  /** 蛋的 actorId（游戏内这颗蛋的实例标识）；同一窝位靠它区分「同一颗」。 */
  actorId?: string;
  /** 窝位：同一窝位多次巡查算同一颗。 */
  nestKey: string;
  /** 父母本（母 + 可能多个父）；生蛋记录必须照记，蛋仓拿不到父母。 */
  parents: EggParentsInfo;
  /** 原始窝型：蛋自己或任一亲本在学院小窝 = 绿窝。 */
  greenNest?: boolean;
  /** 首次巡查看到这颗蛋的时间（ms）。 */
  firstSeenAt: number;
  /** 最近一次巡查确认它还在的时间（ms）。 */
  lastConfirmedAt: number;
  /** 取蛋时间（ms）：先写巡查发现，采集到实值后用获取时间覆盖。 */
  takenAt?: number;
  /** 取蛋时间来源：巡查发现 / 采集。 */
  takenAtSource?: 'patrol' | 'capture';
  /** 取蛋时间只有「巡查发现」、没有采集实值时为 true（界面显示「约」）。 */
  takenAtApprox?: boolean;
  /** 已经标给蛋仓里的哪颗蛋（命中记录后回写，避免同一记录被重复认领）。 */
  matchedEggId?: string;
}

/** 一次巡查看到的蛋 → 生蛋记录（同一颗只更新最近确认）。 */
export function recordBirthFromPatrol(
  previous: EggWorkflowState,
  task: PatrolTask,
  observation: PatrolObservation,
  egg: PatrolEgg,
  now: number,
  index?: EggLabelIndex,
): EggWorkflowState {
  if (observation.status !== 'produced' || observation.actorId !== egg.actorId) return previous;
  const accountId = task.producerAccountId;
  const gameAccountKey = `uid:${task.uid}`;
  const parents = parentsInfo(egg, index);
  const greenNest = isGreenNestEgg(egg, parents);
  const log = previous.birthLog ?? [];

  const current = log.find(record => record.accountId === accountId &&
    record.gameAccountKey === gameAccountKey &&
    record.takenAt === undefined &&
    ((record.actorId !== undefined && record.actorId === egg.actorId) ||
      (record.nestKey === egg.nestId && record.eggGameId === task.eggGameId)));

  if (!current) {
    const record: BirthRecord = {
      id: `birth:${JSON.stringify([gameAccountKey, egg.actorId, now])}`,
      accountId,
      gameAccountKey,
      eggGameId: task.eggGameId,
      actorId: egg.actorId,
      nestKey: egg.nestId,
      parents: parents ?? {},
      ...(greenNest ? { greenNest: true } : {}),
      firstSeenAt: now,
      lastConfirmedAt: now,
    };
    // 同一窝位换成了另一个物种的蛋：旧记录一定已经不在家园，先按巡查发现收口再新增。
    const logWithClosed = log.map(existing =>
      existing.accountId === accountId && existing.gameAccountKey === gameAccountKey &&
      existing.takenAt === undefined && existing.nestKey === egg.nestId && existing.eggGameId !== task.eggGameId
        ? { ...existing, takenAt: now, takenAtSource: 'patrol' as const, takenAtApprox: true }
        : existing);
    return { ...previous, birthLog: [...logWithClosed, record] };
  }

  const next: BirthRecord = {
    ...current,
    // 首次发现只写一次；旧记录缺时间（迁移前）时用当时已知的确认时间补一次。
    firstSeenAt: current.firstSeenAt > 0 ? current.firstSeenAt : now,
    lastConfirmedAt: Math.max(current.lastConfirmedAt, now),
    ...(current.actorId === undefined && egg.actorId ? { actorId: egg.actorId } : {}),
    ...(!current.parents.mother && !(current.parents.fathers?.length) && parents ? { parents } : {}),
    ...(current.greenNest === undefined && greenNest ? { greenNest: true } : {}),
  };
  return { ...previous, birthLog: log.map(record => record.id === current.id ? next : record) };
}

/**
 * 一次完整家园巡查后的「已取走」判定：本轮不在 `presentNestKeys` 里的记录写取蛋时间。
 *
 * 只有完整家园快照才能说「这一窝空了」；已标过取走的记录不再刷新
 * （采集回填会把来源改成「采集」，之后巡查不能把它改回「巡查发现」）。
 */
export function markBirthDeparted(
  previous: EggWorkflowState,
  accountId: string,
  uid: string,
  presentNestKeys: readonly string[],
  now: number,
): EggWorkflowState {
  const gameAccountKey = `uid:${uid}`;
  const present = new Set(presentNestKeys);
  let changed = false;
  const log = (previous.birthLog ?? []).map(record => {
    if (record.accountId !== accountId || record.gameAccountKey !== gameAccountKey) return record;
    if (record.takenAt !== undefined) return record;
    if (present.has(record.nestKey)) return record;
    changed = true;
    return { ...record, takenAt: now, takenAtSource: 'patrol' as const, takenAtApprox: true };
  });
  return changed ? { ...previous, birthLog: log } : previous;
}

/** 采集里能用来回填的最小信息。 */
export interface CapturedEggTime {
  id: string;
  eggGameId: number;
  obtainedAt?: string;
}

/**
 * 取蛋时间第二段：采集到同物种新蛋后，用获取时间覆盖「巡查发现」。
 *
 * - 只回填「已取走」且还没被采集覆盖过的记录；
 * - 按时间先后 FIFO：最旧的未回填记录 ↔ 最早的未使用获取时间；
 * - 采集里的新蛋比记录少时只回填能对上的，剩下的保留「巡查发现」并标「约」。
 */
export function backfillBirthTakenAt(
  previous: EggWorkflowState,
  accountId: string,
  gameAccountKey: string,
  captured: readonly CapturedEggTime[],
): { state: EggWorkflowState; filled: number } {
  const times = new Map<number, number[]>();
  for (const egg of captured) {
    if (!egg.obtainedAt) continue;
    const at = Date.parse(egg.obtainedAt);
    if (!Number.isFinite(at)) continue;
    times.set(egg.eggGameId, [...(times.get(egg.eggGameId) ?? []), at]);
  }
  if (times.size === 0) return { state: previous, filled: 0 };

  let filled = 0;
  const log = (previous.birthLog ?? []).map(record => record);
  for (const [eggGameId, list] of times) {
    const pending = log
      .filter(record => record.accountId === accountId && record.gameAccountKey === gameAccountKey &&
        record.eggGameId === eggGameId && record.takenAt !== undefined && record.takenAtSource !== 'capture')
      .sort((a, b) => (a.takenAt ?? 0) - (b.takenAt ?? 0) || a.firstSeenAt - b.firstSeenAt);
    if (!pending.length) continue;
    const sorted = [...list].sort((a, b) => a - b);
    const pairs = Math.min(pending.length, sorted.length);
    for (let i = 0; i < pairs; i += 1) {
      const record = pending[i];
      const position = log.findIndex(item => item.id === record.id);
      log[position] = {
        ...record,
        takenAt: sorted[i],
        takenAtSource: 'capture',
        takenAtApprox: false,
      };
      filled += 1;
    }
    // 对不上的记录保留「巡查发现」，明确标成「约」。
    for (let i = pairs; i < pending.length; i += 1) {
      const record = pending[i];
      if (record.takenAtApprox === true) continue;
      const position = log.findIndex(item => item.id === record.id);
      log[position] = { ...record, takenAtApprox: true };
    }
  }
  return { state: filled > 0 ? { ...previous, birthLog: log } : previous, filled };
}

/** 用户手动删单条（记错了）；不影响蛋仓。 */
export function deleteBirthRecord(previous: EggWorkflowState, accountId: string, recordId: string): EggWorkflowState {
  const log = previous.birthLog ?? [];
  const next = log.filter(record => !(record.accountId === accountId && record.id === recordId));
  return next.length === log.length ? previous : { ...previous, birthLog: next };
}

/** 当前角色下的生蛋记录（展示 / 匹配共用）。 */
export function birthLogOf(
  state: EggWorkflowState,
  accountId: string,
  gameAccountKey?: string,
): BirthRecord[] {
  return (state.birthLog ?? []).filter(record => record.accountId === accountId &&
    (gameAccountKey === undefined || record.gameAccountKey === gameAccountKey));
}
