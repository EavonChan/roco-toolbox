import { beforeEach, describe, expect, test } from 'vitest';
import {
  GROUP_CLEANUP_BACKUP_KEY,
  GROUP_CLEANUP_MARKER_KEY,
  cleanupLegacyGroupStorage,
  isLegacyGroupStorageKey,
  planLegacyGroupCleanup,
  readLegacyGroupBackup,
  restoreLegacyGroupBackup,
  type StorageLike,
} from './groupsLegacyCleanup';

/** 最小内存 Storage（含 setItem，模拟 localStorage 的备份键）。 */
function memoryStorage(
  seed: Record<string, string> = {},
  options: { failSetItem?: boolean } = {},
): StorageLike & { dump(): Record<string, string> } {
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
    setItem(key, value) {
      if (options.failSetItem) throw new Error('QuotaExceededError');
      data[key] = value;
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
  'roco.demandPick',
  'roco.demandPlacements:acc',
  'roco.demandPlacementChoice:acc',
  'roco.demandCollapsedAccounts',
  'roco.groupTargetCriteria',
];

/** S30 蛋仓叠加层：用户手改的蛋 / 父母 / 串窝 / 生蛋记录，唯一副本，绝不能删。 */
const OVERLAY_KEYS = [
  'roco.eggStoreOverlay.v1:g1:acc',
  'roco.eggStoreOverlay.v1:g2:acc',
];

const OTHER_KEYS = ['roco.lastTab', 'roco.swapView', 'roco.tourSeen.start', 'roco.market.v2', 'unrelated'];

const seed = () => {
  const values: Record<string, string> = {};
  for (const key of [...GROUP_KEYS, ...OVERLAY_KEYS, ...OTHER_KEYS]) {
    values[key] = JSON.stringify({ key });
  }
  return values;
};

describe('小组本机残留清理（2026-12-08 S35 / P1）', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage(seed());
  });

  test('overlay 不算小组键：eggStoreOverlay 不在清单里', () => {
    for (const key of OVERLAY_KEYS) expect(isLegacyGroupStorageKey(key), key).toBe(false);
    for (const key of GROUP_KEYS) expect(isLegacyGroupStorageKey(key), key).toBe(true);
    for (const key of OTHER_KEYS) expect(isLegacyGroupStorageKey(key), key).toBe(false);
  });

  test('dry-run：只报数量与字节，不改存储', () => {
    const before = storage.dump();
    const plan = planLegacyGroupCleanup(storage);
    expect(plan.totalKeys).toBe(GROUP_KEYS.length);
    expect(plan.totalBytes).toBeGreaterThan(0);
    expect(storage.dump()).toEqual(before);
  });

  test('清理后：小组键没了，overlay 与其它键完好', () => {
    const result = cleanupLegacyGroupStorage(storage);
    expect(result.status).toBe('done');
    expect(result.removed).toHaveLength(GROUP_KEYS.length);
    expect(result.failed).toHaveLength(0);
    // P1 核心：用户手改的蛋（唯一副本）必须原样还在
    for (const key of OVERLAY_KEYS) expect(storage.getItem(key), key).not.toBeNull();
    for (const key of OTHER_KEYS) expect(storage.getItem(key), key).not.toBeNull();
    // 小组键清零、迁移标记写入
    expect(planLegacyGroupCleanup(storage).totalKeys).toBe(0);
    expect(storage.getItem(GROUP_CLEANUP_MARKER_KEY)).toBeTruthy();
  });

  test('清理前先写备份：备份里是删掉的键值，可一键恢复', () => {
    const result = cleanupLegacyGroupStorage(storage);
    const backup = readLegacyGroupBackup(storage);
    expect(backup).not.toBeNull();
    expect(result.backup?.count).toBe(GROUP_KEYS.length);
    expect(Object.keys(backup!.entries).sort()).toEqual([...GROUP_KEYS].sort());
    expect(backup!.entries['roco.collectionGroups:acc']).toContain('collectionGroups:acc');

    const restored = restoreLegacyGroupBackup(storage);
    expect(restored).toBe(GROUP_KEYS.length);
    for (const key of GROUP_KEYS) expect(storage.getItem(key), key).not.toBeNull();
    expect(storage.getItem(GROUP_CLEANUP_MARKER_KEY)).toBeNull();
  });

  test('有迁移标记时不再跑第二遍（不重复备份 / 不重复删）', () => {
    cleanupLegacyGroupStorage(storage);
    const backupAfterFirst = storage.getItem(GROUP_CLEANUP_BACKUP_KEY);
    // 人为塞回一个组键，模拟后来又被写入
    storage.setItem('roco.collectionGroups:acc', '{"mode":"group"}');

    const second = cleanupLegacyGroupStorage(storage);
    expect(second.status).toBe('skipped-already-done');
    expect(second.removed).toHaveLength(0);
    // 不重写备份；塞回的键也不动（下次启动仍会跳过）
    expect(storage.getItem(GROUP_CLEANUP_BACKUP_KEY)).toBe(backupAfterFirst);
    expect(storage.getItem('roco.collectionGroups:acc')).not.toBeNull();
  });

  test('备份写不进去就不删任何键（宁可留旧缓存，也不做无备份删除）', () => {
    const locked = memoryStorage(seed(), { failSetItem: true });
    const result = cleanupLegacyGroupStorage(locked);
    expect(result.status).toBe('backup-failed');
    expect(result.removed).toHaveLength(0);
    expect(locked.getItem('roco.collectionGroups:acc')).not.toBeNull();
    expect(locked.getItem(GROUP_CLEANUP_MARKER_KEY)).toBeNull();
  });

  test('备份超过上限也不删，交给下次', () => {
    const huge = memoryStorage({ 'roco.collectionGroups:acc': 'x'.repeat(2_100_000) });
    const result = cleanupLegacyGroupStorage(huge);
    expect(result.status).toBe('backup-too-large');
    expect(huge.getItem('roco.collectionGroups:acc')).not.toBeNull();
    expect(huge.getItem(GROUP_CLEANUP_MARKER_KEY)).toBeNull();
  });

  test('没有可清的键也写标记，之后不再扫描', () => {
    const clean = memoryStorage({ 'roco.lastTab': 'swap' });
    expect(cleanupLegacyGroupStorage(clean).status).toBe('nothing-to-do');
    expect(clean.getItem(GROUP_CLEANUP_MARKER_KEY)).toBeTruthy();
    expect(cleanupLegacyGroupStorage(clean).status).toBe('skipped-already-done');
  });

  test('备份 JSON 坏掉：读回 null，不抛；清理照常进行', () => {
    storage.setItem(GROUP_CLEANUP_BACKUP_KEY, '{bad json');
    expect(readLegacyGroupBackup(storage)).toBeNull();
    expect(() => cleanupLegacyGroupStorage(storage)).not.toThrow();
    expect(storage.getItem('roco.collectionGroups:acc')).toBeNull();
  });

  test('没有 storage 时返回 no-storage，不抛', () => {
    expect(cleanupLegacyGroupStorage(null).status).toBe('no-storage');
  });

  test('真实浏览器 localStorage 里 overlay 也绝不会被扫到', () => {
    // 直接跑一遍 plan，名字里带 eggStore 的键不应出现在任何批次
    const plan = planLegacyGroupCleanup(storage);
    const keys = plan.batches.flatMap((batch) => batch.keys);
    expect(keys.some((key) => key.startsWith('roco.eggStore'))).toBe(false);
  });
});
