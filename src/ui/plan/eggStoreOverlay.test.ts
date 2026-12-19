import { expect, test } from 'vitest';
import type { BirthRecord } from '../../shared/birthLog';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import {
  EMPTY_OVERLAY,
  applyEggStoreOverlay,
  eggStoreOverlayKey,
  mergeEggStoreOverlay,
  readEggStoreOverlay,
  writeEggStoreOverlay,
} from './eggStoreOverlay';

const egg = (id: string, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1',
  eggGameId: 3001,
  nature: '',
  body: '大块头',
  voice: 'unknown',
  provenance: 'unknown',
  confidence: 'unknown',
  kind: 'ordinary',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'unknown',
  ...overrides,
});

const record = (id: string): BirthRecord => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1',
  eggGameId: 3001,
  nestKey: `n-${id}`,
  parents: { mother: { id: 'm', gameId: 3001, name: '母', nature: '平和', body: '大块头', voice: '婉转声' } },
  firstSeenAt: 1,
  lastConfirmedAt: 1,
  takenAt: 2,
});

const stateOf = (input: Partial<EggWorkflowState> = {}): EggWorkflowState => ({
  ...emptyEggWorkflow(),
  ...input,
  eggs: input.eggs ?? [],
  birthLog: input.birthLog,
});

test('叠加层只覆盖同 id 的蛋；蛋已经不在快照里就不复活', () => {
  const base = stateOf({ eggs: [egg('alive'), egg('gone')] });
  const overlay = {
    eggs: {
      alive: egg('alive', { nature: '平和', labelSource: 'manual' }),
      gone: egg('gone', { nature: '固执' }),
    },
    birthChanged: {},
    birthDeleted: [],
  };
  const applied = applyEggStoreOverlay(base, overlay);
  expect(applied.eggs.find((item) => item.id === 'alive')?.nature).toBe('平和');

  const withoutGone = stateOf({ eggs: [egg('alive')] });
  const applied2 = applyEggStoreOverlay(withoutGone, overlay);
  expect(applied2.eggs.map((item) => item.id)).toEqual(['alive']);
});

test('生蛋记录的本地修改与删除都生效', () => {
  const base = stateOf({ eggs: [], birthLog: [record('r1'), record('r2')] });
  const applied = applyEggStoreOverlay(base, {
    eggs: {},
    birthChanged: { r1: { ...record('r1'), matchedEggId: 'e1' } },
    birthDeleted: ['r2'],
  });
  expect(applied.birthLog?.map((item) => item.id)).toEqual(['r1']);
  expect(applied.birthLog?.[0].matchedEggId).toBe('e1');
});

test('merge 只记用户改动：未变的蛋不写进叠加层', () => {
  const base = stateOf({ eggs: [egg('a'), egg('b')] });
  const next = stateOf({ eggs: [egg('a'), egg('b', { nature: '平和', labelSource: 'manual' })] });
  const overlay = mergeEggStoreOverlay(EMPTY_OVERLAY, base, next);
  expect(Object.keys(overlay.eggs)).toEqual(['b']);
  expect(overlay.eggs.b.nature).toBe('平和');
});

test('localStorage 往返：坏数据退回空叠加层', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  };
  const key = eggStoreOverlayKey('g1', 'A');
  const overlay = { eggs: { a: egg('a', { nature: '平和' }) }, birthChanged: {}, birthDeleted: ['r1'] };
  writeEggStoreOverlay(key, overlay, storage);
  expect(readEggStoreOverlay(key, storage)).toEqual(overlay);

  store.set(key, '{bad json');
  expect(readEggStoreOverlay(key, storage)).toEqual(EMPTY_OVERLAY);
});

test('2026-12-19 merge 只保存用户改动的字段，不把 listed/status/leftHomeAt/firstSeenAt 整颗带进 overlay', () => {
  const base = stateOf({ eggs: [egg('a', { listed: false, status: 'available', firstSeenAt: 11, leftHomeAt: 22 })] });
  const next = stateOf({
    eggs: [{ ...base.eggs[0], nature: '平和', labelSource: 'manual', confidence: 'manual' }],
  });
  const overlay = mergeEggStoreOverlay(EMPTY_OVERLAY, base, next);
  expect(overlay.eggs.a).toMatchObject({ id: 'a', nature: '平和', labelSource: 'manual', confidence: 'manual' });
  expect(overlay.eggs.a).not.toHaveProperty('listed');
  expect(overlay.eggs.a).not.toHaveProperty('status');
  expect(overlay.eggs.a).not.toHaveProperty('leftHomeAt');
  expect(overlay.eggs.a).not.toHaveProperty('firstSeenAt');
});

test('2026-12-19 旧整颗蛋 overlay 不覆盖服务端 listed/status/leftHomeAt/firstSeenAt，只补标注字段', () => {
  const base = stateOf({
    eggs: [egg('a', { listed: true, status: 'reserved', firstSeenAt: 99, leftHomeAt: 88 })],
  });
  const legacyOverlay = {
    eggs: {
      a: egg('a', {
        nature: '旧标注', labelSource: 'manual', confidence: 'manual',
        listed: false, status: 'available', firstSeenAt: 1, leftHomeAt: 2,
      }),
    },
    birthChanged: {},
    birthDeleted: [],
  };
  const applied = applyEggStoreOverlay(base, legacyOverlay);
  expect(applied.eggs[0]).toMatchObject({
    nature: '旧标注', labelSource: 'manual', confidence: 'manual',
    listed: true, status: 'reserved', firstSeenAt: 99, leftHomeAt: 88,
  });
});
