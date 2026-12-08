import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EggMatchingHub } from './EggMatchingHub';
import { EggStorePage } from './EggStorePage';
import { deriveEggStoreState } from './eggStoreView';
import { createDemand } from '../../shared/eggMatching';
import { act } from '@testing-library/react';
import { emptyEggWorkflow } from '../../shared/eggWorkflow';
import { emptyMarketData } from '../market/marketModel';
import { marketStore, resetMarketStoreForTest } from '../market/marketStore';
const mutate = vi.fn().mockResolvedValue(undefined);
const state = { ...emptyEggWorkflow(), demands: [createDemand({ id: 'd', groupId: 'g', demanderAccountId: 'a',
  eggGameId: 3227, natures: ['固执','保守'], body: '大块头', voice: '婉转声', quantity: 2 })] };
vi.mock('./useEggMatching', () => ({ useEggMatching: () => ({ data: { version: 0, state }, loading: false,
  busy: false, error: null, refresh: vi.fn(), mutate }) }));
const props = { groupId: 'g', viewerAccountId: 'a', species: [{ gameId: 3227, eggGameId: 3227, name: '菊花梨',
  key: '3227', number: '1', eggGroups: [2] }], members: [{ accountId: 'a', displayName: '我' }], snapshots: [] };
test('uses approved hub levels and species names, with stock as a utility entry', () => {
  const onGoPlan = vi.fn();
  render(<EggMatchingHub {...props} onGoPlan={onGoPlan} />);
  expect(screen.getByText('计划收集')).toBeTruthy();
  expect(screen.getByText('集市')).toBeTruthy();
  expect(screen.getByText('蛋仓')).toBeTruthy();
  expect(screen.getByText('菊花梨')).toBeTruthy();
  expect(screen.queryByText('＋ 添加想收')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '去计划添加' }));
  expect(onGoPlan).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('菊花梨蛋')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /菊花梨/ }));
  expect(screen.getByRole('dialog', { name: '需求详情' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '调整需求' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '撤回' })).toBeTruthy();
  expect(screen.queryByText('去旧需求中心')).toBeNull();
  expect(screen.getAllByRole('img',{name:'大块头'}).length).toBeGreaterThan(1);
});

test('竖屏搜索框与「去计划添加」在同一行', () => {
  render(<EggMatchingHub {...props} onGoPlan={() => {}} />);
  const row = screen.getByTestId('egg-hub-search-row');
  expect(within(row).getByRole('searchbox')).toBeTruthy();
  expect(within(row).getByRole('button', { name: '去计划添加' })).toBeTruthy();
});

test('竖屏五个入口合并为一行：计划收集 / 集市 / 蛋仓 / 货架 / 订单', () => {
  render(<EggMatchingHub {...props} />);
  const nav = screen.getByTestId('egg-hub-nav');
  expect(within(nav).getByTestId('egg-hub-tab-mine')).toHaveTextContent('计划收集');
  expect(within(nav).getByTestId('egg-hub-tab-market')).toHaveTextContent('集市');
  expect(within(nav).getByTestId('egg-hub-entry-stock')).toHaveTextContent('蛋仓');
  expect(within(nav).getByTestId('egg-hub-entry-shelf')).toHaveTextContent('货架');
  expect(within(nav).getByTestId('egg-hub-entry-orders')).toHaveTextContent('订单');
  fireEvent.click(within(nav).getByTestId('egg-hub-entry-stock'));
  // 2026-12-08 标注：蛋仓屏不再有「‹ 返回 + 我的蛋仓」标题，靠上方一行切走
  expect(screen.queryByRole('heading', { name: '我的蛋仓' })).toBeNull();
  expect(screen.getByTestId('egg-hub-nav')).toBeTruthy();
  // 从蛋仓点「货架」要真的离开蛋仓屏
  fireEvent.click(screen.getByTestId('egg-hub-entry-shelf'));
  expect(screen.queryByTestId('egg-stock-filter-chips')).toBeNull();
  fireEvent.click(screen.getByTestId('egg-hub-entry-stock'));
  fireEvent.click(screen.getByTestId('egg-hub-tab-mine'));
  expect(screen.getByText('菊花梨')).toBeTruthy();
});

