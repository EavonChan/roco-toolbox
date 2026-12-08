import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as motherGroupsApi from '../../api/motherGroups';
import type { AccountSnapshot } from '../../domain/parseBackup';
import { readCurrentGroupId, saveCurrentGroupId } from '../motherGroupStore';
import { EggStockView } from './EggStockView';

/** jsdom 没有 matchMedia：横屏用例给一份方向判定。 */
const setLandscape = (landscape: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('landscape') ? landscape : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

/**
 * 小组接口按用例返回：这里 mock 的是**服务端**，不 mock `useMotherGroups`。
 * 线上 bug 的根因就是「本机偏好 ≠ 群组成员关系」，只有让真实 hook 跑起来
 * （本地没记住组 ID、服务端却返回了组）才测得到。
 */
vi.mock('../../api/motherGroups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/motherGroups')>();
  return {
    ...actual,
    listMotherGroups: vi.fn(),
    getMotherGroup: vi.fn(),
  };
});

const summary = { id: 'g1', name: '周末互换', ownerAccountId: 'acc-1', memberCount: 1 };

const detail = {
  group: { id: 'g1', name: '周末互换', ownerAccountId: 'acc-1', createdAt: 1 },
  members: [{ accountId: 'acc-1', displayName: '甲', joinedAt: 1, resourceRevision: 0, resource: null }],
};

const h = vi.hoisted(() => ({
  eggs: [] as Array<Record<string, unknown>>,
  mutate: vi.fn().mockResolvedValue(undefined),
}));

const eggOf = (id: string, gameAccountKey: string, accountName?: string, eggGameId = 3227): Record<string, unknown> => ({
  id, accountId: 'acc-1', gameAccountKey, ...(accountName ? { accountName } : {}),
  eggGameId, nature: '固执', body: '大块头', voice: '婉转声', kind: 'ordinary',
  status: 'available', listed: true, provenance: 'unknown', confidence: 'manual',
  labelSource: 'unknown', location: 'bag', lastConfirmedAt: 1,
});

const snapshotOf = (gameId: number, accountName: string): AccountSnapshot => ({
  accountName,
  gameId,
  accountKey: `uid:${gameId}`,
  exportedAt: '2026-11-23T00:00:00.000Z',
  importedAt: '2026-11-23T00:00:00.000Z',
  pets: [],
  eggs: [],
});

vi.mock('./useEggMatching', () => ({
  useEggMatching: () => ({
    data: { version: 1, state: { demands: [], eggs: h.eggs, lines: [], trades: [] } },
    loading: false,
    busy: false,
    error: null,
    refresh: vi.fn(),
    mutate: h.mutate,
  }),
}));

/** 蛋仓屏在真实页面里由 Home 提供标题行的插槽；这里复刻同一份结构。 */
function SlotHarness({ snapshots = [] as readonly AccountSnapshot[] }: { snapshots?: readonly AccountSnapshot[] }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <div>
      <div data-testid="header-slot" ref={setSlot} />
      <EggStockView snapshots={snapshots} headerSlot={slot} />
    </div>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  // 已登录（身份是 localStorage 里的一行，不 mock 会话模块）
  window.localStorage.setItem('roco.accountId', 'acc-1');
  vi.mocked(motherGroupsApi.listMotherGroups).mockResolvedValue([summary]);
  vi.mocked(motherGroupsApi.getMotherGroup).mockResolvedValue(detail);
  h.eggs = [eggOf('e1', 'uid:1', '阿甲'), eggOf('e2', 'uid:1', '阿甲', 3436)];
});

afterEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

test('有小组时把换蛋的蛋仓原样搬进家园页', async () => {
  saveCurrentGroupId('acc-1', 'g1');
  render(<EggStockView snapshots={[]} />);
  // 蛋仓列表本体就是组内广场那套（egg-stock-card）
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(2);
});

test('本地没记住作用域 ID、服务端有数据：照样渲染蛋仓，不出现空态', async () => {
  // 线上场景：账号在组里，但这台设备从没进过组内广场 → localStorage 没有当前组
  expect(readCurrentGroupId('acc-1')).toBeNull();
  render(<EggStockView snapshots={[]} />);
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(2);
  expect(screen.queryByTestId('egg-stock-need-group')).toBeNull();
  // 回落到的组要记住，下次进来不用再等列表
  expect(readCurrentGroupId('acc-1')).toBe('g1');
});

