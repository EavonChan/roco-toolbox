import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { useAutoImport, requestAutoImport } from '../collector/autoImportFlow';
import { isNearbyOwnedSession, resetCaptureOriginForTest } from '../collector/captureOriginStore';
import { resetCaptureFocusForTest, setCaptureFocus } from '../collector/captureFocusStore';
import type { CaptureProgress } from '../collector/captureProgress';
import { resetNearbyAlertGateForTest } from '../collector/nearbyAlert';
import { resetNearbyRetainedForTest, readNearbyRetained } from '../collector/nearbyRetainStore';
import type { NearbySnapshot } from '../collector/nearbyStore';
import { resetNearbyStoreForTest, writeNearbySnapshot } from '../collector/nearbyStore';
import type { SeasonEncounter } from '../collector/captureProgress';
import { useRareAlert } from '../collector/rareAlertStore';
import { useNearbyFeed } from '../collector/useNearbyFeed';
import { readNearbyOverlayPanels, resetNearbyOverlayPanelsForTest } from '../nearby/overlayPanels';
import { resetNearbyFilterForTest, setNearbyFilter } from '../nearby/nearbyFilterStore';
import { resetNearbyTargetsForTest, setNearbyTargets } from '../nearby/nearbyTargetStore';
import { Nearby } from './Nearby';

vi.mock('../collector/useNearbyFeed', () => ({ useNearbyFeed: vi.fn() }));
vi.mock('../collector/rareAlertStore', () => ({ useRareAlert: vi.fn(() => false) }));
vi.mock('../collector/autoImportFlow', () => ({
  useAutoImport: vi.fn(() => ({ session: null, stage: 'idle', completion: null, completionError: null, error: null })),
  requestAutoImport: vi.fn(),
}));

const pets: NearbySnapshot['pets'] = [
  {
    key: 'rare', cfgId: 10001, petId: 3002, name: '护主犬', level: 37, voiceDb: 100,
    weightPct: 99, kinds: ['big', 'high'], rare: true, alertReason: '+100dB 婉转声',
    distanceM: null, pos: { x: 100, y: 0, z: 0 },
  },
  {
    key: 'normal', cfgId: 10002, petId: 3002, name: '蹦蹦种子', level: 12, voiceDb: 3,
    weightPct: 50, kinds: [], rare: false, alertReason: null,
    distanceM: null, pos: { x: -100, y: 100, z: 0 },
  },
  {
    key: 'wanted', cfgId: 10003, petId: 3001, name: '喵喵', level: 8, voiceDb: 2,
    weightPct: 50, kinds: [], rare: false, alertReason: null,
    distanceM: null, pos: { x: 0, y: 100, z: 0 },
  },
];
const snapshot: NearbySnapshot = { session: 'capture-1.pcap', scene: 10003, pets, self: null, encounter: null, updatedAt: Date.now() };

const encounter: SeasonEncounter = {
  guardName: '龙棋士', rewardPetId: 3011, rewardName: '恶魔狼',
  level: 41, natureId: 4, natureConfirmed: true, nature: '勇敢',
  gender: '公', height: 180, weight: 82000, heightPct: 45, weightPct: 30, voiceDb: 14,
};

const feed = (
  value: NearbySnapshot | null = snapshot,
  phase: 'capturing' | 'idle' = 'capturing',
  progress: CaptureProgress | null = null,
) => {
  vi.mocked(useNearbyFeed).mockReturnValue({
    state: {
      version: 1, supported: true, phase, message: '', packets: 1, bytes: 1,
      files: [], progressVersion: 1, fileId: 'capture-1.pcap', savedBytes: 1,
    },
    snapshot: value, checked: true, error: null, checking: false, refresh: vi.fn(), progress,
  });
};

/** 「数据已收齐」的进度（我的页发起的采集停在附近页时，由 autoImportFlow 接手） */
const readyProgress: CaptureProgress = {
  session: 'capture-1.pcap',
  analysis: {
    fingerprint: 'f', hasGameTraffic: true, hasKey: true, hasProfile: true,
    accountCount: 1, boxes: 1, records: 1, missingRecords: 0,
    hasEggInventory: true, eggInventoryComplete: true, eggRecords: 1,
    completionCandidate: true, truncated: false, flowErrors: 0, stableWaitMs: 0,
  },
  checkedAt: 0, stableSince: 0, remainingMs: 0, stage: 'ready',
};

