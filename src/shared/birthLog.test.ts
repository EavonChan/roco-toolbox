import { describe, expect, test } from 'vitest';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from './eggWorkflow';
import type { PatrolEgg, PatrolObservation, PatrolParent, PatrolTask } from './eggPatrol';
import {
  backfillBirthTakenAt, deleteBirthRecord, markBirthDeparted, recordBirthFromHomeEgg, recordBirthFromPatrol, type BirthRecord,
} from './birthLog';
import type { EggLabelIndex } from './eggParentInfo';

const task: PatrolTask = {
  groupId: 'g', tradeId: 't', side: 'give', uid: '293143',
  producerAccountId: 'a', recipientAccountId: 'b',
  motherId: 'mother', fatherId: 'father', eggGameId: 3062,
  nature: '', body: '', voice: '',
};

const parent = (petId: string, over: Partial<PatrolParent> = {}): PatrolParent => ({
  petId, nestId: 'nest-parent', speciesGameId: 3062, natureId: 12, voiceDb: 100, weightKg: 50, ...over,
});

const patrolEgg = (over: Partial<PatrolEgg> = {}): PatrolEgg => ({
  actorId: 'egg-1', nestId: 'nest-1', mother: parent('mother'), fathers: [parent('father')],
  biologicalParentageConfirmed: true, ...over,
});

const produced = (actorId: string): PatrolObservation => ({ task, actorId, status: 'produced' });

const stateOf = (extra: Partial<EggWorkflowState> = {}): EggWorkflowState => ({ ...emptyEggWorkflow(), ...extra });

const recordOf = (id: string, over: Partial<BirthRecord> = {}): BirthRecord => ({
  id, accountId: 'a', gameAccountKey: 'uid:1', eggGameId: 3062, actorId: id, nestKey: 'nest-1',
  parents: {
    mother: { id: 'm', gameId: 3062, name: '', nature: '', body: '', voice: '' },
    fathers: [{ id: 'f', gameId: 3062, name: '', nature: '', body: '', voice: '' }],
  },
  firstSeenAt: 1, lastConfirmedAt: 1, takenAt: 10, takenAtSource: 'patrol', takenAtApprox: true,
  ...over,
});

