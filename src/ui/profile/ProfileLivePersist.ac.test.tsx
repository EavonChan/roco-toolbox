import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ProfileHome } from './ProfileHome';
import { makeCtx, sampleSnapshot } from './testContext';
import type { ProfilePageContext } from './types';
import { resetProfilePanelsForTest } from './profilePanelStore';
import { resetCaptureFocusForTest } from '../../collector/captureFocusStore';
import { resetNearbyStoreForTest } from '../../collector/nearbyStore';
import { resetCaptureHistoryForTest } from '../../collector/captureHistoryStore';

/**
 * AC-52（2026-11-29 用户实机反馈；A=审核方写）
 *
 * 用户原话：「在持续采集过程中，进入到完整列表后再回来，采集状态窗消失，
 * 然后点击持续采集提示采集正在进行中」。
 *
 * 期望（原型 startLive 语义 + 用户要求）：
 * - 持续采集是**后台在跑**的状态，不是组件内临时状态；
 * - 离开「我的」页再回来：按钮应是「停止」、实时面板应恢复；
 * - 再点一次应是**停止并保存**，而不是再次发起采集（否则壳会回「采集正在进行中」）。
 */
const bridge = vi.hoisted(() => ({
  phase: 'idle' as 'idle' | 'capturing' | 'stopping',
  startCalls: 0,
  stopCalls: 0,
}));

vi.mock('../../collector/nativeCollector', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../collector/nativeCollector')>();
  return {
    ...actual,
    readCollectorState: async () => ({
      version: 1 as const,
      supported: true,
      phase: bridge.phase,
      message: '',
      packets: 0,
      bytes: 0,
      files: [],
    }),
    startCollectorCapture: async () => {
      bridge.startCalls += 1;
      bridge.phase = 'capturing';
    },
    collectorAction: async (name: string) => {
      if (name === 'startCapture') {
        bridge.startCalls += 1;
        bridge.phase = 'capturing';
        return { ok: true };
      }
      if (name === 'stopCapture') {
        bridge.stopCalls += 1;
        bridge.phase = 'idle';
        return { ok: true };
      }
      return { ok: true };
    },
  };
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { RocoCapture?: unknown }).RocoCapture;
});
beforeEach(() => {
  // 造「有采集桥」的环境（真机上才有 RocoCapture）
  (window as unknown as { RocoCapture?: unknown }).RocoCapture = {
    readState: () => '',
    action: () => '{"ok":true}',
  };
  bridge.phase = 'idle';
  bridge.startCalls = 0;
  bridge.stopCalls = 0;
  resetProfilePanelsForTest();
  resetCaptureFocusForTest();
  resetNearbyStoreForTest();
  resetCaptureHistoryForTest();
});

function s1(): ProfilePageContext {
  return makeCtx({
    loaded: true,
    snapshots: [sampleSnapshot({ accountName: '大号' })],
    accountId: 'acc-1',
    accountName: '测试甲',
    avatar: null,
    avatarNotice: null,
    todos: { loaded: true, known: true, nearbyTargets: 0 },
  });
}

describe('AC-52 持续采集跨页面保持', () => {
  test('AC-52 [S1] 开始持续采集 → 离开再回来：按钮是「停止」，点它只停止不重复开始', async () => {
    const first = render(<ProfileHome ctx={s1()} />);
    fireEvent.click(screen.getByTestId('profile-collect-live'));
    await waitFor(() => expect(bridge.startCalls).toBe(1));

    // 模拟切到「完整列表」（附近页）再回来：组件卸载后重建
    first.unmount();
    render(<ProfileHome ctx={s1()} />);

    // 回来之后仍应认得「正在采集」：同一个按钮，文案变「停止」，不再是「持续采集」
    const button = await screen.findByTestId('profile-collect-live');
    await waitFor(() => expect(button.textContent ?? '').toContain('停止'));
    expect(button.textContent ?? '').not.toContain('持续采集');

    // 实时面板也要恢复（回来能看到采集状态）
    expect(screen.getByTestId('profile-collect-inline-panel')).toBeTruthy();

    // 点停止：只发停止，不再发一次开始
    fireEvent.click(button);
    await waitFor(() => expect(bridge.stopCalls).toBe(1));
    expect(bridge.startCalls).toBe(1);
  });
});
