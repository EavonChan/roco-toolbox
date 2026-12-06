import type { BirthRecord } from './birthLog';
import type { EggWorkflowState, WorkflowEgg } from './eggWorkflow';

/**
 * 存量数据迁移（2026-12-06，一次性）：
 *
 * - A 背包蛋（`location !== 'home'`、无待认领）→ 原样留在蛋仓，清掉家园时间字段；
 * - B 家园蛋（`location === 'home'`）→ 移出蛋仓，转成一条生蛋记录；
 * - C 待认领行 → 直接清掉（它们本来就是家园蛋的副本）；
 * - 所有上架状态一律清空。
 *
 * 纯函数，不写库：调用方拿 `state` 落库，`kept / movedToLog / dropped / listedCleared`
 * 是给用户核对用的对账数字。口径见 `docs/方案/蛋仓数据迁移方案-2026-12-06.md`。
 */
export interface EggStoreMigrationReport {
  state: EggWorkflowState;
  /** 留在蛋仓的背包蛋数。 */
  kept: number;
  /** 转成生蛋记录的家园蛋数。 */
  movedToLog: number;
  /** 被清掉的待认领行数。 */
  dropped: number;
  /** 被取消上架状态的蛋数。 */
  listedCleared: number;
}

/** 家园蛋行 id 是 `[游戏账号, 'home', actorId]`（或带出现时间的 4 项）；解出 actorId。 */
function homeActorIdOf(id: string): string | undefined {
  let value: unknown;
  try {
    value = JSON.parse(id);
  } catch {
    return undefined;
  }
  if (!Array.isArray(value) || value.length < 3 || value[1] !== 'home') return undefined;
  return typeof value[2] === 'string' && value[2] ? value[2] : undefined;
}

export function migrateEggStore(state: EggWorkflowState): EggStoreMigrationReport {
  const birthLog: BirthRecord[] = [...(state.birthLog ?? [])];
  const known = new Set(birthLog.map(record => record.id));
  const keptEggs: WorkflowEgg[] = [];
  let kept = 0;
  let movedToLog = 0;
  let dropped = 0;
  let listedCleared = 0;

  for (const egg of state.eggs) {
    if (egg.claimPending === true) {
      dropped += 1;
      continue;
    }
    if ((egg.location ?? 'bag') === 'home') {
      movedToLog += 1;
      const actorId = homeActorIdOf(egg.id);
      const firstSeenAt = egg.firstSeenAt ?? egg.lastConfirmedAt ?? 0;
      const id = `birth:migrate:${JSON.stringify([egg.accountId, egg.gameAccountKey, egg.id])}`;
      if (!known.has(id)) {
        known.add(id);
        birthLog.push({
          id,
          accountId: egg.accountId,
          gameAccountKey: egg.gameAccountKey,
          eggGameId: egg.eggGameId,
          ...(actorId ? { actorId } : {}),
          nestKey: actorId ?? egg.id,
          parents: egg.parents ?? {},
          ...(egg.greenNest === true ? { greenNest: true } : {}),
          firstSeenAt,
          lastConfirmedAt: egg.lastConfirmedAt ?? firstSeenAt,
          ...(egg.leftHomeAt !== undefined
            ? { takenAt: egg.leftHomeAt, takenAtSource: 'patrol' as const, takenAtApprox: true }
            : {}),
        });
      }
      continue;
    }

    kept += 1;
    if (egg.listed === true) listedCleared += 1;
    const next: WorkflowEgg = { ...egg, listed: false, location: 'bag' };
    // 背包蛋不再显示「首次巡查到 / 最近确认」这类家园时间，也不再有待认领标记。
    delete next.firstSeenAt;
    delete next.lastConfirmedAt;
    delete next.leftHomeAt;
    delete next.claimPending;
    delete next.claimArrivedAt;
    delete next.claimBackup;
    delete next.missingFromCapture;
    keptEggs.push(next);
  }

  return {
    state: { ...state, eggs: keptEggs, birthLog },
    kept,
    movedToLog,
    dropped,
    listedCleared,
  };
}
