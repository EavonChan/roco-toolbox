import { useEffect, useSyncExternalStore } from 'react';
import {
  MarketApiError,
  fetchMarketLedger,
  fetchMarketListings,
  fetchMarketOrders,
  fetchMarketPoints,
} from '../../api/market';
import { emptyServerMarket, type ServerMarketSnapshot } from './marketServerModel';

/**
 * 服务端集市快照（进程内共享，2026-12-08）。
 *
 * 集市页、我的页积分卡、积分明细、页签红点都要读同一份列表 / 订单 / 积分；
 * 各自 fetch 会互相覆盖、重复请求。这里只做一次读，动作后 `refreshServerMarket()`
 * 统一刷新；401 记 `unauthorized`，网络失败保留上次数据并给 `error`。
 */
export type ServerMarketStatus = 'idle' | 'loading' | 'ready' | 'unauthorized' | 'error';

export interface ServerMarketState extends ServerMarketSnapshot {
  me: string;
  status: ServerMarketStatus;
  /** 至少成功读过一次。 */
  loaded: boolean;
  error?: string;
  /** 最近一次成功/开始读取的时间（ms）。 */
  at: number;
}

const TTL_MS = 15_000;
const cache = new Map<string, ServerMarketState>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const emptyByAccount = new Map<string, ServerMarketState>();
const EMPTY_NULL: ServerMarketState = { ...emptyServerMarket(), me: '', status: 'idle', loaded: false, at: 0 };

const emptyState = (me: string): ServerMarketState => ({
  ...emptyServerMarket(),
  me,
  status: 'idle',
  loaded: false,
  at: 0,
});

function snapshotOf(me: string): ServerMarketState {
  const cached = cache.get(me);
  if (cached) return cached;
  const empty = emptyByAccount.get(me) ?? emptyState(me);
  emptyByAccount.set(me, empty);
  return empty;
}

function setState(me: string, patch: Partial<ServerMarketState>): void {
  const next: ServerMarketState = { ...snapshotOf(me), ...patch, me };
  cache.set(me, next);
  for (const listener of listeners) listener();
}

export function subscribeServerMarket(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getServerMarketState(me: string | null): ServerMarketState {
  return me ? snapshotOf(me) : EMPTY_NULL;
}

/** 主动读一次（TTL 内复用；`force` 用于动作后刷新）。 */
export function loadServerMarket(me: string | null, force = false): Promise<void> {
  if (!me) return Promise.resolve();
  const current = cache.get(me);
  if (!force && current && current.status === 'ready' && Date.now() - current.at < TTL_MS) {
    return Promise.resolve();
  }
  const running = inflight.get(me);
  if (running) return running;

  setState(me, {
    status: current && current.at > 0 ? current.status : 'loading',
    error: undefined,
  });
  const promise = Promise.all([
    fetchMarketListings(),
    fetchMarketOrders(),
    fetchMarketPoints(),
    fetchMarketLedger(),
  ])
    .then(([listings, orders, points, ledger]) => {
      setState(me, { listings, orders, points, ledger, status: 'ready', loaded: true, at: Date.now(), error: undefined });
    })
    .catch((error: unknown) => {
      const unauthorized = error instanceof MarketApiError && error.status === 401;
      setState(me, {
        status: unauthorized ? 'unauthorized' : 'error',
        error: error instanceof Error ? error.message : '集市读取失败',
        at: Date.now(),
      });
    })
    .finally(() => {
      inflight.delete(me);
    });
  inflight.set(me, promise);
  return promise;
}

export function refreshServerMarket(me: string | null): Promise<void> {
  return loadServerMarket(me, true);
}

/** 页面用：取当前账号的服务端快照，挂载时按 TTL 读一次。 */
export function useServerMarket(me: string | null): ServerMarketState {
  const state = useSyncExternalStore(
    subscribeServerMarket,
    () => getServerMarketState(me),
    () => getServerMarketState(me),
  );
  useEffect(() => {
    if (me) void loadServerMarket(me);
  }, [me]);
  return state;
}

/** 仅测试：直接塞一份快照，避免走网络。 */
export function seedServerMarketForTest(
  me: string,
  snapshot: Partial<ServerMarketSnapshot> & { status?: ServerMarketStatus; error?: string; at?: number },
): void {
  const next: ServerMarketState = {
    ...emptyState(me),
    ...snapshot,
    me,
    status: snapshot.status ?? 'ready',
    loaded: snapshot.status !== 'unauthorized' && snapshot.status !== 'idle',
    at: snapshot.at ?? Date.now(),
  };
  cache.set(me, next);
  for (const listener of listeners) listener();
}

/** 仅测试：清空全部缓存 / 在途。 */
export function resetServerMarketForTest(): void {
  cache.clear();
  inflight.clear();
  emptyByAccount.clear();
  for (const listener of listeners) listener();
}