/**
 * 用户 07:5x 口述的四条口径（覆盖朋友版的「两行计数 + 小箭头 + 旧标签」）：
 * 1) 一行五个，标签 = 计划收集 / 集市 / 蛋仓 / 货架 / 订单；
 * 2) 计数与名字同一行（不是名字下方）；
 * 3) 蛋仓 / 货架 / 订单 后面的小 `›` 全部去掉。
 */
test('口径：一行五个入口、计数与名字同一行、后面不带 ›', () => {
  render(<EggMatchingHub {...props} />);
  const nav = screen.getByTestId('egg-hub-nav');
  expect(nav.className).toContain('grid-cols-5');
  expect(nav.children).toHaveLength(5);
  expect(within(nav).queryByText('我的收集')).toBeNull();
  expect(within(nav).queryByText('我的货架')).toBeNull();
  expect(within(nav).queryByText('我的订单')).toBeNull();
  for (const id of ['egg-hub-entry-stock', 'egg-hub-entry-shelf', 'egg-hub-entry-orders']) {
    const button = within(nav).getByTestId(id) as HTMLElement;
    expect(button.textContent).not.toContain('›');
    const kids = [...button.children];
    const label = kids.find(el => el.tagName === 'SPAN');
    const count = kids.find(el => el.tagName === 'B');
    // 同一行 = 标签与数字都是按钮的直接子节点（朋友版把两者包进 flex-col 两行）
    expect(label?.parentElement).toBe(button);
    expect(count?.parentElement).toBe(button);
    expect(kids.some(el => el.className.includes('flex-col'))).toBe(false);
  }
});

test('蛋仓徽标 = 快照总颗数，与蛋仓页列表条数一致', () => {
  const previous = state.eggs;
  state.eggs = [];
  const snapshots = [{
    accountName: '我',
    gameId: 1,
    accountKey: 'uid:1',
    exportedAt: '2026-12-08T00:00:00.000Z',
    importedAt: '2026-12-08T00:00:00.000Z',
    pets: [],
    eggInventoryComplete: true,
    eggs: [
      { petName: '菊花梨', weightGrams: 40_000, obtainedAt: '2026-12-08T00:00:00.000Z', externalEggId: 'e1', speciesPetId: 3227 },
      { petName: '菊花梨', weightGrams: 40_000, obtainedAt: '2026-12-08T00:00:00.000Z', externalEggId: 'e2', speciesPetId: 3227 },
      { petName: '菊花梨', weightGrams: 40_000, obtainedAt: '2026-12-08T00:00:00.000Z', externalEggId: 'e3', speciesPetId: 3227 },
    ],
  }];
  try {
    const derivedForTest = deriveEggStoreState(state, snapshots, 'a');
    expect(derivedForTest.state.eggs).toHaveLength(3);
    expect(derivedForTest.state.eggs[0]).toMatchObject({ accountId: 'a', gameAccountKey: 'uid:1', location: 'bag' });
    const hub = render(<EggMatchingHub {...props} snapshots={snapshots} />);
    expect(screen.getByTestId('egg-hub-entry-stock')).toHaveTextContent('蛋仓3');
    hub.unmount();

    render(
      <EggStorePage
        state={deriveEggStoreState(state, snapshots, 'a').state}
        accountId="a"
        gameAccountKey="uid:1"
        species={props.species}
        busy={false}
        onChange={() => undefined}
      />,
    );
    expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(3);
  } finally {
    state.eggs = previous;
  }
});