describe('B. 生蛋记录（只增不减）', () => {
  test('AC-B1/B2 同一颗多次巡查只更新最近确认，条数不变；被取走后记录仍在', () => {
    let state = recordBirthFromPatrol(stateOf(), task, produced('egg-1'), patrolEgg(), 1000);
    expect(state.birthLog).toHaveLength(1);
    expect(state.birthLog?.[0]).toMatchObject({ firstSeenAt: 1000, lastConfirmedAt: 1000 });
    expect(state.birthLog?.[0].takenAt).toBeUndefined();

    state = recordBirthFromPatrol(state, task, produced('egg-1'), patrolEgg(), 2000);
    expect(state.birthLog).toHaveLength(1);
    expect(state.birthLog?.[0]).toMatchObject({ firstSeenAt: 1000, lastConfirmedAt: 2000 });

    state = markBirthDeparted(state, 'a', '293143', [], 3000);
    expect(state.birthLog).toHaveLength(1);
    expect(state.birthLog?.[0]).toMatchObject({ takenAt: 3000, takenAtSource: 'patrol' });
  });

  test('AC-B3 上一颗取走后同一窝位又下蛋 → 新增一条，旧的保留', () => {
    let state = recordBirthFromPatrol(stateOf(), task, produced('egg-1'), patrolEgg(), 1000);
    state = markBirthDeparted(state, 'a', '293143', [], 2000);
    state = recordBirthFromPatrol(state, task, produced('egg-2'), patrolEgg({ actorId: 'egg-2' }), 3000);
    expect(state.birthLog).toHaveLength(2);
    expect(state.birthLog?.map(record => record.actorId)).toEqual(['egg-1', 'egg-2']);
    expect(state.birthLog?.[0].takenAt).toBe(2000);
    expect(state.birthLog?.[1].takenAt).toBeUndefined();
  });

  test('AC-B4 巡查发现窝空 → 取蛋时间 = 本次巡查时间，来源「巡查发现」', () => {
    let state = recordBirthFromPatrol(stateOf(), task, produced('egg-1'), patrolEgg(), 1000);
    state = markBirthDeparted(state, 'a', '293143', [], 5000);
    expect(state.birthLog?.[0]).toMatchObject({ takenAt: 5000, takenAtSource: 'patrol', takenAtApprox: true });
  });

  test('AC-B11 多父本照记：1 母 2 父都列出来', () => {
    const egg = patrolEgg({ fathers: [parent('father-1'), parent('father-2')] });
    const state = recordBirthFromPatrol(stateOf(), task, produced('egg-1'), egg, 1000);
    expect(state.birthLog?.[0].parents.fathers?.map(father => father.id)).toEqual(['father-1', 'father-2']);
  });

  test('AC-B8 手删单条：只删记录，不动蛋仓', () => {
    const eggs: WorkflowEgg[] = [{
      id: 'bag', accountId: 'a', gameAccountKey: 'uid:1', eggGameId: 3062, nature: '', body: 'unknown',
      voice: 'unknown', provenance: 'unknown', confidence: 'unknown', status: 'available', listed: false,
      location: 'bag', labelSource: 'unknown',
    }];
    const state = stateOf({ eggs, birthLog: [recordOf('r1'), recordOf('r2')] });
    const next = deleteBirthRecord(state, 'a', 'r1');
    expect(next.birthLog?.map(record => record.id)).toEqual(['r2']);
    expect(next.eggs).toEqual(eggs);
  });

  test('2026-12-18 recordBirthFromHomeEgg：新人可复用、同窝换物种先收口旧记录、可按间隔节流确认时间', () => {
    const input = {
      accountId: 'a', gameAccountKey: 'uid:293143', eggGameId: 3062, egg: patrolEgg(), now: 1000,
    };
    let state = recordBirthFromHomeEgg(stateOf(), input);
    expect(state.birthLog).toHaveLength(1);
    expect(state.birthLog?.[0]).toMatchObject({
      id: `birth:${JSON.stringify(['uid:293143', 'egg-1', 1000])}`,
      accountId: 'a', gameAccountKey: 'uid:293143', eggGameId: 3062, actorId: 'egg-1', nestKey: 'nest-1',
      firstSeenAt: 1000, lastConfirmedAt: 1000,
    });
    // 默认每次都刷新确认时间，不新建
    state = recordBirthFromHomeEgg(state, { ...input, now: 2000 });
    expect(state.birthLog).toHaveLength(1);
    expect(state.birthLog?.[0].lastConfirmedAt).toBe(2000);
    // 传 minConfirmRefreshMs 时节流：间隔不够返回同一个 state
    const throttled = recordBirthFromHomeEgg(state, { ...input, now: 2000 + 60_000 }, undefined, { minConfirmRefreshMs: 30 * 60_000 });
    expect(throttled).toBe(state);
    // 同一窝位换了物种 → 旧记录按巡查发现收口，再新增一条
    const changed = recordBirthFromHomeEgg(state, {
      ...input, eggGameId: 3001, egg: patrolEgg({ actorId: 'egg-2' }), now: 3000,
    });
    expect(changed.birthLog).toHaveLength(2);
    expect(changed.birthLog?.[0]).toMatchObject({
      id: state.birthLog![0].id, takenAt: 3000, takenAtSource: 'patrol', takenAtApprox: true,
    });
    expect(changed.birthLog?.[1]).toMatchObject({ actorId: 'egg-2', eggGameId: 3001, firstSeenAt: 3000 });
  });

  test('2026-12-19 父母 name 由物种名索引填入；无 index 时留空不崩', () => {
    const input = {
      accountId: 'a', gameAccountKey: 'uid:293143', eggGameId: 3062, egg: patrolEgg(), now: 1000,
    };
    const nameIndex: EggLabelIndex = {
      bodySizeByGameId: new Map([[3062, { small: 50, big: 60 }]]),
      natureNameById: new Map([[12, '固执']]),
      speciesNameByGameId: new Map([[3062, '小独角兽']]),
    };
    const named = recordBirthFromHomeEgg(stateOf(), input, nameIndex);
    expect(named.birthLog?.[0].parents.mother).toMatchObject({ id: 'mother', name: '小独角兽' });
    expect(named.birthLog?.[0].parents.fathers?.[0]).toMatchObject({ id: 'father', name: '小独角兽' });

    const unnamed = recordBirthFromHomeEgg(stateOf(), input);
    expect(unnamed.birthLog?.[0].parents.mother?.name).toBe('');
    expect(unnamed.birthLog?.[0].parents.fathers?.[0]?.name).toBe('');

    // 物种 id 缺失（旧数据/未解析）时名称为空，不抛错
    const noSpecies = recordBirthFromHomeEgg(stateOf(), {
      ...input, egg: patrolEgg({ mother: parent('mother', { speciesGameId: null }) }),
    }, nameIndex);
    expect(noSpecies.birthLog?.[0].parents.mother?.name).toBe('');
  });

  test('2026-12-19 普通蛋新记录 greenNest 显式 false；学院小窝/绿窝亲本显式 true', () => {
    const input = {
      accountId: 'a', gameAccountKey: 'uid:293143', eggGameId: 3062, egg: patrolEgg(), now: 1000,
    };
    const normal = recordBirthFromHomeEgg(stateOf(), input);
    expect(normal.birthLog?.[0].greenNest).toBe(false);

    const academyEgg = recordBirthFromHomeEgg(stateOf(), { ...input, egg: patrolEgg({ nestConfigId: 1001072 }) });
    expect(academyEgg.birthLog?.[0].greenNest).toBe(true);

    const academyParent = recordBirthFromHomeEgg(stateOf(), {
      ...input, egg: patrolEgg({ mother: parent('mother', { nestConfigId: 1001072 }) }),
    });
    expect(academyParent.birthLog?.[0].greenNest).toBe(true);
  });

  test('2026-12-19 旧记录缺 greenNest 刷新补 false/true；已有 false 不被后续 true 覆盖', () => {
    const input = {
      accountId: 'a', gameAccountKey: 'uid:293143', eggGameId: 3062, egg: patrolEgg(), now: 1000,
    };
    const base = recordBirthFromHomeEgg(stateOf(), input);
    const withoutFlag = {
      ...base,
      birthLog: base.birthLog!.map(({ greenNest, ...rest }) => rest),
    };

    const filledFalse = recordBirthFromHomeEgg(withoutFlag, { ...input, now: 2000 });
    expect(filledFalse.birthLog?.[0]).toMatchObject({ greenNest: false, lastConfirmedAt: 2000 });

    const filledTrue = recordBirthFromHomeEgg(withoutFlag, {
      ...input, egg: patrolEgg({ nestConfigId: 1001072 }), now: 2000,
    });
    expect(filledTrue.birthLog?.[0].greenNest).toBe(true);

    const optedOut = {
      ...base,
      birthLog: base.birthLog!.map(record => ({ ...record, greenNest: false })),
    };
    const kept = recordBirthFromHomeEgg(optedOut, {
      ...input, egg: patrolEgg({ nestConfigId: 1001072 }), now: 3000,
    });
    expect(kept.birthLog?.[0].greenNest).toBe(false);
  });

  test('2026-12-19 recordBirthFromPatrol 复用同一 helper：名称与显式布尔同时生效', () => {
    const nameIndex: EggLabelIndex = {
      bodySizeByGameId: new Map([[3062, { small: 50, big: 60 }]]),
      natureNameById: new Map([[12, '固执']]),
      speciesNameByGameId: new Map([[3062, '小独角兽']]),
    };
    const state = recordBirthFromPatrol(stateOf(), task, produced('egg-1'), patrolEgg(), 1000, nameIndex);
    expect(state.birthLog?.[0].greenNest).toBe(false);
    expect(state.birthLog?.[0].parents.mother?.name).toBe('小独角兽');
    expect(state.birthLog?.[0].parents.fathers?.[0]?.name).toBe('小独角兽');
  });
});

