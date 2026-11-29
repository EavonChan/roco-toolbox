import { createModuleStore } from '../ui/createModuleStore';
import { isNearbyOwnedSession } from './captureOriginStore';

/**
 * 采集历史（2026-11-29，「我的」页 Phase 1 / A 审阅 P1 修正）。
 *
 * 口径：
 * - 只保留 **最近 10 条**（push 后 slice(0,10)），旧的自动丢；
 * - 存本机 localStorage `roco.captureHistory`，换设备不带；
 * - `at` 存 **ISO 时间**，显示时用 {@link formatCaptureStamp} 格式化
 *   （P1-1：之前存的是 `11/28 11:28` 这种展示串，排序与迁移都会坏）；
 * - `status` 是状态机（P1-2），`result` 文案由 {@link captureResultText} 现算，
 *   不再用 `result.startsWith('已导入')` 判断；
 * - `sizeMiB` / `addedRoles` 允许 `null`（P1-3：拿不到就别写 0，界面渲染成「—」）。
 */
export const CAPTURE_HISTORY_KEY = 'roco.captureHistory';
export const CAPTURE_HISTORY_LIMIT = 10;

export type CaptureHistoryKind = '单次' | '持续';
export type CaptureHistoryStatus = 'ok' | 'failed' | 'partial';

export interface CaptureHistoryEntry {
  id: string;
  /** ISO 时间串，例如 `2026-11-29T03:28:00.000Z` */
  at: string;
  kind: CaptureHistoryKind;
  /** 原包大小（MiB）；null = 不知道 */
  sizeMiB: number | null;
  /** 这次新增了几个角色；null = 不知道 */
  addedRoles: number | null;
  status: CaptureHistoryStatus;
}

export type CaptureHistoryInput = Omit<CaptureHistoryEntry, 'id'> & { id?: string };

export interface RecordImportInput {
  /** 采集类型；不传时按采集归属推断（附近发起=持续，其余=单次） */
  kind?: CaptureHistoryKind;
  status: CaptureHistoryStatus;
  sizeMiB?: number | null;
  addedRoles?: number | null;
  /** 采集会话 id（壳里的 fileId），用来判断归属 */
  session?: string | null;
  at?: string;
}

const isNullableNumber = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);

const ISO_PREFIX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const isIsoLike = (value: string): boolean =>
  ISO_PREFIX.test(value) && Number.isFinite(Date.parse(value));

const isEntry = (value: unknown): value is CaptureHistoryEntry => {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    entry.id !== '' &&
    typeof entry.at === 'string' &&
    isIsoLike(entry.at) &&
    (entry.kind === '单次' || entry.kind === '持续') &&
    isNullableNumber(entry.sizeMiB) &&
    isNullableNumber(entry.addedRoles) &&
    (entry.status === 'ok' || entry.status === 'failed' || entry.status === 'partial')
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

/** 测试用：回到空列表。 */
export function resetCaptureHistoryForTest(): void {
  store.set([]);
}

/* ------------------------------------------------------------------ *
 * 展示口径（写入方只给状态，文案由这里算，避免各写各的）
 * ------------------------------------------------------------------ */

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** ISO → `MM/DD HH:mm`（本地时区）；解析不了返回空串，别把原始 ISO 甩到界面上。 */
export function formatCaptureStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** 结果文案（给人看的那一行）。 */
export function captureResultText(
  entry: Pick<CaptureHistoryEntry, 'status' | 'kind' | 'addedRoles'>,
): string {
  if (entry.status === 'failed') return '导入失败';
  if (entry.status === 'partial') return entry.kind === '持续' ? '已保存 · 未导入' : '导入不完整';
  return entry.addedRoles == null ? '已导入并同步' : `已导入 · 新增 ${entry.addedRoles} 个角色`;
}

/** 文件大小文案；不知道就写「—」，不写 0.0。 */
export function captureSizeText(sizeMiB: number | null): string {
  return sizeMiB == null ? '—' : `${sizeMiB.toFixed(1)} MiB`;
}

/** 采集归属 → 历史类型：附近发起的算「持续」，其余算「单次」。 */
export function captureKindOf(session?: string | null): CaptureHistoryKind {
  return isNearbyOwnedSession(session) ? '持续' : '单次';
}

/**
 * 导入完成后写一条历史（A 审阅 §四② 的三个调用点都走这里）：
 * - `autoImportFlow` 的 done / failed 分支；
 * - `NativeCollectorPanel` 手动「解析并导入」成功；
 * - 桌面版「停止并保存」后手动导入成功。
 */
export function recordCaptureImport(input: RecordImportInput): CaptureHistoryEntry {
  return pushCaptureHistory({
    at: input.at ?? new Date().toISOString(),
    kind: input.kind ?? captureKindOf(input.session),
    sizeMiB: input.sizeMiB ?? null,
    addedRoles: input.addedRoles ?? null,
    status: input.status,
  });
}
