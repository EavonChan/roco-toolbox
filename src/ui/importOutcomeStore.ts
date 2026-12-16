import { createModuleStore } from './createModuleStore';

/**
 * 一次导入的阶段反馈（2026-10-24 重构任务 6）。
 *
 * - `local`：本机保存（解析 / 合并 / 写入 IndexedDB）
 * - `cloud`：私有云同步（只有开了工具箱身份才会有）
 *
 * 2026-12-08 S35 小组下线：原第三阶段「小组资源是否已更新」与「待结单」整块删除
 * （自动发布到小组、按组结单都随小组一起下线）。
 *
 * 仅内存保存，供「我的」与看板同时展示；云同步的冲突详情仍以 syncNoticeStore 为准。
 */
export interface ImportOutcome {
  operationId: number;
  local: 'idle' | 'importing' | 'saved' | 'failed';
  cloud: 'not-enabled' | 'syncing' | 'synced' | 'failed' | 'conflict';
  message: string | null;
}

const INITIAL: ImportOutcome = {
  operationId: 0,
  local: 'idle',
  cloud: 'not-enabled',
  message: null,
};

const store = createModuleStore<ImportOutcome>(INITIAL);

let counter = 0;

export function useImportOutcome(): ImportOutcome {
  return store.use();
}

export function getImportOutcome(): ImportOutcome {
  return store.get();
}

/** 开始一次导入：返回 operationId，晚到的旧响应不能覆盖它。 */
export function beginImport(): number {
  counter += 1;
  const operationId = counter;
  store.set({ ...INITIAL, operationId, local: 'importing' });
  return operationId;
}

/**
 * 更新一次导入的三阶段结果。两种调用方式（等价，2026-11-29 Phase 1.5 起兼容）：
 * - `updateImportOutcome(operationId, patch)`：常规写法，显式给 operationId；
 * - `updateImportOutcome({ operationId, ...patch })`：把 operationId 放在同一个对象里，
 *   验收用例 / 外部调用更顺手。
 */
export function updateImportOutcome(
  patch: Partial<Omit<ImportOutcome, 'operationId'>> & { operationId: number },
): void;
export function updateImportOutcome(
  operationId: number,
  patch: Partial<Omit<ImportOutcome, 'operationId'>>,
): void;
export function updateImportOutcome(
  first: number | (Partial<Omit<ImportOutcome, 'operationId'>> & { operationId: number }),
  second?: Partial<Omit<ImportOutcome, 'operationId'>>,
): void {
  const operationId = typeof first === 'number' ? first : first.operationId;
  const patch = typeof first === 'number' ? second ?? {} : first;
  const current = store.get();
  // 旧操作的晚到响应直接丢弃：否则会把新一次导入的结果覆盖成旧的
  if (operationId !== current.operationId) return;
  store.set({ ...current, ...patch });
}

export function resetImportOutcomeForTest(): void {
  counter = 0;
  store.set(INITIAL);
}

/** 重置导入数据时把三阶段反馈清回初始，避免页面还挂着上一次导入的成功提示。 */
export function resetImportOutcome(): void {
  store.set(INITIAL);
}
