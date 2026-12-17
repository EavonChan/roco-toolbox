import { expect, test } from 'vitest';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { SpeciesEntry } from '../../domain/types';
import type { BirthRecord } from '../../shared/birthLog';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import { labelEggManually, pendingLabelEggIds } from '../../shared/eggLabeling';
import { eggTradability } from '../market/tradable';
import type { EggParentInfo, EggParentsInfo } from '../../shared/eggMatching';
import {
  batchLabelConfirmOf,
  batchListConfirmOf,
  candidatePairsOf,
  chuanwoEggsOf,
  deriveEggStoreState,
  eggStockCountOf,
  formatHeight,
  formatWeight,
  isAnnotated,
  labelInputOfPair,
  pendingEggsOf,
  sameAccount,
  sourceLabelsOf,
  statusTextOf,
  stockEggsOf,
} from './eggStoreView';

/**
 * S30：蛋仓 / 生蛋记录 / 待标注的纯计算。
 *
 * 重点覆盖验收用例里页面能直接落测试的那几条：
 * A8（家园蛋不进蛋仓）、D2/D3/D4/C6（候选过滤）、H1/H3（批量标注作用域）、
 * K2/K3（批量挂出条件）、E1/E2/E3（串窝）。
 */

const species: SpeciesEntry[] = [
  { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 'monkey', gameId: 3002, name: '可爱猿', number: '2', eggGroups: [2] },
  { key: 'lazy', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
  { key: 'stone', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
  { key: 'bug', gameId: 3005, name: '柴渣虫', number: '5', eggGroups: [8] },
];

const parent = (id: string, gameId: number, overrides: Partial<EggParentInfo> = {}): EggParentInfo => ({
  id,
  gameId,
  name: `亲本${id}`,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  ...overrides,
});

const parentsOf = (mother: EggParentInfo, fathers: EggParentInfo[] = []): EggParentsInfo => ({
  mother,
  ...(fathers.length ? { fathers } : {}),
});

const egg = (id: string, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1',
  eggGameId: 3001,
  nature: '',
  body: '大块头',
  voice: 'unknown',
  provenance: 'self-bred',
  confidence: 'unknown',
  kind: 'ordinary',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'unknown',
  ...overrides,
});

const record = (id: string, parents: EggParentsInfo, overrides: Partial<BirthRecord> = {}): BirthRecord => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1',
  eggGameId: parents.mother?.gameId ?? 3001,
  nestKey: `nest-${id}`,
  parents,
  firstSeenAt: 1000,
  lastConfirmedAt: 1000,
  takenAt: 2000,
  takenAtSource: 'patrol',
  takenAtApprox: true,
  ...overrides,
});

const stateOf = (input: Partial<EggWorkflowState> = {}): EggWorkflowState => ({
  ...emptyEggWorkflow(),
  ...input,
  eggs: input.eggs ?? [],
  birthLog: input.birthLog,
});

const snapshotOf = (eggs: AccountSnapshot['eggs']): AccountSnapshot => ({
  accountName: '阿甲',
  gameId: 1,
  accountKey: 'uid:1',
  exportedAt: '2026-12-07T08:00:00.000Z',
  importedAt: '2026-12-07T08:00:00.000Z',
  pets: [],
  eggs,
  eggInventoryComplete: true,
});

/* ---------------- 蛋仓 = 背包快照 ---------------- */

test('AC-A8 / AC-A2：蛋仓只显示背包蛋，家园蛋与已换出的蛋都不出现', () => {
  const state = stateOf({
    eggs: [
      egg('bag-1'),
      egg('home-1', { location: 'home' }),
      egg('sold-1', { status: 'transferred' }),
      egg('other-role', { gameAccountKey: 'uid:2' }),
    ],
  });
  expect(stockEggsOf(state, 'A', 'uid:1').map((item) => item.id)).toEqual(['bag-1']);
});

