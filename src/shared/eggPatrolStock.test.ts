import { describe, expect, test } from 'vitest';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from './eggWorkflow';
import {
  markDepartedHomeEggs, mutationKindOf, parentsInfo, recordIngestedHomeEggs, recordPatrolProducedEgg, type EggLabelIndex,
} from './eggPatrolStock';
import type { PatrolEgg, PatrolObservation, PatrolTask } from './eggPatrol';
import { markBirthDeparted, recordBirthFromHomeEgg } from './birthLog';
import { pendingLabelEggIds } from './eggLabeling';

const task: PatrolTask = {
  groupId: 'g',
  tradeId: 't',
  side: 'give',
  uid: '293143',
  producerAccountId: 'b',
  recipientAccountId: 'a',
  motherId: 'mother',
  fatherId: 'father',
  eggGameId: 3062,
  nature: '固执',
  body: '',
  voice: '',
};

const egg: PatrolEgg = {
  actorId: 'egg-1',
  nestId: 'nest-1',
  mother: {
    petId: 'mother',
    nestId: 'nest-1',
    speciesGameId: 3062,
    natureId: 2,
    voiceDb: 100,
    weightKg: 55,
    heightCm: 120,
  },
  fathers: [{
    petId: 'father',
    nestId: 'nest-2',
    speciesGameId: 3744,
    natureId: 2,
    voiceDb: 100,
    weightKg: 30,
    heightCm: 85,
  }],
  biologicalParentageConfirmed: true,
};

const produced: PatrolObservation = { task, actorId: egg.actorId, status: 'produced' };

describe('recordPatrolProducedEgg', () => {
  test('a produced patrol egg is added once as home stock', () => {
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, 1000);
    expect(first.eggs).toHaveLength(1);
    expect(first.eggs[0]).toMatchObject({
      id: JSON.stringify(['uid:293143', 'home', 'egg-1']),
      accountId: 'b',
      gameAccountKey: 'uid:293143',
      eggGameId: 3062,
      location: 'home',
      status: 'available',
      listed: false,
      provenance: 'self-bred',
      lastConfirmedAt: 1000,
    });
    expect(first.eggs[0].parents).toMatchObject({
      mother: { id: 'mother', gameId: 3062 },
      fathers: [{ id: 'father', gameId: 3744 }],
      confirmed: true,
    });

    const again = recordPatrolProducedEgg(first, task, produced, egg, 2000);
    expect(again.eggs).toHaveLength(1);
    expect(again.eggs[0].lastConfirmedAt).toBe(2000);
  });

  /**
   * 2026-11-25 核心回归：用户那颗就是「rc 生蛋了吗」入库的——母本学院小窝 + 父本普通小窝。
   * 机器人两条入库函数以前完全不碰 greenNest，所以自动采进来的蛋永远没有绿窝标记。
   */
  test('green nest flag follows any academy parent, not exactly one and not the nature', () => {
    const greenOf = (patrolEgg: PatrolEgg) =>
      recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, patrolEgg, 1000).eggs[0].greenNest;
    const motherAcademy: PatrolEgg = { ...egg, mother: { ...egg.mother!, nestConfigId: 1001072 } };
    // 母本学院 + 父本普通（用户截图那颗脆筒甜甜的组合）
    expect(greenOf(motherAcademy)).toBe(true);
    // 父本学院 + 母本普通：用户口径「亲本有一方」就算绿窝。
    // 学院小窝一个家园只有一个，所以「双亲都在学院」不是有效状态，不要为它写分支。
    expect(greenOf({ ...egg, mother: { ...egg.mother!, nestConfigId: 1001071 },
      fathers: [{ ...egg.fathers[0], nestConfigId: 1001072 }] })).toBe(true);
    // 双亲都普通小窝 → 不许误标
    expect(greenOf({
      ...egg,
      mother: { ...egg.mother!, nestConfigId: 1001071 },
      fathers: [{ ...egg.fathers[0], nestConfigId: 1001071 }],
    })).toBe(false);
  });

  test('repeat patrol backfills a missing green flag but never flips an existing one', () => {
    const academyEgg: PatrolEgg = { ...egg, mother: { ...egg.mother!, nestConfigId: 1001072 } };
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, academyEgg, 1000);
    expect(first.eggs[0].greenNest).toBe(true);
    // 历史行（缺字段）→ 下一次巡查回填
    const legacy = { ...first, eggs: first.eggs.map(({ greenNest, ...rest }) => rest) };
    const backfilled = recordPatrolProducedEgg(legacy, task, produced, academyEgg, 2000);
    expect(backfilled.eggs[0].greenNest).toBe(true);
    // 用户手动取消（false）→ 不回填
    const optedOut = { ...first, eggs: [{ ...first.eggs[0], greenNest: false }] };
    expect(recordPatrolProducedEgg(optedOut, task, produced, academyEgg, 3000).eggs[0].greenNest).toBe(false);
  });

  test('ambiguous observations never create stock', () => {
    const next = recordPatrolProducedEgg(
      emptyEggWorkflow(),
      task,
      { ...produced, status: 'ambiguous' },
      egg,
      1000,
    );
    expect(next.eggs).toEqual([]);
  });

  test('repeat patrol preserves manual labels and occupied state', () => {
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, 1000);
    first.eggs[0] = {
      ...first.eggs[0],
      nature: '固执',
      body: '大块头',
      voice: '婉转声',
      labelSource: 'manual',
      confidence: 'manual',
      status: 'reserved',
      listed: true,
    };

    const next = recordPatrolProducedEgg(first, task, produced, egg, 2000);
    expect(next.eggs[0]).toMatchObject({
      nature: '固执',
      body: '大块头',
      voice: '婉转声',
      labelSource: 'manual',
      confidence: 'manual',
      status: 'reserved',
      listed: true,
      lastConfirmedAt: 2000,
    });
  });
});