test('换蛋默认计划收集；切「集市」显示蛋卡 / 筛选 / 货架入口（不再有组内广场）', async () => {
  const previous = state.eggs;
  state.eggs = [{
    id: 'market-egg',
    accountId: 'a',
    gameAccountKey: 'uid:a',
    accountName: '我',
    eggGameId: 3227,
    nature: '固执',
    body: '大块头',
    voice: '婉转声',
    kind: 'ordinary',
    status: 'available',
    listed: true,
    location: 'bag',
    provenance: 'unknown',
    confidence: 'manual',
    labelSource: 'manual',
    lastConfirmedAt: 0,
  }];
  window.localStorage.clear();
  resetMarketStoreForTest();
  marketStore.set({
    ...emptyMarketData(),
    prices: { 'market-egg': { price: 30, at: 0 } },
  });
  try {
    render(<EggMatchingHub {...props} />);
    expect(screen.getByTestId('egg-hub-tab-mine')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('market-page')).toBeNull();

    fireEvent.click(screen.getByTestId('egg-hub-tab-market'));
    expect(await screen.findByTestId('market-page')).toHaveAttribute('data-embedded', 'true');
    // 不重复大标题和二级 tab
    expect(screen.queryByRole('heading', { name: '集市' })).toBeNull();
    expect(screen.queryByTestId('market-tab-browse')).toBeNull();
    // 2026-12-08 标注：集市子屏不再有「我的货架/我的订单」入口与返回；
    // 这属于集市页自身的收敛，断言在 MarketPage.test.tsx（本 PR 不依赖它）
    expect(screen.getByTestId('market-grid')).toBeInTheDocument();
    expect(screen.getByTestId('market-search')).toBeInTheDocument();

    // 切到货架靠顶部一行里的段
    fireEvent.click(screen.getByTestId('egg-hub-entry-shelf'));
    expect(await screen.findByTestId('market-page')).toHaveAttribute('data-embedded', 'true');
  } finally {
    state.eggs = previous;
    resetMarketStoreForTest();
  }
});

test('收到别人意向时卡片写明谁想换，不使用模糊占用提示', () => {
  const data = state as typeof state & { trades: unknown[] };
  data.trades = [{
    id: 'incoming',
    groupId: 'g',
    demandId: 'd',
    supplierAccountId: 'b',
    demanderAccountId: 'a',
    give: {
      id: 'egg-b',
      accountId: 'b',
      gameAccountKey: 'uid:b',
      eggGameId: 3227,
      nature: '固执',
      body: '大块头',
      voice: '婉转声',
      kind: 'ordinary',
      status: 'available',
      listed: true,
      provenance: 'unknown',
      confidence: 'manual',
      labelSource: 'unknown',
    },
    receive: null,
    type: 'spot',
    status: 'proposed',
    placed: false,
    createdAt: 1,
    initiatorAccountId: 'b',
  }];
  try {
    render(<EggMatchingHub {...props} members={[...props.members, { accountId: 'b', displayName: '小布' }]} />);
    expect(screen.getByText('小布想换')).toBeTruthy();
    expect(screen.queryByText(/已被其他交换占用/)).toBeNull();
    expect(screen.queryByText(/需求已满/)).toBeNull();
  } finally {
    data.trades = [];
  }
});

test('a home scene alone syncs its eggs with homeComplete',async()=>{
  mutate.mockClear();mutate.mockResolvedValue(undefined);
  const home={schemaVersion:1 as const,gameId:'1001',capturedAt:'2026-11-17T23:00:00+08:00',
    residents:[{instanceId:'11',baseId:'b',confId:10009,furnitureGuid:'nest1',actorId:'a1',name:'菊花梨',gender:'母' as const}],
    nests:[{furnitureGuid:'nest1',configId:1,nestType:'ordinary' as const,nestName:'普通小窝',residentIds:[]}],
    layEggCouples:[],sceneEggs:[{actorId:'e1',furnitureGuid:'nest1'}],couplesStale:false,snapshotKind:'full' as const};
  const snapshots=[{accountName:'甲',gameId:1001,exportedAt:'2026-11-17T14:00:00Z',importedAt:'2026-11-17T14:00:01Z',pets:[],eggs:[],eggInventoryComplete:true,home}];
  render(<EggMatchingHub {...props} snapshots={snapshots}/>);
  await waitFor(()=>expect(mutate).toHaveBeenCalledTimes(1));
  const action=mutate.mock.calls[0][0];
  expect(action).toMatchObject({type:'stock-sync',complete:true,homeComplete:true});
  expect(action.eggs).toHaveLength(1);
  expect(action.eggs[0]).toMatchObject({location:'home',eggGameId:3011,lastConfirmedAt:Date.parse('2026-11-17T23:00:00+08:00')});
});

