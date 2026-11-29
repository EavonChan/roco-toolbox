import { createModuleStore } from '../createModuleStore';

/**
 * 「我的」页展开区互斥状态（2026-11-29 Phase 1.5 原型 v2）。
 *
 * 原型里只有两块展开区、同一时刻最多开一块（`openForm` / `openRow` 互相收起）：
 * - `identity`：身份卡下方的动作面板（登录 / 注册 / 采集引导 / 同步 / 切换账号 / 我的角色）；
 * - `row`：采集 / 附近两张卡下方的整宽展开区（历史 / 筛选摘要 / 单次采集进度 / 实时采集）。
 *
 * 两块分属 `IdentitySection` 与 `CollectNearbySection`，区块之间又禁止互相 import，
 * 所以互斥关系放在这个模块级 store 里；组件只读写自己那一半。
 */
export type IdentityPanelKind = 'login' | 'register' | 'guide' | 'sync' | 'switch' | 'roles';

export type RowPanelKind = 'history' | 'summary' | 'single' | 'live';

export interface ProfilePanelState {
  identity: IdentityPanelKind | null;
  row: RowPanelKind | null;
  /** 页面别处请求开始单次采集（注册后的采集引导「开始采集」） */
  collectRequest: number;
}

const INITIAL: ProfilePanelState = { identity: null, row: null, collectRequest: 0 };

const store = createModuleStore<ProfilePanelState>(INITIAL);

export function useProfilePanels(): ProfilePanelState {
  return store.use();
}

export function readProfilePanels(): ProfilePanelState {
  return store.get();
}

/** 点同一个动作 = 收起；打开账号面板会收起下方的行展开区。 */
export function toggleIdentityPanel(kind: IdentityPanelKind): void {
  const current = store.get();
  store.set({
    ...current,
    identity: current.identity === kind ? null : kind,
    row: null,
  });
}

/** 直接切到某个账号面板（注册成功 → 采集引导）。 */
export function showIdentityPanel(kind: IdentityPanelKind): void {
  const current = store.get();
  store.set({ ...current, identity: kind, row: null });
}

export function closeIdentityPanel(): void {
  const current = store.get();
  if (current.identity == null) return;
  store.set({ ...current, identity: null });
}

/** 打开行展开区；打开它会收起身份卡面板（两块互斥）。 */
export function openRowPanel(kind: RowPanelKind): void {
  const current = store.get();
  store.set({ ...current, identity: null, row: kind });
}

/** 点同一张卡 / 同一个动作 = 收起。 */
export function toggleRowPanel(kind: RowPanelKind): void {
  const current = store.get();
  store.set({
    ...current,
    identity: null,
    row: current.row === kind ? null : kind,
  });
}

export function closeRowPanel(): void {
  const current = store.get();
  if (current.row == null) return;
  store.set({ ...current, row: null });
}

/** 身份卡面板里的「开始采集」：收起面板并请求采集卡开始单次采集。 */
export function requestSingleCollect(): void {
  const current = store.get();
  store.set({
    ...current,
    identity: null,
    collectRequest: current.collectRequest + 1,
  });
}

/** 离开「我的」首页时收起全部展开区（采集会话本身不受影响）。 */
export function resetProfilePanels(): void {
  store.set(INITIAL);
}

/** 测试用：各用例之间清掉互斥状态。 */
export function resetProfilePanelsForTest(): void {
  store.set(INITIAL);
}
