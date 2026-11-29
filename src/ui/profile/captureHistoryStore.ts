import { createModuleStore } from '../createModuleStore';

/**
 * 采集历史（2026-11-29，「我的」页 Phase 1）。
 *
 * 口径：
 * - 只保留**最近 10 条**（push 后 slice(0,10)），旧的自动丢；
 * - 存本机 localStorage `roco.captureHistory`，换设备不带；
 * - 每条只是「一次采集的结果摘要」，详细内容（角色 / 背包蛋仓 / 文件）由页面按当前快照补；
 * - 这次只落 store 与展示，还没有在采集完成时写入（Phase 2 接 NativeCollectorPanel / 导入完成）。
 */
export const CAPTURE_HISTORY_KEY = 'roco.captureHistory';
export const CAPTURE_HISTORY_LIMIT = 10;

export type CaptureHistoryKind = '单次' | '持续';

export interface CaptureHistoryEntry {
  id: string;
  /** 采集时间，界面口径 `MM/DD HH:mm` */
  at: string;
  kind: CaptureHistoryKind;
  /** 原包大小（MiB），历史行写 `单次 · 1.1 MiB` */
  sizeMiB: number;
  /** 结果摘要，例如「已导入 · 新增 2 个角色」 */
  result: string;
}

/** push 时 id 可省略：调用方不用自己造，避免同一条被记两次。 */
export type CaptureHistoryInput = Omit<CaptureHistoryEntry, 'id'> & { id?: string };

const isEntry = (value: unknown): value is CaptureHistoryEntry => {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    entry.id !== '' &&
    typeof entry.at === 'string' &&
    entry.at !== '' &&
    (entry.kind === '单次' || entry.kind === '持续') &&
    typeof entry.sizeMiB === 'number' &&
    Number.isFinite(entry.sizeMiB) &&
    entry.sizeMiB >= 0 &&
    typeof entry.result === 'string'
  );
};

/** 读进来的数据一律过这一层：坏字段的单条丢掉，超过 10 条截断。 */
export function parseCaptureHistory(raw: unknown): CaptureHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isEntry).slice(0, CAPTURE_HISTORY_LIMIT);
}

const store = createModuleStore<CaptureHistoryEntry[]>([], {
  persistKey: CAPTURE_HISTORY_KEY,
  migrate: parseCaptureHistory,
});

let seq = 0;

function newId(): string {
  seq += 1;
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${seq}`;
  return `capture-${random}`;
}

export function readCaptureHistory(): CaptureHistoryEntry[] {
  return store.get();
}

export function useCaptureHistory(): CaptureHistoryEntry[] {
  return store.use();
}

/** 新记录放最前；超过 10 条只留最近的 10 条。 */
export function pushCaptureHistory(entry: CaptureHistoryInput): CaptureHistoryEntry {
  const next: CaptureHistoryEntry = { ...entry, id: entry.id ?? newId() };
  store.set([next, ...store.get()].slice(0, CAPTURE_HISTORY_LIMIT));
  return next;
}

export function removeCaptureHistory(id: string): void {
  store.set(store.get().filter((entry) => entry.id !== id));
}

export function clearCaptureHistory(): void {
  store.set([]);
}

/** 测试用：回到空列表（同时清掉 localStorage）。 */
export function resetCaptureHistoryForTest(): void {
  store.set([]);
}
