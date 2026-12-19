import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { getEggMatching } from '../../api/eggMatching';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import { countOnShelf } from '../market/tradable';
import { pendingLabelEggIds } from '../../shared/eggLabeling';
import { stockEggsOf } from '../plan/eggStoreView';
import { eggStoreOverlayKey, writeEggStoreOverlay } from '../plan/eggStoreOverlay';
import { resetProfileEggCacheForTest, useProfileTodos } from './useProfileTodos';

vi.mock('../../api/eggMatching', () => ({ getEggMatching: vi.fn() }));

const mockedGet = vi.mocked(getEggMatching);
const ACCOUNT = 'acc-1';
const GROUP = 'g1';

const egg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: ACCOUNT,
  gameAccountKey: 'uid:1',
  eggGameId: 3001,
  nature: '开朗',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'manual',
  labelSource: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  ...patch,
});

/** 9 颗在售 + 1 颗家园蛋 + 1 颗已换出；只有 9 颗背包里的算在售。 */
function stateWithShelf(): EggWorkflowState {
  return {
    ...emptyEggWorkflow(),
    eggs: [
      ...Array.from({ length: 9 }, (_, index) => egg(`e${index + 1}`)),
      egg('home-1', { location: 'home' }),
      egg('transferred-1', { status: 'transferred' }),
    ],
  };
}

const state = stateWithShelf();
const priced = new Set(state.eggs.slice(0, 9).map((item) => item.id));

function seedGroupCache(): void {
  window.localStorage.setItem(
    `roco.collectionGroupCache:${ACCOUNT}`,
    JSON.stringify({
      schemaVersion: 3,
      savedAt: Date.now(),
      groups: [
        {
          id: GROUP,
          name: '测试组',
          ownerAccountId: ACCOUNT,
          memberCount: 1,
          groupType: 'mother',
          targetRevision: 1,
        },
      ],
    }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  seedGroupCache();
  resetProfileEggCacheForTest();
  mockedGet.mockReset();
});

afterEach(cleanup);

test('eggTotal 按本账号角色累加蛋仓库存：不含孵化装置 / 家园 / 已换出 / 别号；读取失败为 null', async () => {
  const mixed: EggWorkflowState = {
    ...stateWithShelf(),
    eggs: [
      ...stateWithShelf().eggs,
      egg('other-role', { accountId: ACCOUNT, gameAccountKey: 'uid:2' }),
      egg('incubating', { incubating: true }),
      egg('other-account', { accountId: 'acc-2', gameAccountKey: 'uid:9' }),
    ],
  };
  mockedGet.mockResolvedValueOnce({ version: 1, state: mixed });
  const { result } = renderHook(() => useProfileTodos(ACCOUNT, priced));
  expect(result.current.eggTotal).toBeNull();
  await waitFor(() => expect(result.current.eggTotal).toBe(10));
  expect(result.current.eggTotal).toBe(
    [...new Set(mixed.eggs.filter((item) => item.accountId === ACCOUNT).map((item) => item.gameAccountKey))]
      .reduce((sum, key) => sum + stockEggsOf(mixed, ACCOUNT, key).length, 0),
  );
  cleanup();

  resetProfileEggCacheForTest();
  mockedGet.mockRejectedValueOnce(new Error('network'));
  const failed = renderHook(() => useProfileTodos(ACCOUNT));
  await waitFor(() => expect(failed.result.current.loaded).toBe(true));
  expect(failed.result.current.eggTotal).toBeNull();
});

test('RV-125：eggPending 走 pendingLabelEggIds、eggTotal 走 stockEggsOf，二者一致排除孵化蛋', async () => {
  const mixed: EggWorkflowState = {
    ...emptyEggWorkflow(),
    eggs: [
      egg('bag-pending', {
        listed: false, labelSource: 'unknown', confidence: 'unknown',
        nature: '', body: 'unknown', voice: 'unknown',
      }),
      egg('incubating-pending', {
        incubating: true, listed: false, labelSource: 'unknown', confidence: 'unknown',
        nature: '', body: 'unknown', voice: 'unknown',
      }),
      egg('bag-complete-system', {
        listed: false, labelSource: 'system', confidence: 'system',
        parents: { mother: { id: 'm', gameId: 3001, name: '', nature: '开朗', body: '大块头', voice: '婉转声' } },
      }),
    ],
  };
  mockedGet.mockResolvedValueOnce({ version: 1, state: mixed });
  const { result } = renderHook(() => useProfileTodos(ACCOUNT, new Set()));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(pendingLabelEggIds(mixed, ACCOUNT, 'uid:1')).toEqual(['bag-pending']);
  expect(result.current.eggPending).toBe(1);
  expect(result.current.eggTotal).toBe(2);
  expect(result.current.eggTotal).toBe(stockEggsOf(mixed, ACCOUNT, 'uid:1').length);
});

test('2026-12-19 我的页蛋仓数字读同一份 canonical 状态：本机 overlay 标注后待标注减少', async () => {
  const pending = egg('overlay-pending', {
    listed: false, labelSource: 'unknown', confidence: 'unknown',
    nature: '', body: 'unknown', voice: 'unknown', parents: undefined,
  });
  mockedGet.mockResolvedValueOnce({ version: 1, state: { ...emptyEggWorkflow(), eggs: [pending] } });
  writeEggStoreOverlay(eggStoreOverlayKey(GROUP, ACCOUNT), {
    eggs: {
      'overlay-pending': {
        id: 'overlay-pending', nature: '开朗', body: '大块头', voice: '婉转声',
        labelSource: 'manual', confidence: 'manual',
        parents: {
          mother: { id: 'm', gameId: 3001, name: '母', nature: '开朗', body: '大块头', voice: '婉转声' },
        },
      },
    },
    birthChanged: {},
    birthDeleted: [],
  });
  const { result } = renderHook(() => useProfileTodos(ACCOUNT, new Set(), []));
  await waitFor(() => expect(result.current.eggTotal).toBe(1));
  expect(result.current.eggPending).toBe(0);
});

describe('useProfileTodos · 货架数字稳定', () => {
  test('在售数与共享 selector 一致；切页重新挂载时先读缓存，不先归零', async () => {
    let resolveFirst: (value: { version: number; state: EggWorkflowState }) => void = () => undefined;
    const firstResponse = new Promise<{ version: number; state: EggWorkflowState }>((resolve) => {
      resolveFirst = resolve;
    });
    mockedGet.mockReturnValueOnce(firstResponse as ReturnType<typeof getEggMatching>);

    const first = renderHook(() => useProfileTodos(ACCOUNT, priced));
    resolveFirst({ version: 1, state });
    await waitFor(() => expect(first.result.current.eggListed).toBe(9));
    expect(first.result.current.eggListed).toBe(countOnShelf(state.eggs, priced, ACCOUNT));
    first.unmount();

    // 第二次挂载：接口还没返回，数字必须已经是上一次的 9，而不是 0。
    mockedGet.mockReturnValueOnce(new Promise(() => undefined) as ReturnType<typeof getEggMatching>);
    const second = renderHook(() => useProfileTodos(ACCOUNT, priced));
    expect(second.result.current.eggListed).toBe(9);
    expect(second.result.current.eggListed).toBe(countOnShelf(state.eggs, priced, ACCOUNT));
    second.unmount();
  });
});
