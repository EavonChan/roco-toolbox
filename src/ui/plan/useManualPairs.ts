import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  deleteManualPair,
  fetchManualPairs,
  putManualPair,
  type ManualPairRecord,
} from '../../api/manualPairs';

/**
 * 当前角色的手动配对（服务端唯一权威）。
 *
 * 进入待标注 / 切角色时重新 GET；PUT 成功后用服务端返回的 pair 覆盖本地；
 * DELETE 成功后才从本地移除；GET 带 includeDeleted 时按 deletedAt 清掉 tombstone。
 */
export function useManualPairs(gameAccountKey: string) {
  const [pairs, setPairs] = useState<ManualPairRecord[]>([]);

  const reload = useCallback(async () => {
    if (!gameAccountKey) {
      setPairs([]);
      return;
    }
    try {
      const rows = await fetchManualPairs(gameAccountKey, { includeDeleted: true });
      setPairs(rows.filter((row) => row.deletedAt == null));
    } catch {
      // 读取失败不阻断待标注页；写入时会由调用方显示错误。
    }
  }, [gameAccountKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const save = useCallback(async (input: { eggGameId: number; motherPetId: string; fatherPetId: string }) => {
    const saved = await putManualPair({ ...input, gameAccountKey });
    setPairs((current) => [saved, ...current.filter((row) => row.id !== saved.id)]);
    return saved;
  }, [gameAccountKey]);

  const remove = useCallback(async (id: string) => {
    await deleteManualPair(id);
    setPairs((current) => current.filter((row) => row.id !== id));
  }, []);

  return useMemo(() => ({ pairs, save, remove, reload }), [pairs, save, remove, reload]);
}
