import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CaptureAnalysis } from '../collector/captureProgress';
import { resetBattleTargetForTest, setBattleTarget } from '../collector/battleTargetStore';
import { resetCaptureFocusForTest } from '../collector/captureFocusStore';
import { resetNearbyStoreForTest } from '../collector/nearbyStore';
import { resetLiveLoopForTest } from '../collector/useCaptureProgress';
import { resetNearbyOverlayBridgeForTest } from '../nearby/overlayBridge';
import { resetNearbyOverlayPanelsForTest } from '../nearby/overlayPanels';
import { resetDecodeWorkerForTest } from '../pcap/decodeInWorker';
import { NativeDecoderPage } from './NativeDecoderPage';
import { isNativeDecoderMode } from './nativeDecoderMode';

/**
 * 前台服务自持解码页（2026-12-02）。
 *
 * AC 对应的网页侧：
 * - 只有 `?nativeDecoder=1` 才走最小模式，其它情况（含拼错）仍是完整 App；
 * - 最小模式不渲染任何 App 界面，只挂「解码 + 悬浮面板推送」；
 * - 采集停止时把 `visible:false` 推给壳，面板收起。
 */
const analysis: CaptureAnalysis = {
  fingerprint: 'a',
  hasGameTraffic: true,
  hasKey: true,
  hasProfile: true,
  accountCount: 1,
  boxes: 1,
  records: 1,
  missingRecords: 0,
  hasEggInventory: true,
  eggInventoryComplete: true,
  eggRecords: 0,
  completionCandidate: true,
  truncated: false,
  flowErrors: 0,
  stableWaitMs: 12000,
  nearbyScene: 10003,
  nearby: [{
    key: 'rare', cfgId: 10001, petId: 3002, name: '护主犬', level: 37, voiceDb: 100,
    weightPct: 99, kinds: ['big'], rare: true, alertReason: null, distanceM: null,
    pos: { x: 100, y: 0, z: 0 },
  }],
  encounter: {
    guardName: '龙棋士', rewardPetId: 3011, rewardName: '恶魔狼', level: 41,
    natureId: 4, natureConfirmed: true, nature: '勇敢', gender: '公',
    height: 180, weight: 82000, heightPct: 45, weightPct: 30, voiceDb: 14,
  },
};

type Phase = 'idle' | 'capturing' | 'stopping';

function installShell(phase: () => Phase) {
  const update = vi.fn((_json: string) => 'ok');
  const battleUpdate = vi.fn((_payload: unknown) => 'ok');
  let inspectCalls = 0;
  (window as unknown as { RocoCapture: unknown }).RocoCapture = {
    getState: () => JSON.stringify({
      version: 1, supported: true, phase: phase(), message: '',
      packets: 1, bytes: 200, files: [], progressVersion: 1,
      fileId: 'capture-1.pcap', savedBytes: 200,
    }),
    inspectCapture: () => {
      inspectCalls += 1;
      return JSON.stringify({
        id: 'capture-1.pcap',
        size: 200,
        generation: 0,
        url: 'https://roco-share.invalid/native/2b5f0c1e-6a1d-4b3e-9a6e-1f2c3d4e5f60',
      });
    },
    updateNearbyOverlay: update,
    updateBattleOverlay: battleUpdate,
  };
  return { update, battleUpdate, inspectCalls: () => inspectCalls };
}

const lastPayload = (update: ReturnType<typeof vi.fn>) =>
  JSON.parse(String(update.mock.calls[update.mock.calls.length - 1][0]));

interface BattlePayload {
  visible: boolean;
  hit?: boolean;
  fields?: Array<{ text: string }>;
}
const lastBattlePayload = (update: ReturnType<typeof vi.fn>): BattlePayload =>
  update.mock.calls[update.mock.calls.length - 1][0] as BattlePayload;

/** 与 useCaptureProgress 单测同一套桩：Worker 直接回一份分析结果，fetch 回增量字节 */
function stubDecode(): void {
  class WorkerStub {
    onmessage?: (event: unknown) => void;
    terminate() {}
    postMessage(message: { id?: number }) {
      queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, value: analysis } }));
    }
  }
  vi.stubGlobal('Worker', WorkerStub);
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const match = /[?&]from=(\d+)/.exec(String(input));
    const from = match ? Number(match[1]) : 0;
    return {
      ok: true,
      headers: { get: (name: string) => (name === 'X-Capture-From' ? String(from) : null) },
      arrayBuffer: async () => new Uint8Array(Math.max(0, 200 - from)).buffer,
    } as unknown as Response;
  }));
}

describe('nativeDecoder 模式判定', () => {
  test('只有 ?nativeDecoder=1 才进最小模式', () => {
    expect(isNativeDecoderMode('?nativeDecoder=1')).toBe(true);
    expect(isNativeDecoderMode('?foo=bar&nativeDecoder=1')).toBe(true);
    expect(isNativeDecoderMode('?nativeDecoder=0')).toBe(false);
    expect(isNativeDecoderMode('?nativeDecoder=true')).toBe(false);
    expect(isNativeDecoderMode('')).toBe(false);
    expect(isNativeDecoderMode('?native=1')).toBe(false);
  });
});

