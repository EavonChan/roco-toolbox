import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Profile } from './Profile';
import { resetMeCacheForTest } from './accountMe';
import { clearSyncFeedback } from './syncNoticeStore';
import { clearAllSnapshots, writeSnapshots } from '../storage/snapshots';
import { refreshSnapshots, resetSnapshotCacheForTest } from '../storage/snapshotStore';

/**
 * 「我的」页的交互手感（2026-11-28 FX1，依据 docs/评审-UI-2026-11-28.md §6）。
 *
 * 只盯「动作发生的地方有没有反馈」，不测版式：
 * ② 页内跳转落点要躲开 88px 的 sticky 头；
 * ④ 可点元素有按下态、切 section 有 120ms 淡入。
 */

const stubFetch = (): void => {
  // 这页会读 /api/me；单测不许真的打线上
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
};

beforeEach(() => {
  resetMeCacheForTest();
  stubFetch();
});

afterEach(async () => {
  cleanup();
  clearSyncFeedback();
  window.localStorage.clear();
  delete window.RocoServer;
  delete window.RocoUpdate;
  vi.unstubAllGlobals();
  resetMeCacheForTest();
  await clearAllSnapshots();
  resetSnapshotCacheForTest();
});

const renderData = () =>
  render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

describe('② 采集入口就地展开，不再滚到页尾', () => {
  test('「单次采集」在采集卡下展开进度面板；采集卡带教程锚点 profile-collect-card', async () => {
    // 新用户/老用户都一样：采集卡常驻（2026-11-29 Phase 1.5）
    renderData();

    expect(screen.queryByTestId('profile-collect')).toBeNull();
    expect(screen.getByTestId('profile-collect-card')).toHaveAttribute(
      'data-tour',
      'profile-collect-card',
    );
    fireEvent.click(screen.getByTestId('profile-entry-collect'));

    const panel = screen.getByTestId('profile-collect-inline-panel');
    expect(within(panel).getByTestId('profile-single-stages')).toHaveTextContent('采集数据');
    expect(within(panel).getByTestId('profile-collect')).toBeTruthy();
  });
});

describe('④ 点击与切换的反馈', () => {
  test('列表行有按下态，且用的是 DESIGN1 的 surface token（不新写颜色）', async () => {
    // 设置类列表只在有数据时出现（新用户首屏只有一句空态）
    await writeSnapshots([
      {
        accountName: '测试甲',
        gameId: 1,
        exportedAt: '2026-11-28T00:00:00.000Z',
        importedAt: '2026-11-28T00:00:00.000Z',
        pets: [],
        eggs: [],
      },
    ]);
    await refreshSnapshots();
    renderData();

    for (const id of ['profile-settings-more', 'profile-guide']) {
      const row = screen.getByTestId(id);
      expect(row.className).toMatch(/\bactive:/);
      expect(row.className).toContain('active:bg-surface-sunken');
      // 按下态要立刻出现，不能等动画结束
      expect(row.className).toContain('transition-colors');
    }
  });

  test('二级分区的「‹ 返回我的」也有按下态', () => {
    render(<Profile section="identity" returnToGroups={false} onNavigate={vi.fn()} />);

    const back = screen.getByTestId('profile-section-data');
    expect(back.className).toMatch(/\bactive:/);
    expect(back.className).toContain('active:bg-surface-sunken');
  });

  test('切 section 时换一个新容器重放 120ms 淡入（不是位移，避免和滚动打架）', () => {
    const { rerender } = render(
      <Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />,
    );
    const fade = screen.getByTestId('profile-section-fade');
    expect(fade.className).toContain('profile-section-fade');

    rerender(<Profile section="identity" returnToGroups={false} onNavigate={vi.fn()} />);
    const next = screen.getByTestId('profile-section-fade');
    // 换容器 = 动画重新播一遍；不换容器的话 CSS 动画不会重放
    expect(next).not.toBe(fade);
    expect(next.className).toContain('profile-section-fade');
  });
});

describe('① 身份卡的「同步」是真同步入口', () => {
  test('已登录：同步放在身份卡里，点开就是「立即同步」', async () => {
    // 新版式无数据也常驻卡片；先给一份本机数据更接近真实状态
    await writeSnapshots([
      {
        accountName: '测试甲',
        gameId: 1,
        exportedAt: '2026-11-28T00:00:00.000Z',
        importedAt: '2026-11-28T00:00:00.000Z',
        pets: [],
        eggs: [],
      },
    ]);
    await refreshSnapshots();
    window.localStorage.setItem('roco.accountId', 'acc-1');
    try {
      renderData();

      // 页面上没有独立的「私有同步」卡了（2026-11-29 Phase 1.5）
      expect(screen.queryByTestId('profile-sync-block')).toBeNull();
      expect(screen.getByTestId('profile-header-sync')).toHaveTextContent('同步');
      fireEvent.click(screen.getByTestId('profile-header-sync'));
      expect(screen.getByTestId('account-sync')).toHaveTextContent('立即同步');
    } finally {
      window.localStorage.clear();
    }
  });

  test('未登录：身份卡右侧是「注册」+「登录」', () => {
    renderData();

    expect(screen.getByTestId('profile-header-register')).toHaveTextContent('注册');
    expect(screen.getByTestId('profile-header-action')).toHaveTextContent('登录');
  });
});
