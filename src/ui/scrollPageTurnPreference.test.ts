import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  PAGE_TURN_CHANGE_EVENT,
  readPageTurnMode,
  scrollPageTurnEnabled,
  setPageTurnMode,
  setScrollPageTurnEnabled,
  subscribePageTurn,
  subscribeScrollPageTurn,
  type PageTurnMode,
} from './scrollPageTurnPreference';

const KEY = 'roco.pageTurn';
const LEGACY_KEY = 'roco.scrollPageTurnOff';
const LEGACY_EVENT = 'roco-scroll-page-turn-change';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('scrollPageTurnPreference（翻页效果三选一偏好）', () => {
  test('缺省默认 scroll；显式三值原样读回', () => {
    expect(KEY).toBe('roco.pageTurn');
    expect(PAGE_TURN_CHANGE_EVENT).toBe('roco-page-turn-change');
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(readPageTurnMode()).toBe('scroll');

    const modes: PageTurnMode[] = ['scroll', 'blinds', 'off'];
    for (const mode of modes) {
      window.localStorage.setItem(KEY, mode);
      expect(readPageTurnMode()).toBe(mode);
    }
  });

  test('非法值回退 scroll（即使旧键为 "1"）；旧键 "1" 且无新键读作 off；旧键 "0" 读作 scroll', () => {
    window.localStorage.setItem(KEY, 'bogus');
    expect(readPageTurnMode()).toBe('scroll');
    window.localStorage.setItem(KEY, '');
    expect(readPageTurnMode()).toBe('scroll');

    window.localStorage.removeItem(KEY);
    window.localStorage.setItem(LEGACY_KEY, '1');
    expect(readPageTurnMode()).toBe('off');

    window.localStorage.setItem(LEGACY_KEY, '0');
    expect(readPageTurnMode()).toBe('scroll');

    // 新键存在时旧键被忽略
    window.localStorage.setItem(LEGACY_KEY, '1');
    window.localStorage.setItem(KEY, 'blinds');
    expect(readPageTurnMode()).toBe('blinds');
    window.localStorage.setItem(KEY, 'bogus');
    expect(readPageTurnMode()).toBe('scroll');
  });

  test('setPageTurnMode 写新键、移除旧键、三值持久化', () => {
    window.localStorage.setItem(LEGACY_KEY, '1');
    setPageTurnMode('blinds');
    expect(window.localStorage.getItem(KEY)).toBe('blinds');
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(readPageTurnMode()).toBe('blinds');

    setPageTurnMode('off');
    expect(window.localStorage.getItem(KEY)).toBe('off');
    expect(readPageTurnMode()).toBe('off');

    setPageTurnMode('scroll');
    expect(window.localStorage.getItem(KEY)).toBe('scroll');
    expect(readPageTurnMode()).toBe('scroll');
  });

  test('set 派发新变化事件；取消订阅后不再回调', () => {
    const listener = vi.fn();
    const unsubscribe = subscribePageTurn(listener);
    setPageTurnMode('blinds');
    expect(listener).toHaveBeenCalledTimes(1);
    setPageTurnMode('off');
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    setPageTurnMode('scroll');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('多个订阅者各自收到通知、各自取消互不影响', () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = subscribePageTurn(first);
    const offSecond = subscribePageTurn(second);
    setPageTurnMode('blinds');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    offFirst();
    setPageTurnMode('off');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
    offSecond();
  });

  test('subscribePageTurn 响应自定义事件与 storage（新键/旧键/clear），无关 key 忽略；取消后不再回调', () => {
    const listener = vi.fn();
    const unsubscribe = subscribePageTurn(listener);

    window.dispatchEvent(new StorageEvent('storage', { key: 'roco.other', newValue: '1' }));
    expect(listener).not.toHaveBeenCalled();

    window.dispatchEvent(new CustomEvent(PAGE_TURN_CHANGE_EVENT));
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'blinds' }));
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new StorageEvent('storage', { key: LEGACY_KEY, newValue: '1' }));
    expect(listener).toHaveBeenCalledTimes(3);

    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'off' }));
    window.dispatchEvent(new CustomEvent(PAGE_TURN_CHANGE_EVENT));
    expect(listener).toHaveBeenCalledTimes(4);
  });

  test('旧导出兼容：scrollPageTurnEnabled 等价于 mode==="scroll"；setScrollPageTurnEnabled 映射新键并清旧键', () => {
    expect(scrollPageTurnEnabled()).toBe(true);
    window.localStorage.setItem(KEY, 'blinds');
    expect(scrollPageTurnEnabled()).toBe(false);
    window.localStorage.setItem(KEY, 'off');
    expect(scrollPageTurnEnabled()).toBe(false);
    window.localStorage.setItem(KEY, 'scroll');
    expect(scrollPageTurnEnabled()).toBe(true);

    window.localStorage.setItem(LEGACY_KEY, '1');
    setScrollPageTurnEnabled(true);
    expect(window.localStorage.getItem(KEY)).toBe('scroll');
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(readPageTurnMode()).toBe('scroll');

    setScrollPageTurnEnabled(false);
    expect(window.localStorage.getItem(KEY)).toBe('off');
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(readPageTurnMode()).toBe('off');
  });

  test('旧订阅 subscribeScrollPageTurn：响应新 set、旧自定义事件与新旧 storage 键；新 set 只回调一次', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeScrollPageTurn(listener);

    setPageTurnMode('blinds');
    expect(listener).toHaveBeenCalledTimes(1);

    setScrollPageTurnEnabled(false);
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new CustomEvent(LEGACY_EVENT));
    expect(listener).toHaveBeenCalledTimes(3);

    window.dispatchEvent(new StorageEvent('storage', { key: LEGACY_KEY, newValue: '1' }));
    expect(listener).toHaveBeenCalledTimes(4);

    window.dispatchEvent(new StorageEvent('storage', { key: 'roco.other', newValue: '1' }));
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    setPageTurnMode('scroll');
    expect(listener).toHaveBeenCalledTimes(4);
  });

  test('localStorage 读取抛错：按默认 scroll、不崩', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => readPageTurnMode()).not.toThrow();
    expect(readPageTurnMode()).toBe('scroll');
    expect(scrollPageTurnEnabled()).toBe(true);
  });

  test('localStorage 写入抛错：不崩，仍通知订阅者', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const listener = vi.fn();
    const unsubscribe = subscribePageTurn(listener);
    expect(() => setPageTurnMode('blinds')).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  test('window.localStorage getter 本身抛错（隐私模式）：按默认 scroll、set 不崩', () => {
    const own = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      expect(() => readPageTurnMode()).not.toThrow();
      expect(readPageTurnMode()).toBe('scroll');
      expect(() => setPageTurnMode('blinds')).not.toThrow();
    } finally {
      if (own) Object.defineProperty(window, 'localStorage', own);
      else delete (window as unknown as { localStorage?: Storage }).localStorage;
    }
  });
});
