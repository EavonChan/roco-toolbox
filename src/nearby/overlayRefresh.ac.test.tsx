import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { NearbySnapshot } from '../collector/nearbyStore';
import { resetNearbyStoreForTest, writeNearbySnapshot } from '../collector/nearbyStore';
import { resetCaptureFocusForTest } from '../collector/captureFocusStore';
import { resetNearbyOverlayBridgeForTest } from './overlayBridge';
import { resetNearbyOverlayPanelsForTest } from './overlayPanels';
import { useNearbyOverlayPush } from './useNearbyOverlayPush';
import { mergeOverlayFields, type NearbyOverlayPayload } from './overlayPayload';

/**
 * AC-53 / AC-54（2026-11-29 用户实机反馈；A=审核方写）
 *
 * 用户原话：
 * 1.「刚刚采集的有个稀有的潇逸龙悬浮窗不更新了，需要重新打开小布助手才能正常刷新，这种问题好多次了」
 * 2.「还有时候声音体重性格会不显示」
 *
 * 根因（已定位）：
 * 1. `useNearbyOverlayPush` 的推送定时器里写了 `if (!document.hidden) read()`——
 *    用户切到游戏时网页处于 hidden，**整条推送直接停**，所以悬浮窗停在最后一帧，
 *    重新打开 App（页面变可见）才恢复。悬浮窗本来就是给「在游戏里」用的，后台必须继续推。
 * 2. 解析是分帧到的：某些帧只带部分字段（身高/体重/性格），下一帧缺失时被写成 null，
 *    悬浮窗就闪没/一直空。要**按精灵 key 保留上一次的非空字段**。
 */

const snapshot: NearbySnapshot = {
  session: 'capture-1.pcap',
  scene: 10003,
  pets: [{
    key: 'rare',
    cfgId: 10001,
    petId: 3002,
    name: '潇逸龙',
    level: 37,
    voiceDb: 100,
    weightPct: 99,
    kinds: ['big', 'high'],
    rare: true,
    alertReason: '+100dB 婉转声',
    distanceM: null,
    pos: { x: 100, y: 0, z: 0 },
  }],
  self: null,
  encounter: null,
  updatedAt: Date.now(),
};

type Phase = 'idle' | 'starting' | 'capturing' | 'stopping' | 'failed';

function Harness() {
  useNearbyOverlayPush();
  return null;
}

function installShell(phase: () => Phase) {
  const update = vi.fn((_json: string) => 'ok');
  const getState = vi.fn(() => JSON.stringify({
      version: 1,
      supported: true,
      phase: phase(),
      message: '',
      packets: 1,
      bytes: 1,
      files: [],
      progressVersion: 1,
      fileId: 'capture-1.pcap',
      savedBytes: 1,
    }));
  (window as unknown as { RocoCapture: unknown }).RocoCapture = {
    getState,
    updateNearbyOverlay: update,
  };
  return { update, getState };
}

/** 让 document.hidden 可控（模拟用户切到游戏） */
function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', {
    value: hidden ? 'hidden' : 'visible',
    configurable: true,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('AC-53 页面切到后台（游戏里）时悬浮窗仍持续刷新', () => {
  beforeEach(() => {
    resetNearbyStoreForTest();
    resetNearbyOverlayBridgeForTest();
    resetNearbyOverlayPanelsForTest();
    resetCaptureFocusForTest();
    setHidden(false);
  });
  afterEach(() => {
    cleanup();
    setHidden(false);
    delete (window as unknown as { RocoCapture?: unknown }).RocoCapture;
  });

  test('AC-53 document.hidden=true 时仍会周期性读采集状态（悬浮窗才会继续刷新）', async () => {
    const { getState } = installShell(() => 'capturing');
    writeNearbySnapshot(snapshot);
    render(<Harness />);

    // 先确认前台在轮询
    await waitFor(() => expect(getState.mock.calls.length).toBeGreaterThan(0));

    // 用户切到游戏：页面 hidden。等 visibilitychange 那一次读完，再观察是否仍在周期读。
    setHidden(true);
    await new Promise((r) => setTimeout(r, 300));
    const before = getState.mock.calls.length;
    await new Promise((r) => setTimeout(r, 1500));

    // 后台必须继续读（否则解析停更 → 悬浮窗停在旧数据，要重开 App 才刷新）
    expect(getState.mock.calls.length).toBeGreaterThan(before);
  });
});

describe('AC-54 分帧缺字段时保留上一次的身高/体重/性格', () => {
  test('AC-54 新一帧字段为 null 时，沿用上一帧的非空值', () => {
    const pet = (over: Partial<NearbyOverlayPayload['pets'][number]>) => ({
      key: 'rare',
      name: '潇逸龙',
      level: 37,
      distanceM: null,
      bearingArrow: null,
      heightPct: 12.3,
      weightPct: 99,
      voiceDb: 100,
      nature: '固执',
      ...over,
    });
    const prev = {
      pets: [pet({})],
      visible: true,
      paused: false,
    } as unknown as NearbyOverlayPayload;
    const next = {
      pets: [pet({ heightPct: null, weightPct: null, nature: null })],
      visible: true,
      paused: false,
    } as unknown as NearbyOverlayPayload;

    const merged = mergeOverlayFields(prev, next);
    expect(merged.pets[0].heightPct).toBe(12.3);
    expect(merged.pets[0].weightPct).toBe(99);
    expect(merged.pets[0].nature).toBe('固执');
  });

  test('AC-54 新帧有值就用新值（不是永远用旧值）', () => {
    const prev = {
      pets: [{ key: 'rare', heightPct: 12.3, weightPct: 99, nature: '固执' }],
      visible: true,
    } as unknown as NearbyOverlayPayload;
    const next = {
      pets: [{ key: 'rare', heightPct: 45.6, weightPct: 10, nature: '胆小' }],
      visible: true,
    } as unknown as NearbyOverlayPayload;
    const merged = mergeOverlayFields(prev, next);
    expect(merged.pets[0].heightPct).toBe(45.6);
    expect(merged.pets[0].nature).toBe('胆小');
  });
});
