import { useEffect, useMemo } from 'react';
import {
  accountBalance,
  frozenBalance,
  hasSignedInToday,
  type PointsEntry,
} from '../../../domain/market';
import { ensureAccountInit, signInToday } from '../../market/marketActions';
import { stateOf } from '../../market/marketModel';
import { marketStore } from '../../market/marketStore';

/**
 * 「我的」页的积分读模型（2026-12-07）。
 *
 * 数据就是集市那份本地账本（`marketStore`）——签到、下单结算中、卖蛋入账都在同一本账上，
 * 不复制第二份余额。服务端积分表还没落地，本期只做本地账本；
 * `MarketData.version` 先留着，接表后当乐观锁的 `baseVersion` 用。
 */
export const LOCAL_POINTS_ACCOUNT = 'local';

export interface ProfilePoints {
  owner: string;
  /** 可用积分（账本求和）。 */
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
  signIn: () => void;
}

export function useProfilePoints(accountId: string | null): ProfilePoints {
  const data = marketStore.use();
  const owner = accountId || LOCAL_POINTS_ACCOUNT;

  // 登录账号第一次进「我的」就补上初始分（与集市首次进入同一规则；只发一次）。
  useEffect(() => {
    if (!accountId) return;
    const current = marketStore.get();
    const next = ensureAccountInit(current, accountId, Date.now());
    if (next === current) return;
    marketStore.set({
      ...next,
      version: (current.version ?? 0) + 1,
      syncedAt: null,
    });
  }, [accountId]);

  const state = useMemo(() => stateOf(data), [data]);
  const ledger = useMemo(
    () =>
      data.ledger
        .filter((entry) => entry.accountId === owner)
        .sort((a, b) => b.at - a.at),
    [data.ledger, owner],
  );
  const signIns = useMemo(() => {
    // 签到记录只看最近 7 天（改动清单口径），最多 7 条。
    const since = Date.now() - 7 * 86_400_000;
    return ledger.filter((entry) => entry.reason === 'sign-in' && entry.at >= since).slice(0, 7);
  }, [ledger]);
  const toShip = data.orders.filter(
    (order) => order.buyerAccountId === owner && order.status === 'placed',
  ).length;
  const toConfirm = data.orders.filter(
    (order) => order.buyerAccountId === owner && order.status === 'delivered',
  ).length;

  const signIn = (): void => {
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

  return {
    owner,
    available: accountBalance(state, owner),
    settling: frozenBalance(state, owner),
    signedToday: hasSignedInToday(state, owner, Date.now()),
    ledger,
    signIns,
    toShip,
    toConfirm,
    signIn,
  };
}
