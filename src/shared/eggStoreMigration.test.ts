import { describe, expect, test } from 'vitest';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from './eggWorkflow';
import { migrateEggStore } from './eggStoreMigration';

const eggOf = (id: string, over: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id, accountId: 'a', gameAccountKey: 'uid:1', eggGameId: 3062, nature: '', body: 'unknown',
  voice: 'unknown', provenance: 'unknown', confidence: 'unknown', status: 'available', listed: false,
  location: 'bag', labelSource: 'unknown', ...over,
});

const stateOf = (eggs: WorkflowEgg[], over: Partial<EggWorkflowState> = {}): EggWorkflowState => ({
  ...emptyEggWorkflow(), eggs, ...over,
});

const homeEgg = (id: string, over: Partial<WorkflowEgg> = {}): WorkflowEgg => eggOf(id, {
  location: 'home',
  gameAccountKey: 'uid:1',
  provenance: 'self-bred',
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  labelSource: 'system',
  confidence: 'system',
  firstSeenAt: 100,
  lastConfirmedAt: 200,
  leftHomeAt: 300,
  parents: {
    mother: { id: 'm', gameId: 3062, name: '', nature: '平和', body: '大块头', voice: '婉转声' },
    fathers: [{ id: 'f', gameId: 3062, name: '', nature: '平和', body: '大块头', voice: '婉转声' }],
  },
  greenNest: true,
  ...over,
});

describe('G. 数据迁移', () => {
  test('AC-G1/G2/G3 家园蛋转生蛋记录、待认领清掉、背包蛋留下、上架全部清空', () => {
    const state = stateOf([
      eggOf('bag-1', { obtainedAt: '2026-12-06T10:00:00Z', firstSeenAt: 50, lastConfirmedAt: 60 }),
      homeEgg(JSON.stringify(['uid:1', 'home', 'actor-1'])),
      eggOf('claim-1', { location: 'home', claimPending: true, gameAccountKey: 'uid:1' }),
      eggOf('listed-bag', { listed: true }),
    ]);
    const report = migrateEggStore(state);

    expect(report.kept).toBe(2);
    expect(report.movedToLog).toBe(1);
    expect(report.dropped).toBe(1);
    expect(report.listedCleared).toBe(1);

    // 蛋仓里只剩背包蛋，家园蛋 / 待认领 / 已上架状态都不在了
    expect(report.state.eggs.map(egg => egg.id).sort()).toEqual(['bag-1', 'listed-bag']);
    expect(report.state.eggs.every(egg => egg.location === 'bag')).toBe(true);
    expect(report.state.eggs.every(egg => egg.claimPending !== true)).toBe(true);
    expect(report.state.eggs.every(egg => egg.listed === false)).toBe(true);
    // 背包蛋上的「家园时间」字段被清掉
    const keptBag = report.state.eggs.find(egg => egg.id === 'bag-1');
    expect(keptBag?.firstSeenAt).toBeUndefined();
    expect(keptBag?.lastConfirmedAt).toBeUndefined();

    // 家园蛋转成一条生蛋记录，保留物种/父母/窝型/首次发现与最近确认
    expect(report.state.birthLog).toHaveLength(1);
    expect(report.state.birthLog?.[0]).toMatchObject({
      accountId: 'a', gameAccountKey: 'uid:1', eggGameId: 3062, actorId: 'actor-1',
      greenNest: true, firstSeenAt: 100, lastConfirmedAt: 200,
      takenAt: 300, takenAtSource: 'patrol',
      parents: { mother: { id: 'm' }, fathers: [{ id: 'f' }] },
    });
  });

  test('迁移保留已有生蛋记录，重复执行不重复搬', () => {
    const existing = {
      id: 'r1', accountId: 'a', gameAccountKey: 'uid:1', eggGameId: 3436, actorId: 'actor-old',
      nestKey: 'actor-old',
      parents: { mother: { id: 'm2', gameId: 3436, name: '', nature: '', body: '', voice: '' } },
      firstSeenAt: 1, lastConfirmedAt: 1,
    };
    const state = stateOf([homeEgg('["uid:1","home","actor-1"]')], { birthLog: [existing] });
    const first = migrateEggStore(state);
    expect(first.state.birthLog?.map(record => record.id)).toContain('r1');
    expect(first.state.birthLog).toHaveLength(2);

    const second = migrateEggStore(first.state);
    expect(second.movedToLog).toBe(0);
    expect(second.state.birthLog).toHaveLength(2);
    expect(second.kept).toBe(0);
  });

  test('空状态迁移不抛错，对账数字全 0', () => {
    const report = migrateEggStore(emptyEggWorkflow());
    expect(report).toMatchObject({ kept: 0, movedToLog: 0, dropped: 0, listedCleared: 0 });
    expect(report.state.eggs).toEqual([]);
  });
});