test('同一物种 3 颗只有第 2 颗已上架：重新采集后只有第 2 颗保持已上架', () => {
  const id = (value: string) => JSON.stringify(['uid:1', value]);
  const state = stateOf({
    eggs: [egg(id('a')), egg(id('b')), egg(id('c'))],
  });
  state.eggs[1].listed = true;
  const raw = (value: string) => ({
    petName: '布是石', speciesPetId: 3004, externalEggId: value, obtainedAt: '', weightGrams: 0,
  });
  const derived = deriveEggStoreState(state, [snapshotOf([raw('a'), raw('b'), raw('c')])], 'A');
  expect(derived.state.eggs.map((item) => [item.id, item.listed])).toEqual([
    [id('a'), false],
    [id('b'), true],
    [id('c'), false],
  ]);
});

test('AC-A8：账号 UUID 与 uid 前缀混用时仍能按账号 / 角色拿到蛋', () => {
  const uuid = '1597217b-8757-4577-9a20-31feb4cc5f66';
  const state = stateOf({
    eggs: [
      egg('uuid-egg', { accountId: uuid, gameAccountKey: 'uid:2987777' }),
      egg('other', { accountId: 'someone-else', gameAccountKey: 'uid:2' }),
    ],
  });
  expect(stockEggsOf(state, 'uid:2987777').map((item) => item.id)).toEqual(['uuid-egg']);
  expect(stockEggsOf(state, uuid).map((item) => item.id)).toEqual(['uuid-egg']);
  expect(sameAccount('uid:2987777', '2987777')).toBe(true);
  expect(sameAccount(uuid, uuid)).toBe(true);
});

test('AC-A1/A3：完整采集快照覆盖蛋仓，新蛋出现、旧背包蛋消失', () => {
  const state = stateOf({ eggs: [egg('old-1'), egg('old-2')] });
  const derived = deriveEggStoreState(state, [snapshotOf([
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'new-1', speciesPetId: 3001 },
  ])], 'A');
  expect(derived.replaced).toBe(1);
  expect(derived.state.eggs.filter((item) => item.accountId === 'A').map((item) => item.id))
    .toEqual(['["uid:1","new-1"]']);
});

test('AC-A4：采集不完整时保留上一次并标记数据可能过期', () => {
  const state = stateOf({ eggs: [egg('keep-1')] });
  const incomplete = { ...snapshotOf([]), eggInventoryComplete: false };
  const derived = deriveEggStoreState(state, [incomplete], 'A');
  expect(derived.stale).toBe(true);
  expect(derived.state.eggs.map((item) => item.id)).toEqual(['keep-1']);
});

test('AC-A4：完整采集成功后清掉「数据可能过期」标记', () => {
  const state = stateOf({ eggs: [egg('keep-1')] });
  const incomplete = { ...snapshotOf([]), eggInventoryComplete: false };
  const stale = deriveEggStoreState(state, [incomplete], 'A');
  expect(stale.stale).toBe(true);
  expect(stale.state.bagSnapshotStale).toBeDefined();
  const fresh = deriveEggStoreState(stale.state, [snapshotOf([
    { petName: '圣剑侍从', weightGrams: 40_000, externalEggId: 'fresh-1', speciesPetId: 3001, obtainedAt: '' },
  ])], 'A');
  expect(fresh.stale).toBe(false);
  expect(fresh.state.bagSnapshotStale).toBeUndefined();
});

test('蛋高 / 蛋重按用户口径保留三位小数；缺数据写未采集', () => {
  expect(formatHeight(31)).toBe('0.310 m');
  expect(formatWeight(18_800)).toBe('18.800 kg');
  expect(formatHeight(undefined)).toBe('未采集');
  expect(formatWeight(0)).toBe('未采集');
});

