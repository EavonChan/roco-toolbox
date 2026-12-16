import rules from '../data/groupsLegacyStorageKeys.json';

/**
 * 小组下线后的本机残留清理（2026-12-08 S35；2026-12-08 P1 修正）。
 *
 * 只处理 **localStorage**：服务端 D1 的组表本轮不动（边界见 `docs/方案-小组清理`）。
 * 键清单在 `src/data/groupsLegacyStorageKeys.json`，脚本 `scripts/cleanup-groups.mjs` 读同一份。
 *
 * **P1 修正（2026-12-08 复审）**：`roco.eggStoreOverlay.v1:*` 曾被误列为小组缓存，
 * 但它是 S30 蛋仓叠加层——用户手动改过的蛋（父母、串窝标记、生蛋记录）**唯一副本**。
 * 现已从清单删除，并由下面的测试守住：清理后 overlay 必须完好。
 *
 * 数据安全（P1 要求）：
 * - 清理前把要删的键值整体写进本机备份键 `roco.groupsCleanupBackup.v1`（可恢复）；
 * - 备份写失败 / 体积超上限 → **不删任何键**，下次启动再试；
 * - 清完写迁移标记 `roco.groupsCleanupDone.v1`；有标记就不再跑，避免重复备份 / 重复删；
 * - `restoreLegacyGroupBackup()` 可一键写回（脚本侧另有文件级 `--restore`）。
 *
 * 为什么这些键可以清：组列表 / 组详情 / 蛋仓 / 接单记忆都是缓存或派生偏好，服务端仍是唯一真相；
 * 下次登录拉一次组列表会自动落到第一个组。**overlay 不在清单里**。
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

/** 备份键：一次清理的全部键值（可被 `restoreLegacyGroupBackup` 写回）。 */
export const GROUP_CLEANUP_BACKUP_KEY = 'roco.groupsCleanupBackup.v1';
/** 迁移标记：写了一次就不再重复清理（值 = 备份时间）。 */
export const GROUP_CLEANUP_MARKER_KEY = 'roco.groupsCleanupDone.v1';
/** 备份超过这个体积就放弃清理（宁可留着旧缓存，也不做无备份删除）。 */
export const GROUP_CLEANUP_MAX_BACKUP_BYTES = 2_000_000;

