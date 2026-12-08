import { beforeEach, describe, expect, test } from 'vitest';
import {
  applyLegacyGroupCleanup,
  cleanupLegacyGroupStorage,
  isLegacyGroupStorageKey,
  planLegacyGroupCleanup,
  type StorageLike,
} from './groupsLegacyCleanup';

/** 最小内存 Storage：只给 plan / apply 用到的 4 个方法。 */
function memoryStorage(seed: Record<string, string> = {}): StorageLike & { dump(): Record<string, string> } {
  let data = { ...seed };
  return {
    get length() {
      return Object.keys(data).length;
    },
    key(index) {
      return Object.keys(data)[index] ?? null;
    },
    getItem(key) {
      return key in data ? data[key] : null;
    },
    removeItem(key) {
      delete data[key];
    },
    dump() {
      return { ...data };
    },
  };
}

const GROUP_KEYS = [
  'roco.collectionGroups:acc',
  'roco.collectionGroups.pendingInvite',
  'roco.collectionGroupCache:acc',
  'roco.collectionGroupDetail:acc:g1',
  'roco.collectionGroupDemands:acc:g1',
  'roco.motherGroups:acc',
  'roco.motherGroups.pendingInvite',
  'roco.motherGroupCache:acc',
  'roco.eggStockCache.g1:acc',
  'roco.eggStoreOverlay.v1:g1:acc',
  'roco.demandPick',
  'roco.demandPlacements:acc',
  'roco.demandPlacementChoice:acc',
  'roco.demandCollapsedAccounts',
  'roco.groupTargetCriteria',
];

const OTHER_KEYS = [
  'roco.lastTab',
  'roco.swapView',
  'roco.tourSeen.start',
  'roco.market.v2',
  'roco.homeView',
  'unrelated',
];

const seed = () => {
  const values: Record<string, string> = {};
  for (const key of [...GROUP_KEYS, ...OTHER_KEYS]) values[key] = JSON.stringify({ key });
  return values;
};

describe('小组本机残留清理（2026-12-08 S35）', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage(seed());
  });

  test('键判定：组偏好 / 组缓存 / 蛋仓缓存 / 接单记忆都算，页签与集市不算', () => {
    for (const key of GROUP_KEYS) expect(isLegacyGroupStorageKey(key), key).toBe(true);
    for (const key of OTHER_KEYS) expect(isLegacyGroupStorageKey(key), key).toBe(false);
  });

  test('dry-run：只报数量与字节，不改存储', () => {
    const before = storage.dump();
    const plan = planLegacyGroupCleanup(storage);
    expect(plan.totalKeys).toBe(GROUP_KEYS.length);
    expect(plan.totalBytes).toBeGreaterThan(0);
    expect(plan.batches.length).toBeGreaterThan(0);
    expect(storage.dump()).toEqual(before);
  });

  test('apply：小组键清零，其它键原样保留；再跑一次是 0（幂等）', () => {
    const plan = planLegacyGroupCleanup(storage);
    const result = applyLegacyGroupCleanup(storage, plan);
    expect(result.removed).toHaveLength(GROUP_KEYS.length);
    expect(result.failed).toHaveLength(0);
    expect(planLegacyGroupCleanup(storage).totalKeys).toBe(0);
    for (const key of OTHER_KEYS) expect(storage.getItem(key), key).not.toBeNull();
    // 重复执行不报错、也不再有可删的键
    const second = applyLegacyGroupCleanup(storage, planLegacyGroupCleanup(storage));
    expect(second.removed).toHaveLength(0);
  });

  test('坏 JSON / 读键抛错不影响清理，也不把异常抛给启动流程', () => {
    const broken = memoryStorage({ 'roco.collectionGroups:acc': '{bad json', 'roco.lastTab': 'swap' });
    const original = broken.getItem.bind(broken);
    // 让读「组缓存」时抛错，模拟被禁的存储
    Object.defineProperty(broken, 'getItem', {
      value: (key: string) => {
        if (key === 'roco.collectionGroups:acc') throw new Error('storage disabled');
        return original(key);
      },
    });
    expect(() => cleanupLegacyGroupStorage(broken)).not.toThrow();
    expect(planLegacyGroupCleanup(broken).totalKeys).toBe(0);
    expect(broken.getItem('roco.lastTab')).toBe('swap');
  });

  test('存储为空 / 没有 window 时直接返回 0', () => {
    expect(cleanupLegacyGroupStorage(memoryStorage()).removed).toHaveLength(0);
    expect(planLegacyGroupCleanup(memoryStorage()).totalKeys).toBe(0);
  });
});
