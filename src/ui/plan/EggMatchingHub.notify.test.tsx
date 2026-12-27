import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DemandAlertView, MarketListing } from '../../api/market';
import { createDemand, type EggDemand } from '../../shared/eggMatching';
import { emptyEggWorkflow } from '../../shared/eggWorkflow';
import { takeMarketIntent } from '../market/marketIntent';
import { resetServerMarketForTest, seedServerMarketForTest } from '../market/serverMarketStore';
import { resetDemandAlertsForTest, seedDemandAlertsForTest } from '../market/demandAlertStore';
import { setDemandDraftIntent, takeDemandDraftIntent } from '../market/demandDraftIntent';
import { EggMatchingHub } from './EggMatchingHub';

/**
 * M3（T-20261223-03）：计划收集的到货提醒状态 / 站内提醒列表 / 「发布想收」预填编辑器。
 */

const ME = 'a';
const T = 1_700_000_000_000;
let state = emptyEggWorkflow();
const mutate = vi.fn().mockResolvedValue(undefined);

vi.mock('./useEggMatching', () => ({
  useEggMatching: () => ({
    data: { version: 0, state },
    loading: false,
    busy: false,
    error: null,
    refresh: vi.fn(),
    mutate,
  }),
}));

vi.mock('../market/MarketPane', () => ({
  MarketPane: (props: { initialTab?: string }) => (
    <div data-testid="fake-market-pane" data-initial-tab={props.initialTab ?? ''}>
      集市内容
    </div>
  ),
}));

const props = {
  groupId: 'g',
  viewerAccountId: ME,
  species: [
    { gameId: 3103, eggGameId: 3103, name: '布是石', key: '3103', number: '027', eggGroups: [11, 2] },
    { gameId: 3104, eggGameId: 3104, name: '布是岩', key: '3104', number: '028', eggGroups: [11, 2] },
  ],
  snapshots: [],
};

const demandOf = (over: Partial<Parameters<typeof createDemand>[0]> = {}): EggDemand =>
  createDemand({
    id: 'd1',
    groupId: 'g',
    demanderAccountId: ME,
    eggGameId: 3103,
    natures: ['固执'],
    body: '大块头',
    voice: '婉转声',
    quantity: 1,
    ...over,
  });

const listingOf = (id: string): MarketListing => ({
  id,
  accountId: 'seller-other',
  eggKey: `egg-${id}`,
  eggSnapshot: { eggGameId: 3103, nature: '固执', body: '大块头', voice: '婉转声', labelSource: 'manual', kind: 'ordinary' },
  price: 45,
  status: 'active',
  createdAt: T,
  updatedAt: T,
  sellerName: '别的卖家',
  kind: 'points',
});

const alertOf = (over: Partial<DemandAlertView> = {}): DemandAlertView => ({
  id: 'al-1',
  demandId: 'd1',
  listingId: 'l-1',
  eggGameId: 3103,
  eggName: '布是石',
  price: 45,
  priceBand: '45',
  listingKind: 'points',
  summary: {
    eggGameId: 3103,
    name: '布是石',
    nature: '固执',
    body: '大块头',
    voice: '婉转声',
    greenNest: false,
    note: '',
    kind: 'points',
    price: 45,
  },
  listingStatus: 'active',
  createdAt: T,
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
  state = emptyEggWorkflow();
  mutate.mockClear();
  mutate.mockResolvedValue(undefined);
  resetServerMarketForTest();
  resetDemandAlertsForTest();
  takeMarketIntent();
  takeDemandDraftIntent();
});

afterEach(() => {
  cleanup();
  resetServerMarketForTest();
  resetDemandAlertsForTest();
  takeMarketIntent();
  takeDemandDraftIntent();
  window.localStorage.clear();
});