describe('recordIngestedHomeEggs', () => {
  const ingested = [{ egg, eggGameId: 3062 }];
  const index: EggLabelIndex = {
    bodySizeByGameId: new Map([[3062, { small: 50, big: 60 }], [3744, { small: 25, big: 35 }]]),
    natureNameById: new Map([[2, '固执'], [3, '胆小']]),
  };
  const labeledEgg: PatrolEgg = {
    ...egg,
    mother: { ...egg.mother!, weightKg: 60, natureId: 2, voiceDb: 100 },
    fathers: [{ ...egg.fathers[0], weightKg: 35, natureId: 2, voiceDb: 100 }],
  };

  test('a reported home egg becomes home stock with the shared id', () => {
    const { state } = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', ingested, 1000);
    expect(state.eggs).toHaveLength(1);
    expect(state.eggs[0]).toMatchObject({
      id: JSON.stringify(['uid:293143', 'home', 'egg-1']),
      accountId: 'b',
      gameAccountKey: 'uid:293143',
      eggGameId: 3062,
      location: 'home',
      status: 'available',
      listed: false,
      provenance: 'self-bred',
      firstSeenAt: 1000,
      lastConfirmedAt: 1000,
    });
    expect(state.eggs[0].parents).toMatchObject({
      mother: { id: 'mother', gameId: 3062 },
      fathers: [{ id: 'father', gameId: 3744 }],
      confirmed: true,
    });
  });

  test('labels are inferred from parents (nature, body medal, voice)', () => {
    const { state, written } = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000, index,
    );
    expect(written).toBe(1);
    expect(state.eggs[0]).toMatchObject({
      nature: '固执',
      body: '大块头',
      voice: '+100',
      confidence: 'system',
      labelSource: 'system',
    });
    expect(state.eggs[0].parents).toMatchObject({
      mother: { nature: '固执', body: '大块头', voice: '+100' },
      fathers: [{ nature: '固执', body: '大块头', voice: '+100' }],
    });
  });

  test('an existing unlabeled egg gets labels filled without a new record', () => {
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000);
    expect(first.state.eggs[0].body).toBe('unknown');
    const later = recordIngestedHomeEggs(
      first.state, 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000 + 60_000, index,
    );
    expect(later.written).toBe(0);
    expect(later.labeled).toBe(1);
    expect(later.state.eggs[0]).toMatchObject({ nature: '固执', body: '大块头', voice: '+100' });
  });

  test('academy nest parent gives its nature 100% even when the other parent differs', () => {
    const academyEgg: PatrolEgg = {
      ...labeledEgg,
      mother: { ...labeledEgg.mother!, natureId: 2, nestConfigId: 1001072 },
      fathers: [{ ...labeledEgg.fathers[0], natureId: 3, nestConfigId: 1001071 }],
    };
    const { state } = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: academyEgg, eggGameId: 3062 }], 1000, index,
    );
    expect(state.eggs[0]).toMatchObject({ nature: '固执', body: '大块头', voice: '+100' });
    expect(state.eggs[0].parents).toMatchObject({
      mother: { nature: '固执', academy: true, nestName: '学院小窝' },
      fathers: [{ nature: '胆小', nestName: '普通小窝' }],
    });
  });

  test('ingested green nest flag follows any academy parent and backfills legacy rows', () => {
    const academyEgg: PatrolEgg = {
      ...labeledEgg,
      mother: { ...labeledEgg.mother!, nestConfigId: 1001072 },
      fathers: [{ ...labeledEgg.fathers[0], nestConfigId: 1001071 }],
    };
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', [{ egg: academyEgg, eggGameId: 3062 }], 1000, index);
    expect(first.state.eggs[0]).toMatchObject({ nature: '固执', greenNest: true });
    // 反向：父本在学院小窝、母本普通小窝 → 仍算绿窝（学院小窝一个家园只有一个，双亲同在一个不可能出现）
    const fatherAcademy = { ...academyEgg, mother: { ...academyEgg.mother!, nestConfigId: 1001071 }, fathers: [{ ...academyEgg.fathers[0], nestConfigId: 1001072 }] };
    expect(recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', [{ egg: fatherAcademy, eggGameId: 3062 }], 1000, index)
      .state.eggs[0].greenNest).toBe(true);
    // 双亲都普通小窝 → 不许误标
    const ordinary = { ...academyEgg, mother: { ...academyEgg.mother!, nestConfigId: 1001071 } };
    expect(recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', [{ egg: ordinary, eggGameId: 3062 }], 1000, index)
      .state.eggs[0].greenNest).toBe(false);
    // 历史行（rc 入库早期没有 greenNest）→ 下一次上报回填
    const legacy = { ...first.state, eggs: first.state.eggs.map(({ greenNest, ...rest }) => rest) };
    const backfilled = recordIngestedHomeEggs(legacy, 'b', '293143', [{ egg: academyEgg, eggGameId: 3062 }], 1000 + 60 * 60_000, index);
    expect(backfilled.state.eggs[0].greenNest).toBe(true);
    // 用户手动取消过（false）→ 不回填
    const optedOut = { ...first.state, eggs: [{ ...first.state.eggs[0], greenNest: false }] };
    expect(recordIngestedHomeEggs(optedOut, 'b', '293143', [{ egg: academyEgg, eggGameId: 3062 }], 1000 + 60 * 60_000, index)
      .state.eggs[0].greenNest).toBe(false);
  });

  test('re-reporting the same egg within 30 minutes does not write', () => {
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', ingested, 1000, index);
    const again = recordIngestedHomeEggs(first.state, 'b', '293143', ingested, 1000 + 60_000, index);
    expect(again.state).toBe(first.state);
    expect(again.written).toBe(0);
    expect(again.labeled).toBe(0);
  });

  test('re-reporting after 30 minutes only refreshes the confirm time', () => {
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', ingested, 1000, index);
    const later = recordIngestedHomeEggs(first.state, 'b', '293143', ingested, 1000 + 31 * 60_000, index);
    expect(later.state.eggs).toHaveLength(1);
    expect(later.state.eggs[0].lastConfirmedAt).toBe(1000 + 31 * 60_000);
  });

  test('ingest never overrides manual labels or occupied state', () => {
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', ingested, 1000, index);
    const manual: WorkflowEgg = {
      ...first.state.eggs[0],
      nature: '胆小',
      body: '小不点',
      voice: '+100',
      labelSource: 'manual',
      confidence: 'manual',
      status: 'reserved',
      listed: true,
    };
    const state = { ...first.state, eggs: [manual] };
    const later = recordIngestedHomeEggs(state, 'b', '293143', ingested, 1000 + 60 * 60_000, index);
    expect(later.state.eggs[0]).toMatchObject({
      nature: '胆小',
      body: '小不点',
      labelSource: 'manual',
      status: 'reserved',
      listed: true,
    });
    expect(later.labeled).toBe(0);
  });

  test('eggs without a known egg game id are skipped', () => {
    const { state } = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg, eggGameId: 0 }], 1000,
    );
    expect(state.eggs).toHaveLength(0);
  });

  test('several eggs in one report are all added', () => {
    const another: PatrolEgg = { ...egg, actorId: 'egg-2' };
    const { state } = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143',
      [{ egg, eggGameId: 3062 }, { egg: another, eggGameId: 3062 }], 1000,
    );
    expect(state.eggs).toHaveLength(2);
    expect(new Set(state.eggs.map(value => value.id)).size).toBe(2);
  });

  test('a home egg is never auto-listed even with weight height voice and obtained time', () => {
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', ingested, 1000, index);
    const measured = { ...first.state.eggs[0], weightGrams: 2320, heightCm: 34, voice: '婉转声' as const,
      obtainedAt: '2026-11-17T22:31:00' };
    const later = recordIngestedHomeEggs({ ...first.state, eggs: [measured] }, 'b', '293143', ingested, 1000 + 60 * 60_000, index);
    expect(later.state.eggs[0]).toMatchObject({
      location: 'home', listed: false, weightGrams: 2320, heightCm: 34, voice: '婉转声',
      obtainedAt: '2026-11-17T22:31:00',
    });
  });

  test('a merged home row that already sits in the bag is auto-listed on ingest', () => {
    const first = recordIngestedHomeEggs(emptyEggWorkflow(), 'b', '293143', ingested, 1000, index);
    const merged = { ...first.state.eggs[0], location: 'bag' as const, weightGrams: 2320, heightCm: 34,
      voice: '婉转声' as const, obtainedAt: '2026-11-17T22:31:00' };
    const later = recordIngestedHomeEggs({ ...first.state, eggs: [merged] }, 'b', '293143', ingested, 1000 + 60 * 60_000, index);
    expect(later.state.eggs[0]).toMatchObject({ location: 'bag', listed: true });
  });

  test('mutation name maps 异色 to shiny and 炫彩 to special', () => {
    expect(mutationKindOf('普通')).toEqual({ kind: 'ordinary' });
    expect(mutationKindOf('')).toEqual({ kind: 'ordinary' });
    expect(mutationKindOf('异色')).toEqual({ kind: 'shiny', specialCategory: 'shiny' });
    expect(mutationKindOf('炫彩')).toEqual({ kind: 'special', specialCategory: 'special' });
  });
  test('ingest stores the mutation kind and upgrades an ordinary row', () => {
    const shiny: PatrolEgg = { ...egg, mutationName: '异色' };
    const first = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: shiny, eggGameId: 3062 }], 1000,
    );
    expect(first.state.eggs[0]).toMatchObject({ kind: 'shiny', specialCategory: 'shiny' });

    const plain = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg, eggGameId: 3062 }], 1000,
    );
    const colorful = recordIngestedHomeEggs(
      plain.state, 'b', '293143', [{ egg: { ...egg, mutationName: '炫彩' }, eggGameId: 3062 }], 1000 + 60_000,
    );
    expect(colorful.state.eggs[0]).toMatchObject({ kind: 'special', specialCategory: 'special' });
  });
});