/** 某个 localStorage 键是不是小组留下的。 */
export function isLegacyGroupStorageKey(key: string): boolean {
  // 硬保险（2026-12-08 P1）：蛋仓叠加层是用户手改数据的唯一副本，任何规则都不许碰。
  if (key.startsWith('roco.eggStore')) return false;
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
  setItem(key: string, value: string): void;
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

/** 备份体（写进 `GROUP_CLEANUP_BACKUP_KEY`）。 */
export interface LegacyGroupBackup {
  version: 1;
  at: string;
  count: number;
  bytes: number;
  entries: Record<string, string>;
}

/** 清理结果：除 removed / failed 外，多一个 status 说明为什么没清（便于测试与回执）。 */
export type LegacyCleanupStatus =
  | 'done'
  | 'skipped-already-done'
  | 'nothing-to-do'
  | 'backup-too-large'
  | 'backup-failed'
  | 'no-storage';

export interface LegacyCleanupResult {
  status: LegacyCleanupStatus;
  /** 本次写下的备份键值；没写备份时为 null */
  backup: LegacyGroupBackup | null;
  removed: string[];
  failed: string[];
}

const EMPTY_RESULT = (status: LegacyCleanupStatus): LegacyCleanupResult => ({
  status,
  backup: null,
  removed: [],
  failed: [],
});

/** 读本机备份（没有 / 坏 JSON 都返回 null，不抛）。 */
export function readLegacyGroupBackup(
  storage: Pick<StorageLike, 'getItem'>,
): LegacyGroupBackup | null {
  const raw = safeGet(storage, GROUP_CLEANUP_BACKUP_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LegacyGroupBackup>;
    if (parsed.version !== 1 || typeof parsed.at !== 'string' || typeof parsed.entries !== 'object' || !parsed.entries) {
      return null;
    }
    return {
      version: 1,
      at: parsed.at,
      count: typeof parsed.count === 'number' ? parsed.count : Object.keys(parsed.entries).length,
      bytes: typeof parsed.bytes === 'number' ? parsed.bytes : 0,
      entries: parsed.entries,
    };
  } catch {
    return null;
  }
}

/**
 * 清理一次。
 *
 * 顺序很重要：**先备份、再删、最后写标记**。
 * 备份失败或太大 → 一个键都不删（status 告诉调用方原因），下次启动重试。
 */
export function cleanupLegacyGroupStorage(
  storage?: StorageLike | null,
  now: () => Date = () => new Date(),
): LegacyCleanupResult {
  const target =
    storage === undefined
      ? typeof window === 'undefined'
        ? null
        : window.localStorage
      : storage;
  if (!target) return EMPTY_RESULT('no-storage');

  // 已迁移过：不再扫描 / 不再写备份
  if (safeGet(target, GROUP_CLEANUP_MARKER_KEY)) return EMPTY_RESULT('skipped-already-done');

  const plan = planLegacyGroupCleanup(target);
  if (plan.totalKeys === 0) {
    markDone(target, now());
    return EMPTY_RESULT('nothing-to-do');
  }

  // 读全部值；读不到就当作空串（仍会备份，恢复后至少键名还在）
  const entries: Record<string, string> = {};
  for (const batch of plan.batches) {
    for (const key of batch.keys) entries[key] = safeGet(target, key) ?? '';
  }
  const bytes = Object.values(entries).reduce((sum, value) => sum + byteLength(value), 0);
  if (bytes > GROUP_CLEANUP_MAX_BACKUP_BYTES) return EMPTY_RESULT('backup-too-large');

  const backup: LegacyGroupBackup = {
    version: 1,
    at: now().toISOString(),
    count: Object.keys(entries).length,
    bytes,
    entries,
  };
  const payload = JSON.stringify(backup);
  if (byteLength(payload) > GROUP_CLEANUP_MAX_BACKUP_BYTES) return EMPTY_RESULT('backup-too-large');

  try {
    // 已有旧备份（上一轮只删了一部分）就并进去，避免重试时丢掉上一轮的键值
    const previous = readLegacyGroupBackup(target);
    if (previous) {
      backup.entries = { ...previous.entries, ...entries };
      backup.count = Object.keys(backup.entries).length;
      backup.at = now().toISOString();
      backup.bytes = Object.values(backup.entries).reduce(
        (sum, value) => sum + byteLength(value),
        0,
      );
    }
    target.setItem(GROUP_CLEANUP_BACKUP_KEY, JSON.stringify(backup));
    if (safeGet(target, GROUP_CLEANUP_BACKUP_KEY) === null) return EMPTY_RESULT('backup-failed');
  } catch {
    // 配额满 / 隐私模式：不删，交给下次
    return EMPTY_RESULT('backup-failed');
  }

  const removed: string[] = [];
  const failed: string[] = [];
  for (const batch of plan.batches) {
    for (const key of batch.keys) {
      try {
        target.removeItem(key);
        removed.push(key);
      } catch {
        failed.push(key);
      }
    }
  }
  // 全部删成功才写标记；有失败就留待下次（备份已合并，重试不会丢值）
  if (failed.length === 0) markDone(target, now());
  return { status: 'done', backup, removed, failed };
}

function markDone(storage: Pick<StorageLike, 'setItem'>, at: Date): void {
  try {
    storage.setItem(GROUP_CLEANUP_MARKER_KEY, at.toISOString());
  } catch {
    // 标记写不进去：下次会再跑一次；备份里已合并，重复清理是幂等的
  }
}

/**
 * 回滚：把备份里的键值写回 localStorage，并删掉迁移标记（下次启动会重新评估）。
 * 返回恢复的键数。备份不存在返回 0。
 */
export function restoreLegacyGroupBackup(
  storage: StorageLike = window.localStorage,
): number {
  const backup = readLegacyGroupBackup(storage);
  if (!backup) return 0;
  let restored = 0;
  for (const [key, value] of Object.entries(backup.entries)) {
    try {
      storage.setItem(key, value);
      restored += 1;
    } catch {
      // 单个键写不回（配额满）：继续尝试其余键
    }
  }
  try {
    storage.removeItem(GROUP_CLEANUP_MARKER_KEY);
  } catch {
    // 标记删不掉也不影响已经写回的数据
  }
  return restored;
}
