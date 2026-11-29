import { beforeEach, describe, expect, test } from 'vitest';
import type { CollectorState } from './nativeCollector';
import { markCaptureOrigin, resetCaptureOriginForTest } from './captureOriginStore';
import {
  beginCaptureRun,
  bindCaptureRunSession,
  endCaptureRun,
  readCaptureRun,
  reconcileCaptureRunWithCollector,
  resetLiveCaptureForTest,
} from './liveCaptureStore';

/**
 * 采集运行态（R7，2026-11-29）：跨页面保持 + 与壳状态对账。
 * AC-52（`src/ui/profile/ProfileLivePersist.ac.test.tsx`）测组件行为，这里测对账规则本身。
 */
const shell = (phase: CollectorState['phase'], fileId?: string): CollectorState => ({
  version: 1,
  supported: true,
  phase,
  message: '',
  packets: 0,
  bytes: 0,
  files: [],
  fileId,
});

beforeEach(() => {
  resetLiveCaptureForTest();
  resetCaptureOriginForTest();
});

describe('运行态读写', () => {
  test('开始 → 记下种类与开始时间；绑定会话；停止 → 清空', () => {
    beginCaptureRun('live');
    const run = readCaptureRun();
    expect(run?.kind).toBe('live');
    expect(run?.session).toBeNull();
    expect(run?.startedAt).toBeGreaterThan(0);

    bindCaptureRunSession('capture-1.pcap');
    expect(readCaptureRun()?.session).toBe('capture-1.pcap');

    endCaptureRun();
    expect(readCaptureRun()).toBeNull();
  });

  test('重复点同一种不刷新开始时间（宽限不会被一直续上）', () => {
    beginCaptureRun('single');
    const first = readCaptureRun()?.startedAt;
    beginCaptureRun('single');
    expect(readCaptureRun()?.startedAt).toBe(first);
  });
});

describe('与壳状态对账', () => {
  test('壳在采而网页没记 → 认领回运行态（默认持续，绑定会话）', () => {
    expect(reconcileCaptureRunWithCollector(shell('capturing', 'capture-1.pcap'))).toBe('adopted');
    const run = readCaptureRun();
    expect(run?.kind).toBe('live');
    expect(run?.session).toBe('capture-1.pcap');
  });

  test('壳在采 + 归属是「我的」→ 认领成单次采集', () => {
    markCaptureOrigin('profile');
    expect(reconcileCaptureRunWithCollector(shell('capturing'))).toBe('adopted');
    expect(readCaptureRun()?.kind).toBe('single');
  });

  test('壳已停：启动宽限内保留，过了宽限清掉', () => {
    beginCaptureRun('live');
    const now = Date.now();
    expect(reconcileCaptureRunWithCollector(shell('idle'), { observedAt: now + 1000 })).toBeNull();
    expect(readCaptureRun()).not.toBeNull();
    expect(reconcileCaptureRunWithCollector(shell('idle'), { observedAt: now + 10000 })).toBe('cleared');
    expect(readCaptureRun()).toBeNull();
  });

  test('自动导入还在跑（keepRunning）：壳暂时离开 capturing 也保留运行态', () => {
    beginCaptureRun('single');
    const later = Date.now() + 10000;
    expect(reconcileCaptureRunWithCollector(shell('stopping'), { observedAt: later, keepRunning: true })).toBeNull();
    expect(readCaptureRun()?.kind).toBe('single');
  });

  test('读不到壳状态（没有采集桥 / 读失败）→ 不动网页这边的状态', () => {
    beginCaptureRun('live');
    expect(reconcileCaptureRunWithCollector(null)).toBeNull();
    expect(readCaptureRun()?.kind).toBe('live');
  });
});