describe('计划收集 · 到货提醒状态与编辑器', () => {
  test('S1：open 需求卡显示已开提醒 + 预算；详情里改预算保存走 edit（带上新字段）', async () => {
    state = { ...emptyEggWorkflow(), demands: [demandOf({ notifyEnabled: true, budgetPoints: 100 })] };
    seedServerMarketForTest(ME, { status: 'ready', listings: [] });
    render(<EggMatchingHub {...props} />);
    expect(screen.getByTestId('demand-notify-d1')).toHaveTextContent('到货提醒已开 · 预算 ≤ 100 分');

    fireEvent.click(document.querySelector('[data-demand-id="d1"]') as HTMLElement);
    expect(screen.getByTestId('demand-detail-notify')).toHaveTextContent('已开启 · 预算 ≤ 100 分');
    expect(screen.getByTestId('demand-budget-input')).toHaveValue(100);
    expect(screen.getByTestId('demand-notify-toggle')).toBeChecked();
    fireEvent.change(screen.getByTestId('demand-budget-input'), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: '保存调整' }));
    await waitFor(() => expect(mutate.mock.calls.some(([action]) => action?.type === 'edit')).toBe(true));
    const action = mutate.mock.calls.find(([value]) => value?.type === 'edit')![0] as {
      demand: Record<string, unknown>;
    };
    expect(action.demand).toMatchObject({ id: 'd1', budgetPoints: 80, notifyEnabled: true });
  });

  test('旧需求（无新字段）不显示提醒状态，详情显示未开启', () => {
    state = { ...emptyEggWorkflow(), demands: [demandOf()] };
    seedServerMarketForTest(ME, { status: 'ready', listings: [] });
    render(<EggMatchingHub {...props} />);
    expect(screen.queryByTestId('demand-notify-d1')).toBeNull();
    fireEvent.click(document.querySelector('[data-demand-id="d1"]') as HTMLElement);
    expect(screen.getByTestId('demand-detail-notify')).toHaveTextContent('未开启');
    expect(screen.getByTestId('demand-notify-toggle')).not.toBeChecked();
  });
});

describe('计划收集 · 站内到货提醒列表', () => {
  test('S1：显示物种/价格/公开摘要；仍在售 vs 已下架；点提醒切集市并带物种筛选', async () => {
    seedServerMarketForTest(ME, { status: 'ready', listings: [listingOf('l-1')] });
    seedDemandAlertsForTest(ME, [
      alertOf(),
      alertOf({
        id: 'al-2',
        listingId: 'l-gone',
        price: 30,
        priceBand: '30',
        listingStatus: 'cancelled',
        summary: { ...alertOf().summary, price: 30 },
      }),
    ]);
    render(<EggMatchingHub {...props} />);
    const box = screen.getByTestId('demand-alerts');
    expect(box).toHaveTextContent('布是石');
    expect(box).toHaveTextContent('45 分');
    expect(box).toHaveTextContent('固执');
    expect(box).toHaveTextContent('大块头');
    expect(screen.getByTestId('demand-alert-count')).toHaveTextContent('2');
    expect(screen.getByTestId('demand-alert-al-1')).toHaveTextContent('还在售');
    expect(screen.getByTestId('demand-alert-al-2')).toHaveTextContent('已下架或已售出');

    fireEvent.click(screen.getByTestId('demand-alert-al-1'));
    expect(await screen.findByTestId('fake-market-pane')).toBeInTheDocument();
    expect(takeMarketIntent()).toEqual({ species: ['3103'], activeOnly: true, replace: true });
  });

  test('免费提醒显示「免费送」；别人的提醒不显示；无提醒不渲染空块', () => {
    seedServerMarketForTest(ME, { status: 'ready', listings: [] });
    render(<EggMatchingHub {...props} />);
    expect(screen.queryByTestId('demand-alerts')).toBeNull();
    cleanup();

    seedDemandAlertsForTest(ME, [
      alertOf({
        id: 'free-1',
        price: 0,
        priceBand: '0',
        listingKind: 'free',
        summary: { ...alertOf().summary, kind: 'free', price: 0 },
      }),
    ]);
    render(<EggMatchingHub {...props} />);
    expect(screen.getByTestId('demand-alert-free-1')).toHaveTextContent('免费送');
    cleanup();

    seedDemandAlertsForTest('other-account', [alertOf({ id: 'theirs' })]);
    render(<EggMatchingHub {...props} />);
    expect(screen.queryByTestId('demand-alerts')).toBeNull();
  });
});

