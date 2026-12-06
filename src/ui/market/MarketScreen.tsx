import { useEffect } from 'react';
import type { AccountSnapshot } from '../../domain/parseBackup';
import { Button } from '../primitives/Button';
import { CARD } from '../primitives/styles';
import { MarketPage } from './MarketPage';
import { ensureMarketReady, marketStore } from './marketStore';
import { useMarketEggStock } from './useMarketEggStock';

/**
 * 集市页接线（2026-12-06 第 2 段返工）。
 *
 * 蛋来自蛋仓同一份数据（`useMarketEggStock`），本地 store 只放价格 / 订单 / 积分。
 * 蛋仓「挂出」用同一个 action：`api.mutate({type:'list', id, listed})`。
 */
export function MarketScreen({ snapshots }: { snapshots: readonly AccountSnapshot[] }) {
  const stock = useMarketEggStock(snapshots);
  const data = marketStore.use();
  const accountId = stock.accountId;

  useEffect(() => {
    if (!accountId) return;
    const current = marketStore.get();
    const next = ensureMarketReady(current, accountId, Date.now());
    if (next !== current) marketStore.set(next);
  }, [data, accountId]);

  const toggleListed = async (eggId: string, listed: boolean): Promise<void> => {
    await stock.api.mutate({ type: 'list', id: eggId, listed });
  };

  if (!accountId) {
    return (
      <div className="mx-auto max-w-md p-3">
        <section className={CARD} data-testid="market-need-account">
          <p className="text-xs text-slate-600">集市跟着蛋仓走：先登录后才有蛋和积分。</p>
        </section>
      </div>
    );
  }

  if (!stock.groupId && stock.groupsLoaded) {
    return (
      <div className="mx-auto max-w-md p-3">
        <section className={CARD} data-testid="market-need-group">
          <p className="text-xs text-slate-600">蛋仓按小组同步：先加入一个小组，集市才有蛋可挂。</p>
        </section>
      </div>
    );
  }

  if (!stock.api.data) {
    return (
      <div className="mx-auto max-w-md p-3">
        <section className={CARD} data-testid="market-loading">
          <p className="text-xs text-slate-600">
            {stock.error || (stock.loading ? '正在读取蛋仓…' : '蛋仓还没读出来，请稍后重试。')}
          </p>
          {!stock.loading || stock.error ? (
            <Button
              size="sm"
              className="mt-2"
              onClick={() => void (stock.groupId ? stock.api.refresh() : stock.refreshGroups())}
            >
              重试
            </Button>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md p-3">
      {stock.sync.syncError ? (
        <div role="alert" className="mb-2 flex items-center justify-between rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          <span className="min-w-0 flex-1 truncate">{`蛋仓同步失败：${stock.sync.syncError}`}</span>
          <Button size="sm" variant="text" disabled={stock.api.busy} onClick={() => stock.sync.retrySync()}>
            重试同步
          </Button>
        </div>
      ) : null}
      <MarketPage
        data={data}
        eggs={stock.eggs}
        me={accountId}
        now={Date.now()}
        busy={stock.api.busy}
        onChange={(next) => marketStore.set(next)}
        onToggleListed={toggleListed}
      />
    </div>
  );
}