test('来源 / 状态 / 已标注：自产+绿窝、已上架、未标注不冒充已标注', () => {
  const item = egg('e1', { provenance: 'self-bred', greenNest: true, listed: true });
  expect(sourceLabelsOf(item)).toEqual(['自产', '绿窝']);
  // 挂了牌但没标注：状态写不可交易原因，不冒充「已上架」。
  expect(statusTextOf(item)).toBe('不可交易（奖牌不齐）');
  expect(isAnnotated(item)).toBe(false);
  expect(isAnnotated(egg('e2', { nature: '平和', body: '大块头', voice: '婉转声' }))).toBe(true);
  expect(statusTextOf(egg('e3', {
    nature: '平和', voice: '婉转声', labelSource: 'manual', listed: true,
  }))).toBe('已上架');
});

/* ---------------- 待标注候选配对 ---------------- */

test('AC-D2 / AC-D3 / AC-D4：母物种、体型、家园记录三条过滤都生效', () => {
  const state = stateOf({
    eggs: [egg('pending-1')],
    birthLog: [
      record('good', parentsOf(parent('m1', 3001), [parent('f1', 3002)])),
      // 母物种不是蛋物种：白发懒人母不产圣剑侍从蛋
      record('wrong-mother', parentsOf(parent('m2', 3003), [parent('f2', 3001)])),
      // 体型不符
      record('wrong-body', parentsOf(parent('m3', 3001, { body: '小不点' }), [parent('f3', 3002, { body: '小不点' })])),
      // 没有家园记录：这条压根不存在；用「未取走」记录代替（不在已取走集合）
      record('not-taken', parentsOf(parent('m4', 3001), [parent('f4', 3002)]), { takenAt: undefined }),
    ],
  });
  const pairs = candidatePairsOf(state, 'A', 'uid:1', species);
  expect(pairs.map((pair) => pair.key)).toHaveLength(1);
  expect(pairs[0].mother.id).toBe('m1');
});

/** 让同物种多出一对「结论不同」的父母，蛋才会进待标注（否则唯一命中会被自动标注）。 */
const noiseRecord = (id: string, eggGameId = 3001) => record(id, parentsOf(
  parent(`noise-m-${id}`, eggGameId, { nature: '固执', body: '小不点', voice: '粗嗓门' }),
  [parent(`noise-f-${id}`, 3002, { nature: '固执', body: '小不点', voice: '粗嗓门' })],
), { firstSeenAt: 9000 });

test('AC-C6：声音不参与候选筛选——父母声音对不上照样列出来', () => {
  const state = stateOf({
    eggs: [egg('pending-1')],
    birthLog: [
      record('pair', parentsOf(
        parent('m1', 3001, { voice: '婉转声', voiceDb: 96 }),
        [parent('f1', 3002, { voice: '粗嗓门', voiceDb: -96 })],
      )),
      noiseRecord('n1'),
    ],
  });
  const pairs = candidatePairsOf(state, 'A', 'uid:1', species);
  expect(pairs.map((pair) => pair.mother.id)).toContain('m1');
});

test('蛋仓总颗数：只数当前角色背包蛋，不含家园 / 已换出', () => {
  const state: EggWorkflowState = {
    ...emptyEggWorkflow(),
    eggs: [
      egg('1'), egg('2'), egg('3'),
      egg('other-role', { gameAccountKey: 'uid:2' }),
      egg('home', { location: 'home' }),
      egg('out', { status: 'transferred' }),
    ],
  };
  expect(eggStockCountOf(state, 'A', 'uid:1')).toBe(3);
});

test('快照 3 颗：derive 后蛋仓总颗数 = 3', () => {
  const derived = deriveEggStoreState(emptyEggWorkflow(), [snapshotOf([
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 's1', speciesPetId: 3001 },
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 's2', speciesPetId: 3001 },
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 's3', speciesPetId: 3001 },
  ])], 'A');
  expect(eggStockCountOf(derived.state, 'A', 'uid:1')).toBe(3);
});

test('改前/改后证据：同一份 3 颗快照蛋，旧待标注口径 0，蛋仓总颗数 3', () => {
  const state = deriveEggStoreState(emptyEggWorkflow(), [snapshotOf([
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'b1', speciesPetId: 3001 },
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'b2', speciesPetId: 3001 },
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'b3', speciesPetId: 3001 },
  ])], 'A').state;
  expect(pendingLabelEggIds(state, 'A', 'uid:1')).toHaveLength(0);
  expect(eggStockCountOf(state, 'A', 'uid:1')).toBe(3);
});

