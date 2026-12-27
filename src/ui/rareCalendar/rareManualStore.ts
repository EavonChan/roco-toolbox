import { useSyncExternalStore } from 'react';
import type { RareManualEntry } from '../../domain/rareCalendar';

/**
 * 玩家自己加进「珍稀刷新日历」的记录（异色：勾选采集记录 / 手动选日期 + 精灵）。
 * 存在本机 localStorage，不参与云同步；键名带版本号，结构变化时好迁移。
 */
const STORAGE_KEY = 'roco.rareCalendar.manual.v1';

let cache: RareManualEntry[] | null = null;
const listeners = new Set<() => void>();

const isEntry = (value: unknown): value is RareManualEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string'
    && typeof item.account === 'string'
    && typeof item.petName === 'string'
    && typeof item.occurredAt === 'string'
    && Number.isFinite(Date.parse(item.occurredAt))
  );
};

function readStorage(): RareManualEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

function persist(next: RareManualEntry[]): void {
  cache = next;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 存满 / 无痕模式：内存里仍然生效，只是下次打开不保留
  }
  listeners.forEach((listener) => listener());
}

export function getManualEntries(): RareManualEntry[] {
  if (cache === null) cache = readStorage();
  return cache;
}

export function subscribeManualEntries(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addManualEntries(entries: readonly RareManualEntry[]): void {
  if (entries.length === 0) return;
  const existing = getManualEntries();
  const linked = new Set(existing.map((e) => e.linkedCaptureId).filter(Boolean));
  const fresh = entries.filter((e) => !e.linkedCaptureId || !linked.has(e.linkedCaptureId));
  if (fresh.length === 0) return;
  persist([...existing, ...fresh]);
}

export function removeManualEntry(id: string): void {
  const existing = getManualEntries();
  const next = existing.filter((e) => e.id !== id);
  if (next.length !== existing.length) persist(next);
}

/** 测试用：清掉缓存后按当前 localStorage 重读。 */
export function resetManualEntriesCache(): void {
  cache = null;
}

export function useManualEntries(): RareManualEntry[] {
  return useSyncExternalStore(subscribeManualEntries, getManualEntries, getManualEntries);
}

export function newRareEntryId(prefix: 'picked' | 'manual'): string {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}:${rand}`;
}
