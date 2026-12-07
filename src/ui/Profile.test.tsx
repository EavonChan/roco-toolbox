import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Profile } from './Profile';
import type { ProfileSection } from './navigation';
import { readProfileAvatar } from '../api/profileAvatar';
import { resetMeCacheForTest } from './accountMe';
import { beginImport, resetImportOutcomeForTest, updateImportOutcome } from './importOutcomeStore';
import { clearSyncFeedback } from './syncNoticeStore';
import { clearAllSnapshots, writeSnapshots } from '../storage/snapshots';
import { refreshSnapshots, resetSnapshotCacheForTest } from '../storage/snapshotStore';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** 只关心 /api/me 的桩：返回指定用户名，其余接口一律 ok（避免单测真的打线上）。 */
const stubMe = (username: string | null): string[] => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    calls.push(path);
    const body = path.startsWith('/api/me')
      ? { ok: true, accountId: 'acc-1', createdAt: 1, username, snapshot: null }
      : { ok: true };
    return Promise.resolve(json(body));
  });
  return calls;
};

/** 头像流程的桩：/api/me 给用户名，PUT /api/sync 可按用例成功或失败。 */
const stubAvatarSession = (sync: 'ok' | 'fail'): Array<{ path: string; method: string }> => {
  const calls: Array<{ path: string; method: string }> = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = String(init?.method ?? 'GET');
    calls.push({ path, method });
    if (path.startsWith('/api/me')) {
      return Promise.resolve(json({ ok: true, accountId: 'acc-1', createdAt: 1, username: '训练家小明', snapshot: null }));
    }
    if (path === '/api/sync' && method === 'PUT') {
      return Promise.resolve(
        sync === 'fail' ? json({ error: '云端暂时不可用' }, 500) : json({ ok: true, version: 2 }),
      );
    }
    return Promise.resolve(json({ ok: true }));
  });
  return calls;
};

/** 本机已导入两只精灵：换头像的候选只来自这里。 */
const seedImportedPets = async (): Promise<void> => {
  const pet = (gameId: number, name: string) => ({
    gameId,
    name,
    gender: '母' as const,
    nature: '开朗',
    voiceDb: 100,
    medalBody: '',
    isShiny: false,
    account: '测试甲',
  });
  await writeSnapshots([
    {
      accountName: '测试甲',
      gameId: 1,
      exportedAt: '2026-11-28T00:00:00.000Z',
      importedAt: '2026-11-28T00:00:00.000Z',
      pets: [pet(3007, '魔力猫'), pet(3001, '喵喵')],
      eggs: [],
    },
  ]);
  await refreshSnapshots();
};

beforeEach(() => {
  resetMeCacheForTest();
  stubMe(null);
});

afterEach(async () => {
  cleanup();
  resetImportOutcomeForTest();
  clearSyncFeedback();
  window.localStorage.clear();
  delete window.RocoServer;
  delete window.RocoUpdate;
  vi.unstubAllGlobals();
  resetMeCacheForTest();
  await clearAllSnapshots();
  resetSnapshotCacheForTest();
});

const renderProfile = (section: ProfileSection = 'data') =>
  render(
    <Profile
      section={section}
      returnToGroups={false}
      onNavigate={vi.fn()}
    />,
  );

