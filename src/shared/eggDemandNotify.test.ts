import { describe, expect, test } from 'vitest';
import { createDemand, editDemand, type EggDemand, type EggMatchingState } from './eggMatching';
import { applyEggAction, emptyEggWorkflow } from './eggWorkflow';

/**
 * M3（T-20261223-03）需求到货/降价提醒：EggDemand 可选 budgetPoints / notifyEnabled。
 * 旧需求无这两个字段必须保持原样；只有本人 open 需求可以开启。
 */

const base = {
  id: 'd1',
  groupId: 'g1',
  demanderAccountId: 'me',
  eggGameId: 3103,
  natures: ['固执'],
  body: '大块头' as const,
  voice: '婉转声' as const,
  quantity: 1,
};

describe('EggDemand 预算 / 到货提醒字段（additive）', () => {
  test('旧数据缺省：没有 budgetPoints / notifyEnabled，createDemand 不写多余字段', () => {
    const demand = createDemand({ ...base });
    expect(demand.budgetPoints).toBeUndefined();
    expect(demand.notifyEnabled).toBeUndefined();
    expect('budgetPoints' in demand).toBe(false);
    expect('notifyEnabled' in demand).toBe(false);
    // 旧 JSON 直接读入也不报错
    const legacy = JSON.parse(JSON.stringify(demand)) as EggDemand;
    expect(legacy.notifyEnabled).not.toBe(true);
  });

  test('budgetPoints 接受 0..999 整数；0 只表示只接受免费赠送', () => {
    expect(createDemand({ ...base, budgetPoints: 0 }).budgetPoints).toBe(0);
    expect(createDemand({ ...base, budgetPoints: 100 }).budgetPoints).toBe(100);
    expect(createDemand({ ...base, budgetPoints: 999 }).budgetPoints).toBe(999);
    for (const bad of [-1, 1000, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createDemand({ ...base, budgetPoints: bad })).toThrow();
    }
  });

  test('notifyEnabled 默认 false；显式 true 保留；非布尔拒绝', () => {
    expect(createDemand({ ...base, notifyEnabled: false }).notifyEnabled).toBeUndefined();
    expect(createDemand({ ...base, notifyEnabled: true }).notifyEnabled).toBe(true);
    expect(() => createDemand({ ...base, notifyEnabled: 'yes' as unknown as boolean })).toThrow();
  });

  test('已有 fulfilled 的需求不能开启到货提醒', () => {
    expect(() => createDemand({ ...base, fulfilled: 1, notifyEnabled: true })).toThrow();
    expect(createDemand({ ...base, fulfilled: 1, notifyEnabled: false }).notifyEnabled).toBeUndefined();
  });

  test('editDemand 能改预算/开关，且沿用旧字段不变', () => {
    const initial: EggMatchingState = {
      demands: [createDemand({ ...base, budgetPoints: 100, notifyEnabled: true })],
      eggs: [],
      trades: [],
    };
    const edited = editDemand(initial, 'd1', 'me', { budgetPoints: 50, notifyEnabled: false });
    expect(edited.demands[0]).toMatchObject({ budgetPoints: 50 });
    expect(edited.demands[0].notifyEnabled).toBeUndefined();
    expect(() => editDemand(initial, 'd1', 'other', { budgetPoints: 10 })).toThrow();
  });
});

describe('eggWorkflow publish / edit 透传预算与提醒（旧客户端兼容）', () => {
  test('publish 写入 budgetPoints/notifyEnabled；旧客户端不带字段仍可发布', () => {
    const withFields = applyEggAction(emptyEggWorkflow(), 'g1', 'me', {
      type: 'publish',
      demand: { ...base, id: 'new-1', budgetPoints: 80, notifyEnabled: true },
    }, 1);
    expect(withFields.demands[0]).toMatchObject({ budgetPoints: 80, notifyEnabled: true });
    const old = applyEggAction(emptyEggWorkflow(), 'g1', 'me', {
      type: 'publish',
      demand: { ...base, id: 'new-2' },
    }, 1);
    expect(old.demands[0].budgetPoints).toBeUndefined();
    expect(old.demands[0].notifyEnabled).toBeUndefined();
  });

  test('edit：旧客户端不带新字段时保留旧预算/提醒；显式 null/false 才清掉', () => {
    const first = applyEggAction(emptyEggWorkflow(), 'g1', 'me', {
      type: 'publish',
      demand: { ...base, id: 'keep-1', budgetPoints: 120, notifyEnabled: true },
    }, 1);
    // 旧客户端只提交老字段（不带 budgetPoints/notifyEnabled）→ 原预算与提醒保留
    const oldClient = applyEggAction(first, 'g1', 'me', {
      type: 'edit',
      demand: { ...base, id: 'keep-1', quantity: 2 },
    }, 2);
    expect(oldClient.demands[0]).toMatchObject({ quantity: 2, budgetPoints: 120, notifyEnabled: true });
    // 新客户端显式清预算 / 关提醒
    const cleared = applyEggAction(oldClient, 'g1', 'me', {
      type: 'edit',
      demand: { ...base, id: 'keep-1', quantity: 2, budgetPoints: null, notifyEnabled: false },
    }, 3);
    expect(cleared.demands[0].budgetPoints).toBeUndefined();
    expect(cleared.demands[0].notifyEnabled).toBeUndefined();
  });

  test('edit 非本人 / 已撤回需求不能改或开启提醒', () => {
    const first = applyEggAction(emptyEggWorkflow(), 'g1', 'me', {
      type: 'publish',
      demand: { ...base, id: 'guard-1' },
    }, 1);
    expect(() =>
      applyEggAction(first, 'g1', 'other', {
        type: 'edit',
        demand: { ...base, id: 'guard-1', demanderAccountId: 'me', notifyEnabled: true },
      }, 2),
    ).toThrow();
    const withdrawn = applyEggAction(first, 'g1', 'me', { type: 'withdraw', id: 'guard-1' }, 2);
    expect(() =>
      applyEggAction(withdrawn, 'g1', 'me', {
        type: 'edit',
        demand: { ...base, id: 'guard-1', notifyEnabled: true },
      }, 3),
    ).toThrow();
  });

  test('预算非法值经 action 透传时被拒绝，不写入坏数据', () => {
    expect(() =>
      applyEggAction(emptyEggWorkflow(), 'g1', 'me', {
        type: 'publish',
        demand: { ...base, id: 'bad-1', budgetPoints: 1000, notifyEnabled: true },
      }, 1),
    ).toThrow();
    expect(() =>
      applyEggAction(emptyEggWorkflow(), 'g1', 'me', {
        type: 'publish',
        demand: { ...base, id: 'bad-2', budgetPoints: 10, notifyEnabled: 'true' },
      }, 1),
    ).toThrow();
  });
});
