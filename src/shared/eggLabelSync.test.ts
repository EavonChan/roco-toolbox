import { expect, test } from 'vitest';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from './eggWorkflow';
import type { EggParentsInfo } from './eggMatching';
import { labelSyncActions } from './eggLabelSync';
import { healAutoLabeledActivityEggs } from './eggLabeling';

const eggOf = (id: string, over: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3062,
  nature: '', body: 'unknown', voice: 'unknown', provenance: 'unknown',
  confidence: 'unknown', kind: 'ordinary', status: 'available', listed: false,
  location: 'bag', labelSource: 'unknown', ...over,
});

const stateOf = (eggs: WorkflowEgg[]): EggWorkflowState => ({ ...emptyEggWorkflow(), eggs });

const fullParents: EggParentsInfo = {
  mother: {
    id: 'm1', gameId: 3062, name: '小独角兽', nature: '固执', body: '大块头', voice: '+100',
    voiceDb: 100, heightPercent: 51.16, weightPercent: 98.21,
    academy: true, nestName: '学院小窝', individualBonuses: [{ name: '生命', value: 9 }],
  },
  fathers: [{
    id: 'f1', gameId: 3744, name: '火红尾', nature: '固执', body: '大块头', voice: '+100',
    voiceDb: 98, heightPercent: 50, weightPercent: 98.13, nestName: '普通小窝',
  }],
  confirmed: true,
};

test('2026-12-19 单颗手动标注生成完整 label action：父母高重/分贝、绿窝、串窝', () => {
  const base = stateOf([eggOf('e1')]);
  const next = stateOf([{
    ...base.eggs[0],
    nature: '固执', body: '大块头', voice: '+100', greenNest: true,
    parents: fullParents, chuanwo: true, labelSource: 'manual', confidence: 'manual',
  }]);
  expect(labelSyncActions(base, next, 'A')).toEqual([{
    eggIds: ['e1'],
    action: {
      type: 'label', id: 'e1', nature: '固执', body: '大块头', voice: '+100',
      greenNest: true, parents: fullParents, chuanwo: true,
    },
  }]);
});

test('2026-12-19 批量同类标注生成一条带 ids 的 label-many，不误写父母/绿窝', () => {
  const base = stateOf([eggOf('e1'), eggOf('e2')]);
  const next = stateOf(base.eggs.map(egg => ({
    ...egg, nature: '冷静/平和', body: '大块头', voice: '婉转声',
    labelSource: 'manual' as const, confidence: 'manual' as const,
  })));
  expect(labelSyncActions(base, next, 'A')).toEqual([{
    eggIds: ['e1', 'e2'],
    action: {
      type: 'label-many', eggGameId: 3062, gameAccountKey: 'uid:1',
      nature: '冷静/平和', body: '大块头', voice: '婉转声', ids: ['e1', 'e2'],
    },
  }]);
});

test('2026-12-19 多颗带父母标注分别生成 label；仅改 listed / 生蛋记录不触发标注同步', () => {
  const base = stateOf([eggOf('e1'), eggOf('e2')]);
  const next = stateOf(base.eggs.map(egg => ({
    ...egg, nature: '固执', body: '大块头', voice: '+100', greenNest: true,
    parents: fullParents, chuanwo: true, labelSource: 'manual' as const, confidence: 'manual' as const,
  })));
  const actions = labelSyncActions(base, next, 'A');
  expect(actions).toHaveLength(2);
  expect(actions.map(item => item.action)).toEqual([
    expect.objectContaining({ type: 'label', id: 'e1', parents: fullParents }),
    expect.objectContaining({ type: 'label', id: 'e2', parents: fullParents }),
  ]);

  const listedOnly = stateOf(base.eggs.map((egg, index) => index === 0 ? { ...egg, listed: true } : egg));
  expect(labelSyncActions(base, listedOnly, 'A')).toEqual([]);
  const birthOnly = { ...base, birthLog: [{ id: 'b1' }] } as unknown as EggWorkflowState;
  expect(labelSyncActions(base, birthOnly, 'A')).toEqual([]);
});

test('RV-162 旧活动蛋的系统自愈差异不算用户改标，不生成 activity label action', () => {
  const legacyActivity = eggOf('activity-1', {
    kind: 'special', specialCategory: 'activity', provenance: 'unknown',
    nature: '平和', body: '大块头', voice: '+100', greenNest: true,
    parents: fullParents, labelSource: 'system', confidence: 'system', birthRecordId: 'r1',
  });
  const base = stateOf([legacyActivity, eggOf('ordinary-1')]);
  const healed = healAutoLabeledActivityEggs(base);
  expect(healed.eggs[0].labelSource).toBe('unknown');
  const next = stateOf(healed.eggs.map(egg => egg.id === 'ordinary-1' ? {
    ...egg, nature: '平和', body: '大块头', voice: '婉转声',
    labelSource: 'manual' as const, confidence: 'manual' as const,
  } : egg));
  const actions = labelSyncActions(base, next, 'A');
  expect(actions.map(item => item.eggIds)).toEqual([['ordinary-1']]);
  expect(actions[0].action).toMatchObject({ type: 'label', id: 'ordinary-1' });
  expect(JSON.stringify(actions)).not.toContain('activity-1');
});

test('2026-12-19 只改绿窝/名字/其他账号的蛋不误触发 label', () => {
  const base = stateOf([eggOf('e1'), eggOf('other', { accountId: 'B' })]);
  const next = stateOf([
    { ...base.eggs[0], greenNest: true },
    { ...base.eggs[1], nature: '固执', body: '大块头', voice: '+100' },
  ]);
  expect(labelSyncActions(base, next, 'A')).toEqual([{
    eggIds: ['e1'],
    action: { type: 'label', id: 'e1', nature: '', body: 'unknown', voice: 'unknown', greenNest: true },
  }]);
});
