import { describe, expect, test } from 'vitest';
import type { AccountSnapshot } from './parseBackup';
import { mergeRemoteHomePairs } from './homeRemote';
import type { PatrolParent } from '../shared/eggPatrol';
import type { RemoteHomePairs } from '../shared/homePairs';
import type { OwnedPet } from './types';

const parent = (
  petId: string,
  speciesGameId: number,
  overrides: Partial<PatrolParent> = {},
): PatrolParent => ({
  petId,
  nestId: `nest-${petId}`,
  speciesGameId,
  natureId: 2,
  voiceDb: 100,
  weightKg: 1.389,
  heightCm: 120,
  nestConfigId: 1001072,
  ...overrides,
});

const remoteHome = (overrides: Partial<RemoteHomePairs> = {}): RemoteHomePairs => ({
  uid: '151910',
  accountName: '测试甲',
  capturedAt: '2026-12-19T12:00:00.000Z',
  source: 'rc-ingest',
  pairs: [{
    mother: parent('rc-mother', 3810),
    fathers: [parent('rc-father', 3215, { nestConfigId: 1001071 })],
  }],
  sceneEggs: [{ actorId: 'egg-rc', furnitureGuid: 'nest-rc-mother', npcConfigId: null }],
  ...overrides,
});

const localSnapshot = (capturedAt: string, overrides: Partial<AccountSnapshot> = {}): AccountSnapshot => ({
  accountName: '测试甲',
  gameId: 151910,
  accountKey: 'uid:151910',
  exportedAt: capturedAt,
  importedAt: capturedAt,
  pets: [],
  eggs: [],
  home: {
    schemaVersion: 1,
    gameId: '151910',
    capturedAt,
    homeLevel: 2,
    roomLevel: 3,
    residents: [],
    nests: [],
    layEggCouples: [{ femaleActorId: 'local-mother', maleActorIds: ['local-father'] }],
    sceneEggs: [],
    couplesStale: false,
    snapshotKind: 'full',
  },
  ...overrides,
});

const localPet: OwnedPet = {
  gameId: 3810,
  name: '本机母本',
  captureId: 'capture_151910_500',
  gender: '母',
  nature: '固执',
  voiceDb: 100,
  medalBody: '大块头',
  isShiny: false,
  account: '测试甲',
};

describe('Home 两路来源合并（本机抓包 + 服务端 rc/巡查配窝）', () => {
  test('服务端更新且有效：用服务端配窝/住户/时间/来源，本机背包保留并补合成亲本', () => {
    const local = localSnapshot('2026-12-19T11:00:00.000Z', { pets: [localPet] });
    const merged = mergeRemoteHomePairs([local], [remoteHome()]);
    expect(merged).toHaveLength(1);
    const home = merged[0].home!;
    expect(home.capturedAt).toBe('2026-12-19T12:00:00.000Z');
    expect(home.source).toBe('rc-ingest');
    expect(home.layEggCouples).toEqual([
      { femaleActorId: 'rc-mother', maleActorIds: ['rc-father'] },
    ]);
    expect(home.residents.map((resident) => resident.actorId)).toEqual(['rc-mother', 'rc-father']);
    expect(home.residents[0]).toMatchObject({
      gender: '母',
      baseId: '3810',
      nature: '固执',
      nest: { nestType: 'academy', configId: 1001072 },
    });
    expect(home.nests.some((nest) => nest.nestType === 'academy')).toBe(true);
    expect(home.sceneEggs).toHaveLength(1);
    expect(home.homeLevel).toBe(2);
    expect(home.roomLevel).toBe(3);

    // 本机背包记录不被覆盖；缺的 rc 亲本补一个带声音/性格/高重的合成个体。
    expect(merged[0].pets).toHaveLength(3);
    expect(merged[0].pets[0]).toBe(localPet);
    const mother = merged[0].pets.find((pet) => pet.captureId === 'capture_rc_rc-mother');
    expect(mother).toMatchObject({
      gameId: 3810,
      gender: '母',
      nature: '固执',
      voiceDb: 100,
      medalBody: '大块头',
      account: '测试甲',
    });
    expect(mother?.weightPercent).toBeGreaterThan(0);
    expect(mother?.heightPercent).toBeGreaterThan(0);
  });

  test('本机抓包更新：保留本机家园与抓包时间，不被旧的服务端快照覆盖', () => {
    const local = localSnapshot('2026-12-19T12:30:00.000Z');
    const merged = mergeRemoteHomePairs([local], [remoteHome({ capturedAt: '2026-12-19T12:00:00.000Z' })]);
    expect(merged).toHaveLength(1);
    expect(merged[0].home).toBe(local.home);
    expect(merged[0].home?.capturedAt).toBe('2026-12-19T12:30:00.000Z');
    expect(merged[0].home?.layEggCouples[0].femaleActorId).toBe('local-mother');
    expect(merged[0].pets).toHaveLength(0);
  });

  test('本机没有该账号快照：服务端 rc 配窝也能单独显示（虚拟账号快照只带家园/亲本）', () => {
    const merged = mergeRemoteHomePairs([], [remoteHome({ source: 'patrol' })]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      accountName: '测试甲',
      gameId: 151910,
      accountKey: 'uid:151910',
      eggs: [],
    });
    expect(merged[0].home).toMatchObject({
      capturedAt: '2026-12-19T12:00:00.000Z',
      source: 'patrol',
    });
    expect(merged[0].home?.layEggCouples[0].femaleActorId).toBe('rc-mother');
    expect(merged[0].pets).toHaveLength(2);
  });

  test('本机已有账号但还没有家园记录：用服务端配窝补上', () => {
    const local = localSnapshot('2026-12-19T11:00:00.000Z', { home: undefined });
    const merged = mergeRemoteHomePairs([local], [remoteHome()]);
    expect(merged).toHaveLength(1);
    expect(merged[0].home?.layEggCouples[0].femaleActorId).toBe('rc-mother');
    expect(merged[0].home?.source).toBe('rc-ingest');
    expect(merged[0].pets).toHaveLength(2);
  });

  test('rc 缺声音时不造 0dB 假数据：仍显示住户/配窝，只是没有合成背包个体', () => {
    const remote = remoteHome({
      pairs: [{
        mother: parent('rc-mother', 3810, { voiceDb: null }),
        fathers: [parent('rc-father', 3215, { voiceDb: null })],
      }],
    });
    const merged = mergeRemoteHomePairs([], [remote]);
    expect(merged[0].home?.layEggCouples).toEqual([
      { femaleActorId: 'rc-mother', maleActorIds: ['rc-father'] },
    ]);
    expect(merged[0].home?.residents.map((resident) => resident.actorId)).toEqual(['rc-mother', 'rc-father']);
    expect(merged[0].pets).toHaveLength(0);
  });

  test('无远程数据时原样返回本机快照（离线/未登录回退）', () => {
    const local = localSnapshot('2026-12-19T11:00:00.000Z');
    const merged = mergeRemoteHomePairs([local], []);
    expect(merged).toEqual([local]);
    expect(merged[0]).toBe(local);
  });
});
