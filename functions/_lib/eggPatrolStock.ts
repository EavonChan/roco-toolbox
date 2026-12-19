import type { PatrolEgg, PatrolObservation, PatrolTask } from '../../src/shared/eggPatrol';
import {
  markDepartedHomeEggs,
  recordIngestedHomeEggs as mergeIngestedHomeEggs,
  recordPatrolProducedEgg,
  type EggLabelIndex,
  type IngestedHomeEgg,
} from '../../src/shared/eggPatrolStock';
import type { EggWorkflowState } from '../../src/shared/eggWorkflow';
import { markBirthDeparted, recordBirthFromHomeEgg } from '../../src/shared/birthLog';
import { autoLabelEggs } from '../../src/shared/eggLabeling';
import { loadGroupState, saveGroupState } from './eggGroupState';

export interface ProducedPatrolEgg {
  task: PatrolTask;
  observation: PatrolObservation;
  egg: PatrolEgg;
}

/** 本轮那次完整家园巡查里还在的蛋（按 `actorId`），用来判「这一位是不是空了」。 */
export interface PatrolHomePresence {
  /** 蛋仓里这个 uid 的蛋属于哪个小组账号。 */
  accountId: string;
  /** 巡查账号的 uid（`gameAccountKey` 用）。 */
  uid: string;
  actorIds: readonly string[];
  /**
   * 本轮**完整**家园场景里还在的窝位（`scene.eggs.map(nestId)`）。
   * 传了才做生蛋记录的「已取走」判定；场景不完整/未知不传，避免误标。
   */
  nestKeys?: readonly string[];
}

/**
 * 把巡查确认的蛋合并进小组蛋仓。
 *
 * 巡查和用户换蛋操作可能同时改同一份小组状态，因此使用 version 乐观锁；
 * 冲突时重读最新状态再合并，不能让后台巡查覆盖用户刚做的操作。
 *
 * `presence` 是这一轮完整家园场景里还在的蛋：传了就先做「离开判定」
 * （`markDepartedHomeEggs`），所以**即使本轮没有产出蛋**也要调用（用来记录空巢）。
 */
export async function recordProducedPatrolEggs(
  db: D1Database,
  groupId: string,
  inputs: readonly ProducedPatrolEgg[],
  now: number,
  presence?: PatrolHomePresence,
  index?: EggLabelIndex,
): Promise<number> {
  if (inputs.length === 0 && !presence) return 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const record = await loadGroupState(db, groupId);
    if (!record) return 0;
    const initialState = record.state;
    let state: EggWorkflowState = initialState;
    const before = state.eggs.length;
    if (presence) {
      state = markDepartedHomeEggs(state, presence.accountId, presence.uid, presence.actorIds, now);
      if (presence.nestKeys !== undefined) {
        state = markBirthDeparted(state, presence.accountId, presence.uid, presence.nestKeys, now);
      }
    }
    for (const input of inputs) {
      state = recordPatrolProducedEgg(state, input.task, input.observation, input.egg, now, index);
      if (input.observation.status === 'produced' && input.observation.actorId === input.egg.actorId) {
        state = recordBirthFromHomeEgg(state, {
          accountId: input.task.producerAccountId,
          gameAccountKey: `uid:${input.task.uid}`,
          eggGameId: input.task.eggGameId,
          egg: input.egg,
          now,
        }, index);
      }
    }
    // 巡查写回后做自动标注：本轮没有新蛋/没离开也要跑（空巢只更新取蛋时间时，
    // 已取走的记录可能刚让背包里那颗未标注蛋的候选唯一）。
    const labelScopes = new Map<string, { accountId: string; gameAccountKey: string }>();
    if (presence) {
      const gameAccountKey = `uid:${presence.uid}`;
      labelScopes.set(`${presence.accountId}\n${gameAccountKey}`, {
        accountId: presence.accountId, gameAccountKey,
      });
    }
    for (const input of inputs) {
      const gameAccountKey = `uid:${input.task.uid}`;
      labelScopes.set(`${input.task.producerAccountId}\n${gameAccountKey}`, {
        accountId: input.task.producerAccountId, gameAccountKey,
      });
    }
    for (const scope of labelScopes.values()) {
      state = autoLabelEggs(state, scope.accountId, scope.gameAccountKey).state;
    }
    if (state === initialState) return 0;
    const result = await saveGroupState(db, {
      groupId,
      expectedVersion: record.version,
      previousSnapshots: record.eggSnapshots,
      nextState: state,
      now,
    });
    if (result.saved) return state.eggs.length - before;
  }
  throw new Error('PATROL_STATE_CONFLICT');
}

/**
 * 把机器人「生蛋了吗」上报的家园蛋合并进小组蛋仓。
 *
 * 和巡查共用同一套 version 乐观锁：读最新状态 → 合并 → 按版本号写回，
 * 冲突时重读重试，不能盖掉用户刚做的换蛋/标注操作。
 */
export async function recordIngestedHomeEggs(
  db: D1Database,
  groupId: string,
  accountId: string,
  uid: string,
  eggs: readonly IngestedHomeEgg[],
  now: number,
  index?: EggLabelIndex,
  presentNestKeys?: readonly string[],
): Promise<{ written: number; labeled: number }> {
  if (eggs.length === 0 && presentNestKeys === undefined) return { written: 0, labeled: 0 };
  for (let attempt = 0; attempt < 4; attempt++) {
    const record = await loadGroupState(db, groupId);
    if (!record) return { written: 0, labeled: 0 };
    const state = record.state;
    const merged = mergeIngestedHomeEggs(state, accountId, uid, eggs, now, index, presentNestKeys);
    if (merged.state === state) return { written: 0, labeled: 0 };
    const result = await saveGroupState(db, {
      groupId,
      expectedVersion: record.version,
      previousSnapshots: record.eggSnapshots,
      nextState: merged.state,
      now,
    });
    if (result.saved) return { written: merged.written, labeled: merged.labeled };
  }
  throw new Error('INGEST_STATE_CONFLICT');
}
