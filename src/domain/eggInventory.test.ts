import { expect, test } from 'vitest';
import { capturedEggKind, inventoryFromSnapshot } from './eggInventory';
import type { AccountSnapshot } from './parseBackup';
import { applyStockSyncAction, emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../shared/eggWorkflow';
import { eggArtCandidates } from '../shared/eggShinyCompat';
import { deriveEggStoreState } from '../ui/plan/eggStoreView';

const snapshot: AccountSnapshot = { accountName: '甲', gameId: 1001, exportedAt: '2026-11-16T00:00:00Z',
  importedAt: '2026-11-16T00:00:01Z', pets: [], eggs: [], eggInventoryComplete: true };

test('real instance IDs and classification survive; ordinary unknown source remains exchangeable', () => {
  const result = inventoryFromSnapshot({ ...snapshot, eggs: [{ petName: '菊花梨', speciesPetId: 3227,
    externalEggId: '887', obtainedAt: '', weightGrams: 0, sourceType: '交换', isOrdinary: true }] }, 'cloud-me');
  expect(result.complete).toBe(true);
  expect(result.eggs[0]).toMatchObject({ id: '["uid:1001","887"]', accountId: 'cloud-me',
    gameAccountKey: 'uid:1001', eggGameId: 3227, provenance: 'external', nature: '', body: 'unknown', kind: 'ordinary' });
});
test('special variants are excluded by every captured signal, not just source text', () => {
  const egg = { petName: '蛋', obtainedAt: '', weightGrams: 0 };
  expect(capturedEggKind({ ...egg, isShiny: true })).toBe('shiny');
  expect(capturedEggKind({ ...egg, preciousEggType: 2 })).toBe('shiny');
  expect(capturedEggKind({ ...egg, specialEggConfId: 15 })).toBe('special');
  expect(capturedEggKind({ ...egg, isOrdinary: false })).toBe('special');
  expect(capturedEggKind(egg)).toBe('ordinary');
});
test('never invents identity or species; incomplete classification cannot erase existing inventory', () => {
  const result = inventoryFromSnapshot({ ...snapshot, eggs: [{ petName: '未知蛋', obtainedAt: '', weightGrams: 10 }] }, 'me');
  expect(result.eggs).toEqual([]);
  expect(result.complete).toBe(false);
  expect(result.unresolvedCount).toBe(1);
});

test('captured 巢穴 source maps to self-bred; 交换 stays external', () => {
  const result = inventoryFromSnapshot({ ...snapshot, eggs: [
    { petName: '菊花梨', speciesPetId: 3227, externalEggId: 'nest-1', obtainedAt: '', weightGrams: 2320, sourceType: '巢穴', isOrdinary: true },
    { petName: '菊花梨', speciesPetId: 3227, externalEggId: 'trade-1', obtainedAt: '', weightGrams: 2320, sourceType: '交换', isOrdinary: true },
  ] }, 'a');
  expect(result.eggs.map((egg) => egg.provenance)).toEqual(['self-bred', 'external']);
});

test('sourceType 全映射：巢穴自产，交换/赠送外部，其余未知', () => {
  const sources = ['巢穴', '交换', '赠送', '普通', '活动', '首领', '特殊'];
  const result = inventoryFromSnapshot({ ...snapshot, eggs: sources.map((sourceType, i) => ({
    petName: '菊花梨', speciesPetId: 3227, externalEggId: `e-${i}`, obtainedAt: '', weightGrams: 2320,
    sourceType, isOrdinary: true,
  })) }, 'a');
  expect(result.eggs.map((egg) => egg.provenance)).toEqual([
    'self-bred', 'external', 'external', 'unknown', 'unknown', 'unknown', 'unknown',
  ]);
});

test('captured egg weight determines its body grade using the game egg thresholds',()=>{
  const result=inventoryFromSnapshot({...snapshot,eggs:[{petName:'菊花梨',speciesPetId:3227,externalEggId:'1',weightGrams:2320,obtainedAt:''},{petName:'菊花梨',speciesPetId:3227,externalEggId:'2',weightGrams:2303,obtainedAt:''}]},'a');
  expect(result.eggs.map(e=>e.body)).toEqual(['满体重','大块头']);
});

test('captured obtained time is forwarded to the stock sync payload',()=>{
  const result=inventoryFromSnapshot({...snapshot,eggs:[{petName:'菊花梨',speciesPetId:3227,externalEggId:'1',weightGrams:2320,obtainedAt:'2026-11-17T22:31:00Z'}]},'a');
  expect(result.eggs[0].obtainedAt).toBe('2026-11-17T22:31:00Z');
});

test('captured egg measurements and concrete unavailable category are forwarded',()=>{
  const result=inventoryFromSnapshot({...snapshot,eggs:[{
    petName:'异色粉粉星',speciesPetId:3198,externalEggId:'2',weightGrams:900,obtainedAt:'2026-11-17T22:31:00Z',
    heightCm:23,isShiny:true,sourceType:'活动',activityEggType:'赛季异色活动蛋',
  }]},'a');
  expect(result.eggs[0]).toMatchObject({
    kind:'shiny', specialCategory:'shiny', heightCm:23, weightGrams:900,
  });
});

test('empty or invalid obtained time is not forwarded as a string',()=>{
  const empty=inventoryFromSnapshot({...snapshot,eggs:[{
    petName:'菊花梨',speciesPetId:3227,externalEggId:'1',weightGrams:2320,obtainedAt:'',
  }]},'a');
  expect(empty.eggs[0].obtainedAt).toBeUndefined();
  const bad=inventoryFromSnapshot({...snapshot,eggs:[{
    petName:'菊花梨',speciesPetId:3227,externalEggId:'2',weightGrams:2320,obtainedAt:'不是时间',
  }]},'a');
  expect(bad.eggs[0].obtainedAt).toBeUndefined();
});

test('孵化装置标记随采集蛋进入 CapturedStockEgg（供蛋仓排除）',()=>{
  const result=inventoryFromSnapshot({...snapshot,eggs:[
    { petName:'小独角兽',speciesPetId:3062,externalEggId:'4793',weightGrams:2100,
      obtainedAt:'2026-12-14T06:49:18.000Z',sourceType:'巢穴',incubating:true,
      hatchRemainingSeconds:86076,incubatorPlacedAt:1797433002 },
    { petName:'柴渣虫',speciesPetId:3436,externalEggId:'4777',weightGrams:2100,
      obtainedAt:'2026-12-12T11:08:58.000Z',sourceType:'巢穴' },
  ]},'a');
  expect(result.eggs[0]).toMatchObject({
    incubating:true,hatchRemainingSeconds:86076,incubatorPlacedAt:1797433002,
  });
  expect(result.eggs[1].incubating).toBeUndefined();
});

/** 2026-12-27 11:04 两颗新采集异色活动蛋（旧解码器 catalog 缺新配置时的真实字段形态）。 */
const rawNewShinyEgg = {
  petName: '', weightGrams: 3746, obtainedAt: '2026-12-27T03:04:10.000Z',
  externalEggId: '4972', instanceId: 4972, speciesPetId: 3121, petConfId: 3121009,
  itemConfId: 420009, sourceType: '活动', isOrdinary: false, isShiny: false,
  activityEggType: '活动蛋', heightCm: 19, quantity: 1,
};

test('新活动蛋配置未入旧 catalog：按已知异色活动蛋 420009/420056 识别为 shiny', () => {
  expect(capturedEggKind(rawNewShinyEgg)).toBe('shiny');
  expect(capturedEggKind({ ...rawNewShinyEgg, externalEggId: '4973', instanceId: 4973,
    speciesPetId: 3234, petConfId: 3234007, itemConfId: 420056, weightGrams: 2914, heightCm: 33 })).toBe('shiny');
});

test('已采集快照里的旧 isShiny=false 异色活动蛋仍归为异色蛋，不丢属性', () => {
  const result = inventoryFromSnapshot({ ...snapshot, gameId: 293143, eggs: [rawNewShinyEgg] }, 'acct');
  expect(result.eggs[0]).toMatchObject({
    id: '["uid:293143","4972"]', eggGameId: 3121, itemConfId: 420009,
    kind: 'shiny', specialCategory: 'shiny', provenance: 'unknown',
    heightCm: 19, weightGrams: 3746, obtainedAt: '2026-12-27T03:04:10.000Z',
  });
});

test('服务端归一化旧行同样按 itemConfId 修复为 shiny', () => {
  const state = applyStockSyncAction(emptyEggWorkflow(), 'acct', {
    gameAccountKey: 'uid:293143', capturedAt: 100, complete: true,
    eggs: [{ ...rawNewShinyEgg, eggGameId: 3121, id: '["uid:293143","4972"]', kind: 'special', specialCategory: 'activity', provenance: 'unknown' }],
  });
  expect(state?.eggs[0]).toMatchObject({ kind: 'shiny', specialCategory: 'shiny' });
});

test('stock-sync 不让旧行的 activity 分类把新识别出的 shiny 降级', () => {
  const legacy = {
    id: '["uid:293143","4972"]', accountId: 'acct', gameAccountKey: 'uid:293143',
    eggGameId: 3121, kind: 'special', specialCategory: 'activity', itemConfId: 420009,
    provenance: 'unknown', labelSource: 'unknown', status: 'available', location: 'bag',
    listed: false, nature: '', body: 'unknown', voice: 'unknown', confidence: 'unknown',
  } as unknown as WorkflowEgg;
  const prev: EggWorkflowState = { ...emptyEggWorkflow(), eggs: [legacy] };
  const state = applyStockSyncAction(prev, 'acct', {
    gameAccountKey: 'uid:293143', capturedAt: 200, complete: true,
    eggs: [{ ...rawNewShinyEgg, eggGameId: 3121, id: '["uid:293143","4972"]', kind: 'shiny', specialCategory: 'shiny', provenance: 'unknown' }],
  });
  expect(state?.eggs.find((egg) => egg.id === '["uid:293143","4972"]')).toMatchObject({ kind: 'shiny', specialCategory: 'shiny' });
});

test('旧云端行即使没有快照叠加，也按兼容规则恢复为异色蛋展示', () => {
  const legacy = {
    id: '["uid:293143","4972"]', accountId: 'acct', gameAccountKey: 'uid:293143',
    eggGameId: 3121, kind: 'special', specialCategory: 'activity', itemConfId: 420009,
    provenance: 'unknown', labelSource: 'unknown', status: 'available', location: 'bag',
    listed: false, nature: '', body: 'unknown', voice: 'unknown', confidence: 'unknown',
  } as unknown as WorkflowEgg;
  const prev: EggWorkflowState = { ...emptyEggWorkflow(), eggs: [legacy] };
  const derived = deriveEggStoreState(prev, [], 'acct');
  expect(derived.state.eggs[0]).toMatchObject({ kind: 'shiny', specialCategory: 'shiny' });
});

test('异色蛋图标：新物品图缺图时用同物种异色蛋图标兜底，普通蛋仍走原图标', () => {
  const ordinary = 'https://patchwiki.biligame.com/images/nrc/normal-3121.png';
  const shiny = eggArtCandidates('shiny', 420009, ordinary);
  expect(shiny[0]).toBe('https://wiki.biligame.com/nrc/Special:Redirect/file/Item_420009.png');
  expect(shiny[1]).toBe('https://wiki.biligame.com/nrc/Special:Redirect/file/Item_150703.png');
  expect(shiny[shiny.length - 1]).toBe(ordinary);
  expect(eggArtCandidates('ordinary', 107048, ordinary)).toEqual([ordinary]);
});
