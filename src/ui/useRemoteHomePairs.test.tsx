import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { RemoteHomePairs } from '../shared/homePairs';

const h = vi.hoisted(() => ({
  accountId: 'acc-a' as string | null,
  listeners: new Set<() => void>(),
  getRemote: vi.fn(),
}));

vi.mock('../api/homePairs', () => ({
  getRemoteHomePairs: (...args: unknown[]) => h.getRemote(...args),
}));

vi.mock('../api/session', () => ({
  readAccountId: () => h.accountId,
  subscribeSession: (listener: () => void) => {
    h.listeners.add(listener);
    return () => {
      h.listeners.delete(listener);
    };
  },
}));

import {
  REMOTE_HOME_PAIRS_TTL_MS,
  refreshRemoteHomePairs,
  resetRemoteHomePairsCacheForTest,
  useRemoteHomePairs,
} from './useRemoteHomePairs';

const home = (uid: string): RemoteHomePairs => ({
  uid,
  accountName: `账号${uid}`,
  capturedAt: '2026-12-20T12:00:00.000Z',
  source: 'rc-ingest',
  pairs: [
    {
      mother: {
        petId: 'm1',
        nestId: 'n1',
        speciesGameId: 3003,
        natureId: 2,
        voiceDb: 100,
        weightKg: 1.4,
        heightCm: 120,
        nestConfigId: 1,
      },
      fathers: [
        {
          petId: 'f1',
          nestId: 'n1',
          speciesGameId: 3003,
          natureId: 2,
          voiceDb: 100,
          weightKg: 1.4,
          heightCm: 120,
          nestConfigId: 1,
        },
      ],
    },
  ],
  sceneEggs: [],
});

const notifySession = () => {
  act(() => {
    for (const listener of h.listeners) listener();
  });
};

beforeEach(() => {
  resetRemoteHomePairsCacheForTest();
  h.accountId = 'acc-a';
  h.listeners.clear();
  h.getRemote.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetRemoteHomePairsCacheForTest();
});

describe('useRemoteHomePairs 缓存与失效（#6 家园不重复刷新）', () => {
  test('首次进入拉一次；切走再点进来（TTL 内）直接用缓存，不再请求、不再闪空', async () => {
    const homes = [home('a')];
    h.getRemote.mockResolvedValue(homes);
    const first = renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(first.result.current).toEqual(homes));
    expect(h.getRemote).toHaveBeenCalledTimes(1);

    first.unmount();
    const second = renderHook(() => useRemoteHomePairs());
    // 同步命中缓存：点进来首帧就是上一份数据，不会先空再被远程覆盖
    expect(second.result.current).toEqual(homes);
    await act(async () => {
      await Promise.resolve();
    });
    expect(h.getRemote).toHaveBeenCalledTimes(1);
    expect(second.result.current).toEqual(homes);
  });

  test('两个页面同时挂载只发一次请求（in-flight 复用）', async () => {
    const homes = [home('a')];
    h.getRemote.mockResolvedValue(homes);
    const one = renderHook(() => useRemoteHomePairs());
    const two = renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(one.result.current).toEqual(homes));
    expect(two.result.current).toEqual(homes);
    expect(h.getRemote).toHaveBeenCalledTimes(1);
  });

  test('缓存过期后再进入：先展示旧缓存，再后台重拉一次新数据', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const homes = [home('a')];
    const next = [home('a-new')];
    h.getRemote.mockResolvedValue(homes);
    const first = renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(first.result.current).toEqual(homes));
    first.unmount();

    now.mockReturnValue(1_000_000 + REMOTE_HOME_PAIRS_TTL_MS + 1);
    h.getRemote.mockResolvedValue(next);
    const second = renderHook(() => useRemoteHomePairs());
    expect(second.result.current).toEqual(homes); // 旧缓存先顶上，不白屏
    await waitFor(() => expect(second.result.current).toEqual(next));
    expect(h.getRemote).toHaveBeenCalledTimes(2);
  });

  test('账号切换：不展示旧号远程数据，并重新拉新号', async () => {
    const homesA = [home('a')];
    const homesB = [home('b')];
    h.getRemote.mockResolvedValue(homesA);
    const { result } = renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(result.current).toEqual(homesA));

    h.accountId = 'acc-b';
    h.getRemote.mockResolvedValue(homesB);
    notifySession();
    expect(result.current).toEqual([]); // 旧号缓存不能串到新号
    await waitFor(() => expect(result.current).toEqual(homesB));
    expect(h.getRemote).toHaveBeenCalledTimes(2);
  });

  test('退出登录 / 删号：清缓存并立即不展示；同一账号再登录会重新拉', async () => {
    const homesA = [home('a')];
    h.getRemote.mockResolvedValue(homesA);
    const { result } = renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(result.current).toEqual(homesA));

    h.accountId = null;
    notifySession();
    expect(result.current).toEqual([]);

    h.accountId = 'acc-a';
    notifySession();
    await waitFor(() => expect(h.getRemote).toHaveBeenCalledTimes(2));
  });

  test('手动刷新：忽略 TTL 立刻重拉；失败时保留旧缓存不闪空', async () => {
    const homes = [home('a')];
    const homes2 = [home('a-2')];
    h.getRemote.mockResolvedValue(homes);
    const { result } = renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(result.current).toEqual(homes));

    h.getRemote.mockResolvedValue(homes2);
    act(() => refreshRemoteHomePairs());
    await waitFor(() => expect(result.current).toEqual(homes2));
    expect(h.getRemote).toHaveBeenCalledTimes(2);

    h.getRemote.mockRejectedValue(new Error('offline'));
    act(() => refreshRemoteHomePairs());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toEqual(homes2); // 失败保留缓存
  });

  test('页面重新可见：TTL 内不再请求；过期后最多后台刷新一次', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(2_000_000);
    const homes = [home('a')];
    h.getRemote.mockResolvedValue(homes);
    renderHook(() => useRemoteHomePairs());
    await waitFor(() => expect(h.getRemote).toHaveBeenCalledTimes(1));

    const original = document.visibilityState;
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(h.getRemote).toHaveBeenCalledTimes(1); // 没过期不打扰

    now.mockReturnValue(2_000_000 + REMOTE_HOME_PAIRS_TTL_MS + 1);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(h.getRemote).toHaveBeenCalledTimes(2));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: original });
  });
});