test('a failed capture sync is attempted once until the user retries',async()=>{
  mutate.mockClear();mutate.mockRejectedValue(new Error('网络失败'));
  const snapshots=[{accountName:'甲',gameId:1001,exportedAt:'2026-11-16T00:00:00Z',importedAt:'2026-11-16T00:00:01Z',pets:[],eggs:[],eggInventoryComplete:true}];
  const view=render(<EggMatchingHub {...props} snapshots={snapshots}/>);
  await waitFor(()=>expect(mutate).toHaveBeenCalledTimes(1));
  view.rerender(<EggMatchingHub {...props} snapshots={[...snapshots]}/>);
  await new Promise(r=>setTimeout(r,30));
  expect(mutate).toHaveBeenCalledTimes(1);
  mutate.mockResolvedValue(undefined);
});

test('my demand lists who has eggs and who can hatch, then opens their needs',()=>{
  const line={id:'l',accountId:'b',eggGameId:3227,nature:'固执',body:'大块头' as const,voice:'婉转声' as const,gameAccountKey:'uid:2',motherId:'m',fatherId:'f'};
  const data=state as typeof state & {lines:typeof line[]};data.lines=[line];
  render(<EggMatchingHub {...props} members={[...props.members,{accountId:'b',displayName:'乙'}]}/>);
  fireEvent.click(screen.getByRole('button',{name:/菊花梨/}));
  expect(screen.getByText('组内现蛋')).toBeTruthy();
  expect(screen.getByText('组内能帮我孵')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'看他的需求'}));
  expect(screen.getByRole('dialog',{name:'我能满足他的需求'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'计划收集'}).getAttribute('aria-pressed')).toBe('true');
  data.lines=[];
});

test('demander picks my own egg for the peer and confirms before the trade is sent',()=>{
  mutate.mockClear();
  state.demands.push(createDemand({id:'d2',groupId:'g',demanderAccountId:'b',eggGameId:3227,natures:['固执'],body:'',voice:'',quantity:1}));
  const base={eggGameId:3227,nature:'固执',body:'大块头' as const,voice:'婉转声' as const,
    kind:'ordinary' as const,status:'available' as const,listed:true,provenance:'unknown' as const,confidence:'manual' as const,labelSource:'unknown' as const};
  const data=state as typeof state & {eggs:(typeof base & {id:string;accountId:string;gameAccountKey:string})[]};
  data.eggs=[{...base,id:'mine',accountId:'a',gameAccountKey:'uid:1'},{...base,id:'theirs',accountId:'b',gameAccountKey:'uid:2'}];
  render(<EggMatchingHub {...props} members={[...props.members,{accountId:'b',displayName:'乙'}]}/>);
  fireEvent.click(screen.getByRole('button',{name:/菊花梨/}));
  fireEvent.click(screen.getByRole('button',{name:'看他的需求'}));
  expect(screen.getByRole('dialog',{name:'我能满足他的需求'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'选这颗'}));
  expect(screen.getByRole('dialog',{name:'发起换蛋'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'确认发起'}));
  expect(mutate).toHaveBeenCalledTimes(1);
  expect(mutate.mock.calls[0][0]).toMatchObject({type:'request',supplierAccountId:'b'});
  data.eggs=[];state.demands.length=1;
});

test('completed collections remain accessible in a collapsed history',()=>{
  state.demands.push({...state.demands[0],id:'done',quantity:1,fulfilled:1,status:'fulfilled'});
  const view=render(<EggMatchingHub {...props}/>);
  const history=screen.getByText('已完成 · 1').closest('details');
  expect(history).toBeTruthy();
  expect(history?.open).toBe(false);
  expect(history?.querySelector('[data-demand-id="done"]')).toBeTruthy();
  view.unmount();state.demands.pop();
});