describe('B. 取蛋时间两段回填', () => {
  test('AC-B5 采集到同物种新蛋 → 用获取时间覆盖，来源变「采集」', () => {
    const state = stateOf({ birthLog: [recordOf('r1', { takenAt: 15 * 3600_000 })] });
    const result = backfillBirthTakenAt(state, 'a', 'uid:1', [
      { id: 'bag-1', eggGameId: 3062, obtainedAt: '2026-12-06T14:40:00+08:00' },
    ]);
    expect(result.filled).toBe(1);
    expect(result.state.birthLog?.[0]).toMatchObject({
      takenAt: Date.parse('2026-12-06T14:40:00+08:00'), takenAtSource: 'capture', takenAtApprox: false,
    });
  });

  test('AC-B6 顺序回填：旧记录配旧时间、新记录配新时间', () => {
    const state = stateOf({
      birthLog: [
        recordOf('r2', { takenAt: Date.parse('2026-12-06T16:30:00+08:00') }),
        recordOf('r1', { takenAt: Date.parse('2026-12-06T15:00:00+08:00') }),
      ],
    });
    const result = backfillBirthTakenAt(state, 'a', 'uid:1', [
      { id: 'bag-1', eggGameId: 3062, obtainedAt: '2026-12-06T14:40:00+08:00' },
      { id: 'bag-2', eggGameId: 3062, obtainedAt: '2026-12-06T16:19:00+08:00' },
    ]);
    const byId = new Map(result.state.birthLog?.map(record => [record.id, record]));
    expect(byId.get('r1')).toMatchObject({
      takenAt: Date.parse('2026-12-06T14:40:00+08:00'), takenAtSource: 'capture',
    });
    expect(byId.get('r2')).toMatchObject({
      takenAt: Date.parse('2026-12-06T16:19:00+08:00'), takenAtSource: 'capture',
    });
  });

  test('AC-B7 数量不足：只回填能对上的，其余保留「巡查发现」并标「约」', () => {
    const state = stateOf({
      birthLog: [
        recordOf('r1', { takenAt: 15 * 3600_000 }),
        recordOf('r2', { takenAt: 16 * 3600_000 }),
      ],
    });
    const result = backfillBirthTakenAt(state, 'a', 'uid:1', [
      { id: 'bag-1', eggGameId: 3062, obtainedAt: '2026-12-06T14:40:00+08:00' },
    ]);
    expect(result.filled).toBe(1);
    const byId = new Map(result.state.birthLog?.map(record => [record.id, record]));
    expect(byId.get('r1')).toMatchObject({ takenAtSource: 'capture', takenAtApprox: false });
    expect(byId.get('r2')).toMatchObject({ takenAt: 16 * 3600_000, takenAtSource: 'patrol', takenAtApprox: true });
  });

  test('还在家园的记录不回填；不同物种的时间不会串用', () => {
    const state = stateOf({
      birthLog: [
        recordOf('at-home', { takenAt: undefined, takenAtSource: undefined, takenAtApprox: undefined }),
        recordOf('other-species', { eggGameId: 3436, takenAt: 15 * 3600_000 }),
      ],
    });
    const result = backfillBirthTakenAt(state, 'a', 'uid:1', [
      { id: 'bag-1', eggGameId: 3062, obtainedAt: '2026-12-06T14:40:00+08:00' },
    ]);
    expect(result.filled).toBe(0);
    const byId = new Map(result.state.birthLog?.map(record => [record.id, record]));
    expect(byId.get('at-home')?.takenAt).toBeUndefined();
    expect(byId.get('other-species')).toMatchObject({ takenAt: 15 * 3600_000, takenAtSource: 'patrol' });
  });
});
