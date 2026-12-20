import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  HOME_VIEW_KEY,
  normalizeHomeView,
  readHomeView,
  saveHomeView,
  subscribeHomeView,
} from './homeView';

afterEach(() => {
  window.localStorage.removeItem(HOME_VIEW_KEY);
});

describe('家园页内分页偏好（接单上窝入口隐藏后）', () => {
  test('readHomeView：nests / stock 照旧；旧值 demands 与非法值回落 nests', () => {
    expect(readHomeView()).toBe('nests');
    window.localStorage.setItem(HOME_VIEW_KEY, 'stock');
    expect(readHomeView()).toBe('stock');
    window.localStorage.setItem(HOME_VIEW_KEY, 'demands');
    expect(readHomeView()).toBe('nests');
    window.localStorage.setItem(HOME_VIEW_KEY, 'something-else');
    expect(readHomeView()).toBe('nests');
  });

  test('readHomeView：本地存储不可用时回落 nests', () => {
    const storage = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage is disabled', 'SecurityError');
    });
    try {
      expect(readHomeView()).toBe('nests');
    } finally {
      storage.mockRestore();
    }
  });

  test('normalizeHomeView：只保留 nests / stock，demands 一律归为 nests', () => {
    expect(normalizeHomeView('nests')).toBe('nests');
    expect(normalizeHomeView('stock')).toBe('stock');
    expect(normalizeHomeView('demands')).toBe('nests');
  });

  test('saveHomeView(demands) 规范成 nests：不写回 demands，也不通知订阅者切到接单上窝', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeHomeView(listener);
    try {
      saveHomeView('demands');
      expect(window.localStorage.getItem(HOME_VIEW_KEY)).toBe('nests');
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenLastCalledWith('nests');
    } finally {
      unsubscribe();
    }
  });

  test('saveHomeView(stock/nests) 照旧保存并通知；取消订阅后不再通知', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeHomeView(listener);
    try {
      saveHomeView('stock');
      expect(window.localStorage.getItem(HOME_VIEW_KEY)).toBe('stock');
      expect(listener).toHaveBeenLastCalledWith('stock');

      saveHomeView('nests');
      expect(window.localStorage.getItem(HOME_VIEW_KEY)).toBe('nests');
      expect(listener).toHaveBeenLastCalledWith('nests');
      expect(listener).toHaveBeenCalledTimes(2);

      unsubscribe();
      saveHomeView('stock');
      expect(listener).toHaveBeenCalledTimes(2);
      expect(window.localStorage.getItem(HOME_VIEW_KEY)).toBe('stock');
    } finally {
      unsubscribe();
    }
  });
});