test('retry also retries a failed published-line sync',async()=>{
  mutate.mockClear();mutate.mockRejectedValueOnce(new Error('产线网络失败')).mockResolvedValue(undefined);
  const data=state as typeof state & {lines:{id:string;accountId:string}[]};data.lines=[{id:'old',accountId:'a',eggGameId:3227,nature:'',body:'',voice:'',gameAccountKey:'uid:1',motherId:'m',fatherId:'f'}];
  const view=render(<EggMatchingHub {...props}/>);
  await waitFor(()=>expect(screen.getByRole('button',{name:'重试同步'})).toBeTruthy());
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'重试同步'})));
  await waitFor(()=>expect(mutate).toHaveBeenCalledTimes(2));
  view.unmount();data.lines=[];
});

test('openStock：直接打开蛋仓屏，无「‹ 返回」，靠一行入口离开',()=>{
  const onStockOpened=vi.fn();
  const view=render(<EggMatchingHub {...props} openStock onStockOpened={onStockOpened}/>);
  expect(onStockOpened).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('heading',{name:'我的蛋仓'})).toBeNull();
  expect(screen.queryByRole('button',{name:'‹ 返回'})).toBeNull();
  expect(screen.getByTestId('egg-hub-nav')).toBeTruthy();
  fireEvent.click(screen.getByTestId('egg-hub-tab-mine'));
  expect(screen.queryByTestId('egg-stock-filter-chips')).toBeNull();
  expect(screen.getByText('菊花梨')).toBeTruthy();
  view.unmount();
});

test('openStock + onStockBack：仍保留调用方给的道路（横屏 railBack 用）',()=>{
  const onStockOpened=vi.fn();
  const onStockBack=vi.fn();
  const view=render(<EggMatchingHub {...props} openStock onStockOpened={onStockOpened} onStockBack={onStockBack} stockBackLabel="返回我的"/>);
  // 竖屏不再弹返回按钮，去向由顶部一行入口接管
  expect(screen.queryByRole('button',{name:'‹ 返回'})).toBeNull();
  expect(onStockBack).not.toHaveBeenCalled();
  view.unmount();
});

test('没有 openStock 时停在换蛋主页（不擅自打开蛋仓）',()=>{
  const onStockOpened=vi.fn();
  const view=render(<EggMatchingHub {...props} onStockOpened={onStockOpened}/>);
  expect(screen.queryByTestId('egg-stock-main')).toBeNull();
  expect(onStockOpened).not.toHaveBeenCalled();
  view.unmount();
});

describe('EggMatchingHub 横屏（2026-11-22 三栏）', () => {
  const original = window.matchMedia;
  const setOrientation = (landscape: boolean) => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('landscape') ? landscape : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => {
    if (original) window.matchMedia = original;
    else delete (window as unknown as { matchMedia?: typeof window.matchMedia }).matchMedia;
    window.localStorage.clear();
  });

  test('搜索收进右侧折叠栏，视角与页面入口进标题栏，收起后主区加宽', () => {
    setOrientation(true);
    render(<EggMatchingHub {...props} />);
    const rail = screen.getByTestId('egg-hub-rail');
    expect(within(rail).queryByTestId('egg-hub-rail-title')).toBeNull();
    expect(within(rail).getByTestId('egg-hub-tab-mine')).toHaveAttribute('aria-pressed', 'true');
    expect(within(rail).getByTestId('egg-hub-tab-market')).toHaveTextContent('集市');
    const filters = screen.getByTestId('egg-hub-filters');
    expect(within(filters).getByRole('searchbox')).toBeTruthy();
    expect(within(filters).queryByText('集市')).toBeNull();
    expect(within(screen.getByTestId('egg-hub-main')).getByTestId('egg-hub-entries')).toBeTruthy();
    expect(within(screen.getByTestId('egg-hub-main')).getByText('菊花梨')).toBeTruthy();

    fireEvent.click(within(rail).getByTestId('egg-hub-rail-toggle'));
    expect(screen.queryByTestId('egg-hub-filters')).toBeNull();
    expect(screen.getByTestId('egg-hub-scope')).toHaveAttribute('data-collapsed', 'true');
    expect(window.localStorage.getItem('roco.swapRailCollapsed')).toBe('1');

  });
});
