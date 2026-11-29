import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { IdentitySection } from './IdentitySection';
import { makeCtx } from '../testContext';
import { resetMeCacheForTest } from '../../accountMe';

/** 展开同步面板会读 /api/me：单测不许真的打线上。 */
const stubFetch = (): void => {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response(JSON.stringify({ ok: true, accountId: 'acc-1', username: '训练家小明' }), {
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

/**
 * 身份区块（2026-11-29 我的页 Phase 1.5，原型 v2）：
 * 身份卡只做展示 + 四个动作；登录 / 注册 / 同步 / 切换账号 / 角色列表都在卡下就地展开，
 * 不跳页（原型 `account-form-card` 的 expand）。
 */
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetMeCacheForTest();
  vi.unstubAllGlobals();
});

describe('身份区块', () => {
  test('卡本身按原型：已登录写账号名、角色 chips 与同步/切换两个动作', () => {
    window.localStorage.setItem('roco.accountId', 'acc-1');
    render(<IdentitySection ctx={makeCtx()} />);

    expect(screen.getByTestId('profile-header-name')).toHaveTextContent('训练家小明');
    expect(screen.getByTestId('profile-header-roles')).toHaveTextContent('测试甲');
    expect(screen.getByTestId('profile-header-sync')).toHaveTextContent('同步');
    expect(screen.getByTestId('profile-header-switch')).toHaveTextContent('切换账号');
    // 默认不展开任何表单
    expect(screen.queryByTestId('profile-account-form-card')).toBeNull();
  });

  test('未登录点「注册」/「登录」：卡下展开账号表单，模式跟着点的那颗走', () => {
    render(<IdentitySection ctx={makeCtx({ accountId: null, accountName: null })} />);

    fireEvent.click(screen.getByTestId('profile-header-register'));
    const card = screen.getByTestId('profile-account-form-card');
    expect(within(card).getByTestId('account-panel')).toBeTruthy();
    expect(within(card).getByTestId('account-mode-register')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByTestId('profile-header-action'));
    const loginCard = screen.getByTestId('profile-account-form-card');
    expect(within(loginCard).getByTestId('account-mode-login')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // 再点一次同一颗收起
    fireEvent.click(screen.getByTestId('profile-header-action'));
    expect(screen.queryByTestId('profile-account-form-card')).toBeNull();
  });

  test('已登录点「同步」：展开真正的同步面板（立即同步按钮在里面）', () => {
    window.localStorage.setItem('roco.accountId', 'acc-1');
    render(<IdentitySection ctx={makeCtx()} />);

    fireEvent.click(screen.getByTestId('profile-header-sync'));
    const card = screen.getByTestId('profile-account-form-card');
    expect(within(card).getByTestId('account-sync')).toHaveTextContent('立即同步');
    expect(within(card).getByTestId('profile-sync-intro')).toHaveTextContent(
      '同步内容：账号与设置',
    );
  });

  test('点「切换账号」展开账号面板（退出登录在里面）', () => {
    window.localStorage.setItem('roco.accountId', 'acc-1');
    render(<IdentitySection ctx={makeCtx()} />);

    fireEvent.click(screen.getByTestId('profile-header-switch'));
    const card = screen.getByTestId('profile-account-form-card');
    expect(within(card).getByTestId('account-logout')).toBeTruthy();
  });

  test('点「+N 账号 ▾」展开完整角色列表：昵称 + UID，没有等级就不写', () => {
    render(
      <IdentitySection
        ctx={makeCtx({
          snapshots: [
            makeCtx().snapshots[0]!,
            { ...makeCtx().snapshots[0]!, accountName: '阿布', gameId: 1000002 },
            { ...makeCtx().snapshots[0]!, accountName: '小号一', gameId: 1000003 },
          ],
        })}
      />,
    );

    fireEvent.click(screen.getByTestId('profile-header-more-roles'));
    const card = screen.getByTestId('profile-role-list-card');
    expect(card).toHaveTextContent('我的角色（3）');
    expect(card).toHaveTextContent('阿布');
    expect(card).toHaveTextContent('UID 1000002');
    expect(card).toHaveTextContent('小号一');
  });

  test('四个动作互斥：同时只展开一张卡', () => {
    render(<IdentitySection ctx={makeCtx()} />);

    fireEvent.click(screen.getByTestId('profile-header-sync'));
    expect(screen.getByTestId('profile-account-form-card')).toBeTruthy();
    fireEvent.click(screen.getByTestId('profile-header-switch'));
    expect(screen.getAllByTestId('profile-account-form-card')).toHaveLength(1);
  });

  test('断数据不炸：0 个角色也能渲染，点头像交给上层', () => {
    const onOpenAvatar = vi.fn();
    render(<IdentitySection ctx={makeCtx({ snapshots: [], onOpenAvatar })} />);

    expect(screen.getByTestId('profile-header-roles')).toHaveTextContent('暂无角色');
    fireEvent.click(screen.getByTestId('profile-header-avatar'));
    expect(onOpenAvatar).toHaveBeenCalledTimes(1);
  });

  test('头像提示（写云端失败）跟着身份块显示', () => {
    render(
      <IdentitySection
        ctx={makeCtx({ avatarNotice: { tone: 'error', text: '头像没保存成功，已恢复原样' } })}
      />,
    );
    expect(screen.getByTestId('profile-avatar-notice')).toHaveTextContent('已恢复原样');
  });
});
