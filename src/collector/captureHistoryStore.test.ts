import { describe, expect, test } from 'vitest';
import {
  CAPTURE_HISTORY_LIMIT,
  captureKindOf,
  captureResultText,
  captureSizeText,
  clearCaptureHistory,
  formatCaptureStamp,
  parseCaptureHistory,
  pushCaptureHistory,
  readCaptureHistory,
  recordCaptureImport,
  removeCaptureHistory,
  resetCaptureHistoryForTest,
} from './captureHistoryStore';

const entry = (index: number) => ({
  at: new Date(Date.UTC(2026, 10, 29, 3, index)).toISOString(),
  kind: '单次' as const,
  sizeMiB: 1.1 + index,
  addedRoles: index,
  status: 'ok' as const,
});

describe('采集历史 store', () => {
  test('新记录放最前，只保留最近 10 条', () => {
    resetCaptureHistoryForTest();
    for (let i = 0; i < 13; i += 1) pushCaptureHistory(entry(i));

    const list = readCaptureHistory();
    expect(list).toHaveLength(CAPTURE_HISTORY_LIMIT);
    expect(list[0].at).toBe(entry(12).at);
    expect(list[9].at).toBe(entry(3).at);
  });

  test('at 存 ISO；读进来不是 ISO 的单条丢掉', () => {
    const parsed = parseCaptureHistory([
      { id: 'a', at: '2026-11-29T03:28:00.000Z', kind: '单次', sizeMiB: 1.1, addedRoles: 2, status: 'ok' },
      { id: 'b', at: '11/28 11:28', kind: '单次', sizeMiB: 1.1, addedRoles: 2, status: 'ok' },
    ]);
    expect(parsed.map((item) => item.id)).toEqual(['a']);
  });

  test('sizeMiB / addedRoles 允许 null（不知道就别写 0）', () => {
    const parsed = parseCaptureHistory([
      { id: 'a', at: '2026-11-29T03:28:00.000Z', kind: '持续', sizeMiB: null, addedRoles: null, status: 'partial' },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].sizeMiB).toBeNull();
    expect(parsed[0].addedRoles).toBeNull();
  });

  test('status 是状态机：坏状态丢掉', () => {
    const parsed = parseCaptureHistory([
      { id: 'a', at: '2026-11-29T03:28:00.000Z', kind: '单次', sizeMiB: 1, addedRoles: 1, status: 'done' },
    ]);
    expect(parsed).toHaveLength(0);
  });

  test('删除单条 / 清空', () => {
    resetCaptureHistoryForTest();
    const first = pushCaptureHistory(entry(0));
    pushCaptureHistory(entry(1));
    removeCaptureHistory(first.id);
    expect(readCaptureHistory().map((item) => item.at)).toEqual([entry(1).at]);
    clearCaptureHistory();
    expect(readCaptureHistory()).toHaveLength(0);
  });

  test('recordCaptureImport 走 ISO + 状态，不靠文案', () => {
    resetCaptureHistoryForTest();
    const recorded = recordCaptureImport({
      kind: '单次',
      status: 'ok',
      sizeMiB: 2.4,
      addedRoles: 2,
      at: '2026-11-29T05:00:00.000Z',
    });
    expect(recorded.at).toBe('2026-11-29T05:00:00.000Z');
    expect(recorded.status).toBe('ok');
    expect(captureResultText(recorded)).toBe('已导入 · 新增 2 个角色');
  });

  test('展示口径：时间格式化、大小 null 写「—」、失败/不完整各有文案', () => {
    expect(formatCaptureStamp('2026-11-29T03:28:00.000Z')).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
    expect(formatCaptureStamp('not-a-date')).toBe('');
    expect(captureSizeText(null)).toBe('—');
    expect(captureSizeText(1.25)).toBe('1.3 MiB');
    expect(captureResultText({ status: 'failed', kind: '单次', addedRoles: 0 })).toBe('导入失败');
    expect(captureResultText({ status: 'partial', kind: '持续', addedRoles: null })).toBe('已保存 · 未导入');
    expect(captureResultText({ status: 'ok', kind: '单次', addedRoles: null })).toBe('已导入并同步');
  });

  test('采集归属 → 类型：附近发起的算持续', () => {
    expect(captureKindOf(null)).toBe('单次');
  });
});
