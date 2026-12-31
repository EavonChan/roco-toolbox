import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  DEFAULT_HOME_GRID_ORDER,
  normalizeHomeGridOrder,
  readHomeGridOrder,
} from '../homeGridOrderStore';
import { makeCtx } from '../testContext';
import { HomeCommonGridSection } from './HomeCommonGridSection';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('首页常用功能宫格（含精灵赐福快捷入口与旧缓存兼容）', () => {
  test('默认包含精灵赐福入口，点击触发 onGoBlessing', () => {
    const onGoBlessing = vi.fn();
    render(<HomeCommonGridSection ctx={makeCtx({ onGoBlessing })} />);

    const tile = screen.getByTestId('home-grid-tile-blessing');
    expect(tile).toHaveTextContent('精灵赐福');
    fireEvent.click(tile);
    expect(onGoBlessing).toHaveBeenCalledTimes(1);
  });

  test('兼容旧版 8 项 localStorage 排序缓存：保留用户顺序并自动追加精灵赐福', () => {
    const legacyCustomOrder = [
      'market',
      'egg-stock',
      'pokedex',
      'inventory',
      'rare-calendar',
      'dashboard',
      'mothers',
      'nearby',
    ];
    window.localStorage.setItem('roco.homeGridOrder.v1', JSON.stringify(legacyCustomOrder));

    expect(readHomeGridOrder()).toEqual([...legacyCustomOrder, 'blessing']);
    expect(normalizeHomeGridOrder(legacyCustomOrder)).toEqual([...legacyCustomOrder, 'blessing']);
    expect(DEFAULT_HOME_GRID_ORDER).toContain('blessing');

    render(<HomeCommonGridSection ctx={makeCtx()} />);
    const renderedIds = [...screen.getByTestId('home-common-grid').querySelectorAll('[data-grid-id]')]
      .map((el) => el.getAttribute('data-grid-id'));
    expect(renderedIds).toEqual([...legacyCustomOrder, 'blessing']);
  });
});
