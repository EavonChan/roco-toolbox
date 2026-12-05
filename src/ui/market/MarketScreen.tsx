import { useEffect, useMemo } from 'react';
import { readAccountId } from '../../api/session';
import { MarketPage } from './MarketPage';
import { ensureMarketReady, marketStore } from './marketStore';

/**
 * 集市页的接线（2026-12-06，第 2 段：本地状态）。
 *
 * 账号取本机登录态；没登录时用本地占位账号（集市先能用，服务端落地后再要求登录）。
 * 首次进入补初始分（只发一次），开发环境再铺演示挂单（见 `marketDemo`）。
 */
export function MarketScreen() {
  const me = useMemo(() => readAccountId() ?? 'local', []);
  const data = marketStore.use();

  useEffect(() => {
    const current = marketStore.get();
    const next = ensureMarketReady(current, me, Date.now());
    if (next !== current) marketStore.set(next);
  }, [data, me]);

  return (
    <div className="mx-auto max-w-md p-3">
      <MarketPage
        data={data}
        me={me}
        now={Date.now()}
        onChange={(next) => marketStore.set(next)}
      />
    </div>
  );
}
