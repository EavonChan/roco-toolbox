import { useEffect, useSyncExternalStore } from 'react';
import { fetchMarketDemandAlerts, type DemandAlertView } from '../../api/market';
import { readToken } from '../../api/session';

/**
 * 2026-12-23 M3：当前账号的到货/降价提醒（GET /api/market/demand-alerts）。
 * 轻量共享快照：同一个页面只读一次；有登录令牌才发请求（测试/未登录不产生网络噪声）。
 */
export interface DemandAlertState {
  me: string;
  alerts: DemandAlertView[];
  loaded: boolean;
  error?: string;
  at: number;
}

const TTL_MS = 15_000;
const EMPTY: DemandAlertState = { me: '', alerts: [], loaded: false, at: 0 };
let state: DemandAlertState = EMPTY;
let inflight: Promise<void> | null = null;
let inflightMe = '';
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getDemandAlertState(me: string | null): DemandAlertState {
  return me && state.me === me ? state : EMPTY;
}

export async function loadDemandAlerts(me: string | null, force = false): Promise<void> {
  if (!me) return;
  let token: string | null = null;
  try {
    token = readToken();
  } catch {
    // 隐私模式 / 测试把 localStorage 禁用：按未登录处理，不抛出。
    return;
  }
  if (!token) return;
  const current = state.me === me ? state : { ...EMPTY, me };
  if (!force && current.loaded && Date.now() - current.at < TTL_MS) return;
  if (inflight && inflightMe === me) return inflight;
  inflightMe = me;
  let request: Promise<void>;
  request = fetchMarketDemandAlerts()
    .then((alerts) => {
      state = { me, alerts: alerts ?? [], loaded: true, at: Date.now() };
      emit();
    })
    .catch((error: unknown) => {
      state = {
        ...(state.me === me ? state : { ...EMPTY, me }),
        me,
        error: error instanceof Error ? error.message : '读取到货提醒失败',
      };
      emit();
    })
    .finally(() => {
      if (inflight === request) {
        inflight = null;
        inflightMe = '';
      }
    });
  inflight = request;
  return request;
}

export function refreshDemandAlerts(me: string | null): Promise<void> {
  return loadDemandAlerts(me, true);
}

export function subscribeDemandAlerts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDemandAlerts(me: string | null): DemandAlertState {
  const snapshot = useSyncExternalStore(
    subscribeDemandAlerts,
    () => getDemandAlertState(me),
    () => getDemandAlertState(me),
  );
  useEffect(() => {
    void loadDemandAlerts(me);
  }, [me]);
  return snapshot;
}

/** 仅测试：注入提醒列表 / 清空缓存。 */
export function seedDemandAlertsForTest(me: string, alerts: DemandAlertView[]): void {
  state = { me, alerts, loaded: true, at: Date.now() };
  emit();
}

export function resetDemandAlertsForTest(): void {
  state = EMPTY;
  inflight = null;
  inflightMe = '';
  emit();
}
