import type { BirthRecord } from '../../shared/birthLog';
import type { EggWorkflowState, WorkflowEgg } from '../../shared/eggWorkflow';

/**
 * 蛋仓本地叠加层（2026-12-07，S30）。
 *
 * 服务端的 `egg-matching` 目前只认 `stock-sync / label / label-many / list`，
 * 还没有「父母 + 串窝 + 生蛋记录回写」这几个动作（S29 服务端另做）。
 * 界面先把这些改动存本地，下一次进页面叠在服务端状态上；服务端上线后换成接口调用，
 * 页面与纯函数不用改。
 *
 * 只存**用户改过的蛋**和**改过/删掉的生蛋记录**，不复制整份状态。
 */
export interface EggStoreOverlay {
  /** 蛋 id → 用户改过的整颗蛋（写回时覆盖同 id）。 */
  eggs: Record<string, WorkflowEgg>;
  /** 生蛋记录 id → 改过的整条记录（目前只有 matchedEggId）。 */
  birthChanged: Record<string, BirthRecord>;
  /** 用户删掉的生蛋记录 id（服务端还没有删记录动作，先本地隐藏）。 */
  birthDeleted: string[];
}

export const EMPTY_OVERLAY: EggStoreOverlay = { eggs: {}, birthChanged: {}, birthDeleted: [] };

const MAX_EGGS = 800;
const MAX_BIRTH = 800;

export function applyEggStoreOverlay(state: EggWorkflowState, overlay: EggStoreOverlay): EggWorkflowState {
  const eggPatch = overlay.eggs;
  const deleted = new Set(overlay.birthDeleted);
  const changed = overlay.birthChanged;
  const eggs = state.eggs.map((egg) => eggPatch[egg.id] ? { ...egg, ...eggPatch[egg.id] } : egg);
  const birthLog = state.birthLog
    ?.filter((record) => !deleted.has(record.id))
    .map((record) => changed[record.id] ? { ...record, ...changed[record.id] } : record);
  const sameEggs = eggs.every((egg, index) => egg === state.eggs[index]);
  const sameBirth = birthLog === state.birthLog ||
    (birthLog !== undefined && state.birthLog !== undefined && birthLog.length === state.birthLog.length &&
      birthLog.every((record, index) => record === state.birthLog![index]));
  if (sameEggs && sameBirth) return state;
  return { ...state, eggs, ...(birthLog ? { birthLog } : {}) };
}

const json = (value: unknown): string => {
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
};

/**
 * 把「用户动作后的 next」与「动作前的 base」对比，合并进上一份 overlay。
 * `base` 是不含 overlay 的派生状态，所以自动标注不会误存成用户改动。
 */
export function mergeEggStoreOverlay(
  previous: EggStoreOverlay,
  base: EggWorkflowState,
  next: EggWorkflowState,
): EggStoreOverlay {
  const eggs = { ...previous.eggs };
  const baseEggs = new Map(base.eggs.map((egg) => [egg.id, egg] as const));
  for (const egg of next.eggs) {
    const before = baseEggs.get(egg.id);
    if (!before) continue;
    if (json(before) === json(egg)) continue;
    eggs[egg.id] = egg;
  }
  const birthChanged = { ...previous.birthChanged };
  const birthDeleted = new Set(previous.birthDeleted);
  const baseBirth = new Map((base.birthLog ?? []).map((record) => [record.id, record] as const));
  const nextBirth = new Map((next.birthLog ?? []).map((record) => [record.id, record] as const));
  for (const record of next.birthLog ?? []) {
    birthDeleted.delete(record.id);
    const before = baseBirth.get(record.id);
    if (!before || json(before) !== json(record)) birthChanged[record.id] = record;
  }
  for (const id of baseBirth.keys()) {
    if (!nextBirth.has(id)) {
      birthDeleted.add(id);
      delete birthChanged[id];
    }
  }
  return {
    eggs: Object.fromEntries(Object.entries(eggs).slice(-MAX_EGGS)),
    birthChanged: Object.fromEntries(Object.entries(birthChanged).slice(-MAX_BIRTH)),
    birthDeleted: [...birthDeleted].slice(-MAX_BIRTH),
  };
}

export function eggStoreOverlayKey(groupId: string, accountId: string): string {
  return `roco.eggStoreOverlay.v1:${groupId}:${accountId}`;
}

function storageOf(): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 读本地叠加层；坏数据 / 旧形状一律退回空，不阻塞页面。 */
export function readEggStoreOverlay(
  key: string,
  storage: Pick<Storage, 'getItem'> | null = storageOf(),
): EggStoreOverlay {
  if (!storage) return EMPTY_OVERLAY;
  try {
    const raw = storage.getItem(key);
    if (!raw) return EMPTY_OVERLAY;
    const parsed = JSON.parse(raw) as Partial<EggStoreOverlay> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY_OVERLAY;
    const eggs = parsed.eggs && typeof parsed.eggs === 'object' && !Array.isArray(parsed.eggs)
      ? Object.fromEntries(Object.entries(parsed.eggs).filter(([, value]) =>
        !!value && typeof value === 'object' && typeof (value as WorkflowEgg).id === 'string'))
      : {};
    const birthChanged = parsed.birthChanged && typeof parsed.birthChanged === 'object' && !Array.isArray(parsed.birthChanged)
      ? Object.fromEntries(Object.entries(parsed.birthChanged).filter(([, value]) =>
        !!value && typeof value === 'object' && typeof (value as BirthRecord).id === 'string'))
      : {};
    const birthDeleted = Array.isArray(parsed.birthDeleted)
      ? parsed.birthDeleted.filter((value): value is string => typeof value === 'string')
      : [];
    return { eggs, birthChanged, birthDeleted };
  } catch {
    return EMPTY_OVERLAY;
  }
}

export function writeEggStoreOverlay(
  key: string,
  overlay: EggStoreOverlay,
  storage: Pick<Storage, 'setItem'> | null = storageOf(),
): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(overlay));
  } catch {
    // 隐私模式 / 配额满：本次仍然生效，只是下次进页面不记得
  }
}

/** 只在测试里用：清掉某个 key，避免用例互相影响。 */
export function clearEggStoreOverlay(key: string, storage: Pick<Storage, 'setItem'> | null = storageOf()): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(EMPTY_OVERLAY));
  } catch {
    // ignore
  }
}