test('2026-12-09 三分类：可上架 / 待标注 / 不可交易，标注后升级', () => {
  const parents = parentsOf(parent('m1', 3001), [parent('f1', 3002)]);
  const state = stateOf({
    eggs: [
      egg('listable', { body: '大块头', voice: '婉转声', labelSource: 'manual', parents }),
      egg('missing-voice', { body: '大块头', voice: 'unknown', labelSource: 'manual', parents, provenance: 'external' }),
      egg('no-parents', { body: '大块头', voice: '婉转声', labelSource: 'manual' }),
      egg('system-guess', { body: '大块头', voice: '婉转声', labelSource: 'system', parents, provenance: 'external' }),
      egg('system-missing-voice', { body: '大块头', voice: 'unknown', labelSource: 'system', parents, provenance: 'external' }),
      egg('shiny', { kind: 'shiny', body: '大块头', voice: '婉转声', labelSource: 'manual', parents }),
      egg('chuanwo', { chuanwo: true, body: '大块头', voice: '婉转声', labelSource: 'manual', parents }),
    ],
  });
  const byId = (id: string) => state.eggs.find((item) => item.id === id)!;
  expect(eggTradability(byId('listable'))).toBe('listable');
  expect(eggTradability(byId('missing-voice'))).toBe('labelable');
  expect(eggTradability(byId('no-parents'))).toBe('labelable');
  expect(eggTradability(byId('system-guess'))).toBe('labelable');
  expect(eggTradability(byId('system-missing-voice'))).toBe('labelable');
  expect(eggTradability(byId('shiny'))).toBe('untradable');
  expect(eggTradability(byId('chuanwo'))).toBe('untradable');
  expect(pendingEggsOf(state, 'A', 'uid:1').map((item) => item.id).sort()).toEqual([
    'missing-voice', 'no-parents', 'system-guess', 'system-missing-voice',
  ]);

  const upgraded = labelEggManually(state, 'A', 'missing-voice', {
    nature: '平和', body: '大块头', voice: '婉转声', parents,
  });
  expect(eggTradability(upgraded.eggs.find((item) => item.id === 'missing-voice')!)).toBe('listable');
  expect(pendingEggsOf(upgraded, 'A', 'uid:1').map((item) => item.id)).not.toContain('missing-voice');
});

test('AC-D1/D5：一对父母可以对应多颗同物种蛋，候选只出现一次', () => {
  const state = stateOf({
    eggs: [egg('pending-1'), egg('pending-2')],
    birthLog: [
      record('r1', parentsOf(parent('m1', 3001), [parent('f1', 3002)]), { firstSeenAt: 1000 }),
      record('r2', parentsOf(parent('m1', 3001), [parent('f1', 3002)]), { firstSeenAt: 3000 }),
      noiseRecord('n1'),
    ],
  });
  const pairs = candidatePairsOf(state, 'A', 'uid:1', species);
  const target = pairs.find((pair) => pair.mother.id === 'm1');
  expect(target?.records).toHaveLength(2);
  expect(pendingEggsOf(state, 'A', 'uid:1')).toHaveLength(2);
});

test('AC-D6：没有待标注蛋时左列不再出现任何配对', () => {
  const state = stateOf({
    eggs: [egg('labeled', {
      nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual',
      parents: parentsOf(parent('m1', 3001), [parent('f1', 3002)]),
    })],
    birthLog: [record('r1', parentsOf(parent('m1', 3001), [parent('f1', 3002)]))],
  });
  expect(candidatePairsOf(state, 'A', 'uid:1', species)).toEqual([]);
});

