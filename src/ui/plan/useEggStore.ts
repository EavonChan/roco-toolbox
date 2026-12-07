import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EggWorkflowState } from '../../shared/eggWorkflow';
import {
  applyEggStoreOverlay,
  eggStoreOverlayKey,
  mergeEggStoreOverlay,
  readEggStoreOverlay,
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
} {
  const key = useMemo(() => eggStoreOverlayKey(groupId, accountId), [groupId, accountId]);
  const [overlay, setOverlay] = useState<EggStoreOverlay>(() => readEggStoreOverlay(key));
  useEffect(() => {
    writeEggStoreOverlay(key, overlay);
  }, [key, overlay]);
  const state = useMemo(() => applyEggStoreOverlay(base, overlay), [base, overlay]);
  const commit = useCallback((next: EggWorkflowState) => {
    setOverlay((current) => mergeEggStoreOverlay(current, base, next));
  }, [base]);
  return { state, overlay, commit };
}
