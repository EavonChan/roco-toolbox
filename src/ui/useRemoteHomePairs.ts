import { useEffect, useState, useSyncExternalStore } from 'react';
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
 * Home 首屏后异步拉一次当前登录站点账号绑定的服务端家园配窝（rc ingest / 巡查缓存）。
 *
 * - 未登录不请求；失败静默回退本机抓包，不影响页面；
 * - 登录账号变化时重新拉；页面重新可见时刷新一次（其他设备上报后切回也能看到）。
 */
export function useRemoteHomePairs(): RemoteHomePairs[] {
  const accountId = useSyncExternalStore(subscribeSession, safeReadAccountId, () => null);
  const [homes, setHomes] = useState<RemoteHomePairs[]>([]);

  useEffect(() => {
    if (!accountId) {
      setHomes([]);
      return;
    }
    let active = true;
    const controller = new AbortController();
    const load = () => {
      getRemoteHomePairs(controller.signal)
        .then((next) => {
          if (active) setHomes(next);
        })
        .catch(() => {
          // 离线 / 401 / 服务端异常：保持本机快照，绝不把首页拖崩。
        });
    };
    load();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      controller.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [accountId]);

  return homes;
}
