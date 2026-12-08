import rules from '../data/groupsLegacyStorageKeys.json';

/**
 * 小组下线后的本机残留清理（2026-12-08 S35）。
 *
 * 只处理 **localStorage**：服务端 D1 的组表本轮不动（边界见 `docs/方案-小组清理`）。
 * 键清单在 `src/data/groupsLegacyStorageKeys.json`，脚本 `scripts/cleanup-groups.mjs` 读同一份。
 *
 * 为什么可以清：
 * - 组列表 / 组详情 / 蛋仓 / 蛋仓标注都是**缓存**，服务端仍是唯一真相；
 * - 下次登录拉一次组列表会自动落到第一个组（`useCollectionGroups` 的 applyGroupList），
 *   所以删掉本机偏好不会让有组的用户永远停在空落点；代价只是当次离线首屏看不到缓存。
 *
 * 读到老数据不报错：这里全部 try/catch；各 store 自己的解析也已经是「坏 JSON 当没有」。
 */

export interface LegacyGroupRules {
  version: number;
  exact: readonly string[];
  prefixes: readonly string[];
}

const RULES: LegacyGroupRules = {
  version: rules.version,
  exact: rules.exact,
  prefixes: rules.prefixes,
};

/** 某个 localStorage 键是不是小组留下的。 */
export function isLegacyGroupStorageKey(key: string): boolean {
  return RULES.exact.includes(key) || RULES.prefixes.some((prefix) => key.startsWith(prefix));
}

/** 命中键按「前缀 / 精确键」分批，回执与 dry-run 都按它报数。 */
export interface LegacyGroupBatch {
  /** `exact:<key>` 或 `prefix:<prefix>` */
  rule: string;
  keys: string[];
  bytes: number;
}

export interface LegacyGroupPlan {
  totalKeys: number;
  totalBytes: number;
  batches: LegacyGroupBatch[];
}

/** 可注入的最小 Storage 容量（测试 / 脚本都能用）。 */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

function byteLength(value: string | null): number {
  if (!value) return 0;
  try {
    return new TextEncoder().encode(value).length;
  } catch {
    return value.length;
  }
}

/**
 * 只算不删：列出会命中哪些键、各占多少字节。
 * 读单个键失败（隐私模式 / 配额）只当 0 字节，不影响整体。
 */
export function planLegacyGroupCleanup(storage: Pick<StorageLike, 'length' | 'key' | 'getItem'>): LegacyGroupPlan {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key && isLegacyGroupStorageKey(key)) keys.push(key);
  }
  const batches: LegacyGroupBatch[] = [];
  for (const exact of RULES.exact) {
    const hit = keys.filter((key) => key === exact);
    if (hit.length === 0) continue;
    batches.push({
      rule: `exact:${exact}`,
      keys: hit,
      bytes: hit.reduce((sum, key) => sum + byteLength(safeGet(storage, key)), 0),
    });
  }
  for (const prefix of RULES.prefixes) {
    const hit = keys.filter((key) => key.startsWith(prefix));
    if (hit.length === 0) continue;
    batches.push({
      rule: `prefix:${prefix}`,
      keys: hit,
      bytes: hit.reduce((sum, key) => sum + byteLength(safeGet(storage, key)), 0),
    });
  }
  return {
    totalKeys: keys.length,
    totalBytes: batches.reduce((sum, batch) => sum + batch.bytes, 0),
    batches,
  };
}

function safeGet(storage: Pick<StorageLike, 'getItem'>, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * 按 plan 删；幂等——再跑一次计划里没有键，返回 0。
 * 单个键删失败（隐私模式 / 被其他标签页占用）不抛出，计入 failed。
 */
export interface LegacyCleanupResult {
  removed: string[];
  failed: string[];
}

export function applyLegacyGroupCleanup(
  storage: StorageLike,
  plan: LegacyGroupPlan,
): LegacyCleanupResult {
  const removed: string[] = [];
  const failed: string[] = [];
  for (const batch of plan.batches) {
    for (const key of batch.keys) {
      try {
        storage.removeItem(key);
        removed.push(key);
      } catch {
        failed.push(key);
      }
    }
  }
  return { removed, failed };
}

/** 应用启动时调用一次：算 + 删，失败静默（清缓存不该拦住启动）。 */
export function cleanupLegacyGroupStorage(storage?: StorageLike): LegacyCleanupResult {
  const target = storage ?? (typeof window === 'undefined' ? null : window.localStorage);
  if (!target) return { removed: [], failed: [] };
  try {
    const plan = planLegacyGroupCleanup(target);
    return applyLegacyGroupCleanup(target, plan);
  } catch {
    return { removed: [], failed: [] };
  }
}