test('服务端一个作用域都没有：给重试出口，不再引导去别处', async () => {
  vi.mocked(motherGroupsApi.listMotherGroups).mockResolvedValue([]);
  render(<EggStockView snapshots={[]} />);
  expect(await screen.findByTestId('egg-stock-need-group')).toBeTruthy();
  expect(screen.getByRole('button', { name: '重新同步' })).toBeTruthy();
  expect(document.body.textContent).not.toContain('小组');
});

test('蛋仓数据还在加载时只说读取中，不先闪空态', async () => {
  let resolveList!: (value: typeof summary[]) => void;
  vi.mocked(motherGroupsApi.listMotherGroups).mockReturnValue(
    new Promise<typeof summary[]>((resolve) => { resolveList = resolve; }),
  );
  render(<EggStockView snapshots={[]} />);
  expect(screen.getByTestId('egg-stock-loading-groups')).toBeTruthy();
  expect(screen.queryByTestId('egg-stock-need-group')).toBeNull();
  await act(async () => { resolveList([summary]); });
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(2);
});

test('数据读失败：不说没有蛋仓，给重试', async () => {
  vi.mocked(motherGroupsApi.listMotherGroups).mockRejectedValue(new Error('网络连接失败，请检查网络后重试'));
  render(<EggStockView snapshots={[]} />);
  expect(await screen.findByTestId('egg-stock-group-error')).toBeTruthy();
  expect(screen.queryByTestId('egg-stock-need-group')).toBeNull();
});

test('没登录时提示先登录，不渲染蛋仓列表', async () => {
  window.localStorage.removeItem('roco.accountId');
  const onGoAccount = vi.fn();
  render(<EggStockView snapshots={[]} onGoAccount={onGoAccount} />);
  expect(screen.getByTestId('egg-stock-need-account')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '去登录' }));
  expect(onGoAccount).toHaveBeenCalledTimes(1);
  expect(screen.queryAllByTestId('egg-stock-card')).toHaveLength(0);
  expect(screen.queryByTestId('egg-stock-need-group')).toBeNull();
});

test('角色多选：默认全选看到所有角色的蛋，可勾多个、至少留一个（2026-12-08）', async () => {
  h.eggs = [eggOf('a1', 'uid:1', '阿甲'), eggOf('a2', 'uid:1', '阿甲', 3436), eggOf('b1', 'uid:2', '阿乙')];
  render(<SlotHarness />);
  // 默认全选：两个角色的 3 颗蛋都在
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(3);
  const slot = screen.getByTestId('header-slot');
  const trigger = within(slot).getByRole('button', { name: '按游戏角色筛选' });
  expect(trigger).toHaveTextContent('全部 2 / 已选 2');
  fireEvent.click(trigger);
  const options = within(slot).getAllByTestId(/^egg-stock-character-option-/);
  expect(options.map((option) => option.textContent)).toEqual(['阿甲（2）', '阿乙（1）']);
  expect(options.every((option) => option.getAttribute('aria-pressed') === 'true')).toBe(true);
  // 取消阿甲 → 只剩阿乙的 1 颗；浮层保持打开
  fireEvent.click(within(slot).getByTestId('egg-stock-character-option-uid:1'));
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(1);
  expect(within(slot).getByTestId('egg-stock-character-options')).toBeTruthy();
  // 再取消阿乙 → 最后一个不能取消，仍是 1 颗
  fireEvent.click(within(slot).getByTestId('egg-stock-character-option-uid:2'));
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(1);
  // 全选回来 → 3 颗
  fireEvent.click(within(slot).getByTestId('egg-stock-character-select-all'));
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(3);
});