test('AC-E1/E2/E3：多父本任一项冲突 → 串窝蛋单独一区，不进待标注', () => {
  const conflict = record('bad', parentsOf(
    parent('m1', 3001, { nature: '平和' }),
    [parent('f1', 3002, { nature: '冷静' }), parent('f2', 3004, { nature: '平和' })],
  ));
  const state = stateOf({
    eggs: [egg('chuanwo-1', { chuanwo: true })],
    birthLog: [conflict],
  });
  expect(chuanwoEggsOf(state, 'A', 'uid:1').map((item) => item.id)).toEqual(['chuanwo-1']);
  expect(pendingEggsOf(state, 'A', 'uid:1')).toEqual([]);
});

test('AC-E8：串窝蛋可以手动标注，标注值来自候选配对', () => {
  const pair = candidatePairsOf(stateOf({
    eggs: [egg('pending-1')],
    birthLog: [
      record('r1', parentsOf(parent('m1', 3001), [parent('f1', 3002)])),
      noiseRecord('n1'),
    ],
  }), 'A', 'uid:1', species).find((item) => item.mother.id === 'm1')!;
  const input = labelInputOfPair(pair, egg('pending-1'));
  expect(input.parents?.mother?.id).toBe('m1');
  expect(input.body).toBe('大块头');
});

/* ---------------- 批量挂出 / 批量标注 ---------------- */

test('AC-K2/K3：批量挂出只算非串窝 + 双奖牌 + 已标注；跳过原因分得清', () => {
  const eggs = [
    egg('ok', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual' }),
    egg('chuanwo', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', chuanwo: true }),
    egg('medal', { nature: '平和', body: '大块头', voice: 'unknown', labelSource: 'manual' }),
    egg('unlabeled', { nature: '', body: '大块头', voice: 'unknown' }),
    egg('unlabeled-only', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'unknown' }),
    egg('shiny', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', kind: 'shiny' }),
    egg('special', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', kind: 'special' }),
    egg('listed', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', listed: true }),
  ];
  const confirm = batchListConfirmOf(eggs);
  expect(confirm.listable).toEqual(['ok']);
  expect(confirm.skipped).toBe(7);
  // 串窝 / 已上架 / 异色 / 特殊 / 仅缺 labelSource = 已标注；缺声音 + 未标注 = 待标注
  expect(confirm.annotated).toBe(5);
  expect(confirm.pending).toBe(2);
  expect(confirm.chuanwo).toBe(1);
  expect(confirm.medal).toBe(2);
  expect(confirm.unlabeled).toBe(1);
  expect(confirm.shiny).toBe(1);
  expect(confirm.special).toBe(1);
  expect(confirm.alreadyListed).toBe(1);
});

test('AC-H1/H2：批量标注只改未标注/系统标注，跳过手动标注', () => {
  const state = stateOf({
    eggs: [
      egg('unlabeled-1', { nature: '大块头' }),
      egg('system-1', { nature: '平和', labelSource: 'system' }),
      egg('manual-1', { nature: '固执', labelSource: 'manual' }),
    ],
    birthLog: [record('r1', parentsOf(parent('m1', 3001), [parent('f1', 3002)]))],
  });
  const confirm = batchLabelConfirmOf(state, 'A', 'uid:1', 3001);
  expect(confirm.editable).toBe(2);
  expect(confirm.annotated).toBe(1);
  expect(confirm.pending).toBe(0);
});

test('AC-H3：待标注清单里的蛋，批量标注跳过', () => {
  const state = stateOf({
    eggs: [egg('pending-1'), egg('pending-2')],
    birthLog: [
      record('r1', parentsOf(parent('m1', 3001), [parent('f1', 3002)])),
      record('r2', parentsOf(parent('m2', 3001, { nature: '固执' }), [parent('f2', 3002, { nature: '固执' })])),
    ],
  });
  const confirm = batchLabelConfirmOf(state, 'A', 'uid:1', 3001);
  expect(confirm.editable).toBe(0);
  expect(confirm.pending).toBe(2);
  expect(confirm.annotated).toBe(0);
});
