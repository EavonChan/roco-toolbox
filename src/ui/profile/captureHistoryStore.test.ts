import { beforeEach, describe, expect, test } from 'vitest';
import {
  CAPTURE_HISTORY_KEY,
  CAPTURE_HISTORY_LIMIT,
  clearCaptureHistory,
  parseCaptureHistory,
  pushCaptureHistory,
  readCaptureHistory,
  removeCaptureHistory,
  resetCaptureHistoryForTest,
} from './captureHistoryStore';

/**
 * 采集历史（2026-11-29，我的页 Phase 1）：
 * 只保留最近 10 条，本机 localStorage 持久化，坏数据不炸。
 */
beforeEach(() => {
  resetCaptureHistoryForTest();
  window.localStorage.removeItem(CAPTURE_HISTORY_KEY);
});

const entry = (index: number) => ({
  at: `11/28 ${String(index).padStart(2, '0')}:00`,
  kind: index % 2 === 0 ? ('单次' as const) : ('持续' as const),
  sizeMiB: 1.1 + index,
  result: `第 ${index} 次`,
});

describe('采集历史 store', () => {
  test('push 把新记录放最前，并写进 roco.captureHistory', () => {
    pushCaptureHistory({ ...entry(1), id: 'a' });
    pushCaptureHistory({ ...entry(2), id: 'b' });

    expect(readCaptureHistory().map((item) => item.id)).toEqual(['b', 'a']);
    const raw = JSON.parse(window.localStorage.getItem(CAPTURE_HISTORY_KEY) ?? '[]');
    expect(raw.map((item: { id: string }) => item.id)).toEqual(['b', 'a']);
  });

  test('超过 10 条只留最近 10 条（push 后 slice(0,10)）', () => {
    for (let index = 1; index <= 12; index += 1) {
      pushCaptureHistory({ ...entry(index), id: `h${index}` });
    }

    const list = readCaptureHistory();
    expect(list).toHaveLength(CAPTURE_HISTORY_LIMIT);
    expect(list[0]?.id).toBe('h12');
    expect(list[list.length - 1]?.id).toBe('h3');
  });

  test('没传 id 时自动补一个，同一条不会被当成两条', () => {
    const first = pushCaptureHistory(entry(1));
    const second = pushCaptureHistory(entry(2));
    expect(first.id).toBeTruthy();
    expect(second.id).not.toBe(first.id);
    expect(readCaptureHistory()).toHaveLength(2);
  });

  test('clear 清空，remove 按 id 删一条', () => {
    pushCaptureHistory({ ...entry(1), id: 'a' });
    pushCaptureHistory({ ...entry(2), id: 'b' });

    removeCaptureHistory('a');
    expect(readCaptureHistory().map((item) => item.id)).toEqual(['b']);

    clearCaptureHistory();
    expect(readCaptureHistory()).toEqual([]);
    expect(window.localStorage.getItem(CAPTURE_HISTORY_KEY)).toBe('[]');
  });
});

describe('采集历史的坏数据', () => {
  test('不是数组 / 解析失败 → 空列表', () => {
    expect(parseCaptureHistory(null)).toEqual([]);
    expect(parseCaptureHistory({ a: 1 })).toEqual([]);
    expect(parseCaptureHistory('oops')).toEqual([]);
  });

  test('坏字段的单条被丢掉，正常条目保留，最多 10 条', () => {
    const parsed = parseCaptureHistory([
      { id: 'ok', at: '11/28 11:28', kind: '单次', sizeMiB: 1.1, result: '已导入' },
      { id: 'bad-at', at: 3, kind: '单次', sizeMiB: 1.1, result: '已导入' },
      { id: 'bad-kind', at: '11/28 11:28', kind: '自动', sizeMiB: 1.1, result: '已导入' },
      { id: 'bad-size', at: '11/28 11:28', kind: '单次', sizeMiB: 'big', result: '已导入' },
    ]);
    expect(parsed.map((item) => item.id)).toEqual(['ok']);

    const many = parseCaptureHistory(
      Array.from({ length: 14 }, (_, index) => ({
        id: `h${index}`,
        at: '11/28 11:28',
        kind: '单次',
        sizeMiB: 1,
        result: '已导入',
      })),
    );
    expect(many).toHaveLength(CAPTURE_HISTORY_LIMIT);
  });
});
