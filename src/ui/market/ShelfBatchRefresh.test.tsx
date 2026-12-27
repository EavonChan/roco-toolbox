import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import type { MarketActions } from './MarketPage';
import { emptyMarketData } from './marketModel';
import { ShelfV4 } from './ShelfV4';

const T = Date.parse('2026-12-20T12:00:00+08:00');

const makeEgg = (id: string): WorkflowEgg => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1001',
  accountName: '甲',
  eggGameId: 3103,
  nature: '冷静',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'manual',
  labelSource: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: false,
  location: 'bag',
  greenNest: false,
  heightCm: 41,
  weightGrams: 18300,
  obtainedAt: '2026-12-19T21:08:00+08:00',
  lastConfirmedAt: T,
  parents: {
    mother: { id: 'mother-1', gameId: 3103, name: '布是石', nature: '固执', body: '大块头', voice: '婉转声' },
    fathers: [{ id: 'father-1', gameId: 3754, name: '火豆丁', nature: '胆小', body: '小不点', voice: '粗嗓门' }],
  },
});

function makeActions(
  listImpl: NonNullable<MarketActions['list']>,
  refreshImpl: NonNullable<MarketActions['refresh']>,
): MarketActions {
  return {
    list: listImpl,
    refresh: refreshImpl,
    reprice: async () => undefined,
    unlist: async () => undefined,
    buy: async () => undefined,
    cancel: async () => undefined,
    ship: async () => undefined,
    confirm: async () => undefined,
    signIn: async () => undefined,
  };
}

function openAllAt45(): void {
  fireEvent.click(screen.getByTestId('shelf-tab-warehouse'));
  fireEvent.click(screen.getByTestId('warehouse-all-list'));
  fireEvent.click(screen.getByTestId('price-quick-45'));
  fireEvent.click(screen.getByTestId('price-confirm'));
}

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('货架 v4 批量上架：跳过逐颗刷新，整批只刷新一次', () => {
  test('全部成功：逐颗传 skipRefresh，循环结束统一 refresh 一次', async () => {
    const events: string[] = [];
    const listImpl = vi.fn<MarketActions['list']>(async (egg) => {
      events.push(`list:${egg.id}`);
    });
    const refreshImpl = vi.fn(async () => {
      events.push('refresh');
    });
    render(
      <ShelfV4
        data={emptyMarketData()}
        eggs={['w1', 'w2', 'w3'].map(makeEgg)}
        me="A"
        now={T}
        busy={false}
        actions={makeActions(listImpl, refreshImpl)}
        onChange={vi.fn()}
        onToggleListed={async () => undefined}
      />,
    );
    openAllAt45();
    await waitFor(() => expect(screen.queryByTestId('price-sheet')).toBeNull());

    expect(events).toEqual(['list:w1', 'list:w2', 'list:w3', 'refresh']);
    for (const call of listImpl.mock.calls) {
      expect(call[2]).toMatchObject({ kind: 'points', skipRefresh: true });
    }
    expect(refreshImpl).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('已上架 3 颗，售价 45 分');
  });

  test('单颗业务失败不中止整批：后续合法蛋继续上架，重试只补失败项', async () => {
    let w2Rejected = false;
    const listImpl = vi.fn(async (egg: WorkflowEgg) => {
      if (egg.id === 'w2' && !w2Rejected) {
        w2Rejected = true;
        throw new Error('第二颗拒绝');
      }
    });
    const refreshImpl = vi.fn(async () => undefined);
    render(
      <ShelfV4
        data={emptyMarketData()}
        eggs={['w1', 'w2', 'w3'].map(makeEgg)}
        me="A"
        now={T}
        busy={false}
        actions={makeActions(listImpl, refreshImpl)}
        onChange={vi.fn()}
        onToggleListed={async () => undefined}
      />,
    );
    openAllAt45();
    const summary = await screen.findByTestId('price-error');
    expect(summary).toHaveTextContent('已成功上架 2 颗，1 颗未能上架（见下方原因与处理建议）');
    expect((listImpl.mock.calls as unknown as Array<[WorkflowEgg]>).map(([egg]) => egg.id)).toEqual(['w1', 'w2', 'w3']);
    expect(refreshImpl).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('price-result-w2')).toHaveAttribute('data-status', 'failed');
    expect(screen.getByTestId('price-result-w3')).toHaveAttribute('data-status', 'success');

    fireEvent.click(screen.getByTestId('price-confirm'));
    await waitFor(() => expect(screen.queryByTestId('price-sheet')).toBeNull());
    expect((listImpl.mock.calls as unknown as Array<[WorkflowEgg]>).map(([egg]) => egg.id)).toEqual(['w1', 'w2', 'w3', 'w2']);
    expect(refreshImpl).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent('已上架 3 颗，售价 45 分');
  });

  test('整批失败：没有成功项，不触发统一刷新', async () => {
    const listImpl = vi.fn(async () => {
      throw new Error('拒绝');
    });
    const refreshImpl = vi.fn(async () => undefined);
    render(
      <ShelfV4
        data={emptyMarketData()}
        eggs={[makeEgg('w1')]}
        me="A"
        now={T}
        busy={false}
        actions={makeActions(listImpl, refreshImpl)}
        onChange={vi.fn()}
        onToggleListed={async () => undefined}
      />,
    );
    openAllAt45();
    await screen.findByTestId('price-error');
    expect(refreshImpl).not.toHaveBeenCalled();
  });

  test('统一刷新失败不回退已成功的逐颗结果', async () => {
    const listImpl = vi.fn(async () => undefined);
    const refreshImpl = vi.fn(async () => {
      throw new Error('刷新失败');
    });
    render(
      <ShelfV4
        data={emptyMarketData()}
        eggs={[makeEgg('w1')]}
        me="A"
        now={T}
        busy={false}
        actions={makeActions(listImpl, refreshImpl)}
        onChange={vi.fn()}
        onToggleListed={async () => undefined}
      />,
    );
    openAllAt45();
    await waitFor(() => expect(screen.queryByTestId('price-sheet')).toBeNull());
    expect(refreshImpl).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('已上架：1 颗，售价 45 分');
  });
});
