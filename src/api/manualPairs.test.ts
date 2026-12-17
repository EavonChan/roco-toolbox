import { afterEach, expect, test, vi } from 'vitest';
import { deleteManualPair, fetchManualPairs, putManualPair } from './manualPairs';
vi.mock('./session', () => ({ authFetch: vi.fn() }));
import { authFetch } from './session';

const pair = {
  id: 'p1', gameAccountKey: 'uid:1', eggGameId: 3002,
  motherPetId: 'm3', fatherPetId: 'f1',
  createdAt: 1000, updatedAt: 1000, deletedAt: null,
};

afterEach(() => vi.resetAllMocks());

test('GET /api/manual-pairs 带角色与 includeDeleted，并过滤响应字段', async () => {
  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: true, pairs: [pair] }));
  await expect(fetchManualPairs('uid:1', { includeDeleted: true })).resolves.toEqual([pair]);
  expect(authFetch).toHaveBeenCalledWith('/api/manual-pairs?gameAccountKey=uid%3A1&includeDeleted=1', undefined);
});

test('PUT /api/manual-pairs 传角色 + 蛋物种 + 父母 captureId，返回服务端 pair', async () => {
  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: true, pair }));
  await expect(putManualPair({
    gameAccountKey: 'uid:1', eggGameId: 3002, motherPetId: 'm3', fatherPetId: 'f1',
  })).resolves.toEqual(pair);
  expect(authFetch).toHaveBeenCalledWith('/api/manual-pairs', expect.objectContaining({
    method: 'PUT',
    body: JSON.stringify({ gameAccountKey: 'uid:1', eggGameId: 3002, motherPetId: 'm3', fatherPetId: 'f1' }),
  }));
});

test('DELETE /api/manual-pairs/:id 并返回 tombstone', async () => {
  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: true, pair: { ...pair, deletedAt: 2000 } }));
  await expect(deleteManualPair('p1')).resolves.toMatchObject({ id: 'p1', deletedAt: 2000 });
  expect(authFetch).toHaveBeenCalledWith('/api/manual-pairs/p1', { method: 'DELETE' });
});

test('服务端错误码透传（401 / 403 / 404）', async () => {
  for (const [status, code] of [[401, 'UNAUTHENTICATED'], [403, 'NOT_PAIR_OWNER'], [404, 'PAIR_NOT_FOUND']] as const) {
    vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ ok: false, code, error: code }, { status }));
    await expect(deleteManualPair('p1')).rejects.toMatchObject({ status, code });
  }
});