/** 安卓壳带悬浮面板桥（window.RocoCapture.updateNearbyOverlay）：返回推送 spy */
const shellWithOverlay = () => {
  const updateNearbyOverlay = vi.fn((_json: string) => 'ok');
  window.RocoCapture = {
    getState: () => '{}',
    updateBattleOverlay: vi.fn(() => 'ok'),
    updateNearbyOverlay,
  } as unknown as Window['RocoCapture'];
  return updateNearbyOverlay;
};

const openList = () => fireEvent.click(screen.getByRole('button', { name: '列表' }));

beforeEach(() => {
  resetCaptureFocusForTest();
  resetNearbyRetainedForTest();
  resetNearbyStoreForTest();
  resetNearbyAlertGateForTest();
  resetCaptureOriginForTest();
  resetNearbyOverlayPanelsForTest();
  resetNearbyFilterForTest();
  resetNearbyTargetsForTest();
  window.localStorage.clear();
  vi.mocked(useRareAlert).mockReturnValue(false);
  vi.mocked(useAutoImport).mockReturnValue({ session: null, stage: 'idle', completion: null, completionError: null, error: null });
  vi.mocked(requestAutoImport).mockReset();
  delete window.RocoCapture;
  delete window.rocoDesktop;
});

describe('附近页', () => {
  test('有数据时显示状态与地图', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    expect(screen.getByTestId('nearby-map')).toBeTruthy();
    expect(screen.getByText(/场景 10003/)).toBeTruthy();
    expect(screen.getByText(/附近 3 只/)).toBeTruthy();
  });

  test('赛季奇遇战显示捕获后的精灵名与百分比（焦点=战斗）', () => {
    setCaptureFocus('battle');
    feed({ ...snapshot, encounter });
    render(<Nearby onNavigate={vi.fn()} />);
    const card = screen.getByTestId('nearby-battle-card');
    expect(card.textContent).toContain('恶魔狼');
    expect(card.textContent).toContain('守卫 龙棋士');
    expect(card.textContent).toContain('Lv41');
    expect(card.textContent).toContain('公');
    expect(card.textContent).toContain('勇敢');
    expect(card.textContent).toContain('高45%');
    expect(card.textContent).toContain('重30%');
    expect(card.textContent).toContain('+14dB');
  });

  test('还没拿到真实 petId 时不猜精灵名，显示守卫名（焦点=战斗）', () => {
    setCaptureFocus('battle');
    feed({ ...snapshot, encounter: { ...encounter, rewardPetId: null, rewardName: '' } });
    render(<Nearby onNavigate={vi.fn()} />);
    const card = screen.getByTestId('nearby-battle-card');
    expect(card.textContent).toContain('龙棋士');
    expect(card.textContent).toContain('捕获后确认精灵');
  });

  test('「全部」档列出附近全部精灵（普通精灵也出现）', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    expect(screen.getAllByTestId('nearby-row')).toHaveLength(3);
    expect(screen.getByText(/护主犬/)).toBeTruthy();
    expect(screen.getByText(/蹦蹦种子/)).toBeTruthy();
    expect(screen.getByText(/喵喵/)).toBeTruthy();
  });

  test('只看稀有时列表只剩稀有精灵', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    fireEvent.click(screen.getByRole('button', { name: '稀有' }));
    const rows = screen.getAllByTestId('nearby-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('护主犬');
    expect(screen.queryByText(/蹦蹦种子/)).toBeNull();
    expect(screen.queryByText(/喵喵/)).toBeNull();
  });

  test('普通精灵也显示身高 / 体重百分比（不再等体型牌）', () => {
    const shiny = {
      key: 'shiny', cfgId: 10005, petId: 3010, name: '水蓝蓝', level: 22, voiceDb: 2,
      weightPct: 61.4, heightPct: 38.2, kinds: ['shiny'], rare: true, alertReason: null,
      distanceM: null, pos: { x: 30, y: 40, z: 0 },
    };
    feed({ ...snapshot, pets: [shiny], self: { x: 0, y: 0 } });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    const row = screen.getByTestId('nearby-row');
    expect(row.textContent).toContain('高38.2%');
    expect(row.textContent).toContain('重61.4%');
  });

  test('缺身高时显示「高—」，体重照常显示', () => {
    const noHeight = {
      key: 'no-height', cfgId: 10006, petId: 3011, name: '格兰花', level: 28, voiceDb: 96,
      weightPct: 48.1, heightPct: null, kinds: ['high'], rare: true, alertReason: null,
      distanceM: null, pos: { x: 0, y: 0, z: 0 },
    };
    feed({ ...snapshot, pets: [noHeight], self: { x: 0, y: 0 } });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    const row = screen.getByTestId('nearby-row');
    expect(row.textContent).toContain('高—');
    expect(row.textContent).toContain('重48.1%');
  });

  test('有体型牌时「高 / 重」数字点亮（百分位只当数字看）', () => {
    const badge = {
      key: 'badge', cfgId: 10007, petId: 3209, name: '小翼龙', level: 42, voiceDb: 0,
      weightPct: 50, heightPct: 50, kinds: ['small'], rare: true, alertReason: null,
      distanceM: null, pos: { x: 0, y: 0, z: 0 },
    };
    feed({ ...snapshot, pets: [badge], self: { x: 0, y: 0 } });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    expect(screen.getByText('重50%').className).toContain('text-amber-700');
    expect(screen.getByText('高50%').className).toContain('text-amber-700');
  });

  test('没有体型牌时百分位再低也不点亮（25.33kg 小翼龙就是这种）', () => {
    const noBadge = {
      key: 'no-badge', cfgId: 10008, petId: 3209, name: '小翼龙', level: 42, voiceDb: 0,
      weightPct: 2, heightPct: 0, kinds: ['shiny'], rare: true, alertReason: null,
      distanceM: null, pos: { x: 0, y: 0, z: 0 },
    };
    feed({ ...snapshot, pets: [noBadge], self: { x: 0, y: 0 } });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    // 数字照常显示（只是不点亮）
    expect(screen.getByTestId('nearby-row').textContent).toContain('重2%');
    expect(screen.getByText('重2%').className).not.toContain('text-amber-700');
    expect(screen.getByText('高0%').className).not.toContain('text-amber-700');
  });

  test('附近精灵列表价值分级：高价值焦点高亮，普通野生紧凑单行且点开可见完整详情', () => {
    feed({ ...snapshot, self: { x: 0, y: 0 } });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();

    const focusTier = screen.getByTestId('nearby-tier-focus');
    const normalTier = screen.getByTestId('nearby-tier-normal');
    expect(focusTier.textContent).toContain('高价值焦点 · 1 只');
    expect(normalTier.textContent).toContain('普通野生 · 2 只');

    const focusRow = within(focusTier).getByTestId('nearby-row');
    expect(focusRow.getAttribute('data-tier')).toBe('focus');
    expect(focusRow.className).toContain('border-l-4');
    expect(focusRow.textContent).toContain('护主犬');
    expect(focusRow.textContent).toContain('目标出现！');
    expect(focusRow.textContent).toContain('大块头');
    expect(focusRow.textContent).toContain('婉转声');
    expect(focusRow.textContent).toContain('重99%');

    const normalRows = within(normalTier).getAllByTestId('nearby-row');
    expect(normalRows).toHaveLength(2);
    expect(normalRows[0].getAttribute('data-tier')).toBe('normal');
    expect(normalRows[0].className).not.toContain('border-l-4');
    // 紧凑单行：仅展示精灵名 + 等级 + 距离方位，不堆砌性格/三维数据
    expect(normalRows[0].textContent).toContain('Lv');
    expect(normalRows[0].textContent).not.toContain('性格');
    expect(normalRows[0].textContent).not.toContain('重50%');

    // 点击普通野生行同样可展开完整详情
    fireEvent.click(normalRows[0]);
    expect(normalRows[0].getAttribute('aria-expanded')).toBe('true');
    expect(normalRows[0].textContent).toContain('体重');
    expect(normalRows[0].textContent).toContain('50%');
  });

  test('顶部强提醒默认折叠成紧凑摘要条，点「设置 ›」展开详细开关', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);

    const card = screen.getByTestId('nearby-alert-card');
    expect(card.getAttribute('data-expanded')).toBe('false');
    expect(screen.getByTestId('nearby-alert-summary').textContent).toContain('强提醒');
    expect(screen.getByTestId('nearby-alert-summary').textContent).toContain('稀有提醒关');
    expect(screen.queryByTestId('nearby-alert-panel')).toBeNull();

    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    expect(card.getAttribute('data-expanded')).toBe('true');
    expect(screen.getByTestId('nearby-alert-panel')).toBeTruthy();
    expect(screen.getByTestId('nearby-alert-rare')).toBeTruthy();
  });

  test('没有奇遇战数据时战斗奇遇收成极简一行状态条，不抢雷达重心', () => {
    feed({ ...snapshot, encounter: null });
    render(<Nearby onNavigate={vi.fn()} />);
    expect(screen.getByTestId('battle-encounter-idle')).toBeTruthy();
    expect(screen.queryByTestId('battle-encounter-detail')).toBeNull();
    expect(screen.queryByTestId('battle-target-editor')).toBeNull();
  });

  test('目标出现：不再写「可提醒 · +100dB」，+100dB 只出现一次', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    const row = screen.getAllByTestId('nearby-row')[0];
    expect(row.textContent).toContain('目标出现！');
    expect(row.textContent).not.toContain('可提醒');
    expect((row.textContent ?? '').match(/\+100dB/g) ?? []).toHaveLength(1);
  });

  test('点开一行能看到完整详情', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    const row = screen.getAllByTestId('nearby-row')[0];
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(row.textContent).toContain('首次');
    expect(row.textContent).toContain('最近');
    expect(row.textContent).toContain('坐标');
    expect(row.textContent).toContain('#3002');
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('false');
  });

  test('需求入口整体下线：没有需求筛选、需求 chip 或需求文案', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    expect(screen.queryByRole('button', { name: '需求' })).toBeNull();
    expect(screen.queryByText(/需求中心/)).toBeNull();
    expect(screen.queryByText(/可叫发需求的人来抓/)).toBeNull();
  });

  test('目标档：搜索 + 勾选后只留蹲守目标（普通精灵也算高价值进列表）', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-filter-target'));
    fireEvent.change(screen.getByTestId('nearby-target-search'), { target: { value: '喵' } });
    fireEvent.click(screen.getByTestId('nearby-target-option-3001'));
    fireEvent.click(screen.getByTestId('nearby-target-done'));

    expect(screen.getByTestId('nearby-target-row').textContent).toContain('喵喵');
    openList();
    const rows = screen.getAllByTestId('nearby-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('喵喵');
    expect(screen.queryByText(/护主犬/)).toBeNull();
    expect(screen.getByTestId('nearby-target-status').textContent).toContain('目标 1 只');
  });

  test('目标都不在视野时只给等待提示，不列别的精灵', () => {
    feed();
    act(() => {
      setNearbyTargets([9999]);
      setNearbyFilter('target');
    });
    render(<Nearby onNavigate={vi.fn()} />);

    const status = screen.getByTestId('nearby-target-status');
    expect(status.textContent).toContain('目标的 1 只都不在视野内');
    expect(status.textContent).toContain('已等待');
    openList();
    expect(screen.queryAllByTestId('nearby-row')).toHaveLength(0);
    expect(screen.getByText('目标的 1 只都不在视野内')).toBeTruthy();
  });

  test('目标出现时弹强提示与系统通知', async () => {
    const notify = vi.fn((_title: string, _body: string) => '');
    window.RocoCapture = { getState: () => '{}', notifyRareAlert: notify };
    vi.mocked(useRareAlert).mockReturnValue(true);
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    expect(notify.mock.calls[0][0]).toBe('稀有精灵出现！');
    expect(String(notify.mock.calls[0][1])).toContain('护主犬');
    expect(String(notify.mock.calls[0][1])).toContain('+100dB');
    expect(screen.getByTestId('nearby-alert')).toBeTruthy();
  });

  test('全屏后左上角显示概要与更新时间，可切到列表，关闭退出', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-fullscreen-open'));
    const overlay = screen.getByTestId('nearby-fullscreen-view');
    expect(within(overlay).getByText(/附近精灵 · 采集中/)).toBeTruthy();
    expect(within(overlay).getByText(/场景 10003/)).toBeTruthy();
    expect(within(overlay).getByText(/更新于/)).toBeTruthy();
    // 全屏内可切换成列表
    fireEvent.click(screen.getByTestId('nearby-fullscreen-view-list'));
    expect(screen.getByTestId('nearby-fullscreen-list')).toBeTruthy();
    fireEvent.click(screen.getByTestId('nearby-fullscreen-view-map'));
    expect(screen.queryByTestId('nearby-fullscreen-list')).toBeNull();
    fireEvent.click(screen.getByTestId('nearby-fullscreen-close'));
    expect(screen.queryByTestId('nearby-fullscreen-view')).toBeNull();
  });

  test('没有数据时显示空状态，点按钮去开始采集', () => {
    // 无采集桥（网页版）：state 读出来是 null，只有跳转入口
    vi.mocked(useNearbyFeed).mockReturnValue({
      state: null, snapshot: null, checked: true, error: null, checking: false,
      refresh: vi.fn(), progress: null,
    });
    const onNavigate = vi.fn();
    render(<Nearby onNavigate={onNavigate} />);
    expect(screen.getByText('还没有附近精灵数据')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '去开始采集' }));
    expect(onNavigate).toHaveBeenCalledWith({ type: 'open-profile', section: 'data' });
  });

  test('只有普通精灵时也进「全部」列表（不再按高价值过滤）', () => {
    feed({ ...snapshot, pets: [pets[1]] });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    expect(screen.getAllByTestId('nearby-row')).toHaveLength(1);
    expect(screen.getByText(/蹦蹦种子/)).toBeTruthy();
  });

  test('附近没有精灵时「全部」档提示「附近暂时没有精灵」', () => {
    feed({ ...snapshot, pets: [] });
    render(<Nearby onNavigate={vi.fn()} />);
    openList();
    expect(screen.getByText('附近暂时没有精灵')).toBeTruthy();
  });

  test('常驻表只存高价值：快照刷新与 30s 清理都不会把普通精灵写进常驻', async () => {
    vi.useFakeTimers();
    try {
      feed();
      writeNearbySnapshot(snapshot);
      render(<Nearby onNavigate={vi.fn()} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(readNearbyRetained().map((row) => row.key)).toEqual(['rare']);
      // 30s 定时清理：过去这里把整份快照（含普通精灵）写进常驻
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(readNearbyRetained().map((row) => row.key)).toEqual(['rare']);
      expect(readNearbyRetained().every((row) => row.highValue)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  test('有采集桥：本页「开始采集」把会话标记为附近发起（不自动停止 / 导入）', async () => {
    feed(null, 'idle');
    const bridge = {
      getState: () => '{}',
      startCapture: vi.fn(() => ''),
      stopCapture: vi.fn(() => ''),
    };
    window.RocoCapture = bridge;
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-capture-toggle'));
    await waitFor(() => expect(bridge.startCapture).toHaveBeenCalledTimes(1));
    // 待绑定窗口内：这路采集算附近发起，我的页的自动导入会跳过它
    expect(isNearbyOwnedSession()).toBe(true);
    expect(bridge.stopCapture).not.toHaveBeenCalled();
  });

  test('有采集桥且未采集：空态不给「去开始采集」跳转，本页开关直接开始', () => {
    feed(null, 'idle');
    window.RocoCapture = { getState: () => '{}', startCapture: vi.fn(() => '') };
    render(<Nearby onNavigate={vi.fn()} />);
    expect(screen.queryByRole('button', { name: '去开始采集' })).toBeNull();
    expect(screen.getByTestId('nearby-capture-toggle')).toBeTruthy();
  });

  test('开始采集前检查悬浮窗权限：没授权先询问，可直接开始', async () => {
    feed(null, 'idle');
    const bridge = {
      getState: () => '{}',
      canDrawOverlay: vi.fn(() => 'false'),
      startCapture: vi.fn(() => ''),
      requestOverlayPermission: vi.fn(() => ''),
    };
    window.RocoCapture = bridge;
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-capture-toggle'));
    await waitFor(() => expect(screen.getByTestId('overlay-permission-dialog')).toBeTruthy());
    expect(bridge.startCapture).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '先不用悬浮球' }));
    await waitFor(() => expect(bridge.startCapture).toHaveBeenCalledWith('battle'));
  });

  test('选择去开启悬浮窗权限：跳系统设置，返回页面后自动开始采集', async () => {
    feed(null, 'idle');
    const bridge = {
      getState: () => '{}',
      canDrawOverlay: vi.fn(() => 'false'),
      startCapture: vi.fn(() => ''),
      requestOverlayPermission: vi.fn(() => ''),
    };
    window.RocoCapture = bridge;
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-capture-toggle'));
    await waitFor(() => expect(screen.getByRole('button', { name: '去开启权限' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '去开启权限' }));
    await waitFor(() => expect(bridge.requestOverlayPermission).toHaveBeenCalledTimes(1));
    expect(bridge.startCapture).not.toHaveBeenCalled();
    // 从系统设置返回：页面重新可见后自动继续
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(bridge.startCapture).toHaveBeenCalledWith('battle'));
  });

  test('已授权悬浮窗时不再询问，直接开始', async () => {
    feed(null, 'idle');
    const bridge = {
      getState: () => '{}',
      canDrawOverlay: vi.fn(() => 'true'),
      startCapture: vi.fn(() => ''),
      requestOverlayPermission: vi.fn(() => ''),
    };
    window.RocoCapture = bridge;
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-capture-toggle'));
    await waitFor(() => expect(bridge.startCapture).toHaveBeenCalledWith('battle'));
    expect(screen.queryByTestId('overlay-permission-dialog')).toBeNull();
    expect(bridge.requestOverlayPermission).not.toHaveBeenCalled();
  });

  test('无采集快照且默认跑图模式时：强提醒「管理」打开蹲守名单，「设置」切战斗并显示战斗目标设置', () => {
    feed(null, 'idle');
    render(<Nearby onNavigate={vi.fn()} />);
    expect(screen.queryByTestId('battle-target-editor')).toBeNull();

    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    fireEvent.click(screen.getByTestId('nearby-alert-targets'));
    expect(screen.getByTestId('nearby-target-sheet')).toBeTruthy();

    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    fireEvent.click(screen.getByTestId('nearby-alert-battle'));
    expect(screen.getByTestId('battle-target-editor')).toBeTruthy();
  });

  test('网页端 / 旧壳没有 updateNearbyOverlay 时不显示展开内容开关', () => {
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    expect(screen.getByTestId('nearby-alert-card')).toBeTruthy();
    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    expect(screen.queryByTestId('nearby-alert-panels')).toBeNull();
  });

  test('有悬浮面板桥时，开关跟随采集模式：默认跑图模式只开跑图', () => {
    shellWithOverlay();
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    expect(screen.getByTestId('nearby-alert-panels')).toBeTruthy();
    expect(screen.getByTestId('nearby-alert-panel-battle').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('nearby-alert-panel-nearby').getAttribute('aria-pressed')).toBe('true');
  });

  test('跑图模式下先手动打开战斗、再关掉跑图 → 只剩战斗并置灰', () => {
    shellWithOverlay();
    feed();
    render(<Nearby onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    const battle = screen.getByTestId('nearby-alert-panel-battle') as HTMLButtonElement;
    const nearby = screen.getByTestId('nearby-alert-panel-nearby') as HTMLButtonElement;
    // 跟随模式下只有一块，唯一开着的那块置灰（至少留一项）
    expect(nearby.disabled).toBe(true);
    expect(battle.disabled).toBe(false);

    fireEvent.click(battle); // 手动强制打开战斗（两块都开）
    expect(readNearbyOverlayPanels()).toEqual({ battle: true, nearby: true });

    fireEvent.click(nearby); // 关掉跑图，只剩战斗
    expect(readNearbyOverlayPanels()).toEqual({ battle: true, nearby: false });
    expect(screen.getByTestId('nearby-alert-panel-nearby').getAttribute('aria-pressed')).toBe('false');
    expect((screen.getByTestId('nearby-alert-panel-battle') as HTMLButtonElement).disabled).toBe(true);
  });

  // 悬浮面板推送到安卓壳的生命周期已移到应用级：见 src/nearby/useNearbyOverlayPush.test.tsx
  // （推送跟随采集状态，不再随本页挂载 / 卸载）

  test('「数据已收齐」时触发全局自动导入（附近页只是发起方，跳不跳由归属决定）', () => {
    feed(null, 'idle', readyProgress);
    render(<Nearby onNavigate={vi.fn()} />);
    expect(requestAutoImport).toHaveBeenCalledWith('capture-1.pcap');
  });

  test('自动导入流程的行内错误也在附近页展示', () => {
    feed();
    vi.mocked(useAutoImport).mockReturnValue({
      session: 'capture-1.pcap', stage: 'failed', completion: null, completionError: null,
      error: '停止采集失败，请重试',
    });
    render(<Nearby onNavigate={vi.fn()} />);
    expect(screen.getByText('停止采集失败，请重试')).toBeTruthy();
  });
});

/** 桌面小窗桥（window.rocoDesktop.updateNearbyOverlay）：返回推送 spy */
const desktopWithOverlay = () => {
  const updateNearbyOverlay = vi.fn((_text: string) => '');
  window.rocoDesktop = {
    platform: 'win32',
    version: '1',
    updateNearbyOverlay,
    showOverlay: vi.fn(() => ''),
    hideOverlay: vi.fn(() => ''),
    getOverlayState: vi.fn(() => '{}'),
  };
  return updateNearbyOverlay;
};

describe('桌面悬浮小窗', () => {
  test('推送与手机面板同一份口径：分贝、方位箭头、自身朝向、地图点位', async () => {
    feed();
    const update = desktopWithOverlay();
    render(<Nearby onNavigate={vi.fn()} />);
    await waitFor(() => expect(update).toHaveBeenCalled());
    const calls = update.mock.calls;
    const payload = JSON.parse(String(calls[calls.length - 1]?.[0]));
    const rare = payload.pets.find((pet: { key: string }) => pet.key === 'rare');
    expect(rare.voiceDb).toBe(100);
    expect(rare.level).toBe(37);
    expect(rare.bearingArrow).toBeTruthy();
    expect(payload.mapPets.length).toBe(3);
    // 快照没有朝向数据时不伪造箭头：字段为 null，小窗退回圆点
    expect(payload.selfHeading).toBeNull();
  });

  test('停止采集时收起小窗', async () => {
    feed();
    const update = desktopWithOverlay();
    const hideOverlay = vi.fn(() => '');
    window.rocoDesktop!.hideOverlay = hideOverlay;
    const view = render(<Nearby onNavigate={vi.fn()} />);
    await waitFor(() => expect(update).toHaveBeenCalled());
    feed(null, 'idle');
    view.rerender(<Nearby onNavigate={vi.fn()} />);
    await waitFor(() => expect(hideOverlay).toHaveBeenCalled());
  });

  test('小窗同时带战斗卡与两块显隐开关（默认都开）', async () => {
    feed({ ...snapshot, encounter });
    const update = desktopWithOverlay();
    render(<Nearby onNavigate={vi.fn()} />);
    await waitFor(() => expect(update).toHaveBeenCalled());

    const calls = update.mock.calls;
    const payload = JSON.parse(String(calls[calls.length - 1]?.[0]));
    expect(payload.battle).toMatchObject({
      guardName: '龙棋士',
      name: '恶魔狼',
      level: 41,
      gender: '公',
      nature: '勇敢',
      heightM: 1.8,
      weightKg: 82,
      voiceDb: 14,
      hitTarget: false,
    });
    expect(payload.showBattle).toBe(true);
    expect(payload.showNearby).toBe(true);
  });

  test('「悬浮窗显示」关掉战斗后立即重推：只留跑图块', async () => {
    feed({ ...snapshot, encounter });
    const update = desktopWithOverlay();
    render(<Nearby onNavigate={vi.fn()} />);
    await waitFor(() => expect(update).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId('nearby-alert-toggle'));
    fireEvent.click(screen.getByTestId('nearby-alert-panel-battle'));
    await waitFor(() => {
      const calls = update.mock.calls;
      const latest = JSON.parse(String(calls[calls.length - 1]?.[0]));
      expect(latest.showBattle).toBe(false);
      expect(latest.showNearby).toBe(true);
    });
  });
});
