import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { SettingsSection } from './SettingsSection';
import { makeCtx } from '../testContext';

const KEY = 'roco.pageTurn';
const LEGACY_KEY = 'roco.scrollPageTurnOff';
const MOTION_KEY = 'roco.motion';

const clearKeys = () => {
  window.localStorage.removeItem(KEY);
  window.localStorage.removeItem(LEGACY_KEY);
  window.localStorage.removeItem(MOTION_KEY);
};

beforeEach(clearKeys);

afterEach(() => {
  cleanup();
  clearKeys();
});

function openMotionDialog() {
  render(<SettingsSection ctx={makeCtx()} />);
  fireEvent.click(screen.getByTestId('profile-settings-motion'));
  expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
}

describe('更多与设置 · 翻页效果三选一（动效弹窗内）', () => {
  test('AC-PT-01 设置列表不再有旧的行内滚动翻页开关；行顺序仍为 外观画风 → 材质 → 动效 → 新手引导', () => {
    render(<SettingsSection ctx={makeCtx()} />);
    const list = screen.getByTestId('profile-settings-list');
    expect(screen.queryByTestId('settings-scroll-page-turn')).toBeNull();
    expect(screen.queryByTestId('scroll-page-turn-toggle')).toBeNull();
    expect(list.querySelector('[role="switch"][aria-label="滚动翻页"]')).toBeNull();

    const rows = [...list.children].map((child) => child.getAttribute('data-testid'));
    expect(rows.slice(0, 3)).toEqual(['profile-settings-theme', 'profile-settings-material', 'profile-settings-motion']);
    expect(rows).toEqual(expect.arrayContaining(['profile-guide', 'profile-settings-more', 'settings-analytics', 'profile-settings-clear']));
    expect(rows.indexOf('profile-settings-motion')).toBeLessThan(rows.indexOf('profile-guide'));
    expect(rows).not.toContain('settings-scroll-page-turn');
  });

  test('AC-PT-01 动效弹窗保留完整/自定义/关闭三档，并在下方新增「翻页效果」三选一；默认选中滚动翻页', () => {
    openMotionDialog();
    const dialog = screen.getByTestId('motion-dialog');
    const motionOptions = screen.getAllByTestId(/^motion-option-/).map((el) => el.getAttribute('data-testid'));
    expect(motionOptions).toEqual(['motion-option-full', 'motion-option-custom', 'motion-option-off']);

    expect(dialog).toHaveTextContent('翻页效果');
    const scroll = screen.getByTestId('page-turn-option-scroll');
    const blinds = screen.getByTestId('page-turn-option-blinds');
    const off = screen.getByTestId('page-turn-option-off');
    expect(screen.getAllByTestId(/^page-turn-option-/).map((el) => el.getAttribute('data-testid'))).toEqual([
      'page-turn-option-scroll',
      'page-turn-option-blinds',
      'page-turn-option-off',
    ]);
    expect(scroll).toHaveTextContent('滚动翻页');
    // AC-HP-08 横向翻页文案：滚动翻页说明为「左右滑动翻页，整页轻量滑入过渡」
    expect(scroll).toHaveTextContent('左右滑动翻页，整页轻量滑入过渡');
    expect(scroll.textContent).not.toContain('上下滑动');
    expect(blinds).toHaveTextContent('百叶切换');
    expect(off).toHaveTextContent('关闭');

    // 位置：原三档之后
    const lastMotion = screen.getByTestId('motion-option-off');
    expect(lastMotion.compareDocumentPosition(scroll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scroll.compareDocumentPosition(blinds) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(blinds.compareDocumentPosition(off) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(scroll).toHaveAttribute('aria-pressed', 'true');
    expect(scroll).toHaveAttribute('data-selected', 'true');
    expect(scroll).toHaveTextContent('已选');
    for (const el of [blinds, off]) {
      expect(el).toHaveAttribute('aria-pressed', 'false');
      expect(el).toHaveAttribute('data-selected', 'false');
      expect(el).not.toHaveTextContent('已选');
    }
    // 打开弹窗不写偏好
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  test('AC-PT-02 点「百叶切换」：即时写 roco.pageTurn=blinds、选中态更新、弹窗不关闭、不写 roco.motion', () => {
    openMotionDialog();
    const motionBefore = document.documentElement.getAttribute('data-motion');

    fireEvent.click(screen.getByTestId('page-turn-option-blinds'));
    expect(window.localStorage.getItem(KEY)).toBe('blinds');
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveTextContent('已选');
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('data-selected', 'false');
    expect(screen.getByTestId('page-turn-option-off')).toHaveAttribute('aria-pressed', 'false');

    // 弹窗仍打开
    expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
    // 不影响动效偏好
    expect(window.localStorage.getItem(MOTION_KEY)).toBeNull();
    expect(document.documentElement.getAttribute('data-motion')).toBe(motionBefore);
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('完整');

    fireEvent.click(screen.getByTestId('page-turn-option-off'));
    expect(window.localStorage.getItem(KEY)).toBe('off');
    expect(screen.getByTestId('page-turn-option-off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('完整');
  });

  test('AC-PT-02 旧键 roco.scrollPageTurnOff=1 且无新键：选中「关闭」；点「滚动翻页」写新键并移除旧键', () => {
    window.localStorage.setItem(LEGACY_KEY, '1');
    openMotionDialog();
    expect(screen.getByTestId('page-turn-option-off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('page-turn-option-off')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('page-turn-option-scroll'));
    expect(window.localStorage.getItem(KEY)).toBe('scroll');
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('page-turn-option-off')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
  });

  test('AC-PT-02 关闭弹窗重开、卸载重挂载都保持当前选中；非法存量值回退滚动翻页', async () => {
    openMotionDialog();
    fireEvent.click(screen.getByTestId('page-turn-option-blinds'));
    fireEvent.click(screen.getByTestId('motion-close'));
    await waitFor(() => expect(screen.queryByTestId('motion-dialog')).toBeNull());

    fireEvent.click(screen.getByTestId('profile-settings-motion'));
    expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveTextContent('已选');
    cleanup();

    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-motion'));
    expect(screen.getByTestId('page-turn-option-blinds')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('aria-pressed', 'false');
    cleanup();

    window.localStorage.setItem(KEY, 'not-a-mode');
    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-motion'));
    expect(screen.getByTestId('page-turn-option-scroll')).toHaveAttribute('aria-pressed', 'true');
  });
});