test('默认全选：主号没蛋也仍选中，蛋数 0 的选项照常显示', async () => {
  h.eggs = [eggOf('b1', 'uid:2', '阿乙')];
  render(<SlotHarness snapshots={[snapshotOf(1, '阿甲'), snapshotOf(2, '阿乙')]} />);
  // 默认全选：看到阿乙的 1 颗蛋（不再是停在没蛋的主号上）
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(1);
  const slot = screen.getByTestId('header-slot');
  const trigger = within(slot).getByRole('button', { name: '按游戏角色筛选' });
  expect(trigger).toHaveTextContent('全部 2 / 已选 2');
  fireEvent.click(trigger);
  expect(within(slot).getAllByTestId(/^egg-stock-character-option-/).map((option) => option.textContent))
    .toEqual(['阿甲（0）', '阿乙（1）']);
});

test('蛋上没带角色名：用本机快照里的账号名顶上，顺序仍按账号列表', async () => {
  h.eggs = [eggOf('a1', 'uid:1', '阿甲'), eggOf('b1', 'uid:2')];
  render(<SlotHarness snapshots={[snapshotOf(2, '阿乙')]} />);
  // 默认全选：两个角色的蛋都显示
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(2);
  const slot = screen.getByTestId('header-slot');
  const trigger = within(slot).getByRole('button', { name: '按游戏角色筛选' });
  expect(trigger).toHaveTextContent('全部 2 / 已选 2');
  fireEvent.click(trigger);
  expect(within(slot).getAllByTestId(/^egg-stock-character-option-/).map((option) => option.textContent))
    .toEqual(['阿乙（1）', '阿甲（1）']);
});

test('只有一个游戏角色：不出现角色筛选，别白占标题行', async () => {
  render(<SlotHarness />);
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(2);
  expect(within(screen.getByTestId('header-slot')).queryByTestId('egg-stock-character')).toBeNull();
});

