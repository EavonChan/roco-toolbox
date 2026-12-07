import type { CollectionGroupType } from '../shared/collectionGroups';

/**
 * 全应用导航合同（2026-10-24 重构任务 1）。
 *
 * 目的：跳转要说明「去哪个页面的哪个任务」，而不是只切一个大页签——
 * 之前从看板点「求蛋」只 `setTab('swap')`，而 Swap 自己恢复上次的
 * 「换蛋清单 / 母本共享」子视图，用户可能又被带回小组。
 *
 * 这里只放纯函数：App 持有唯一状态，页面只发意图（`NavigationIntent`），
 * 不直接改别页内部状态。新视图记忆放内存，不扩展云同步键。
 */
export type AppPage = 'dashboard' | 'home' | 'collection' | 'nearby' | 'groups' | 'profile';

/** 集市页内的二级视图：我的货架（挂单）/ 我的订单（2026-12-07 我的页四入口）。 */
export type MarketView = 'mine' | 'orders';

export type CollectionLocation =
  | { kind: 'mothers'; status: 'missing' | 'collecting' | 'collected'; eggGameId?: number }
  | { kind: 'studs'; view: 'coverage' | 'eggs'; groupId?: number }
  /** 精灵背包只剩「全部精灵」（2026-10-29：「合格种公」页取消）。 */
  | { kind: 'inventory' };

export type ProfileSection = 'groups' | 'identity' | 'data' | 'points';

export interface AppNavigation {
  page: AppPage;
  collection: CollectionLocation;
  profileSection: ProfileSection;
  returnToGroups: boolean;
  /** 直达小组页时优先展示的收集类型（个人模式或兼容组）。 */
  groupType?: CollectionGroupType;
  /**
   * 集市页的落地二级视图（2026-12-07）：「我的」页的「我的货架 / 我的订单」直达。
   * null = 按集市自己的默认视图（集市首页）。
   */
  marketView: MarketView | null;
  /** 每次「精准直达」递增；页面据此重新聚焦（同一目标重复进入也要再聚焦） */
  focusRevision: number;
  /**
   * 已被页面消费的聚焦版本（成功后由 `consume-focus` 写入）。
   * 之后切走再回来不会被旧聚焦重新改列表。
   */
  consumedFocusRevision: number;
  /**
   * 「我的 · 我的蛋仓」直达换蛋页蛋仓屏（2026-11-25 U2）。
   * 蛋仓是换蛋页的页内视图，所以用「请求 + 消费」两段式：页面打开蛋仓后回报消费，
   * 之后切走再回来不会再被弹到蛋仓（同一个 `focusRevision` 的套路）。
   */
  eggStockRevision: number;
  consumedEggStockRevision: number;
  /**
   * 当前蛋仓屏是不是从「我的」进来的（2026-11-25 U3）：
   * 是的话，蛋仓里的「返回」要回「我的」，不能掉回换蛋页。
   * 消费只清「要不要自动打开」，来源要留到用户离开换蛋页为止。
   */
  eggStockFromProfile: boolean;
}

export type NavigationIntent =
  | { type: 'tab'; page: AppPage }
  | { type: 'open-collection'; location: CollectionLocation }
  | { type: 'open-profile'; section: ProfileSection; returnToGroups?: boolean }
  | { type: 'open-groups'; groupType?: CollectionGroupType }
  /** 我的 · 我的蛋仓 → 换蛋页的蛋仓屏 */
  | { type: 'open-egg-stock' }
  /** 我的 · 我的货架 / 我的订单 → 换蛋页·集市的二级视图 */
  | { type: 'open-market'; view: MarketView }
  | { type: 'consume-egg-stock'; revision: number }
  | { type: 'consume-focus'; revision: number };

/** 初始收集落点 = 母本「未收集」（新人最常问「还缺什么」）。 */
export const DEFAULT_COLLECTION: CollectionLocation = { kind: 'mothers', status: 'missing' };

const BASE: AppNavigation = {
  page: 'dashboard',
  collection: DEFAULT_COLLECTION,
  profileSection: 'data',
  returnToGroups: false,
  marketView: null,
  focusRevision: 0,
  consumedFocusRevision: 0,
  eggStockRevision: 0,
  consumedEggStockRevision: 0,
  eggStockFromProfile: false,
};

/**
 * 启动落点：旧 `roco.lastTab` / `roco.swapView` 决定新结构里的页面。
 *
 * - `import` / 空 / 未知值 → 我的 · 游戏数据（首启默认）
 * - `myPets` → 收集 · 精灵库 · 全部
 * - `coverage` → 收集 · 种公 · 覆盖矩阵
 * - `swap` + `sharing` → 小组；`swap` + `eggs`/空 → 小组 · 求种公
 *   （旧求蛋子页已迁入小组；「个人求蛋」2026-10-30 已删除，统一落到小组页）
 */