describe('计划收集 · 发布想收（现有编辑器 + 物种预填）', () => {
  test('计划收集上的「发布想收」打开编辑器：选物种/性格/预算/提醒 → publish，不改已有需求', async () => {
    state = { ...emptyEggWorkflow(), demands: [demandOf()] };
    seedServerMarketForTest(ME, { status: 'ready', listings: [] });
    render(<EggMatchingHub {...props} />);

    fireEvent.click(screen.getByTestId('egg-hub-publish-demand'));
    expect(screen.getByText('添加想收')).toBeTruthy();
    const select = screen.getByTestId('demand-species-select');
    expect(select).toHaveValue('');
    expect(screen.queryByTestId('demand-species-selected')).toBeNull();
    expect(screen.getByRole('button', { name: /发布需求/ })).toBeDisabled();
    fireEvent.change(select, { target: { value: '布是石' } });
    fireEvent.click(screen.getByTestId('demand-species-option-3103'));
    expect(screen.getByTestId('demand-species-selected')).toHaveTextContent('布是石');
    fireEvent.click(screen.getByRole('button', { name: '固执' }));
    fireEvent.change(screen.getByTestId('demand-budget-input'), { target: { value: '60' } });
    fireEvent.click(screen.getByTestId('demand-notify-toggle'));
    fireEvent.click(screen.getByRole('button', { name: /发布需求/ }));

    await waitFor(() => expect(mutate.mock.calls.some(([action]) => action?.type === 'publish')).toBe(true));
    const action = mutate.mock.calls.find(([value]) => value?.type === 'publish')![0] as {
      demand: Record<string, unknown>;
    };
    expect(action.demand).toMatchObject({
      eggGameId: 3103,
      natures: ['固执'],
      budgetPoints: 60,
      notifyEnabled: true,
    });
    // 只新增（publish），不动已有需求（没有 edit / withdraw / publish-batch）
    expect(mutate.mock.calls.some(([value]) => ['edit', 'withdraw', 'publish-batch'].includes(String(value?.type)))).toBe(false);
    expect(state.demands).toHaveLength(1);
  });

  test('物种选择器支持同进化链形态名搜索并命中基础物种', () => {
    state = { ...emptyEggWorkflow(), demands: [demandOf()] };
    seedServerMarketForTest(ME, { status: 'ready', listings: [] });
    render(
      <EggMatchingHub
        {...props}
        species={[
          ...props.species,
          { gameId: 3999, eggGameId: 3103, name: '布是皇', key: '3999', number: '029', eggGroups: [11, 2] },
        ]}
      />,
    );
    fireEvent.click(screen.getByTestId('egg-hub-publish-demand'));
    fireEvent.change(screen.getByTestId('demand-species-select'), { target: { value: '布是皇' } });
    expect(screen.getByTestId('demand-species-option-3103')).toBeTruthy();
    expect(screen.queryByTestId('demand-species-option-3104')).toBeNull();
  });

  test('缺口卡片带入的物种意图：openPlanDraft 消费一次性 intent 并预填物种 3103，消费后清空', async () => {
    state = { ...emptyEggWorkflow(), demands: [demandOf({ id: 'existing' })] };
    seedServerMarketForTest(ME, { status: 'ready', listings: [] });
    setDemandDraftIntent({ eggGameId: 3103 });
    const onPlanOpened = vi.fn();
    render(<EggMatchingHub {...props} openPlanDraft onPlanOpened={onPlanOpened} />);
    await waitFor(() => expect(onPlanOpened).toHaveBeenCalledTimes(1));
    expect(takeDemandDraftIntent()).toBeNull();
    expect(screen.getByTestId('demand-species-selected')).toHaveTextContent('布是石');
    expect(screen.getByTestId('demand-species-picker')).toHaveAttribute('data-selected-game-id', '3103');
    fireEvent.click(screen.getByRole('button', { name: '固执' }));
    fireEvent.click(screen.getByRole('button', { name: /发布需求/ }));
    await waitFor(() => expect(mutate.mock.calls.some(([action]) => action?.type === 'publish')).toBe(true));
    const action = mutate.mock.calls.find(([value]) => value?.type === 'publish')![0] as {
      demand: Record<string, unknown>;
    };
    expect(action.demand).toMatchObject({ eggGameId: 3103, budgetPoints: null, notifyEnabled: false });
    expect(mutate.mock.calls.some(([value]) => value?.type === 'edit')).toBe(false);
    const existing = state.demands.find((demand) => demand.id === 'existing');
    expect(existing).toBeTruthy();
    expect(existing?.budgetPoints).toBeUndefined();
    expect(existing?.notifyEnabled).toBeUndefined();
  });
});