describe('NativeDecoderPage（前台服务自持解码页）', () => {
  beforeEach(() => {
    resetNearbyStoreForTest();
    resetNearbyOverlayBridgeForTest();
    resetNearbyOverlayPanelsForTest();
    resetCaptureFocusForTest();
    resetLiveLoopForTest();
    resetBattleTargetForTest();
    delete (window as unknown as { RocoCapture?: unknown }).RocoCapture;
  });
  afterEach(() => {
    cleanup();
    resetDecodeWorkerForTest();
    resetLiveLoopForTest();
    resetBattleTargetForTest();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (window as unknown as { RocoCapture?: unknown }).RocoCapture;
    delete (window as unknown as { __rocoNativeProbe?: unknown }).__rocoNativeProbe;
  });

  test('只挂解码与推送：不渲染 App 界面，解码后把附近面板推给壳', async () => {
    let phase: Phase = 'capturing';
    const shell = installShell(() => phase);
    // 与 useCaptureProgress 的单测同一套桩：Worker 直接回一份分析结果，fetch 回增量字节
    class WorkerStub {
      onmessage?: (event: unknown) => void;
      terminate() {}
      postMessage(message: { id?: number }) {
        queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, value: analysis } }));
      }
    }
    vi.stubGlobal('Worker', WorkerStub);
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const match = /[?&]from=(\d+)/.exec(String(input));
      const from = match ? Number(match[1]) : 0;
      return {
        ok: true,
        headers: { get: (name: string) => (name === 'X-Capture-From' ? String(from) : null) },
        arrayBuffer: async () => new Uint8Array(Math.max(0, 200 - from)).buffer,
      } as unknown as Response;
    }));

    const { container } = render(<NativeDecoderPage />);

    // 没有任何 App 界面：没有顶栏 / 页签 / 教程，容器也是空的
    expect(container.innerHTML).toBe('');
    expect(document.querySelector('header')).toBeNull();

    // 页面自己的存活标记（壳只用于诊断；存活判定看 evaluateJavascript 回执）
    expect(window.__rocoNativeProbe?.()).toBe('ok');

    // 真的去读采集快照并解码（而不是只把壳的状态转发一遍）
    await waitFor(() => expect(shell.inspectCalls()).toBeGreaterThan(0));
    // 解出来的附近精灵经 useNearbyOverlayPush 推到壳（同一份 payload 口径）
    await waitFor(() => {
      expect(shell.update).toHaveBeenCalled();
      expect(lastPayload(shell.update).pets.length).toBe(1);
    });
    const payload = lastPayload(shell.update);
    expect(payload.visible).toBe(true);
    expect(payload.pets[0].name).toBe('护主犬');
  });

  test('服务自持页会推战斗球数据：命中口径与主页面同源，并由壳心跳持续补推', async () => {
    let phase: Phase = 'capturing';
    const shell = installShell(() => phase);
    // 目标性格与守卫一致：命中判定必须走 battleTargetHit（与主页面同一个函数），不是另写一份
    setBattleTarget({ natures: ['勇敢'] });
    stubDecode();

    render(<NativeDecoderPage />);

    await waitFor(() => expect(shell.battleUpdate).toHaveBeenCalled());
    const payload = lastBattlePayload(shell.battleUpdate);
    expect(payload.visible).toBe(true);
    expect(payload.hit).toBe(true);
    expect(payload.fields?.map((field) => field.text)).toEqual([
      '恶魔狼', '♂', '41级', '勇敢', '14dB', '1.80m（45%）', '82.00kg（30%）',
    ]);

    // 球的数据源不依赖主页面：壳的 __rocoLiveTick（原生定时器 evaluateJavascript）
    // 每轮都会补推一次，隐蔽页被节流时也不会停在最后一帧。
    const pushed = shell.battleUpdate.mock.calls.length;
    act(() => { window.__rocoLiveTick?.(); });
    await waitFor(() => expect(shell.battleUpdate.mock.calls.length).toBeGreaterThan(pushed));
  });

  test('采集停止后推 visible:false，让壳收起面板', async () => {
    let phase: Phase = 'capturing';
    const shell = installShell(() => phase);
    class WorkerStub {
      onmessage?: (event: unknown) => void;
      terminate() {}
      postMessage(message: { id?: number }) {
        queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, value: analysis } }));
      }
    }
    vi.stubGlobal('Worker', WorkerStub);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: { get: () => '0' },
      arrayBuffer: async () => new Uint8Array(200).buffer,
    }) as unknown as Response));

    render(<NativeDecoderPage />);
    await waitFor(() => expect(shell.update).toHaveBeenCalled());
    expect(lastPayload(shell.update).visible).toBe(true);

    phase = 'idle';
    // 壳停采集时页面可能被压着：用 visibilitychange 立即补读一次状态，不用等 800ms 轮询
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });

    await waitFor(() => expect(lastPayload(shell.update).visible).toBe(false));
    // 球与面板同一生命周期：停采集也要收起，不能停在最后一帧
    await waitFor(() => expect(lastBattlePayload(shell.battleUpdate).visible).toBe(false));
  });
});
