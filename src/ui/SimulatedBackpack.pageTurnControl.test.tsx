import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { OwnedPet } from '../domain/types';
import { SimulatedBackpackView } from './SimulatedBackpack';
import {
  PAGE_TURN_STORAGE_KEY,
  SCROLL_PAGE_TURN_STORAGE_KEY,
  readPageTurnMode,
  setPageTurnMode,
} from './scrollPageTurnPreference';

function pet(overrides: Partial<OwnedPet> & { name: string; account: string }): OwnedPet {
  return {
    gameId: 999999,
    gender: '母',
    nature: '开朗',
    voiceDb: 0,
    medalBody: '',
    isShiny: false,
    boxGroup: '盒子01',
    boxNumber: 1,
    slotOrder: 1,
    ...overrides,
  };
}

function renderBag() {
  return render(
    <SimulatedBackpackView
      pets={[
        pet({ name: '一盒精灵', account: '账号甲', boxGroup: '盒子01', boxNumber: 1, slotOrder: 1 }),
        pet({ name: '二盒精灵', account: '账号甲', boxGroup: '盒子02', boxNumber: 2, slotOrder: 1 }),
      ]}
      accounts={['账号甲']}
      excludedAccounts={new Set<string>()}
      hasAnyPets
    />,
  );
}

function toggle() {
  return screen.getByTestId('sim-backpack-turn-toggle');
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('仿真背包头部「翻页效果」快速切换', () => {
  test('默认显示滚动翻页；点击循环 滚动翻页 → 百叶切换 → 关闭 → 滚动翻页，并写入同一偏好键', () => {
    renderBag();
    const main = screen.getByTestId('sim-backpack');
    expect(screen.getByTestId('sim-backpack-toolbar')).toBeInTheDocument();
    expect(main).toHaveAttribute('data-page-turn', 'scroll');
    expect(toggle()).toHaveAttribute('data-mode', 'scroll');
    expect(toggle()).toHaveTextContent('翻页效果：滚动翻页');
    expect(toggle()).toHaveAttribute('aria-label', '翻页效果：滚动翻页，点击切换');

    act(() => {
      toggle().click();
    });
    expect(window.localStorage.getItem(PAGE_TURN_STORAGE_KEY)).toBe('blinds');
    expect(readPageTurnMode()).toBe('blinds');
    expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', 'blinds');
    expect(toggle()).toHaveAttribute('data-mode', 'blinds');
    expect(toggle()).toHaveTextContent('翻页效果：百叶切换');
    expect(screen.getByTestId('sim-backpack').querySelector('.blinds-stage')).not.toBeNull();

    act(() => {
      toggle().click();
    });
    expect(window.localStorage.getItem(PAGE_TURN_STORAGE_KEY)).toBe('off');
    expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', 'off');
    expect(toggle()).toHaveTextContent('翻页效果：关闭');
    expect(screen.getByTestId('sim-backpack').querySelector('.blinds-stage, .scroll-page-turn')).toBeNull();

    act(() => {
      toggle().click();
    });
    expect(window.localStorage.getItem(PAGE_TURN_STORAGE_KEY)).toBe('scroll');
    expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', 'scroll');
    expect(toggle()).toHaveTextContent('翻页效果：滚动翻页');
  });

  test('挂载时读现有偏好（含旧键迁移）：直接显示对应模式', () => {
    window.localStorage.setItem(SCROLL_PAGE_TURN_STORAGE_KEY, '1');
    renderBag();
    expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', 'off');
    expect(toggle()).toHaveTextContent('翻页效果：关闭');
    expect(toggle()).toHaveAttribute('data-mode', 'off');

    act(() => {
      toggle().click();
    });
    expect(window.localStorage.getItem(PAGE_TURN_STORAGE_KEY)).toBe('scroll');
    expect(window.localStorage.getItem(SCROLL_PAGE_TURN_STORAGE_KEY)).toBeNull();
    expect(toggle()).toHaveTextContent('翻页效果：滚动翻页');
  });

  test('与设置实时同步：外部 setPageTurnMode 更新按钮文案与页面模式；按钮切换也更新 readPageTurnMode', () => {
    renderBag();
    act(() => setPageTurnMode('blinds'));
    expect(toggle()).toHaveTextContent('翻页效果：百叶切换');
    expect(toggle()).toHaveAttribute('data-mode', 'blinds');
    expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', 'blinds');

    act(() => setPageTurnMode('off'));
    expect(toggle()).toHaveTextContent('翻页效果：关闭');
    expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', 'off');

    act(() => {
      toggle().click();
    });
    expect(readPageTurnMode()).toBe('scroll');
    expect(toggle()).toHaveTextContent('翻页效果：滚动翻页');
  });
});
