import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { getEggMatching } from '../../api/eggMatching';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import { countOnShelf } from '../market/shelfSelector';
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
