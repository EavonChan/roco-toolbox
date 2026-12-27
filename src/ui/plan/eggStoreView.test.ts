import { expect, test } from 'vitest';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { SpeciesEntry } from '../../domain/types';
import type { BirthRecord } from '../../shared/birthLog';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import { healAutoLabeledActivityEggs, labelEggManually, pendingLabelEggIds } from '../../shared/eggLabeling';
import { labelSyncActions } from '../../shared/eggLabelSync';
import { eggTradability } from '../market/tradable';
import type { ManualPairRecord } from '../../api/manualPairs';
import type { EggParentInfo, EggParentsInfo } from '../../shared/eggMatching';
import type { ParentPoolPet } from './EggParentPicker';
import {
  batchLabelConfirmOf,
  batchListConfirmOf,
  candidatePairsOf,
  chuanwoEggsOf,
  deriveEggStoreState,
  eggQualityTierOf,
  eggStockCountOf,
  formatHeight,
  formatWeight,
  isAnnotated,
  labelInputOfPair,
  manualCandidatePairsOf,
  pairCanProduce,
  pendingEggsOf,
  sameAccount,
  sortStockEggs,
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
  { key: 'wusi', gameId: 3733, name: '钨丝贝贝', number: '348', eggGroups: [1] },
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

/* ---------------- 2026-12-27 RV-162：无快照也自愈旧误标活动蛋 ---------------- */

test('RV-162：snapshots=[] 时 derive base 仍自愈旧系统标注活动蛋（不返回未自愈 base）', () => {
  const legacyActivity = egg('activity-1', {
    eggGameId: 3002, kind: 'special', specialCategory: 'activity', provenance: 'unknown',
    nature: '平和', body: '大块头', voice: '+100', greenNest: true, chuanwo: true,
    parents: parentsOf(parent('legacy-m', 3002), [parent('legacy-f', 3001)]),
    labelSource: 'system', confidence: 'system', birthRecordId: 'r-legacy',
  });
  const state = stateOf({ eggs: [legacyActivity] });
  const derived = deriveEggStoreState(state, [], 'A');
  expect(derived.state.eggs[0]).toMatchObject({
    labelSource: 'unknown', confidence: 'unknown', nature: '', body: 'unknown', voice: 'unknown',
  });
  expect(derived.state.eggs[0].parents).toBeUndefined();
  expect(derived.state.eggs[0].birthRecordId).toBeUndefined();
});

test('RV-162：snapshots=[] + 旧活动蛋 + 用户标另一颗，同步只提交用户标注那颗', () => {
  const legacyActivity = egg('activity-1', {
    eggGameId: 3002, kind: 'special', specialCategory: 'activity', provenance: 'unknown',
    nature: '平和', body: '大块头', voice: '+100', greenNest: true,
    parents: parentsOf(parent('legacy-m', 3002), [parent('legacy-f', 3001)]),
    labelSource: 'system', confidence: 'system', birthRecordId: 'r-legacy',
  });
  const ordinary = egg('ordinary-1');
  const derived = deriveEggStoreState(stateOf({ eggs: [legacyActivity, ordinary] }), [], 'A');
  // 页面读视图时同样自愈（模拟 EggStorePage 的 healAutoLabeledActivityEggs）。
  const pageState = healAutoLabeledActivityEggs(derived.state);
  const next = labelEggManually(pageState, 'A', 'ordinary-1', {
    nature: '平和', body: '大块头', voice: '婉转声',
  });
  const actions = labelSyncActions(derived.state, next, 'A');
  expect(actions.map((item) => item.eggIds)).toEqual([['ordinary-1']]);
  expect(actions[0].action).toMatchObject({ type: 'label', id: 'ordinary-1' });
  expect(JSON.stringify(actions)).not.toContain('activity-1');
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
      // 母物种不符（含未取走记录也不因 takenAt 被误放进候选）
      record('wrong-mother-open', parentsOf(parent('m4', 3003), [parent('f4', 3002)]), { takenAt: undefined }),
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

test('2026-12-19 AC-D2 更新：只有 open（未取走）的完整记录同样作为候选，父母带名称/高重/绿窝', () => {
  const state = stateOf({
    eggs: [egg('pending-1', { eggGameId: 3001 })],
    birthLog: [record('open-only', parentsOf(
      parent('open-m', 3001, { name: '甜田螺', heightPercent: 100, weightPercent: 99.42 }),
      [parent('open-f', 3002, { name: '克莱因龙', heightPercent: 100, weightPercent: 98.45 })],
    ), { takenAt: undefined, firstSeenAt: 3000, lastConfirmedAt: 3000, greenNest: true })],
  });
  const pairs = candidatePairsOf(state, 'A', 'uid:1', species);
  expect(pairs).toHaveLength(1);
  expect(pairs[0].mother.name).toBe('甜田螺');
  expect(pairs[0].mother.heightPercent).toBe(100);
  expect(pairs[0].mother.weightPercent).toBe(99.42);
  expect(pairs[0].fathers[0].name).toBe('克莱因龙');
  expect(pairs[0].fathers[0].heightPercent).toBe(100);
  expect(pairs[0].fathers[0].weightPercent).toBe(98.45);
  expect(pairs[0].greenNest).toBe(true);
  expect(pairs[0].records.map((item) => item.id)).toEqual(['open-only']);
});

test('2026-12-19：旧 taken 空父母 + 新 open 同父母高重合并成候选，records 含同 key 记录', () => {
  const oldParents = parentsOf(
    parent('甜田螺', 3001, { name: '', heightPercent: undefined, weightPercent: undefined }),
    [parent('克莱因龙', 3002, { name: '', heightPercent: undefined, weightPercent: undefined })],
  );
  const newParents = parentsOf(
    parent('甜田螺', 3001, { name: '甜田螺', heightPercent: 100, weightPercent: 99.42 }),
    [parent('克莱因龙', 3002, { name: '克莱因龙', heightPercent: 100, weightPercent: 98.45 })],
  );
  const state = stateOf({
    eggs: [egg('pending-1', { eggGameId: 3001 })],
    birthLog: [
      record('old-taken', oldParents, { takenAt: 2000, firstSeenAt: 1000 }),
      record('new-open', newParents, { takenAt: undefined, firstSeenAt: 3000, lastConfirmedAt: 3000, greenNest: true }),
    ],
  });
  const pairs = candidatePairsOf(state, 'A', 'uid:1', species);
  expect(pairs).toHaveLength(1);
  expect(pairs[0].mother.id).toBe('甜田螺');
  expect(pairs[0].mother.name).toBe('甜田螺');
  expect(pairs[0].mother.heightPercent).toBe(100);
  expect(pairs[0].mother.weightPercent).toBe(99.42);
  expect(pairs[0].fathers[0].name).toBe('克莱因龙');
  expect(pairs[0].fathers[0].heightPercent).toBe(100);
  expect(pairs[0].fathers[0].weightPercent).toBe(98.45);
  expect(pairs[0].records.map((item) => item.id)).toEqual(['old-taken', 'new-open']);
  expect(pairs[0].greenNest).toBe(true);
});

test('2026-12-19：同 key 多记录父母信息部分互补合并，已有非空不覆盖', () => {
  const oldParents = parentsOf(
    parent('m-merge', 3001, { name: '旧母名', heightPercent: 88, weightPercent: undefined, voiceDb: 96 }),
    [parent('f-merge', 3002, { name: '', heightPercent: undefined, weightPercent: 70, voiceDb: undefined })],
  );
  const newParents = parentsOf(
    parent('m-merge', 3001, { name: '新母名', heightPercent: 100, weightPercent: 99.42, voiceDb: 100 }),
    [parent('f-merge', 3002, { name: '新父名', heightPercent: 77, weightPercent: 98.45, voiceDb: 98 })],
  );
  const state = stateOf({
    eggs: [egg('pending-1', { eggGameId: 3001 })],
    birthLog: [
      record('old', oldParents, { takenAt: 2000, firstSeenAt: 1000 }),
      record('new', newParents, { takenAt: undefined, firstSeenAt: 3000, lastConfirmedAt: 3000 }),
    ],
  });
  const pair = candidatePairsOf(state, 'A', 'uid:1', species)[0];
  expect(pair.mother.name).toBe('旧母名');
  expect(pair.mother.heightPercent).toBe(88);
  expect(pair.mother.weightPercent).toBe(99.42);
  expect(pair.mother.voiceDb).toBe(96);
  expect(pair.fathers[0].name).toBe('新父名');
  expect(pair.fathers[0].heightPercent).toBe(77);
  expect(pair.fathers[0].weightPercent).toBe(70);
  expect(pair.fathers[0].voiceDb).toBe(98);
  expect(pair.records.map((item) => item.id)).toEqual(['old', 'new']);
});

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

test('改前/改后证据：同一份 3 颗快照蛋，新口径未标注都进待标注（3 颗）；蛋仓总颗数 3', () => {
  const state = deriveEggStoreState(emptyEggWorkflow(), [snapshotOf([
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'b1', speciesPetId: 3001 },
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'b2', speciesPetId: 3001 },
    { petName: '圣剑侍从', weightGrams: 40_000, obtainedAt: '2026-12-07T08:00:00.000Z', externalEggId: 'b3', speciesPetId: 3001 },
  ])], 'A').state;
  expect(pendingLabelEggIds(state, 'A', 'uid:1')).toHaveLength(3);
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
  expect(eggTradability(byId('system-guess'))).toBe('listable');
  expect(eggTradability(byId('system-missing-voice'))).toBe('labelable');
  expect(eggTradability(byId('shiny'))).toBe('untradable');
  expect(eggTradability(byId('chuanwo'))).toBe('untradable');
  const pendingIds = ['missing-voice', 'no-parents', 'system-missing-voice'];
  expect(pendingEggsOf(state, 'A', 'uid:1').map((item) => item.id).sort()).toEqual(pendingIds);
  expect(pendingLabelEggIds(state, 'A', 'uid:1').sort()).toEqual(pendingIds);
  const listConfirm = batchListConfirmOf(state.eggs);
  expect(listConfirm.listable).toContain('system-guess');
  expect(listConfirm.listable).not.toContain('system-missing-voice');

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

/* ---------------- 2026-12-22 T-20261222-02：极端体型父母配对 / 标注保留 ---------------- */

test('AC-EXT-01：父母—蛋体型归一矩阵（满体重↔大块头、零体重↔小不点，其余原样）', () => {
  const parentsWith = (motherBody: string, fatherBodies: string[]): EggParentsInfo => parentsOf(
    parent('ext-m', 3001, { body: motherBody }),
    fatherBodies.map((body, index) => parent(`ext-f-${index}`, 3002, { body })),
  );
  const eggOfBody = (body: WorkflowEgg['body']): WorkflowEgg => egg(`ext-egg-${body || 'empty'}`, { body });

  // 合法：极端蛋 + 父母同档；普通蛋原有行为不变。
  expect(pairCanProduce(parentsWith('大块头', ['大块头']), eggOfBody('满体重'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('小不点', ['小不点']), eggOfBody('零体重'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('大块头', ['大块头']), eggOfBody('大块头'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('小不点', ['小不点']), eggOfBody('小不点'), species)).toBe(true);

  // 父母本身是极端档：同样先归一再比，不要求父母是普通档。
  expect(pairCanProduce(parentsWith('满体重', ['满体重']), eggOfBody('满体重'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('满体重', ['满体重']), eggOfBody('大块头'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('零体重', ['零体重']), eggOfBody('零体重'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('零体重', ['零体重']), eggOfBody('小不点'), species)).toBe(true);

  // 反向：不越档（满体重 ≠ 小不点、零体重 ≠ 大块头），大小不点错配仍拒绝。
  expect(pairCanProduce(parentsWith('小不点', ['小不点']), eggOfBody('满体重'), species)).toBe(false);
  expect(pairCanProduce(parentsWith('大块头', ['大块头']), eggOfBody('零体重'), species)).toBe(false);
  expect(pairCanProduce(parentsWith('小不点', ['小不点']), eggOfBody('大块头'), species)).toBe(false);
  expect(pairCanProduce(parentsWith('大块头', ['大块头']), eggOfBody('小不点'), species)).toBe(false);

  // 一公一母 / 多父本中有一方差错 → 父母推断 unknown → 拒绝。
  expect(pairCanProduce(parentsWith('大块头', ['小不点']), eggOfBody('满体重'), species)).toBe(false);
  expect(pairCanProduce(parentsWith('大块头', ['大块头', '小不点']), eggOfBody('满体重'), species)).toBe(false);
  expect(pairCanProduce(parentsWith('大块头', ['小不点']), eggOfBody('大块头'), species)).toBe(false);

  // 蛋体型为空 / unknown：仍按原有规则跳过体型比较。
  expect(pairCanProduce(parentsWith('大块头', ['大块头']), eggOfBody('unknown'), species)).toBe(true);
  expect(pairCanProduce(parentsWith('大块头', ['大块头']), eggOfBody(''), species)).toBe(true);
  expect(pairCanProduce(parentsWith('小不点', ['小不点']), eggOfBody('unknown'), species)).toBe(true);

  // 原有硬条件不变：母物种不符 / 不共蛋组 / 无父母 → false。
  expect(pairCanProduce(parentsOf(parent('ext-m2', 3003), [parent('ext-f2', 3002)]), eggOfBody('满体重'), species)).toBe(false);
  expect(pairCanProduce(parentsOf(parent('ext-en-m', 3001), [parent('ext-en-f', 3003)]), eggOfBody('满体重'), species)).toBe(false);
  expect(pairCanProduce(parentsOf(parent('ext-no-f', 3001)), eggOfBody('满体重'), species)).toBe(false);
  expect(pairCanProduce({}, eggOfBody('满体重'), species)).toBe(false);
});

test('AC-EXT-02：candidatePairsOf 满重蛋+双大块头 / 零重蛋+双小不点进入候选，错档不进', () => {
  const homeState = (eggBody: '满体重' | '零体重', parentBody: '大块头' | '小不点') => stateOf({
    eggs: [egg(`pending-${eggBody}`, { body: eggBody })],
    birthLog: [record(`r-${eggBody}-${parentBody}`, parentsOf(
      parent(`m-${eggBody}`, 3001, { body: parentBody }),
      [parent(`f-${eggBody}`, 3002, { body: parentBody })],
    ))],
  });

  const fullPairs = candidatePairsOf(homeState('满体重', '大块头'), 'A', 'uid:1', species);
  expect(fullPairs.map((pair) => pair.mother.id)).toEqual(['m-满体重']);
  // 配对卡自身推断结果不变（仍是父母档），保留满重蛋的写回由 labelInputOfPair 负责。
  expect(fullPairs[0].body).toBe('大块头');

  const zeroPairs = candidatePairsOf(homeState('零体重', '小不点'), 'A', 'uid:1', species);
  expect(zeroPairs.map((pair) => pair.mother.id)).toEqual(['m-零体重']);
  expect(zeroPairs[0].body).toBe('小不点');

  // 反向：小不点父母不能配满重蛋，大块头父母不能配零重蛋。
  expect(candidatePairsOf(homeState('满体重', '小不点'), 'A', 'uid:1', species)).toEqual([]);
  expect(candidatePairsOf(homeState('零体重', '大块头'), 'A', 'uid:1', species)).toEqual([]);
});

test('AC-EXT-02：manualCandidatePairsOf 满重/零重蛋合法手动配对出现，错档不出现', () => {
  const pool: ParentPoolPet[] = [
    { id: 'pool-m-big', gameId: 3001, name: '大母', gender: '母', nature: '平和', body: '大块头', voice: '婉转声' },
    { id: 'pool-f-big', gameId: 3002, name: '大父', gender: '公', nature: '平和', body: '大块头', voice: '婉转声' },
    { id: 'pool-m-small', gameId: 3001, name: '小母', gender: '母', nature: '平和', body: '小不点', voice: '婉转声' },
    { id: 'pool-f-small', gameId: 3002, name: '小父', gender: '公', nature: '平和', body: '小不点', voice: '婉转声' },
  ];
  const manual = (id: string, motherPetId: string, fatherPetId: string): ManualPairRecord => ({
    id,
    gameAccountKey: 'uid:1',
    eggGameId: 3001,
    motherPetId,
    fatherPetId,
    createdAt: 1000,
    updatedAt: 1000,
    deletedAt: null,
  });

  const fullPending = [egg('pending-full', { body: '满体重' })];
  const fullPairs = manualCandidatePairsOf(
    [manual('mf', 'pool-m-big', 'pool-f-big'), manual('mf-wrong', 'pool-m-small', 'pool-f-small')],
    pool,
    fullPending,
    species,
  );
  expect(fullPairs.map((pair) => pair.manualPairId)).toEqual(['mf']);
  expect(fullPairs[0].body).toBe('大块头');

  const zeroPending = [egg('pending-zero', { body: '零体重' })];
  const zeroPairs = manualCandidatePairsOf(
    [manual('mz', 'pool-m-small', 'pool-f-small'), manual('mz-wrong', 'pool-m-big', 'pool-f-big')],
    pool,
    zeroPending,
    species,
  );
  expect(zeroPairs.map((pair) => pair.manualPairId)).toEqual(['mz']);
  expect(zeroPairs[0].body).toBe('小不点');
});

test('AC-EXT-03：labelInputOfPair 保留蛋已知体型（尤其极端档），蛋未知/空才用 pair.body', () => {
  const bigPair = candidatePairsOf(stateOf({
    eggs: [egg('normal-1', { body: '大块头' })],
    birthLog: [record('big-r', parentsOf(
      parent('big-m', 3001, { body: '大块头' }),
      [parent('big-f', 3002, { body: '大块头' })],
    ))],
  }), 'A', 'uid:1', species)[0];
  const smallPair = candidatePairsOf(stateOf({
    eggs: [egg('normal-2', { body: '小不点' })],
    birthLog: [record('small-r', parentsOf(
      parent('small-m', 3001, { body: '小不点' }),
      [parent('small-f', 3002, { body: '小不点' })],
    ))],
  }), 'A', 'uid:1', species)[0];

  // 极端蛋：输入保留蛋自己的满体重 / 零体重，不被父母档覆盖；pair.body 推断语义不变。
  expect(bigPair.body).toBe('大块头');
  expect(smallPair.body).toBe('小不点');
  expect(labelInputOfPair(bigPair, egg('full', { body: '满体重' })).body).toBe('满体重');
  expect(labelInputOfPair(smallPair, egg('zero', { body: '零体重' })).body).toBe('零体重');
  // 普通已知体型同样保留蛋自己；蛋未知 / 空才回退 pair.body。
  expect(labelInputOfPair(bigPair, egg('big', { body: '大块头' })).body).toBe('大块头');
  expect(labelInputOfPair(smallPair, egg('small', { body: '小不点' })).body).toBe('小不点');
  expect(labelInputOfPair(bigPair, egg('known-other', { body: '小不点' })).body).toBe('小不点');
  expect(labelInputOfPair(bigPair, egg('unknown', { body: 'unknown' })).body).toBe('大块头');
  expect(labelInputOfPair(bigPair, egg('empty', { body: '' })).body).toBe('大块头');
  expect(labelInputOfPair(smallPair, egg('unknown-2', { body: 'unknown' })).body).toBe('小不点');
});

test('AC-EXT-03：labelEggManually 写入 parents 且蛋保持满体重/零体重，labelSource=manual', () => {
  const labelThrough = (pair: ReturnType<typeof candidatePairsOf>[number], eggBody: '满体重' | '零体重') => {
    const target = egg(`pending-${eggBody}`, { body: eggBody });
    const input = labelInputOfPair(pair, target);
    const next = labelEggManually(stateOf({ eggs: [target], birthLog: [] }), 'A', target.id, input);
    return next.eggs.find((item) => item.id === target.id)!;
  };
  const bigPair = candidatePairsOf(stateOf({
    eggs: [egg('normal-1', { body: '大块头' })],
    birthLog: [record('big-r', parentsOf(
      parent('big-m', 3001, { body: '大块头' }),
      [parent('big-f', 3002, { body: '大块头' })],
    ))],
  }), 'A', 'uid:1', species)[0];
  const smallPair = candidatePairsOf(stateOf({
    eggs: [egg('normal-2', { body: '小不点' })],
    birthLog: [record('small-r', parentsOf(
      parent('small-m', 3001, { body: '小不点' }),
      [parent('small-f', 3002, { body: '小不点' })],
    ))],
  }), 'A', 'uid:1', species)[0];

  const full = labelThrough(bigPair, '满体重');
  expect(full.body).toBe('满体重');
  expect(full.labelSource).toBe('manual');
  expect(full.parents?.mother?.id).toBe('big-m');
  expect(full.parents?.fathers?.[0]?.id).toBe('big-f');

  const zero = labelThrough(smallPair, '零体重');
  expect(zero.body).toBe('零体重');
  expect(zero.labelSource).toBe('manual');
  expect(zero.parents?.mother?.id).toBe('small-m');
  expect(zero.parents?.fathers?.[0]?.id).toBe('small-f');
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

test('2026-12-18：批量标注只改完整系统标注；未标注/系统不完整待标注与手动跳过', () => {
  const parents = parentsOf(parent('m1', 3001), [parent('f1', 3002)]);
  const state = stateOf({
    eggs: [
      egg('unlabeled-1', { nature: '大块头' }),
      egg('system-1', { nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'system', parents }),
      egg('system-incomplete', { nature: '平和', labelSource: 'system', parents }),
      egg('manual-1', { nature: '固执', body: '大块头', voice: '婉转声', labelSource: 'manual', parents }),
    ],
    birthLog: [record('r1', parents)],
  });
  const confirm = batchLabelConfirmOf(state, 'A', 'uid:1', 3001);
  expect(confirm.editable).toBe(1);
  expect(confirm.annotated).toBe(1);
  expect(confirm.pending).toBe(2);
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

/* ---------------- 孵化装置不计入蛋仓（2026-12-18） ---------------- */

test('孵化中的蛋不计入蛋仓库存 / 待标注 / 计数 / 串窝', () => {
  const state = stateOf({
    eggs: [
      egg('normal-1'),
      egg('normal-2'),
      egg('incubating-1', { incubating: true, hatchRemainingSeconds: 86076, incubatorPlacedAt: 1797433002 }),
      egg('incubating-pending', {
        incubating: true, hatchRemainingSeconds: 86072, incubatorPlacedAt: 1797433002,
        nature: '', voice: 'unknown', labelSource: 'unknown',
      }),
      egg('incubating-chuanwo', { incubating: true, chuanwo: true }),
    ],
  });
  expect(stockEggsOf(state, 'A', 'uid:1').map((item) => item.id)).toEqual(['normal-1', 'normal-2']);
  expect(eggStockCountOf(state, 'A', 'uid:1')).toBe(2);
  expect(pendingEggsOf(state, 'A', 'uid:1').map((item) => item.id)).toEqual(['normal-1', 'normal-2']);
  expect(pendingLabelEggIds(state, 'A', 'uid:1').map((id) => id)).toEqual(['normal-1', 'normal-2']);
  expect(chuanwoEggsOf(state, 'A', 'uid:1')).toEqual([]);
});

test('合成快照回归（pcap 同分布 171 颗，孵化 5 颗）：蛋仓 166；五类 19/27/0/0/125、蛋仓 16/27/0/0/123；搜索命中 1', async () => {
  const { parseBackup } = await import('../../domain/parseBackup');
  const incubating = { rawDetailFields: { '4': [86076], '5': [1797433002], '6': [57600] } };
  const normal = { rawDetailFields: { '4': [0], '5': [0], '6': [28800] } };
  const eggs: Record<string, unknown>[] = [
    // 活动蛋（非异色）19 颗：其中 3 颗在孵化装置（4825/4826/4827），另 16 颗含「钨丝贝贝」3733 一颗。
    ...[4825, 4826, 4827].map((id, index) => ({
      externalEggId: String(id), speciesPetId: [3897, 3891, 3894][index], petName: '孵化中的活动蛋',
      weightGrams: 2100, obtainedAt: '2026-12-15T15:00:00.000Z', sourceType: '活动',
      isOrdinary: false, isShiny: false, ...incubating,
    })),
    ...Array.from({ length: 16 }, (_, index) => ({
      externalEggId: `activity-${index}`, speciesPetId: index === 0 ? 3733 : 3436,
      petName: index === 0 ? '钨丝贝贝' : '柴渣虫', weightGrams: 2100,
      obtainedAt: '2026-12-15T09:03:09.000Z', sourceType: '活动', activityEggType: '活动蛋',
      isOrdinary: false, isShiny: false, ...normal,
    })),
    // 异色蛋 27 颗（赛季异色活动蛋 / 异色活动蛋）。
    ...Array.from({ length: 27 }, (_, index) => ({
      externalEggId: `shiny-${index}`, speciesPetId: 3436, petName: '柴渣虫', weightGrams: 2100,
      obtainedAt: '2026-12-15T09:03:09.000Z', sourceType: '活动',
      activityEggType: index === 0 ? '赛季异色活动蛋' : '异色活动蛋',
      isOrdinary: false, isShiny: true, preciousEggType: 2, ...normal,
    })),
    // 巢穴 / 自产 119 颗：其中 2 颗在孵化装置（4793/4807），其余 117 颗。
    ...[4793, 4807].map((id) => ({
      externalEggId: String(id), speciesPetId: 3062, petName: '小独角兽', weightGrams: 2100,
      obtainedAt: '2026-12-14T06:49:18.000Z', sourceType: '巢穴', isOrdinary: true, isShiny: false, ...incubating,
    })),
    ...Array.from({ length: 117 }, (_, index) => ({
      externalEggId: `nest-${index}`, speciesPetId: 3436, petName: '柴渣虫', weightGrams: 2100,
      obtainedAt: '2026-12-15T09:03:09.000Z', sourceType: '巢穴', isOrdinary: true, isShiny: false, ...normal,
    })),
    // 普通来源 6 颗。
    ...Array.from({ length: 6 }, (_, index) => ({
      externalEggId: `normal-${index}`, speciesPetId: 3436, petName: '柴渣虫', weightGrams: 2100,
      obtainedAt: '2026-12-15T09:03:09.000Z', sourceType: '普通', isOrdinary: true, isShiny: false, ...normal,
    })),
  ];
  expect(eggs).toHaveLength(171);
  const snapshot = parseBackup({
    meta: { type: 'hatch-backup', playerName: '石岚', gameId: 293143, exportedAt: '2026-12-17T15:30:00.000Z' },
    collections: { petBackpack: { items: [] }, eggInventory: { complete: true, eggs } },
  }, 'now');
  expect(snapshot.eggs).toHaveLength(171);
  expect(snapshot.eggs.filter((item) => item.incubating === true)).toHaveLength(5);
  const derived = deriveEggStoreState(emptyEggWorkflow(), [snapshot], 'A');
  // 派生状态本身保留全部 171 颗（孵化蛋只是不进蛋仓），五类 = 活动 19 / 异色 27 / 首领 0 / 珍贵特殊 0 / 普通 125。
  const tierCounts = (list: readonly WorkflowEgg[]) => {
    const counts: Record<string, number> = { activity: 0, shiny: 0, boss: 0, special: 0, ordinary: 0 };
    for (const item of list) counts[eggQualityTierOf(item)] += 1;
    return counts;
  };
  expect(derived.state.eggs).toHaveLength(171);
  expect(tierCounts(derived.state.eggs)).toEqual({ activity: 19, shiny: 27, boss: 0, special: 0, ordinary: 125 });

  const stock = stockEggsOf(derived.state, 'A', 'uid:293143');
  expect(stock).toHaveLength(166);
  expect(eggStockCountOf(derived.state, 'A', 'uid:293143')).toBe(166);
  expect(tierCounts(stock)).toEqual({ activity: 16, shiny: 27, boss: 0, special: 0, ordinary: 123 });
  // 搜索「钨丝贝贝」命中 1 颗（speciesPetId 3733）。
  const wusi = species.find((entry) => entry.name === '钨丝贝贝');
  const hits = stock.filter((item) => (species.find((entry) => entry.gameId === item.eggGameId)?.name ?? '').includes('钨丝贝贝'));
  expect(wusi).toBeTruthy();
  expect(hits).toHaveLength(1);
  expect(hits[0].eggGameId).toBe(3733);
});

/* ---------------- 蛋仓排序（2026-12-18 00:2x 五类口径） ---------------- */

const sortSpecies: SpeciesEntry[] = [
  { key: 'a', gameId: 3001, name: '一号', number: '1', eggGroups: [2] },
  { key: 'b', gameId: 3002, name: '二号', number: '035', eggGroups: [2] },
  { key: 'c', gameId: 3003, name: '三号', number: '2', eggGroups: [2] },
  { key: 'd', gameId: 3004, name: '四号', number: '100', eggGroups: [2] },
  { key: 'e', gameId: 3005, name: '无编号', number: '', eggGroups: [2] },
  { key: 'f', gameId: 3006, name: '六号', number: '50', eggGroups: [2] },
  { key: 'g', gameId: 3007, name: '七号', number: '7', eggGroups: [2] },
];

const sortEggs = [
  egg('ordinary-100', { eggGameId: 3004, provenance: 'self-bred', kind: 'ordinary', obtainedAt: '2026-12-01T00:00:00.000Z' }),
  egg('ordinary-35', { eggGameId: 3002, provenance: 'external', kind: 'ordinary', obtainedAt: '2026-12-04T00:00:00.000Z' }),
  egg('shiny-2', { eggGameId: 3003, provenance: 'external', kind: 'shiny', specialCategory: 'shiny', obtainedAt: '2026-12-02T00:00:00.000Z' }),
  egg('activity-1', { eggGameId: 3001, provenance: 'external', kind: 'special', specialCategory: 'activity', obtainedAt: '2026-12-03T00:00:00.000Z' }),
  egg('shiny-unknown', { eggGameId: 3005, provenance: 'external', kind: 'shiny', specialCategory: 'shiny' }),
  egg('activity-2', { eggGameId: 3001, provenance: 'external', kind: 'special', specialCategory: 'activity', obtainedAt: '2026-12-05T00:00:00.000Z' }),
  egg('boss-50', { eggGameId: 3006, provenance: 'external', kind: 'special', specialCategory: 'boss', obtainedAt: '2026-12-06T00:00:00.000Z' }),
  egg('special-7', { eggGameId: 3007, provenance: 'external', kind: 'special', specialCategory: 'special', obtainedAt: '2026-12-07T00:00:00.000Z' }),
  egg('special-rare', { eggGameId: 3007, provenance: 'external', kind: 'special', specialCategory: 'rare', obtainedAt: '2026-12-08T00:00:00.000Z' }),
];

test('五类品质分档：活动→异色→首领→珍贵精灵蛋（特殊）→普通；活动蛋不混进特殊', () => {
  expect(eggQualityTierOf(sortEggs[0])).toBe('ordinary'); // 巢穴/自产也是普通蛋（可交易）
  expect(eggQualityTierOf(sortEggs[1])).toBe('ordinary');
  expect(eggQualityTierOf(sortEggs[2])).toBe('shiny');
  expect(eggQualityTierOf(sortEggs[3])).toBe('activity');
  expect(eggQualityTierOf(sortEggs[6])).toBe('boss');
  expect(eggQualityTierOf(sortEggs[7])).toBe('special');
  expect(eggQualityTierOf(sortEggs[8])).toBe('special');
  // 异色活动蛋（kind=shiny / specialCategory=shiny）优先归「异色蛋」，不是「活动蛋」。
  expect(eggQualityTierOf(egg('shiny-activity', { kind: 'shiny', specialCategory: 'shiny' }))).toBe('shiny');
  // kind=special 但特殊分类缺失（老数据）归「珍贵精灵蛋（特殊）」，不冒充普通蛋。
  expect(eggQualityTierOf(egg('legacy-special', { kind: 'special' }))).toBe('special');
});

test('品质排序：默认升序 活动→异色→首领→珍贵精灵蛋（特殊）→普通，同档图鉴编号升序；降序整体反转', () => {
  expect(sortStockEggs(sortEggs, sortSpecies, 'quality', 'asc').map((item) => item.id)).toEqual([
    'activity-1', 'activity-2',
    'shiny-2', 'shiny-unknown',
    'boss-50',
    'special-7', 'special-rare',
    'ordinary-35', 'ordinary-100',
  ]);
  expect(sortStockEggs(sortEggs, sortSpecies, 'quality', 'desc').map((item) => item.id)).toEqual([
    'ordinary-100', 'ordinary-35',
    'special-7', 'special-rare',
    'boss-50',
    'shiny-2', 'shiny-unknown',
    'activity-1', 'activity-2',
  ]);
});

test('获取时间排序：按 obtainedAt 升/降序，缺失时间始终排最后', () => {
  expect(sortStockEggs(sortEggs, sortSpecies, 'time', 'asc').map((item) => item.id)).toEqual([
    'ordinary-100', 'shiny-2', 'activity-1', 'ordinary-35', 'activity-2', 'boss-50',
    'special-7', 'special-rare', 'shiny-unknown',
  ]);
  expect(sortStockEggs(sortEggs, sortSpecies, 'time', 'desc').map((item) => item.id)).toEqual([
    'special-rare', 'special-7', 'boss-50', 'activity-2', 'ordinary-35', 'activity-1',
    'shiny-2', 'ordinary-100', 'shiny-unknown',
  ]);
});
