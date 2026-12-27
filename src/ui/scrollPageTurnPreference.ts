/**
 * 仿真背包「翻页效果」三选一偏好（2026-12-22 用户确认：滚动翻页 / 百叶切换 / 关闭）。
 *
 * localStorage `roco.pageTurn`：`'scroll'`（默认）| `'blinds'` | `'off'`。
 * 旧键 `roco.scrollPageTurnOff`：`'1'` 且新键缺省时读作 `'off'`（兼容存量用户）；
 * 写入新键时顺手移除旧键。非法值回退默认 `'scroll'`。
 * 读写异常（隐私模式 / 配额满 / SSR）一律按默认处理，不抛错。
 */
export type PageTurnMode = 'scroll' | 'blinds' | 'off';

export const PAGE_TURN_STORAGE_KEY = 'roco.pageTurn';
export const PAGE_TURN_CHANGE_EVENT = 'roco-page-turn-change';
export const DEFAULT_PAGE_TURN: PageTurnMode = 'scroll';

/** @deprecated 旧键，仅用于迁移读取与 storage 订阅兼容。 */
export const SCROLL_PAGE_TURN_STORAGE_KEY = 'roco.scrollPageTurnOff';
/** @deprecated 旧事件，仅用于旧订阅者兼容。 */
export const SCROLL_PAGE_TURN_CHANGE_EVENT = 'roco-scroll-page-turn-change';

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function isPageTurnMode(value: unknown): value is PageTurnMode {
  return value === 'scroll' || value === 'blinds' || value === 'off';
}

/** 读取当前翻页效果；缺省或非法值回退 `'scroll'`，旧键 `'1'` 且无新键读作 `'off'`。 */
export function readPageTurnMode(): PageTurnMode {
  try {
    const store = safeStorage();
    if (!store) return DEFAULT_PAGE_TURN;
    const raw = store.getItem(PAGE_TURN_STORAGE_KEY);
    if (isPageTurnMode(raw)) return raw;
    if (raw === null && store.getItem(SCROLL_PAGE_TURN_STORAGE_KEY) === '1') return 'off';
    return DEFAULT_PAGE_TURN;
  } catch {
    return DEFAULT_PAGE_TURN;
  }
}

/** 写入偏好并通知订阅者：显式写 `roco.pageTurn`，并移除旧键。 */
export function setPageTurnMode(mode: PageTurnMode): void {
  const next: PageTurnMode = isPageTurnMode(mode) ? mode : DEFAULT_PAGE_TURN;
  try {
    const store = safeStorage();
    if (store) {
      store.setItem(PAGE_TURN_STORAGE_KEY, next);
      store.removeItem(SCROLL_PAGE_TURN_STORAGE_KEY);
    }
  } catch {
    // 写失败不崩：本次仍派发通知让界面即时响应，下次读取按默认值。
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(PAGE_TURN_CHANGE_EVENT));
    }
  } catch {
    // 派发失败不影响调用方。
  }
}

function subscribeTo(events: string[], listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onChange = () => listener();
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === PAGE_TURN_STORAGE_KEY ||
      event.key === SCROLL_PAGE_TURN_STORAGE_KEY ||
      event.key === null
    ) {
      listener();
    }
  };
  let attached = false;
  try {
    for (const name of events) window.addEventListener(name, onChange);
    window.addEventListener('storage', onStorage);
    attached = true;
  } catch {
    try {
      for (const name of events) window.removeEventListener(name, onChange);
      window.removeEventListener('storage', onStorage);
    } catch {
      // 忽略清理失败
    }
  }
  return () => {
    if (!attached) return;
    try {
      for (const name of events) window.removeEventListener(name, onChange);
      window.removeEventListener('storage', onStorage);
    } catch {
      // 忽略取消失败
    }
  };
}

/**
 * 订阅翻页偏好变化：本窗口的 set 走自定义事件；其它标签页/清空走 window 的 storage 事件
 * （新键、旧键，或 clear 导致的 key=null 时回调）。返回取消函数。
 */
export function subscribePageTurn(listener: () => void): () => void {
  return subscribeTo([PAGE_TURN_CHANGE_EVENT], listener);
}

/** 兼容旧口径：是否处于「滚动翻页」模式。 */
export function scrollPageTurnEnabled(): boolean {
  return readPageTurnMode() === 'scroll';
}

/**
 * 兼容旧调用：开启 → `'scroll'`，关闭 → `'off'`；不再写旧键（写入时会一并清掉旧键）。
 */
export function setScrollPageTurnEnabled(enabled: boolean): void {
  setPageTurnMode(enabled ? 'scroll' : 'off');
}

/**
 * 兼容旧订阅：同时响应新/旧自定义事件与新旧 storage 键（一次变化只回调一次）。
 */
export function subscribeScrollPageTurn(listener: () => void): () => void {
  return subscribeTo([PAGE_TURN_CHANGE_EVENT, SCROLL_PAGE_TURN_CHANGE_EVENT], listener);
}
