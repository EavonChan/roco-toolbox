import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import { eggStoreOverlayKey, writeEggStoreOverlay } from './eggStoreOverlay';
import { EggMatchingHub } from './EggMatchingHub';

const h = vi.hoisted(() => ({
  state: { demands: [], eggs: [], trades: [], watermarks: {}, orders: {}, gifts: [], chances: {} } as EggWorkflowState,
  mutate: vi.fn().mockResolvedValue(undefined),
  marketProps: null as null | { eggs: readonly WorkflowEgg[]; onOpenEggDetail?: (egg: WorkflowEgg) => void },
  stockProps: null as null | { initialSelectedId?: string | null },
  stockSelectedHistory: [] as Array<string | null | undefined>,
}));

vi.mock('./useEggMatching', () => ({
  useEggMatching: () => ({
    data: { version: 0, state: h.state },
    loading: false, busy: false, error: null, refresh: vi.fn(), mutate: h.mutate,
  }),
}));

vi.mock('../market/MarketPane', () => ({
  MarketPane: (props: {
    eggs: readonly WorkflowEgg[];
    onOpenEggDetail?: (egg: WorkflowEgg) => void;
  }) => {
    h.marketProps = props;
    return (
      <button
        type="button"
        data-testid="fake-market-open"
        onClick={() => {
          const first = props.eggs[0];
          if (first) props.onOpenEggDetail?.(first);
        }}
      >
        查看详情
      </button>
    );
  },
}));

vi.mock('./EggStockView', () => ({
  EggStoreScreen: (props: { initialSelectedId?: string | null }) => {
    h.stockProps = props;
    h.stockSelectedHistory.push(props.initialSelectedId);
    return <div data-testid="fake-stock-screen">{String(props.initialSelectedId ?? 'null')}</div>;
  },
}));

const eggOf = (over: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id: 'egg-1', accountId: 'a', gameAccountKey: 'uid:1', eggGameId: 3001,
  nature: '固执', body: '大块头', voice: '婉转声', provenance: 'self-bred',
  confidence: 'manual', kind: 'ordinary', status: 'available', listed: true,
  location: 'bag', labelSource: 'manual', firstSeenAt: 99, leftHomeAt: 88,
  parents: {
    mother: {
      id: 'm-1', gameId: 3001, name: '旧母', nature: '固执', body: '大块头', voice: '+100',
      voiceDb: 100, heightPercent: 51.16, weightPercent: 98.21,
    },
    fathers: [{
      id: 'f-1', gameId: 3001, name: '旧父', nature: '固执', body: '大块头', voice: '+100',
      voiceDb: 98, heightPercent: 50, weightPercent: 98.13,
    }],
  },
  ...over,
});

const fullParents = {
  mother: {
    id: 'm-1', gameId: 3001, name: '小独角兽', nature: '固执', body: '大块头', voice: '+100',
    voiceDb: 100, heightPercent: 51.16, weightPercent: 98.21,
    academy: true, nestName: '学院小窝', individualBonuses: [{ name: '生命', value: 9 }],
  },
  fathers: [{
    id: 'f-1', gameId: 3001, name: '火红尾', nature: '固执', body: '大块头', voice: '+100',
    voiceDb: 98, heightPercent: 50, weightPercent: 98.13, nestName: '普通小窝',
  }],
  confirmed: true,
};

const props = {
  groupId: 'g', viewerAccountId: 'a', species: [
    { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  ], snapshots: [],
};

beforeEach(() => {
  window.localStorage.clear();
  h.marketProps = null;
  h.stockProps = null;
  h.stockSelectedHistory = [];
  h.mutate.mockReset().mockResolvedValue(undefined);
  h.state = { ...emptyEggWorkflow(), eggs: [eggOf()] };
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

test('2026-12-19 货架收到 canonical 状态：本机 overlay 标注即时可见，且不覆盖服务端 listed/status/times', async () => {
  const serverEgg = eggOf({
    nature: '旧标注', parents: undefined,
    listed: true, status: 'reserved', firstSeenAt: 99, leftHomeAt: 88,
  });
  h.state = { ...emptyEggWorkflow(), eggs: [serverEgg] };
  const overlayKey = eggStoreOverlayKey('g', 'a');
  writeEggStoreOverlay(overlayKey, {
    eggs: {
      'egg-1': {
        id: 'egg-1', nature: '固执', body: '大块头', voice: '婉转声', labelSource: 'manual',
        confidence: 'manual', parents: fullParents,
        listed: false, status: 'available', firstSeenAt: 1, leftHomeAt: 2,
      } as never,
    },
    birthChanged: {},
    birthDeleted: [],
  });
  render(<EggMatchingHub {...props} />);
  fireEvent.click(screen.getByTestId('egg-hub-tab-market'));
  expect(await screen.findByTestId('fake-market-open')).toBeTruthy();
  const shown = h.marketProps!.eggs.find(egg => egg.id === 'egg-1')!;
  expect(shown).toMatchObject({
    nature: '固执', labelSource: 'manual', listed: true, status: 'reserved',
    firstSeenAt: 99, leftHomeAt: 88,
  });
  expect(shown.parents).toEqual(fullParents);

  // 本机 overlay 后续更新也会通知到 Hub（无需重新拉服务端）
  await act(async () => {
    writeEggStoreOverlay(overlayKey, {
      eggs: {
        'egg-1': {
          id: 'egg-1', nature: '冷静', body: '大块头', voice: '婉转声', labelSource: 'manual', confidence: 'manual',
        } as never,
      },
      birthChanged: {},
      birthDeleted: [],
    });
  });
  expect(h.marketProps!.eggs.find(egg => egg.id === 'egg-1')?.nature).toBe('冷静');
});

test('2026-12-19 focusEggId 一次性消费：打开详情后清空，切页再进蛋仓不自动弹', async () => {
  render(<EggMatchingHub {...props} />);
  fireEvent.click(screen.getByTestId('egg-hub-tab-market'));
  fireEvent.click(await screen.findByTestId('fake-market-open'));
  expect(await screen.findByTestId('fake-stock-screen')).toHaveTextContent('null');
  expect(h.stockSelectedHistory.filter(value => value === 'egg-1')).toHaveLength(1);
  await waitFor(() => expect(h.stockProps?.initialSelectedId).toBeNull());

  fireEvent.click(screen.getByTestId('egg-hub-tab-mine'));
  fireEvent.click(screen.getByTestId('egg-hub-entry-stock'));
  expect(await screen.findByTestId('fake-stock-screen')).toHaveTextContent('null');
  expect(h.stockProps?.initialSelectedId).toBeNull();
  expect(h.stockSelectedHistory.filter(value => value === 'egg-1')).toHaveLength(1);
});