/**
 * 2026-12-06 口径（`docs/方案/家园蛋时间与新旧判定-2026-12-06.md`）：
 * 「首次巡查到」写一次不再改，「最近确认」每轮刷新；巡查发现位子空了写 `leftHomeAt`；
 * 空了之后同一只宠又生 → 另起一行（新蛋），旧行留作「已收走」的历史。
 */
describe('家园蛋的首次巡查到 / 离开家园 / 收了又生', () => {
  const T0 = 1_700_000_000_000;
  const after = (minutes: number) => T0 + minutes * 60_000;
  const baseId = JSON.stringify(['uid:293143', 'home', 'egg-1']);

  test('第一次巡查到就写 firstSeenAt，与 lastConfirmedAt 同一个时间', () => {
    const state = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, after(0));
    expect(state.eggs).toHaveLength(1);
    expect(state.eggs[0]).toMatchObject({
      id: baseId,
      location: 'home',
      firstSeenAt: after(0),
      lastConfirmedAt: after(0),
    });
  });

  test('30 分钟后再巡查：firstSeenAt 不动，只刷新 lastConfirmedAt', () => {
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, after(0));
    const later = recordPatrolProducedEgg(first, task, produced, egg, after(30));
    expect(later.eggs).toHaveLength(1);
    expect(later.eggs[0].firstSeenAt).toBe(after(0));
    expect(later.eggs[0].lastConfirmedAt).toBe(after(30));
  });

  test('升级前的旧行没有 firstSeenAt：首次确认时用旧 lastConfirmedAt 补一次，之后不再改', () => {
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, after(0));
    const legacy = { ...first, eggs: first.eggs.map(({ firstSeenAt, ...rest }) => rest) };
    const backfilled = recordPatrolProducedEgg(legacy, task, produced, egg, after(30));
    expect(backfilled.eggs[0].firstSeenAt).toBe(after(0));
    expect(backfilled.eggs[0].lastConfirmedAt).toBe(after(30));
    const later = recordPatrolProducedEgg(backfilled, task, produced, egg, after(60));
    expect(later.eggs[0].firstSeenAt).toBe(after(0));
  });

  test('一次完整巡查里该位空了 → 写 leftHomeAt；还在的蛋不误标', () => {
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, after(0));
    // 同一账号、同一个 uid：这一轮 scene 里没有 egg-1
    const gone = markDepartedHomeEggs(first, 'b', '293143', [], after(10));
    expect(gone.eggs[0].leftHomeAt).toBe(after(10));
    expect(gone.eggs[0].firstSeenAt).toBe(after(0));
    // 还在家园 → 不标；已标过的行不被刷新
    expect(markDepartedHomeEggs(gone, 'b', '293143', ['egg-1'], after(20))).toBe(gone);
    // 别的账号 / 别的游戏角色的蛋不参与这一轮判定
    const otherAccount = markDepartedHomeEggs(first, 'someone-else', '293143', [], after(10));
    expect(otherAccount).toBe(first);
  });

  test('空了之后再出现 → 新建一行，firstSeenAt 是新的，旧行保留 leftHomeAt', () => {
    let state = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, after(0));
    state = markDepartedHomeEggs(state, 'b', '293143', [], after(10));
    const reborn = recordPatrolProducedEgg(state, task, produced, egg, after(40));
    expect(reborn.eggs).toHaveLength(2);
    const oldRow = reborn.eggs.find(value => value.id === baseId)!;
    const newRow = reborn.eggs.find(value => value.id !== baseId)!;
    expect(oldRow).toMatchObject({ firstSeenAt: after(0), lastConfirmedAt: after(0), leftHomeAt: after(10) });
    expect(newRow).toMatchObject({
      id: JSON.stringify(['uid:293143', 'home', 'egg-1', after(40)]),
      accountId: 'b',
      location: 'home',
      status: 'available',
      firstSeenAt: after(40),
      lastConfirmedAt: after(40),
    });
    // 下一轮同一位还在：只刷新新行，不再多建
    const again = recordPatrolProducedEgg(reborn, task, produced, egg, after(70));
    expect(again.eggs).toHaveLength(2);
    expect(again.eggs.find(value => value.id === newRow.id)?.lastConfirmedAt).toBe(after(70));
    expect(again.eggs.find(value => value.id === baseId)?.leftHomeAt).toBe(after(10));
  });

  test('已标「待认领」的家园行不算当前这颗：再出现时另起一行', () => {
    const first = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, after(0));
    const pending = { ...first, eggs: first.eggs.map(value => ({ ...value, claimPending: true })) };
    const reborn = recordPatrolProducedEgg(pending, task, produced, egg, after(40));
    expect(reborn.eggs).toHaveLength(2);
    expect(reborn.eggs[0]).toMatchObject({ id: baseId, claimPending: true, firstSeenAt: after(0) });
    expect(reborn.eggs[1]).toMatchObject({ firstSeenAt: after(40), lastConfirmedAt: after(40) });
  });
});