test('横屏蛋仓的标题栏带返回家园，点了回家园页', async () => {
  setLandscape(true);
  saveCurrentGroupId('acc-1', 'g1');
  const onBack = vi.fn();
  render(<EggStockView snapshots={[]} onBack={onBack} />);
  await screen.findAllByTestId('egg-stock-card');
  fireEvent.click(screen.getByRole('button', { name: '返回家园' }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('横屏 + 未登录：空态也能回到家园', () => {
  setLandscape(true);
  window.localStorage.removeItem('roco.accountId');
  const onBack = vi.fn();
  render(<EggStockView snapshots={[]} onGoAccount={() => {}} onBack={onBack} />);
  expect(screen.getByTestId('egg-stock-need-account')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '返回家园' }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('横屏未登录空态：不留说明，只放居中的去登录按钮', () => {
  setLandscape(true);
  window.localStorage.removeItem('roco.accountId');
  render(<EggStockView snapshots={[]} onGoAccount={() => {}} onBack={() => {}} />);

  const empty = screen.getByTestId('egg-stock-need-account');
  // 2026-11-24 用户口径：文案移除、按钮缩到 1/3 宽并居中
  expect(empty.querySelector('p')).toBeNull();
  expect(empty.className).toContain('items-center');
  const button = within(empty).getByRole('button', { name: '去登录' });
  expect(button.className).toContain('w-1/3');
  expect(button.className).toContain('mx-auto');
});

test('横屏 + 服务端没有数据：空态也能回到家园', async () => {
  setLandscape(true);
  vi.mocked(motherGroupsApi.listMotherGroups).mockResolvedValue([]);
  const onBack = vi.fn();
  render(<EggStockView snapshots={[]} onBack={onBack} />);
  expect(await screen.findByTestId('egg-stock-need-group')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '返回家园' }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('未登录空态不把蛋仓屏记进下次启动：重新挂载会回到家园', () => {
  window.localStorage.setItem('roco.homeView', 'stock');
  window.localStorage.removeItem('roco.accountId');
  // 模拟 Home 的读法：只有记住「stock」才会直接落在蛋仓屏
  const Mount = () =>
    window.localStorage.getItem('roco.homeView') === 'stock'
      ? <EggStockView snapshots={[]} />
      : <p>家园首页</p>;
  const first = render(<Mount />);
  expect(screen.getByTestId('egg-stock-need-account')).toBeTruthy();
  expect(window.localStorage.getItem('roco.homeView')).toBeNull();
  first.unmount();
  render(<Mount />);
  expect(screen.getByText('家园首页')).toBeTruthy();
  expect(screen.queryByTestId('home-egg-stock-view')).toBeNull();
});

test('没有小组的空态也不把蛋仓屏记进下次启动', async () => {
  window.localStorage.setItem('roco.homeView', 'stock');
  vi.mocked(motherGroupsApi.listMotherGroups).mockResolvedValue([]);
  const Mount = () =>
    window.localStorage.getItem('roco.homeView') === 'stock'
      ? <EggStockView snapshots={[]} />
      : <p>家园首页</p>;
  const first = render(<Mount />);
  expect(await screen.findByTestId('egg-stock-need-group')).toBeTruthy();
  expect(window.localStorage.getItem('roco.homeView')).toBeNull();
  first.unmount();
  render(<Mount />);
  expect(screen.getByText('家园首页')).toBeTruthy();
});

test('加载中不抹掉分页记忆：别把「还在读小组」当成空态', async () => {
  window.localStorage.setItem('roco.homeView', 'stock');
  let resolveList!: (value: typeof summary[]) => void;
  vi.mocked(motherGroupsApi.listMotherGroups).mockReturnValue(
    new Promise<typeof summary[]>((resolve) => { resolveList = resolve; }),
  );
  render(<EggStockView snapshots={[]} />);
  expect(screen.getByTestId('egg-stock-loading-groups')).toBeTruthy();
  expect(window.localStorage.getItem('roco.homeView')).toBe('stock');
  await act(async () => { resolveList([summary]); });
  await screen.findAllByTestId('egg-stock-card');
  expect(window.localStorage.getItem('roco.homeView')).toBe('stock');
});

test('有账号有小组时保留分页记忆，不打扰正常回访', async () => {
  window.localStorage.setItem('roco.homeView', 'stock');
  saveCurrentGroupId('acc-1', 'g1');
  render(<EggStockView snapshots={[]} />);
  expect(await screen.findAllByTestId('egg-stock-card')).toHaveLength(2);
  expect(window.localStorage.getItem('roco.homeView')).toBe('stock');
});

test('2026-12-09：蛋仓批量上架把 listed:true 同步到服务端（货架才能看到），失败有提示', async () => {
  saveCurrentGroupId('acc-1', 'g1');
  // 两颗完整标注、可交易的蛋：批量上架会把两颗都列入。
  h.eggs = [
    { ...eggOf('ok-1', 'uid:1'), listed: false, labelSource: 'manual', confidence: 'manual' },
    { ...eggOf('ok-2', 'uid:1'), listed: false, labelSource: 'manual', confidence: 'manual' },
  ];
  h.mutate.mockResolvedValue(undefined);
  render(<EggStockView snapshots={[]} />);
  await screen.findAllByTestId('egg-stock-card');
  fireEvent.click(screen.getByTestId('egg-batch-list'));
  fireEvent.click(screen.getByTestId('egg-batch-list-confirm'));
  await act(async () => { await Promise.resolve(); });

  const listCalls = h.mutate.mock.calls.filter(([action]) =>
    (action as { type?: string })?.type === 'list' && (action as { listed?: boolean })?.listed === true);
  expect(listCalls.map(([action]) => (action as { id: string }).id).sort()).toEqual(['ok-1', 'ok-2']);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('2026-12-09：蛋仓上架同步失败时显示重试提示，不静默吞掉', async () => {
  saveCurrentGroupId('acc-1', 'g1');
  h.eggs = [{ ...eggOf('ok-1', 'uid:1'), listed: false, labelSource: 'manual', confidence: 'manual' }];
  h.mutate.mockRejectedValue(new Error('网络失败'));
  render(<EggStockView snapshots={[]} />);
  await screen.findAllByTestId('egg-stock-card');
  fireEvent.click(screen.getByTestId('egg-batch-list'));
  fireEvent.click(screen.getByTestId('egg-batch-list-confirm'));
  await act(async () => { await Promise.resolve(); });

  expect(screen.getByRole('alert')).toHaveTextContent('上架没能同步到服务端');
  // 失败后重试：恢复成功，提示消失
  h.mutate.mockResolvedValue(undefined);
  const retry = screen.getByRole('button', { name: '重试' });
  fireEvent.click(retry);
  await act(async () => { await Promise.resolve(); });
  expect(screen.queryByRole('alert')).toBeNull();
});
