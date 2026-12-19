import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EggWorkflowState, WorkflowEgg } from '../../shared/eggWorkflow';
import {
  applyEggStoreOverlay,
  clearEggOverlayFields,
  eggStoreOverlayKey,
  mergeEggStoreOverlay,
  readEggStoreOverlay,
  reconcileEggOverlayWithBase,
  writeEggStoreOverlay,
  type EggStoreOverlay,
} from './eggStoreOverlay';

/**
 * 蛋仓本地叠加层（S30）。挂载时读 localStorage，动作后用 `commit(next)` 合并。
 *
 * 调用方保证组件按「小组 + 账号」重新挂载（`EggStockView` 的 StockBody 已有 key），
 * 所以这里不需要处理 key 变化时的读写竞态。
 */
export function useEggStoreOverlay({
  groupId,
  accountId,
  base,
}: {
  groupId: string;
  accountId: string;
  base: EggWorkflowState;
}): {
  state: EggWorkflowState;
  overlay: EggStoreOverlay;
  commit: (next: EggWorkflowState) => void;
  /** 服务端确认后清理本机已同步字段；未同步 / 失败时保留本地结果。 */
  clearEggFields: (eggIds: readonly string[], fields?: readonly string[]) => void;
  /** 服务端响应回来时把已同步字段折叠进 overlay：base 还没追上也不会丢本地显示。 */
  acknowledgeServerEggs: (eggIds: readonly string[], serverEggs: readonly WorkflowEgg[]) => void;
} {
  const key = useMemo(() => eggStoreOverlayKey(groupId, accountId), [groupId, accountId]);
  const [overlay, setOverlay] = useState<EggStoreOverlay>(() => readEggStoreOverlay(key));
  useEffect(() => {
    writeEggStoreOverlay(key, overlay);
  }, [key, overlay]);
  // 服务端 / 快照派生追上本地值后，自动清掉冗余字段，降低旧值压住服务端的窗口。
  useEffect(() => {
    setOverlay((current) => reconcileEggOverlayWithBase(current, base));
  }, [base]);
  const state = useMemo(() => applyEggStoreOverlay(base, overlay), [base, overlay]);
  const commit = useCallback((next: EggWorkflowState) => {
    setOverlay((current) => mergeEggStoreOverlay(current, base, next));
  }, [base]);
  const clearEggFields = useCallback((eggIds: readonly string[], fields?: readonly string[]) => {
    setOverlay((current) => clearEggOverlayFields(current, eggIds, fields));
  }, []);
  const acknowledgeServerEggs = useCallback((
    eggIds: readonly string[],
    serverEggs: readonly WorkflowEgg[],
  ) => {
    const ids = new Set(eggIds);
    const serverById = new Map(serverEggs.map(egg => [egg.id, egg] as const));
    const baseById = new Map(base.eggs.map(egg => [egg.id, egg] as const));
    const fields = ['nature', 'body', 'voice', 'greenNest', 'parents', 'chuanwo', 'labelSource', 'confidence'] as const;
    setOverlay((current) => {
      const eggs = { ...current.eggs };
      let changed = false;
      for (const id of ids) {
        const patch = eggs[id];
        const serverEgg = serverById.get(id);
        if (!patch || !serverEgg) continue;
        const next = { ...patch } as Record<string, unknown>;
        const baseEgg = baseById.get(id);
        let touched = false;
        for (const field of fields) {
          if (!(field in next)) continue;
          const serverValue = (serverEgg as unknown as Record<string, unknown>)[field];
          const baseValue = baseEgg ? (baseEgg as unknown as Record<string, unknown>)[field] : undefined;
          const same = (a: unknown, b: unknown) => {
            try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
          };
          if (same(baseValue, serverValue)) delete next[field];
          else if (serverValue === undefined) delete next[field];
          else next[field] = serverValue;
          touched = true;
        }
        if (!touched) continue;
        changed = true;
        if (Object.keys(next).every(key => key === 'id')) delete eggs[id];
        else eggs[id] = next as (typeof eggs)[string];
      }
      return changed ? { ...current, eggs } : current;
    });
  }, [base]);
  return { state, overlay, commit, clearEggFields, acknowledgeServerEggs };
}