/* ---------------- 2026-12-18 生蛋记录 + 自动标注（机器人 ingest 链路） ---------------- */

describe('recordIngestedHomeEggs 写生蛋记录并触发自动标注', () => {
  const labelIndex: EggLabelIndex = {
    bodySizeByGameId: new Map([[3062, { small: 50, big: 60 }], [3744, { small: 25, big: 35 }]]),
    natureNameById: new Map([[2, '固执'], [3, '胆小']]),
  };
  const labeledEgg: PatrolEgg = {
    ...egg,
    mother: { ...egg.mother!, weightKg: 60, natureId: 2, voiceDb: 100 },
    fathers: [{ ...egg.fathers[0], weightKg: 35, natureId: 2, voiceDb: 100 }],
  };
  const bagEgg = (id = 'bag-1', overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
    id,
    accountId: 'b',
    gameAccountKey: 'uid:293143',
    eggGameId: 3062,
    nature: '',
    body: 'unknown',
    voice: 'unknown',
    provenance: 'self-bred',
    confidence: 'unknown',
    status: 'available',
    listed: false,
    location: 'bag',
    labelSource: 'unknown',
    ...overrides,
  });

  test('新建 birthLog → 30 分钟节流 → 31 分钟刷新 lastConfirmedAt → 完整空场景标 takenAt 并自动标注唯一候选', () => {
    const first = recordIngestedHomeEggs(
      { ...emptyEggWorkflow(), eggs: [bagEgg()] }, 'b', '293143',
      [{ egg: labeledEgg, eggGameId: 3062 }], 1000, labelIndex, ['nest-1'],
    );
    expect(first.written).toBe(1);
    expect(first.labeled).toBe(0);
    expect(first.state.birthLog).toHaveLength(1);
    expect(first.state.birthLog?.[0]).toMatchObject({
      id: `birth:${JSON.stringify(['uid:293143', 'egg-1', 1000])}`,
      accountId: 'b',
      gameAccountKey: 'uid:293143',
      eggGameId: 3062,
      actorId: 'egg-1',
      nestKey: 'nest-1',
      firstSeenAt: 1000,
      lastConfirmedAt: 1000,
    });
    expect(first.state.birthLog?.[0].parents.mother?.id).toBe('mother');
    expect(first.state.birthLog?.[0].takenAt).toBeUndefined();
    expect(first.state.eggs.find(value => value.id === 'bag-1')).toMatchObject({ labelSource: 'unknown' });

    // 30 分钟内重复上报同一场景：节流，不重复新增也不写
    const same = recordIngestedHomeEggs(
      first.state, 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000 + 60_000, labelIndex, ['nest-1'],
    );
    expect(same.state).toBe(first.state);
    expect(same.written).toBe(0);
    expect(same.state.birthLog).toHaveLength(1);

    // 31 分钟后：同一条记录刷新 lastConfirmedAt，不新增
    const refreshed = recordIngestedHomeEggs(
      first.state, 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000 + 31 * 60_000, labelIndex, ['nest-1'],
    );
    expect(refreshed.state.birthLog).toHaveLength(1);
    expect(refreshed.state.birthLog?.[0]).toMatchObject({
      id: first.state.birthLog?.[0].id,
      firstSeenAt: 1000,
      lastConfirmedAt: 1000 + 31 * 60_000,
    });

    // 下一轮完整场景里蛋不在了（presentNestKeys=[]）→ 标已取走 + 自动标注背包里的未标注蛋
    const gone = recordIngestedHomeEggs(
      refreshed.state, 'b', '293143', [], 1000 + 32 * 60_000, labelIndex, [],
    );
    expect(gone.written).toBe(0);
    expect(gone.labeled).toBe(1);
    const record = gone.state.birthLog?.[0];
    expect(record).toMatchObject({
      takenAt: 1000 + 32 * 60_000, takenAtSource: 'patrol', takenAtApprox: true, matchedEggId: 'bag-1',
    });
    expect(gone.state.eggs.find(value => value.id === 'bag-1')).toMatchObject({
      labelSource: 'system', confidence: 'system', birthRecordId: record?.id, nature: '固执',
    });
    expect(gone.state.eggs.find(value => value.id === 'bag-1')?.parents?.mother?.id).toBe('mother');
    expect(pendingLabelEggIds(gone.state, 'b', 'uid:293143')).not.toContain('bag-1');
  });

  test('不传 presentNestKeys（场景不完整/未知）不误标已取走', () => {
    const first = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000, labelIndex, ['nest-1'],
    );
    const unknown = recordIngestedHomeEggs(first.state, 'b', '293143', [], 2000, labelIndex);
    expect(unknown.state).toBe(first.state);
    expect(unknown.state.birthLog?.[0].takenAt).toBeUndefined();
  });

  test('候选不唯一 → 仍待标注；手动标注的蛋不被自动覆盖', () => {
    let state: EggWorkflowState = { ...emptyEggWorkflow(), eggs: [bagEgg('bag-pending')] };
    state = recordBirthFromHomeEgg(state, {
      accountId: 'b', gameAccountKey: 'uid:293143', eggGameId: 3062, egg: labeledEgg, now: 1000,
    }, labelIndex);
    state = markBirthDeparted(state, 'b', '293143', [], 2000);
    const other: PatrolEgg = {
      ...labeledEgg, actorId: 'egg-2', mother: { ...labeledEgg.mother!, petId: 'mother-2', natureId: 3 },
    };
    state = recordBirthFromHomeEgg(state, {
      accountId: 'b', gameAccountKey: 'uid:293143', eggGameId: 3062, egg: other, now: 3000,
    }, labelIndex);
    state = markBirthDeparted(state, 'b', '293143', [], 4000);
    expect(state.birthLog).toHaveLength(2);

    const pending = recordIngestedHomeEggs(state, 'b', '293143', [], 5000, labelIndex, []);
    expect(pending.labeled).toBe(0);
    expect(pending.state.eggs.find(value => value.id === 'bag-pending')).toMatchObject({ labelSource: 'unknown' });
    expect(pending.state.birthLog?.every(record => record.matchedEggId === undefined)).toBe(true);
    expect(pendingLabelEggIds(pending.state, 'b', 'uid:293143')).toContain('bag-pending');

    const manual = bagEgg('bag-manual', {
      labelSource: 'manual', confidence: 'manual', nature: '开朗', body: '大块头', voice: '婉转声',
    });
    const manualResult = recordIngestedHomeEggs(
      { ...state, eggs: [manual] }, 'b', '293143', [], 5000, labelIndex, [],
    );
    expect(manualResult.labeled).toBe(0);
    expect(manualResult.state.eggs.find(value => value.id === 'bag-manual')).toMatchObject({
      labelSource: 'manual', confidence: 'manual', nature: '开朗', body: '大块头', voice: '婉转声',
    });
    expect(manualResult.state.birthLog?.some(record => record.matchedEggId === 'bag-manual')).toBe(false);
  });

  test('2026-12-19 ingest 生蛋记录与家园蛋行都带父母名称；普通蛋 greenNest=false、绿窝 true', () => {
    const namedIndex: EggLabelIndex = {
      ...labelIndex,
      speciesNameByGameId: new Map([[3062, '小独角兽'], [3744, '火红尾']]),
    };
    const normal = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: labeledEgg, eggGameId: 3062 }], 1000, namedIndex,
    );
    expect(normal.state.eggs[0]).toMatchObject({
      greenNest: false,
      parents: {
        mother: { name: '小独角兽' },
        fathers: [{ name: '火红尾' }],
      },
    });
    expect(normal.state.birthLog?.[0]).toMatchObject({
      greenNest: false,
      parents: {
        mother: { name: '小独角兽' },
        fathers: [{ name: '火红尾' }],
      },
    });

    const academy: PatrolEgg = {
      ...labeledEgg,
      mother: { ...labeledEgg.mother!, nestConfigId: 1001072 },
      fathers: [{ ...labeledEgg.fathers[0], nestConfigId: 1001071 }],
    };
    const green = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: academy, eggGameId: 3062 }], 1000, namedIndex,
    );
    expect(green.state.eggs[0]).toMatchObject({
      greenNest: true,
      parents: { mother: { name: '小独角兽' }, fathers: [{ name: '火红尾' }] },
    });
    expect(green.state.birthLog?.[0]).toMatchObject({
      greenNest: true,
      parents: { mother: { name: '小独角兽' }, fathers: [{ name: '火红尾' }] },
    });
  });

  test('2026-12-19 recordPatrolProducedEgg 的蛋行父母名称也由同一个 index 填入', () => {
    const namedIndex: EggLabelIndex = {
      ...labelIndex,
      speciesNameByGameId: new Map([[3062, '小独角兽'], [3744, '火红尾']]),
    };
    const state = recordPatrolProducedEgg(emptyEggWorkflow(), task, produced, egg, 1000, namedIndex);
    expect(state.eggs[0]).toMatchObject({
      greenNest: false,
      parents: { mother: { name: '小独角兽' }, fathers: [{ name: '火红尾' }] },
    });
  });

  test('2026-12-19 parentsInfo 按 heightSize/bodySize 输出父母高重百分位；缺数据不写', () => {
    const fullIndex: EggLabelIndex = {
      bodySizeByGameId: new Map([
        [3062, { small: 41.782, big: 55.318 }],
        [3744, { small: 17.76, big: 30.24 }],
      ]),
      natureNameById: new Map([[2, '固执']]),
      speciesNameByGameId: new Map([[3062, '小独角兽'], [3744, '火红尾']]),
      heightSizeByGameId: new Map([
        [3062, { min: 0.98, max: 1.41 }],
        [3744, { min: 0.72, max: 0.98 }],
      ]),
    };
    const measured: PatrolEgg = {
      ...egg,
      mother: { ...egg.mother!, weightKg: 55.348, heightCm: 120 },
      fathers: [{ ...egg.fathers[0], weightKg: 30.257, heightCm: 85 }],
    };
    const parents = parentsInfo(measured, fullIndex);
    expect(parents?.mother).toMatchObject({
      name: '小独角兽', heightPercent: 51.16, weightPercent: 98.21,
    });
    expect(parents?.fathers?.[0]).toMatchObject({
      name: '火红尾', heightPercent: 50, weightPercent: 98.13,
    });

    const noIndex = parentsInfo(measured);
    expect(noIndex?.mother?.heightPercent).toBeUndefined();
    expect(noIndex?.mother?.weightPercent).toBeUndefined();

    const noSize = parentsInfo(measured, {
      ...fullIndex, heightSizeByGameId: new Map(), bodySizeByGameId: new Map(),
    });
    expect(noSize?.mother?.heightPercent).toBeUndefined();
    expect(noSize?.mother?.weightPercent).toBeUndefined();

    const noMeasure = parentsInfo({
      ...egg,
      mother: { ...egg.mother!, weightKg: null, heightCm: null },
      fathers: [{ ...egg.fathers[0], weightKg: null, heightCm: null }],
    }, fullIndex);
    expect(noMeasure?.mother?.heightPercent).toBeUndefined();
    expect(noMeasure?.mother?.weightPercent).toBeUndefined();
    expect(noMeasure?.fathers?.[0]?.heightPercent).toBeUndefined();
    expect(noMeasure?.fathers?.[0]?.weightPercent).toBeUndefined();
  });

  test('2026-12-19 ingest 生蛋记录与家园蛋行都带父母高重百分位', () => {
    const fullIndex: EggLabelIndex = {
      bodySizeByGameId: new Map([
        [3062, { small: 41.782, big: 55.318 }],
        [3744, { small: 17.76, big: 30.24 }],
      ]),
      natureNameById: new Map([[2, '固执']]),
      speciesNameByGameId: new Map([[3062, '小独角兽'], [3744, '火红尾']]),
      heightSizeByGameId: new Map([
        [3062, { min: 0.98, max: 1.41 }],
        [3744, { min: 0.72, max: 0.98 }],
      ]),
    };
    const measured: PatrolEgg = {
      ...egg,
      mother: { ...egg.mother!, weightKg: 55.348, heightCm: 120 },
      fathers: [{ ...egg.fathers[0], weightKg: 30.257, heightCm: 85 }],
    };
    const result = recordIngestedHomeEggs(
      emptyEggWorkflow(), 'b', '293143', [{ egg: measured, eggGameId: 3062 }], 1000, fullIndex,
    );
    expect(result.state.eggs[0].parents).toMatchObject({
      mother: { name: '小独角兽', heightPercent: 51.16, weightPercent: 98.21 },
      fathers: [{ name: '火红尾', heightPercent: 50, weightPercent: 98.13 }],
    });
    expect(result.state.birthLog?.[0].parents).toMatchObject({
      mother: { name: '小独角兽', heightPercent: 51.16, weightPercent: 98.21 },
      fathers: [{ name: '火红尾', heightPercent: 50, weightPercent: 98.13 }],
    });
  });
});
