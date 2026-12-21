import { useEffect, useSyncExternalStore } from 'react';
import { getRemoteHomePairs } from '../api/homePairs';
import { readAccountId, subscribeSession } from '../api/session';
import type { RemoteHomePairs } from '../shared/homePairs';

/** localStorage 被禁用时读账号不能把家园页带崩（沿用原有「禁存储仍显示本机家园」口径）。 */
const safeReadAccountId = (): string | null => {
  try {
    return readAccountId();
  } catch {
    return null;
  }
};

/**
 * 远程家园配窝的进程内缓存（2026-12-21 用户反馈 #6）。
 *
 * 原先 hook 每次挂载（每次点进家园）都立刻请求一次 `/api/home-pairs`，返回后
 * `setHomes` 又让整页按远程数据重绘一遍（采集时间 / 配对数 / 有没有蛋都会变）；
 * 切页签回来、页面重新可见也会再拉 → 用户看到「每次点进来都会刷新加载」。
 *
 * 现在：
 * - 同一登录账号的远程家园配窝在进程内复用，TTL 内再次进入家园不再发请求、不闪内容；
 * - 过期后先展示缓存，再后台拉一次（stale-while-revalidate），不会白屏；
 * - 登录账号切换 / 退出（删号）即丢弃旧账号数据，换号必须重新拉；
 * - 手动「刷新家园」成功后调用 refreshRemoteHomePairs() 强制重拉；
 * - 请求失败保留上一份缓存（离线 / 401 仍显示本机 + 上次远程数据）。
 */
export const REMOTE_HOME_PAIRS_TTL_MS = 30_000;

interface RemoteHomeCache {
  accountId: string;
  homes: RemoteHomePairs[];
  fetchedAt: number;
}

const EMPTY: RemoteHomePairs[] = [];
let cache: RemoteHomeCache | null = null;
let inflight: { accountId: string; promise: Promise<void> } | null = null;
let generation = 0;
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

const subscribeCache = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** getSnapshot 必须引用稳定：同一账号 + 同一份缓存返回同一个数组。 */
const homesFor = (accountId: string | null): RemoteHomePairs[] => {
  if (!accountId || !cache || cache.accountId !== accountId) return EMPTY;
  return cache.homes;
};

const isFresh = (accountId: string): boolean =>
  cache !== null && cache.accountId === accountId && Date.now() - cache.fetchedAt < REMOTE_HOME_PAIRS_TTL_MS;

const fetchRemoteHomes = (accountId: string, force: boolean): Promise<void> => {
  if (!force && isFresh(accountId)) return Promise.resolve();
  if (inflight && inflight.accountId === accountId) return inflight.promise;

  const requestedAt = generation;
  let promise: Promise<void>;
  promise = getRemoteHomePairs()
    .then((next) => {
      // 账号已切换 / 退出 / 测试重置：旧响应直接丢弃，不能把别的号的家园写进缓存。
      if (requestedAt !== generation || safeReadAccountId() !== accountId) return;
      cache = { accountId, homes: next, fetchedAt: Date.now() };
      emit();
    })
    .catch(() => {
      // 离线 / 401 / 服务端异常：保留上一份缓存，绝不把家园页拖崩。
    })
    .finally(() => {
      if (inflight && inflight.promise === promise) inflight = null;
    });
  inflight = { accountId, promise };
  return promise;
};

/** 手动「刷新家园」成功后调用：忽略 TTL，立刻重拉当前账号的远程家园配窝。 */
export function refreshRemoteHomePairs(): void {
  const accountId = safeReadAccountId();
  if (!accountId) return;
  if (cache && cache.accountId === accountId) cache = { ...cache, fetchedAt: 0 };
  void fetchRemoteHomes(accountId, true);
}

/** 仅供测试：清空缓存 / 进行中的请求（模拟首次进入应用）。 */
export function resetRemoteHomePairsCacheForTest(): void {
  generation += 1;
  cache = null;
  inflight = null;
  listeners.clear();
}

/**
 * Home 首屏后异步拉一次当前登录站点账号绑定的服务端家园配窝（rc ingest / 巡查缓存）。
 *
 * - 未登录不请求；失败静默回退本机抓包，不影响页面；
 * - 同一账号 TTL 内复用缓存（再次点进家园不重复请求、不二次刷新内容）；
 * - 登录账号变化时丢弃旧账号缓存并重新拉；页面重新可见时只在缓存过期后后台刷新一次。
 */
export function useRemoteHomePairs(): RemoteHomePairs[] {
  const accountId = useSyncExternalStore(subscribeSession, safeReadAccountId, () => null);
  const homes = useSyncExternalStore(
    subscribeCache,
    () => homesFor(accountId),
    () => EMPTY,
  );

  useEffect(() => {
    if (!accountId) {
      // 退出登录 / 删号：不展示任何远程家园，缓存清掉；重新登录必须重新拉。
      if (cache) {
        cache = null;
        emit();
      }
      return;
    }
    void fetchRemoteHomes(accountId, false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetchRemoteHomes(accountId, false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [accountId]);

  return homes;
}