describe('Profile（我的）', () => {
  test('首屏卡片化：四入口 / 身份卡动作都还在，积分卡进明细页', async () => {
    await seedImportedPets();
    const onNavigate = vi.fn();
    render(
      <Profile section="data" returnToGroups={false} onNavigate={onNavigate} />,
    );
    // 2026-11-25 U2：一级导航从分段控件改成行 → 二级分区
    expect(screen.queryByLabelText('我的分区')).toBeNull();
    expect(screen.getByTestId('profile-entry-points')).toHaveTextContent('我的积分');
    // 2026-12-07：我的小组入口已删除
    expect(screen.queryByTestId('profile-section-groups')).toBeNull();
    expect(screen.queryByText('我的小组')).toBeNull();

    // 2026-12-08 标注：名字卡 / 积分卡都改成悬浮窗，不再切二级页
    expect(screen.queryByTestId('profile-section-identity')).toBeNull();
    fireEvent.click(screen.getByTestId('profile-header-identity'));
    expect(screen.getByRole('dialog', { name: '我的身份' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByTestId('profile-entry-points-title'));
    expect(screen.getByRole('dialog', { name: '我的积分' })).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalledWith({ type: 'open-profile', section: 'identity' });
    expect(onNavigate).not.toHaveBeenCalledWith({ type: 'open-profile', section: 'points' });
  });

  test('采集卡「单次采集」就地展开进度面板；蛋仓 / 货架 / 订单仍走导航', async () => {
    await seedImportedPets();
    const onNavigate = vi.fn();
    render(<Profile section="data" returnToGroups={false} onNavigate={onNavigate} />);

    // 2026-11-29 Phase 1.5：不再滚到页尾的「本机采集」块，进度面板就在采集卡下展开
    expect(screen.queryByTestId('profile-collect')).toBeNull();
    fireEvent.click(screen.getByTestId('profile-entry-collect'));
    expect(screen.getByTestId('profile-collect-inline-panel')).toHaveAttribute('data-panel', 'single');
    expect(screen.getByTestId('profile-single-stages')).toHaveTextContent('采集数据');
    expect(screen.getByTestId('profile-entry-collect')).toHaveTextContent('采集中…');

    fireEvent.click(screen.getByTestId('profile-entry-egg-stock'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-egg-stock' });

    // 2026-12-07：货架 / 订单直达集市的对应二级视图
    fireEvent.click(screen.getByTestId('profile-entry-shelf'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-market', view: 'mine' });
    fireEvent.click(screen.getByTestId('profile-entry-orders'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-market', view: 'orders' });
  });

  test('蛋仓卡不再按登录态改写副文案（登录前后都写清它去哪）', async () => {
    await seedImportedPets();
    window.localStorage.clear();
    const first = render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('采集覆盖 · 标注');
    first.unmount();

    window.localStorage.setItem('roco.accountId', 'acc-1');
    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('采集覆盖 · 标注');
  });

  test('已登录：身份卡右侧是「同步」+「切换账号」，同步在卡下就地展开', async () => {
    await seedImportedPets();
    window.localStorage.setItem('roco.accountId', 'acc-1');
    try {
      render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

      // 2026-11-29 Phase 1.5：同步能力进身份卡（不再有独立「私有同步」卡）
      expect(screen.queryByTestId('profile-sync-block')).toBeNull();
      expect(screen.getByTestId('profile-header-sync')).toHaveTextContent('同步');
      fireEvent.click(screen.getByTestId('profile-header-sync'));
      expect(screen.getByTestId('profile-identity-panel')).toBeTruthy();
      expect(screen.getByTestId('account-sync')).toHaveTextContent('立即同步');
    } finally {
      window.localStorage.clear();
    }
  });

  test('积分明细是「我的」的二级页：出现明细，返回回首页分区；不渲染更新卡', () => {
    window.RocoUpdate = { check: vi.fn(), version: () => '1.3.6' };
    const onNavigate = vi.fn();
    render(<Profile section="points" returnToGroups={false} onNavigate={onNavigate} />);

    expect(screen.getByTestId('profile-points-detail')).toBeTruthy();
    // 更新卡只属于「我的」主页（2026-12-07 标注 1）
    expect(screen.queryByTestId('app-update-card')).toBeNull();
    expect(screen.getByTestId('profile-points-title')).toHaveTextContent('积分明细');
    const cards = ['points-available', 'points-settling', 'points-ledger', 'signin-records'];
    for (const testId of cards) expect(screen.getByTestId(testId)).toBeTruthy();

    fireEvent.click(screen.getByTestId('profile-points-back'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-profile', section: 'data' });
  });

  test('概览卡挂在我的首页；分区子视图有「返回我的」并带 profile-section-data', () => {
    const onNavigate = vi.fn();
    const { rerender } = render(
      <Profile section="data" returnToGroups={false} onNavigate={onNavigate} />,
    );
    expect(screen.getByTestId('profile-header')).toBeTruthy();

    rerender(<Profile section="identity" returnToGroups={false} onNavigate={onNavigate} />);
    expect(screen.queryByTestId('profile-header')).toBeNull();
    fireEvent.click(screen.getByTestId('profile-section-data'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-profile', section: 'data' });
  });

  test('已登录：概览卡写用户名，头像取用户名首字', async () => {
    window.localStorage.setItem('roco.deviceToken', 'token-1');
    window.localStorage.setItem('roco.accountId', 'acc-1');
    stubMe('训练家小明');
    await seedImportedPets();

    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('profile-header-name')).toHaveTextContent('训练家小明');
    });
    expect(screen.getByTestId('profile-header-avatar')).toHaveTextContent('训');
    // Phase 1 起设置里不再有账号行，用户名只在身份卡上出现一份
    expect(screen.queryByTestId('profile-section-identity')).toBeNull();
  });

  test('老账号没有用户名：概览卡仍写「已登录」，头像写「已」', async () => {
    window.localStorage.setItem('roco.deviceToken', 'token-1');
    window.localStorage.setItem('roco.accountId', 'acc-1');
    await seedImportedPets();

    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

    expect(screen.getByTestId('profile-header-name')).toHaveTextContent('已登录');
    expect(screen.getByTestId('profile-header-avatar')).toHaveTextContent('已');
  });

  test('未登录：概览卡写「本机模式 · 未登录」', async () => {
    await seedImportedPets();
    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

    expect(screen.getByTestId('profile-header-name')).toHaveTextContent('本机模式 · 未登录');
  });

  test('用户名只查一次 /api/me：概览卡与账号面板共用同一份缓存', async () => {
    await seedImportedPets();
    window.localStorage.setItem('roco.deviceToken', 'token-1');
    window.localStorage.setItem('roco.accountId', 'acc-1');
    const calls = stubMe('训练家小明');

    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('profile-header-name')).toHaveTextContent('训练家小明');
    });
    // 让账号面板的后台刷新也落定，再数请求
    await act(async () => {});
    expect(calls.filter((path) => path.startsWith('/api/me'))).toHaveLength(1);
  });

  test('小组分区：未登录时给登录入口，身份面板保持隐藏', () => {
    renderProfile('groups');
    expect(screen.getByTestId('collection-groups')).toHaveAttribute('data-variant', 'admin');
    expect(screen.getByTestId('group-login-hint')).toBeTruthy();
    expect(screen.queryByTestId('account-panel')).toBeNull();
  });

  test('游戏数据里的「附近」子视图：切换发导航意图，打开时渲染附近页', async () => {
    await seedImportedPets();
    const onNavigate = vi.fn();
    const { rerender } = render(
      <Profile section="data" returnToGroups={false} onNavigate={onNavigate} />,
    );
    // Phase 1：附近入口从设置行搬到附近卡（「持续采集」就地开实时面板，不跳页）
    fireEvent.click(screen.getByTestId('profile-nearby-live'));
    expect(onNavigate).not.toHaveBeenCalledWith({ type: 'tab', page: 'nearby' });
    expect(screen.getByTestId('profile-live-progress')).toHaveTextContent('持续采集中');

    rerender(
      <Profile
        section="data"
        dataView="nearby"
        returnToGroups={false}
        onNavigate={onNavigate}
      />,
    );
    expect(screen.getByTestId('nearby-page')).toBeTruthy();
    expect(screen.queryByTestId('profile-sync-block')).toBeNull();
    // 附近是数据视图的子视图：左上角仍能回到「我的」首页
    fireEvent.click(screen.getByTestId('profile-section-data'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-profile', section: 'data' });
  });

  test('游戏数据分区：采集/同步入口与三阶段反馈都在，文件导入入口已删除', async () => {
    await seedImportedPets();
    const id = beginImport();
    updateImportOutcome(id, { local: 'saved', cloud: 'failed', message: '新增 1 个账号' });
    renderProfile('data');

    expect(screen.queryByTestId('import-input')).toBeNull();
    expect(screen.queryByTestId('import-button')).toBeNull();
    // 三阶段反馈常驻在采集 / 附近卡片同一层
    expect(screen.getByTestId('import-outcome')).toHaveTextContent('已保存到本机');
    expect(screen.getByTestId('import-outcome')).toHaveTextContent('私有云同步失败');
    expect(screen.getByTestId('import-outcome-group')).toHaveTextContent('小组未更新');
    // 2026-11-29 Phase 1.5：采集能力在采集卡下，不再有独立的本机采集 / 私有同步块
    expect(screen.queryByTestId('profile-sync-block')).toBeNull();
    fireEvent.click(screen.getByTestId('profile-entry-collect'));
    expect(screen.getByTestId('profile-collect-inline-panel')).toHaveAttribute('data-panel', 'single');
    expect(screen.getByTestId('profile-single-stages')).toHaveTextContent('采集数据');
  });

  test('清空本机数据后卡片照常显示 0 / 暂无，而不是白屏或大虚线块', async () => {
    await seedImportedPets();
    renderProfile('data');
    expect(screen.getByTestId('profile-egg-card')).toBeTruthy();

    fireEvent.click(screen.getByTestId('profile-settings-clear'));
    fireEvent.click(screen.getByTestId('clear-local-confirm'));

    await waitFor(() =>
      expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('待标注 0'),
    );
    expect(screen.getByTestId('profile-collect-card')).toHaveTextContent('暂无采集记录');
    expect(screen.getByTestId('profile-nearby-count')).toHaveTextContent('0');
    expect(screen.queryByTestId('profile-new-user-empty')).toBeNull();
  });

  test('身份分区的标题与说明写清主语', () => {
    const { rerender } = renderProfile('identity');
    expect(screen.getByTestId('profile-identity-intro')).toHaveTextContent('我的身份');
    expect(screen.getByTestId('account-panel')).toHaveTextContent('我的身份');

    rerender(<Profile section="identity" returnToGroups onNavigate={vi.fn()} />);
    expect(screen.getByTestId('profile-return-groups')).toBeTruthy();
  });

  test('「去小组查看」通过导航意图进入小组', async () => {
    await seedImportedPets();
    const id = beginImport();
    updateImportOutcome(id, { local: 'saved' });
    const onNavigate = vi.fn();
    render(
      <Profile section="data" returnToGroups={false} onNavigate={onNavigate} />,
    );
    fireEvent.click(screen.getByTestId('import-outcome-open-groups'));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-groups' });
  });

  test('环境角标跟在「检查更新」卡里，不再单独占右上角', () => {
    window.RocoUpdate = { check: vi.fn(), version: () => '1.3.6' };
    // 更新卡只属于「我的」主页；二级页（身份 / 积分明细）不渲染。
    renderProfile('data');

    const card = screen.getByTestId('app-update-card');
    expect(card.contains(screen.getByTestId('env-badge'))).toBe(true);
    expect(screen.queryByTestId('env-badge-row')).toBeNull();
  });

  test('没有更新壳（浏览器）时，环境角标挂在版本号行上', () => {
    renderProfile('identity');

    expect(screen.queryByTestId('app-update-card')).toBeNull();
    const version = screen.getByTestId('app-version');
    expect(version.contains(screen.getByTestId('env-badge'))).toBe(true);
  });

  test('连点版本号 5 次只打开服务器地址面板，不再自动切站（浏览器里没有反应）', () => {
    vi.useFakeTimers();
    try {
      const TEST_URL = 'https://test.roco-toolbox.pages.dev';
      const PROD_URL = 'https://roco-toolbox.pages.dev';
      renderProfile('identity');
      const version = screen.getByTestId('app-version');

      // 浏览器里没有 RocoServer：连点什么都不该发生
      for (let tap = 0; tap < 5; tap += 1) fireEvent.click(version);
      act(() => {
        vi.advanceTimersByTime(60);
      });
      expect(screen.queryByTestId('server-address-panel')).toBeNull();

      const apply = vi.fn(() =>
        JSON.stringify({ ok: true, message: '已切换到正式服，正在重新加载。', baseUrl: PROD_URL }),
      );
      window.RocoServer = {
        read: () => JSON.stringify({ current: TEST_URL, defaultUrl: TEST_URL, productionUrl: PROD_URL }),
        apply,
        reset: () => '{}',
      };
      for (let tap = 0; tap < 4; tap += 1) fireEvent.click(version);
      expect(screen.queryByTestId('server-address-panel')).toBeNull();

      fireEvent.click(version);
      act(() => {
        vi.advanceTimersByTime(60);
      });
      // 第 5 次只打开面板：不再自动 toggle / 探活
      expect(screen.getByTestId('server-address-panel')).toBeTruthy();
      expect(apply).not.toHaveBeenCalled();

      // 要切站必须由用户点面板里的快捷按钮
      fireEvent.click(screen.getByTestId('server-address-toggle'));
      act(() => {
        vi.advanceTimersByTime(60);
      });
      expect(apply).toHaveBeenCalledTimes(1);
      expect(apply).toHaveBeenCalledWith(PROD_URL);
    } finally {
      vi.useRealTimers();
    }
  });

  test('面板打开时不自动探活；输入错误地址才调用壳并显示原因', () => {
    vi.useFakeTimers();
    try {
      const message = '探活失败：https://roco-toolbox.pages.dev/api/health 超时，地址没有保存。';
      const apply = vi.fn(() => JSON.stringify({ ok: false, message, baseUrl: '' }));
      window.RocoServer = {
        read: () => JSON.stringify({
          current: 'https://test.roco-toolbox.pages.dev',
          defaultUrl: 'https://test.roco-toolbox.pages.dev',
          productionUrl: 'https://roco-toolbox.pages.dev',
        }),
        apply,
        reset: () => '{}',
      };
      renderProfile('identity');
      const version = screen.getByTestId('app-version');

      for (let tap = 0; tap < 5; tap += 1) fireEvent.click(version);
      act(() => {
        vi.advanceTimersByTime(60);
      });

      expect(screen.getByTestId('server-address-panel')).toBeTruthy();
      expect(apply).not.toHaveBeenCalled();

      fireEvent.change(screen.getByTestId('server-address-input'), {
        target: { value: 'https://bad.example.com' },
      });
      fireEvent.click(screen.getByTestId('server-address-save'));
      act(() => {
        vi.advanceTimersByTime(60);
      });

      expect(apply).toHaveBeenCalledWith('https://bad.example.com');
      expect(screen.getByTestId('server-address-notice')).toHaveTextContent('探活失败');
      expect(screen.getByTestId('server-address-notice')).toHaveTextContent('地址没有保存');
    } finally {
      vi.useRealTimers();
    }
  });

  test('换头像：点页头头像开弹层，只列已导入的精灵，选一只立刻换并写云端', async () => {
    window.localStorage.setItem('roco.deviceToken', 'token-1');
    window.localStorage.setItem('roco.accountId', 'acc-1');
    const calls = stubAvatarSession('ok');
    await seedImportedPets();

    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId('profile-header-name')).toHaveTextContent('训练家小明');
    });

    fireEvent.click(screen.getByTestId('profile-header-avatar'));
    expect(screen.getByTestId('avatar-picker')).toBeTruthy();
    // 只列导入过的两只，不列全图鉴
    expect(screen.getByTestId('avatar-option-3007')).toHaveTextContent('魔力猫');
    expect(screen.queryByTestId('avatar-option-3003')).toBeNull();

    fireEvent.click(screen.getByTestId('avatar-option-3007'));

    // 选完立刻生效、弹层收起
    expect(screen.queryByTestId('avatar-picker')).toBeNull();
    const headerAvatar = screen.getByTestId('profile-header-avatar');
    const image = within(headerAvatar).getByRole('img');
    expect(image).toHaveAttribute('alt', '训练家小明');
    expect(image.getAttribute('src')).toContain('/jingling/3007/icon.png');

    // 本机先落盘，再异步写云端
    expect(readProfileAvatar('acc-1')).toEqual({ kind: 'pet', gameId: 3007 });
    await waitFor(() => {
      expect(calls.some((call) => call.path === '/api/sync' && call.method === 'PUT')).toBe(true);
    });
    expect(screen.queryByTestId('profile-avatar-notice')).toBeNull();
  });

  test('换头像写云端失败：回滚成原来的头像并提示，不能显示换了其实没存', async () => {
    window.localStorage.setItem('roco.deviceToken', 'token-1');
    window.localStorage.setItem('roco.accountId', 'acc-1');
    stubAvatarSession('fail');
    await seedImportedPets();

    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId('profile-header-name')).toHaveTextContent('训练家小明');
    });

    fireEvent.click(screen.getByTestId('profile-header-avatar'));
    fireEvent.click(screen.getByTestId('avatar-option-3007'));

    await waitFor(() => {
      expect(screen.getByTestId('profile-avatar-notice')).toHaveTextContent('已恢复原样');
    });
    // 回滚到默认首字，本机也不留半截状态
    expect(screen.getByTestId('profile-header-avatar')).toHaveTextContent('训');
    expect(screen.queryByTestId('profile-header-avatar')?.querySelector('img')).toBeNull();
    expect(readProfileAvatar('acc-1')).toBeNull();
  });

  test('未登录：点头像不给设置入口，只提示登录后才能设置', () => {
    render(<Profile section="data" returnToGroups={false} onNavigate={vi.fn()} />);

    fireEvent.click(screen.getByTestId('profile-header-avatar'));

    expect(screen.queryByTestId('avatar-picker')).toBeNull();
    expect(screen.getByTestId('profile-avatar-notice')).toHaveTextContent('登录后才能设置头像');
  });
});