export function initialNavigation(lastTab: string | null, swapView: string | null): AppNavigation {
  switch (lastTab) {
    case 'dashboard':
      return { ...BASE, page: 'dashboard' };
    case 'home':
      return { ...BASE, page: 'home' };
    case 'myPets':
      return { ...BASE, page: 'collection', collection: { kind: 'inventory' } };
    case 'coverage':
      return { ...BASE, page: 'collection', collection: { kind: 'studs', view: 'coverage' } };
    case 'swap':
      return swapView === 'sharing'
        ? { ...BASE, page: 'groups' }
        : { ...BASE, page: 'groups', groupType: 'stud' };
    // 2026-12-06 集市并进「换蛋」：旧书签里的 market 一律回落到换蛋页。
    case 'market':
      return { ...BASE, page: 'groups' };
    default:
      return { ...BASE, page: 'profile', profileSection: 'data' };
  }
}

export function resolveNavigation(
  current: AppNavigation,
  intent: NavigationIntent,
): AppNavigation {
  switch (intent.type) {
    case 'tab': {
      // 普通主导航只改 page：收集页的子视图保留（用户可能正在同一个子视图里翻）。
      // 但「我的」页签必须回到首页分区：否则从「我的 → 组内/身份」切走再点「我的」，
      // 会继续停在上次的分区，看着像「别的页面的内容跑到了我的页」（2026-11-29 用户反馈）。
      const next = {
        ...current,
        page: intent.page,
        returnToGroups: false,
        groupType: undefined,
        eggStockFromProfile: false,
        marketView: null,
      };
      if (intent.page === 'profile') next.profileSection = 'data';
      return next;
    }
    case 'open-collection':
      return {
        ...current,
        page: 'collection',
        collection: intent.location,
        returnToGroups: false,
        groupType: undefined,
        eggStockFromProfile: false,
        marketView: null,
        focusRevision: current.focusRevision + 1,
      };
    case 'open-profile':
      return {
        ...current,
        page: 'profile',
        profileSection: intent.section,
        returnToGroups: intent.returnToGroups === true,
        eggStockFromProfile: false,
        marketView: null,
      };
    case 'open-groups':
      return {
        ...current,
        page: 'groups',
        groupType: intent.groupType,
        returnToGroups: false,
        eggStockFromProfile: false,
        marketView: null,
        focusRevision: current.focusRevision + 1,
      };
    case 'open-egg-stock':
      // 蛋仓长在换蛋页里：切过去并挂一次「请打开蛋仓」请求，由换蛋页消费（见 eggStockPending）。
      // 同时记住来源：这次蛋仓是从「我的」进来的，返回要回「我的」（U3）。
      return {
        ...current,
        page: 'groups',
        groupType: undefined,
        returnToGroups: false,
        eggStockFromProfile: true,
        marketView: null,
        eggStockRevision: current.eggStockRevision + 1,
      };
    case 'open-market':
      // 集市长在换蛋页里：切过去并告诉它落地到「我的货架 / 我的订单」。
      return {
        ...current,
        page: 'groups',
        groupType: undefined,
        returnToGroups: false,
        eggStockFromProfile: false,
        marketView: intent.view,
      };
    case 'consume-egg-stock':
      // 只消费匹配当前版本的请求；晚到的旧消费不能清掉后来的新请求
      return intent.revision === current.eggStockRevision
        ? { ...current, consumedEggStockRevision: intent.revision }
        : current;
    case 'consume-focus':
      // 只消费匹配当前版本的聚焦；晚到的旧消费不能清掉后来的新直达。
      return intent.revision === current.focusRevision
        ? { ...current, consumedFocusRevision: intent.revision }
        : current;
  }
}

/** 聚焦是否还没被消费（页面据此决定滚不滚）。 */
export function focusPending(state: AppNavigation): boolean {
  return state.focusRevision > state.consumedFocusRevision;
}

/** 有没有一次「打开蛋仓」还没被换蛋页消费。 */
export function eggStockPending(state: AppNavigation): boolean {
  return state.eggStockRevision > state.consumedEggStockRevision;
}

export interface LegacyLocation {
  lastTab: 'dashboard' | 'home' | 'myPets' | 'coverage' | 'swap' | 'import' | 'market';
  swapView: 'eggs' | 'sharing';
}

/**
 * 新页面 → 旧键可理解的值。**不把四个新 page 字符串直接写进 `roco.lastTab`**，
 * 保证旧版安装升级、降级都不至于落到未知页签。
 */
export function legacyLocation(state: AppNavigation): LegacyLocation {
  if (state.page === 'groups') {
    // 旧版「交换蛋」页最接近个人求种公；母本组仍记成 sharing
    return { lastTab: 'swap', swapView: state.groupType === 'stud' ? 'eggs' : 'sharing' };
  }
  if (state.page === 'profile') return { lastTab: 'import', swapView: 'eggs' };
  // 附近 2026-11-21 已并入「我的 · 游戏数据」：落到我的（旧版认 import），
  // 避免写进旧版不认识的值。
  if (state.page === 'nearby') return { lastTab: 'import', swapView: 'eggs' };
  if (state.page === 'home') return { lastTab: 'home', swapView: 'eggs' };
  if (state.page === 'dashboard') return { lastTab: 'dashboard', swapView: 'eggs' };
  if (state.collection.kind === 'studs') {
    // 2026-11-01 R2-5-M02：种公页的两个视图都在收集页里，「个人求蛋」下线后
    // 再写回 swap/eggs 会让重开应用落回已删除的小组·求种公，统一记成 coverage。
    return { lastTab: 'coverage', swapView: 'eggs' };
  }
  return { lastTab: 'myPets', swapView: 'eggs' };
}
