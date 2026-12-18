import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { useLandscape, usePhoneLandscape, useWideLandscape } from './useWideLandscape';

const originalMatchMedia = window.matchMedia;

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

function stubMatchMedia(matches: (query: string) => boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: matches(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/**
 * 2026-12-18 RV-118：手机横屏查询必须是「横屏 + 宽 <1120 + 宽高比 ≥16:10」，
 * 不能退化成 `(orientation: landscape)`——否则 1180 宽横屏也被当成手机横屏，
 * 收集页宽横屏会落到手机专用紧凑布局（筛选栏走 headerOverride / 手机横屏分支）。
 */
describe('usePhoneLandscape 真实断点口径（RV-118）', () => {
  test('宽横屏 1180：命中 useLandscape / useWideLandscape，不命中 usePhoneLandscape', () => {
    stubMatchMedia((query) => {
      if (query.includes('max-width: 1119px')) return false;
      if (query.includes('min-width: 1120px')) return true;
      return query === '(orientation: landscape)';
    });
    const landscape = renderHook(() => useLandscape()).result.current;
    const wide = renderHook(() => useWideLandscape()).result.current;
    const phone = renderHook(() => usePhoneLandscape()).result.current;
    expect(landscape).toBe(true);
    expect(wide).toBe(true);
    expect(phone).toBe(false);
  });

  test('手机横屏 844×390：命中 usePhoneLandscape，不命中宽横屏', () => {
    stubMatchMedia((query) => {
      if (query.includes('max-width: 1119px')) return query.includes('min-aspect-ratio: 16/10');
      if (query.includes('min-width: 1120px')) return false;
      return query === '(orientation: landscape)';
    });
    const landscape = renderHook(() => useLandscape()).result.current;
    const wide = renderHook(() => useWideLandscape()).result.current;
    const phone = renderHook(() => usePhoneLandscape()).result.current;
    expect(landscape).toBe(true);
    expect(wide).toBe(false);
    expect(phone).toBe(true);
  });

  test('竖屏：三者都不命中', () => {
    stubMatchMedia(() => false);
    const landscape = renderHook(() => useLandscape()).result.current;
    const wide = renderHook(() => useWideLandscape()).result.current;
    const phone = renderHook(() => usePhoneLandscape()).result.current;
    expect(landscape).toBe(false);
    expect(wide).toBe(false);
    expect(phone).toBe(false);
  });
});
