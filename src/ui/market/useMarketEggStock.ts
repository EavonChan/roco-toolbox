import { useEffect, useMemo } from 'react';
import { CATALOG_VERSION, species } from '../../data/catalog';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { saveCurrentGroupId } from '../motherGroupStore';
import { useMotherGroups } from '../useMotherGroups';
import { useEggMatching } from '../plan/useEggMatching';
import { useEggStockSync } from '../plan/useEggStockSync';

/**
 * 集市用的蛋仓数据（2026-12-06 第 2 段返工）。
 *
 * **和 `EggStockView` / `EggStockPanel` 是同一份数据**：同样的
 * `useMotherGroups` → 当前组 → `useEggMatching` → `useEggStockSync`，
 * 读的是 `egg-matching` 返回的 `state.eggs`，不再复制第二份蛋。
 * 集市只额外持有「价格 / 订单 / 积分」（`marketStore`）。
 *
 * 组的取法与 `EggStockView` 一致：组列表没回来之前不认组；
 * 本机记住的组不在列表里（退出 / 换号）就回落到第一个。
 */
export interface MarketEggStock {
  accountId: string | null;
  eggs: WorkflowEgg[];
  groupId: string | null;
  groupsLoaded: boolean;
  loading: boolean;
  error: string;
  api: ReturnType<typeof useEggMatching>;
  sync: ReturnType<typeof useEggStockSync>;
  refreshGroups: () => Promise<unknown>;
}

export function useMarketEggStock(snapshots: readonly AccountSnapshot[]): MarketEggStock {
  const snapshotList = useMemo(() => [...snapshots], [snapshots]);
  const mothers = useMotherGroups({ snapshots: snapshotList, species, catalogVersion: CATALOG_VERSION });
  const { accountId, groups, groupsLoaded, currentGroupId, loading: groupsLoading, error: groupsError } = mothers;

  const groupId = useMemo(() => {
    if (!groupsLoaded) return null;
    return groups.find((group) => group.id === currentGroupId)?.id ?? groups[0]?.id ?? null;
  }, [currentGroupId, groups, groupsLoaded]);

  // 有小组但本机没记住：把回落的组记下来，下次进来不用再等列表。
  useEffect(() => {
    if (!accountId || !groupId || groupId === currentGroupId) return;
    saveCurrentGroupId(accountId, groupId);
  }, [accountId, currentGroupId, groupId]);

  const api = useEggMatching(groupId ?? '', accountId ?? '');
  const sync = useEggStockSync({
    api,
    groupId: groupId ?? '',
    me: accountId ?? '',
    snapshots: snapshotList,
  });

  const eggs = useMemo(
    () => (api.data?.state.eggs ?? []).filter((egg) => egg.status !== 'transferred'),
    [api.data],
  );

  return {
    accountId,
    eggs,
    groupId,
    groupsLoaded,
    loading: groupsLoading || api.loading,
    error: groupsError || api.error || '',
    api,
    sync,
    refreshGroups: mothers.refresh,
  };
}
