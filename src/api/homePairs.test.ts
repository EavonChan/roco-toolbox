import { afterEach, expect, test, vi } from 'vitest';
import { authFetch } from './session';
import { getRemoteHomePairs } from './homePairs';

vi.mock('./session', () => ({ authFetch: vi.fn() }));

const home = {
  uid: '100001',
  accountName: '卖家阿甲',
  capturedAt: '2026-12-19T04:00:00.000Z',
  source: 'rc-ingest' as const,
  pairs: [],
  sceneEggs: [],
};

afterEach(() => {
  vi.resetAllMocks();
});

test('读取 /api/home-pairs 的有效家园配窝', async () => {
  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: true, homes: [home] }));
  await expect(getRemoteHomePairs()).resolves.toEqual([home]);
  expect(authFetch).toHaveBeenCalledWith('/api/home-pairs', { signal: undefined });
});

test('接口失败 / 格式不完整时不抛给 Home，按无远程数据回退本机', async () => {
  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: false, error: 'boom' }, { status: 500 }));
  await expect(getRemoteHomePairs()).resolves.toEqual([]);

  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: true, homes: [{ ...home, source: 'unknown' }] }));
  await expect(getRemoteHomePairs()).resolves.toEqual([]);

  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: true, homes: [{ ...home, capturedAt: 'not-a-time' }] }));
  await expect(getRemoteHomePairs()).resolves.toEqual([]);
});
