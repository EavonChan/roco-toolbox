import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { ManualPairRecord } from '../../api/manualPairs';

vi.mock('../../api/manualPairs', () => ({
  fetchManualPairs: vi.fn(),
  putManualPair: vi.fn(),
  deleteManualPair: vi.fn(),
}));
import { deleteManualPair, fetchManualPairs, putManualPair } from '../../api/manualPairs';
import { useManualPairs } from './useManualPairs';

const active: ManualPairRecord = {
  id: 'pair-1', gameAccountKey: 'uid:1', eggGameId: 3002,
  motherPetId: 'm3', fatherPetId: 'f1',
  createdAt: 1000, updatedAt: 1000, deletedAt: null,
};
const deleted: ManualPairRecord = { ...active, id: 'pair-old', deletedAt: 500 };

test('进页面 GET 服务端手动配对，tombstone 不显示；PUT/DELETE 后以服务端结果更新', async () => {
  vi.mocked(fetchManualPairs).mockResolvedValueOnce([active, deleted]);
  vi.mocked(putManualPair).mockResolvedValueOnce({
    ...active, id: 'pair-2', motherPetId: 'm3', fatherPetId: 'f3', updatedAt: 2000,
  });
  vi.mocked(deleteManualPair).mockResolvedValueOnce({ ...active, deletedAt: 3000 });

  const { result } = renderHook(() => useManualPairs('uid:1'));
  await waitFor(() => expect(result.current.pairs).toEqual([active]));
  expect(fetchManualPairs).toHaveBeenCalledWith('uid:1', { includeDeleted: true });

  await act(async () => {
    await result.current.save({ eggGameId: 3002, motherPetId: 'm3', fatherPetId: 'f3' });
  });
  expect(putManualPair).toHaveBeenCalledWith({ gameAccountKey: 'uid:1', eggGameId: 3002, motherPetId: 'm3', fatherPetId: 'f3' });
  expect(result.current.pairs.map((pair) => pair.id)).toEqual(['pair-2', 'pair-1']);

  await act(async () => {
    await result.current.remove('pair-1');
  });
  expect(deleteManualPair).toHaveBeenCalledWith('pair-1');
  expect(result.current.pairs.map((pair) => pair.id)).toEqual(['pair-2']);
});
