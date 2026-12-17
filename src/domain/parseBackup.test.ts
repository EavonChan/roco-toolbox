import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseBackup } from './parseBackup';

const fixturePath = resolve(process.cwd(), 'src/domain/__fixtures__/backup-sample.json');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));

describe('parseBackup', () => {
  test('uses real reliable inventory counters; partial and unknown entries never erase stock', () => {
    const capture = (extra: Record<string,unknown>) => parseBackup({ meta:{type:'hatch-backup',gameId:1}, collections:{petBackpack:{items:[]},eggInventory:{declaredCount:0,receivedCount:0,decodedCount:0,unrecognizedCount:0,skippedCount:0,countReliable:true,eggs:[],...extra}}},'now');
    expect(capture({}).eggInventoryComplete).toBe(true);
    expect(capture({declaredCount:2,receivedCount:1}).eggInventoryComplete).toBe(false);
    expect(capture({countReliable:false}).eggInventoryComplete).toBe(false);
    expect(capture({unrecognizedCount:1}).eggInventoryComplete).toBe(false);
  });
  test('蛋仓保留实例、物种、来源与不可赠送分类证据，不把缺失属性补成已知', () => {
    const snapshot = parseBackup({ meta: { type: 'hatch-backup', gameId: 1001 },
      collections: { petBackpack: { items: [] }, eggInventory: { complete: true, eggs: [{
        externalEggId: '9007199254740993', instanceId: 88, speciesPetId: 3227, petConfId: 3227001,
        petName: '菊花梨', weightGrams: 120, obtainedAt: '2026-11-16', sourceType: '交换',
        isOrdinary: true, isShiny: false, preciousEggType: 0, nature: '固执', voiceDb: 100,
        specialEggConfId: 0, heightCm: 10, quantity: 1,
      }, { petName: '特殊蛋', isShiny: true, isOrdinary: false, preciousEggType: 2 }] } } }, 'now');
    expect(snapshot.eggInventoryComplete).toBe(true);
    expect(snapshot.eggs[0]).toMatchObject({ externalEggId: '9007199254740993', speciesPetId: 3227,
      sourceType: '交换', isOrdinary: true, isShiny: false, nature: '固执', voiceDb: 100 });
    expect(snapshot.eggs[1]).toMatchObject({ isShiny: true, isOrdinary: false, preciousEggType: 2 });
    expect(snapshot.eggs[1].nature).toBeUndefined();
    expect(snapshot.eggs[1].externalEggId).toBeUndefined();
  });
  test('旧采集器 JSON 缺体型奖牌时，用精确成体体重恢复布灵母本；不使用舍入百分位猜判', () => {
    const items = [
      { speciesPetId: 3775, name: '布灵', gender: '母', voiceDb: 100, isShiny: true, medalBody: '', weightGrams: 2862 },
      { speciesPetId: 3775, name: '布灵', medalBody: '', weightGrams: 2861, weightPercent: 98 },
      { speciesPetId: 3775, name: '布灵', medalBody: '', weightKg: 1.038 },
      { speciesPetId: 3775, name: '布灵', medalBody: '', weightPercent: 100 },
      { speciesPetId: 3775, name: '布灵', medalBody: '小不点', weightGrams: 2862 },
    ];
    const parsed = parseBackup({ meta: { type: 'hatch-backup', gameId: 1001 }, collections: { petBackpack: { items } } }, 'now');
    expect(parsed.pets.map((pet) => pet.medalBody)).toEqual(['大块头', '', '小不点', '', '小不点']);
  });

  test('身高百分位按图鉴身高区间换算（100% / 0% / 中间）；缺身高时留空', () => {
    const items = [
      { speciesPetId: 3200, name: '机械方方', heightCm: 60 },
      { speciesPetId: 3200, name: '机械方方', heightCm: 42 },
      { speciesPetId: 3200, name: '机械方方', heightCm: 51 },
      { speciesPetId: 3200, name: '机械方方' },
      { speciesPetId: 3200, name: '机械方方', heightCm: 42, heightPercent: 100 },
    ];
    const parsed = parseBackup(
      { meta: { type: 'hatch-backup', gameId: 1001 }, collections: { petBackpack: { items } } },
      'now',
    );
    expect(parsed.pets.map((pet) => pet.heightPercent)).toEqual([100, 0, 50, undefined, 100]);
  });

  test('正常解析：账号名、精灵数、字段、蛋仓', () => {
    const snapshot = parseBackup(fixture, '2026-09-26T00:00:00.000Z');
    expect(snapshot.accountName).toBe('测试甲');
    expect(snapshot.gameId).toBe(1000001);
    expect(snapshot.exportedAt).toBe('2026-09-25T12:38:43.262Z');
    expect(snapshot.importedAt).toBe('2026-09-26T00:00:00.000Z');
    expect(snapshot.pets).toHaveLength(5);

    const first = snapshot.pets[0];
    expect(first.gameId).toBe(3200);
    expect(first.gender).toBe('母');
    expect(first.nature).toBe('大胆');
    expect(first.voiceDb).toBe(100);
    expect(first.medalBody).toBe('大块头');
    expect(first.weightPercent).toBe(98.4);
    expect(first.isShiny).toBe(true);
    expect(first.account).toBe('测试甲');

    expect(snapshot.eggs).toHaveLength(2);
    expect(snapshot.eggs[0].petName).toBe('鸭吉吉_等一等鸭');
    expect(snapshot.eggs[0].weightGrams).toBe(6194);
  });

  test('缺少 collections.petBackpack.items 时抛出可读错误', () => {
    const bad = { meta: { type: 'hatch-backup' }, collections: { petBackpack: {} } };
    expect(() => parseBackup(bad, 'now')).toThrow(/有效的抓包备份文件/);
  });

  test('meta.type 不是 hatch-backup 时抛出可读错误', () => {
    const bad = { meta: { type: 'other' }, collections: { petBackpack: { items: [] } } };
    expect(() => parseBackup(bad, 'now')).toThrow(/hatch-backup/);
  });

  test('rawProtocol 不进入结果', () => {
    const snapshot = parseBackup(fixture, 'now');
    expect(JSON.stringify(snapshot)).not.toContain('rawProtocol');
    expect(JSON.stringify(snapshot)).not.toContain('runtime-should-be-dropped');
  });

  test('家园场景随抓包进入快照：住户、小窝、实际配对、地上的蛋', () => {
    const snapshot = parseBackup(
      {
        meta: {
          type: 'hatch-backup',
          gameId: 1001,
          captureHome: {
            gameId: '1001',
            capturedAt: '2026-10-27T00:00:00.000Z',
            homeLevel: 2,
            roomLevel: 3,
            couplesStale: false,
            snapshotKind: 'full',
            residents: [
              {
                instanceId: '11',
                baseId: '22',
                furnitureGuid: '88',
                actorId: '77',
                name: '母本甲',
                gender: '母',
                nature: '固执',
                nest: { furnitureGuid: '88', configId: 1001072, nestType: 'academy', nestName: '学院小窝' },
              },
              { instanceId: '', baseId: '0', furnitureGuid: '', actorId: '', name: '坏条目' },
            ],
            nests: [{ furnitureGuid: '88', configId: 1001072, nestType: 'academy', nestName: '学院小窝', residentIds: ['11'] }],
            layEggCouples: [{ femaleActorId: '77', maleActorIds: ['78'] }],
            sceneEggs: [{ actorId: '99', furnitureGuid: '88', npcConfigId: 301 }],
          },
        },
        collections: { petBackpack: { items: [] } },
      },
      'now',
    );

    expect(snapshot.home?.homeLevel).toBe(2);
    expect(snapshot.home?.residents).toHaveLength(1);
    expect(snapshot.home?.residents[0]).toMatchObject({
      instanceId: '11',
      name: '母本甲',
      gender: '母',
      nest: { nestType: 'academy', nestName: '学院小窝' },
    });
    expect(snapshot.home?.nests[0].residentIds).toEqual(['11']);
    expect(snapshot.home?.layEggCouples).toEqual([{ femaleActorId: '77', maleActorIds: ['78'] }]);
    expect(snapshot.home?.sceneEggs).toEqual([{ actorId: '99', furnitureGuid: '88', npcConfigId: 301 }]);
  });

  test('增量快照只有配对 / 地上的蛋时也保留 home', () => {
    const snapshot = parseBackup(
      {
        meta: {
          type: 'hatch-backup',
          gameId: 1001,
          captureHome: {
            gameId: '1001',
            capturedAt: '2026-10-27T00:00:00.000Z',
            snapshotKind: 'delta',
            residents: [],
            nests: [],
            layEggCouples: [{ femaleActorId: '77', maleActorIds: ['78'] }],
            sceneEggs: [{ actorId: '99', furnitureGuid: '88' }],
            couplesStale: false,
          },
        },
        collections: { petBackpack: { items: [] } },
      },
      'now',
    );
    expect(snapshot.home?.snapshotKind).toBe('delta');
    expect(snapshot.home?.layEggCouples).toHaveLength(1);
    expect(snapshot.home?.sceneEggs).toHaveLength(1);
  });

  test('没有家园字段时不生成 home', () => {
    expect(parseBackup(fixture, 'now').home).toBeUndefined();
  });

  test('保留盒子位置字段；缺失时返回 undefined', () => {
    const snapshot = parseBackup(fixture, 'now');
    const first = snapshot.pets[0];
    expect(first.boxGroup).toBe('盒子01');
    expect(first.boxNumber).toBe(1);
    expect(first.slotOrder).toBeUndefined();
    expect(snapshot.pets[3].slotOrder).toBe(3);
  });

  test('保留抓包唯一编号 captureId（缺字段时为 undefined）', () => {
    const snapshot = parseBackup(fixture, 'now');
    // 靠它精确判断「这次新抓了哪些」，所以不能丢
    expect(snapshot.pets.map((p) => p.captureId)).toEqual([
      'capture_1000001_715',
      'capture_1000001_716',
      'capture_1000001_717',
      'capture_1000001_718',
      'capture_1000001_719',
    ]);

    const withoutId = JSON.parse(JSON.stringify(fixture));
    delete withoutId.collections.petBackpack.items[1].id;
    const parsed = parseBackup(withoutId, 'now');
    expect(parsed.pets[1].captureId).toBeUndefined();
    expect(parsed.pets[0].captureId).toBe('capture_1000001_715');
  });

  test('缺 name 的精灵条目被丢弃（与备份导入保持同一清洗口径）', () => {
    const raw = {
      meta: { type: 'hatch-backup', playerName: '甲', gameId: 1 },
      collections: {
        petBackpack: {
          items: [{ speciesPetId: 3200 }, { speciesPetId: 3201, name: '机械方方' }],
        },
      },
    };
    const snapshot = parseBackup(raw, 'now');

    // 没有 name 就没有可读标识，领域逻辑全部失明 → 直接丢弃，而不是留一只空名精灵
    expect(snapshot.pets.map((p) => p.name)).toEqual(['机械方方']);
  });

  test('抓包导入保留三维原始字段：rawFields 只留 bytes["14"]，别的协议字段不存', () => {
    const rawHex = '0a023800120238081a023809220238002a0238003202380a';
    const raw = {
      meta: { type: 'hatch-backup', playerName: '甲', gameId: 1 },
      collections: {
        petBackpack: {
          items: [
            {
              speciesPetId: 3200,
              name: '机械方方',
              rawFields: {
                int: { '1': [42] },
                bytes: { '1': ['aabb'], '14': [rawHex] },
                fieldCount: 3,
                occurrences: 1,
                source: { from: 'pcap' },
              },
            },
            // 采集器老版本只给 raw 协议、没给 individualBonuses → 靠 rawFields 兜底解出三维
            { speciesPetId: 3200, name: '机械方方', rawFields: { bytes: { '14': [rawHex] } } },
            { speciesPetId: 3200, name: '机械方方', rawFields: {} },
          ],
        },
      },
    };
    const parsed = parseBackup(raw, 'now');

    // 原始 hex 留着：以后解码规则改进了还能重新解，不必重抓
    expect(parsed.pets[0].rawFields).toEqual({ bytes: { '14': [rawHex] } });
    expect(parsed.pets[0].individualBonuses).toEqual([
      { name: '物攻', value: 8 },
      { name: '魔攻', value: 9 },
      { name: '速度', value: 10 },
    ]);
    expect(parsed.pets[1].rawFields).toEqual({ bytes: { '14': [rawHex] } });
    // 没有 field 14 就不写空壳字段
    expect(parsed.pets[2].rawFields).toBeUndefined();
  });

  test('孵化装置标记：rawDetailFields[4] 剩余秒 / [5] 放入时间带进 BackupEgg；0 不算孵化', () => {
    const snapshot = parseBackup({
      meta: { type: 'hatch-backup', gameId: 1001 },
      collections: {
        petBackpack: { items: [] },
        eggInventory: {
          complete: true,
          eggs: [
            {
              petName: '小独角兽', speciesPetId: 3062, externalEggId: '4793', weightGrams: 2000,
              obtainedAt: '2026-12-14T06:49:18.000Z', sourceType: '巢穴',
              rawDetailFields: { '4': [86076], '5': [1797433002], '6': [57600] },
            },
            {
              petName: '柴渣虫', speciesPetId: 3436, externalEggId: '4777', weightGrams: 2000,
              obtainedAt: '2026-12-12T11:08:58.000Z', sourceType: '巢穴',
              rawDetailFields: { '4': [0], '5': [0], '6': [28800] },
            },
          ],
        },
      },
    }, 'now');
    expect(snapshot.eggs[0]).toMatchObject({
      incubating: true, hatchRemainingSeconds: 86076, incubatorPlacedAt: 1797433002,
    });
    expect(snapshot.eggs[1].incubating).toBeUndefined();
    expect(snapshot.eggs[1].hatchRemainingSeconds).toBeUndefined();
    expect(snapshot.eggs[1].incubatorPlacedAt).toBeUndefined();
  });
});
