import { useEffect, useMemo, useState } from 'react';
import {
  accountBalance,
  frozenBalance,
  hasSignedInToday,
  type PointsEntry,
} from '../../../domain/market';
import { signInMarketPoints } from '../../../api/market';
import { ensureAccountInit, signInToday } from '../../market/marketActions';
import { serverLedgerToDomain, serverOrderToDomain, marketErrorText } from '../../market/marketServerModel';
import { stateOf } from '../../market/marketModel';
import { marketStore } from '../../market/marketStore';
import { refreshServerMarket, useServerMarket } from '../../market/serverMarketStore';

/**
 * 「我的」页的积分读模型（2026-12-07，2026-12-08 接服务端）。
 *
 * 已登录：`/api/points` + `/api/points/ledger` + `/api/market/orders`（同一份服务端快照）；
 * 未登录 / 401 / 网络失败且没有服务端数据：回退 `marketStore` 本地演示账本，保持页面有内容。
 */
export const LOCAL_POINTS_ACCOUNT = 'local';

export interface ProfilePoints {
  owner: string;
  /** 可用积分（服务端优先）。 */
  available: number;
  /** 结算中积分（在途订单占用额）。 */
  settling: number;
  signedToday: boolean;
  /** 本账号的流水，最新的在前。 */
  ledger: PointsEntry[];
  /** 签到记录（最近 7 条），最新的在前。 */
  signIns: PointsEntry[];
  /** 我的订单：待发货 / 待确认收货。 */
  toShip: number;
  toConfirm: number;
  /** 签到请求进行中（防重复提交）。 */
  pending: boolean;
  /** 签到失败提示；空串 = 没有错误。 */
  error: string;
  signIn: () => void;
}

export function useProfilePoints(accountId: string | null): ProfilePoints {
  const data = marketStore.use();
  const server = useServerMarket(accountId);
  const owner = accountId || LOCAL_POINTS_ACCOUNT;
  const serverMode = Boolean(accountId) && server.loaded && server.status !== 'unauthorized';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  // 只在没有服务端数据时补本机初始分；有了服务端账本就不写第二份。
  useEffect(() => {
    if (!accountId || serverMode) return;
    const current = marketStore.get();
    const next = ensureAccountInit(current, accountId, Date.now());
    if (next === current) return;
    marketStore.set({
      ...next,
      version: (current.version ?? 0) + 1,
      syncedAt: null,
    });
  }, [accountId, serverMode]);

  const serverOrders = useMemo(
    () => (serverMode ? (server.orders ?? []).map(serverOrderToDomain) : []),
    [serverMode, server.orders],
  );
  const serverLedger = useMemo(
    () => (serverMode && accountId ? (server.ledger ?? []).map((entry) => serverLedgerToDomain(entry, accountId)) : []),
    [serverMode, accountId, server.ledger],
  );

  const state = useMemo(() => stateOf(data), [data]);
  const ledger = useMemo(
    () =>
      serverMode
        ? [...serverLedger].sort((a, b) => b.at - a.at)
        : data.ledger
          .filter((entry) => entry.accountId === owner)
          .sort((a, b) => b.at - a.at),
    [serverMode, serverLedger, data.ledger, owner],
  );
  const signIns = useMemo(() => {
    // 签到记录只看最近 7 天（改动清单口径），最多 7 条。
    const since = Date.now() - 7 * 86_400_000;
    return ledger.filter((entry) => entry.reason === 'sign-in' && entry.at >= since).slice(0, 7);
  }, [ledger]);
  const signedState = useMemo(
    () => ({ listings: [], orders: serverMode ? serverOrders : data.orders, ledger }),
    [serverMode, serverOrders, data.orders, ledger],
  );
  const toShip = serverMode
    ? (server.orders ?? []).filter((order) => order.sellerAccountId === owner && order.status === 'settling').length
    : data.orders.filter((order) => order.sellerAccountId === owner && order.status === 'placed').length;
  const toConfirm = serverMode
    ? (server.orders ?? []).filter((order) =>
      order.buyerAccountId === owner && (order.status === 'settling' || order.status === 'shipped')).length
    : data.orders.filter((order) =>
      order.buyerAccountId === owner && (order.status === 'placed' || order.status === 'delivered')).length;

  const signIn = (): void => {
    if (pending) return;
    if (serverMode && accountId) {
      setPending(true);
      setError('');
      void signInMarketPoints()
        .then(() => refreshServerMarket(accountId))
        .catch((failure: unknown) => setError(marketErrorText(failure)))
        .finally(() => setPending(false));
      return;
    }
    const current = marketStore.get();
    try {
      const next = signInToday(current, owner, Date.now());
      marketStore.set({
        ...next,
        version: (current.version ?? 0) + 1,
        syncedAt: null,
      });
    } catch {
      // 今天已签到：按钮已置灰，重复点击不再加分（AC-C3）。
    }
  };

  const serverPoints = server.points ?? { available: 0, settling: 0 };
  return {
    owner,
    available: serverMode ? serverPoints.available : accountBalance(state, owner),
    settling: serverMode ? serverPoints.settling : frozenBalance(state, owner),
    signedToday: serverMode
      ? hasSignedInToday(signedState, owner, Date.now())
      : hasSignedInToday(state, owner, Date.now()),
    ledger,
    signIns,
    toShip,
    toConfirm,
    pending,
    error,
    signIn,
  };
}
