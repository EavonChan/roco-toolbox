import type { MarketListing, MarketOrder, MarketState } from '../../domain/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { groupEggStock, type EggGroup, type EggGroupFacts } from '../plan/eggStockGroups';

/**
 * 集市页的展示模型（2026-12-06，第 2 段：本地状态）。
 *
 * 领域层 `src/domain/market.ts` 只管钱和单据；这里补上「蛋长什么样、卖家叫什么」，
 * 以及把挂单按蛋仓口径聚合成卡（同物种 ×N）。服务端落地后只替换 `MarketData.eggs`
 * 的来源，页面与聚合不需要改。
 */
export interface MarketEgg {
  /** 与 `MarketListing.eggId` 对应。 */
  eggId: string;
  eggGameId: number;
  nature: string;
  body: string;
  voice: string;
  greenNest?: boolean;
  /** 特殊蛋（异色 / 首领 / 活动等）不与同物种合并。 */
  special?: boolean;
  obtainedAt?: string;
  /** 蛋高（cm）。没测到就不写，卡面显示「—」，不编值。 */
  heightCm?: number;
  /** 蛋重（g）。卡面按 kg 保留 1 位显示。 */
  weightGrams?: number;
  /**
   * 亲本，只存可读文本（不引 domain 的 EggParentsInfo）：
   * 两项都空时卡面不渲染「查看亲本」，不占位。
   */
  parents?: EggParents;
}

export interface EggParents {
  mother?: string;
  father?: string;
}

export interface MarketData extends MarketState {
  /** 挂单 / 上架池里的蛋资料。 */
  eggs: Record<string, MarketEgg>;
  /** 本机可上架、当前不在售的蛋（服务端落地前是本地占位）。 */
  shelf: MarketEgg[];
  /** 卖家账号 → 展示名。 */
  sellerNames: Record<string, string>;
}

export const emptyMarketData = (): MarketData => ({
  listings: [],
  orders: [],
  ledger: [],
  eggs: {},
  shelf: [],
  sellerNames: {},
});

export interface MarketRow {
  listing: MarketListing;
  egg: MarketEgg;
  sellerName: string;
}

export interface MarketGroup {
  group: EggGroup;
  rowById: Map<string, MarketRow>;
}

/** 在途订单（已下单 / 已交付）：决定挂单能否改价、下架。 */
export const activeOrderOf = (state: MarketState, listingId: string): MarketOrder | undefined =>
  state.orders.find(
    (order) =>
      order.listingId === listingId && (order.status === 'placed' || order.status === 'delivered'),
  );

export function sellerNameOf(data: MarketData, accountId: string): string {
  const name = data.sellerNames[accountId];
  if (name) return name;
  return accountId.length > 4 ? `账号 ${accountId.slice(-4)}` : accountId;
}

const fakeEgg = (listing: MarketListing, egg: MarketEgg): WorkflowEgg => ({
  id: listing.id,
  accountId: listing.sellerAccountId,
  gameAccountKey: 'market',
  eggGameId: egg.eggGameId,
  nature: egg.nature,
  body: egg.body as WorkflowEgg['body'],
  voice: egg.voice as WorkflowEgg['voice'],
  provenance: 'external',
  confidence: 'system',
  kind: egg.special ? 'special' : 'ordinary',
  status: 'available',
  listed: true,
  greenNest: egg.greenNest,
  heightCm: egg.heightCm,
  weightGrams: egg.weightGrams,
  location: 'bag',
  lastConfirmedAt: 0,
  obtainedAt: egg.obtainedAt,
  // 亲本不喂进 WorkflowEgg：那边的 parents 是 EggParentsInfo（带 id / gameId 的个体），
  // 集市只有可读文本，两者不是一回事；卡面直接用 MarketEgg.parents。
});

const groupFacts: EggGroupFacts = {
  natureText: (egg) => egg.nature,
  isGreenNest: (egg) => egg.greenNest === true,
  isSelfProduced: () => false,
  isAnnotated: () => true,
  isSpecial: (egg) => egg.kind === 'special',
};

/**
 * 集市在售 → 按蛋仓口径折叠。**不列自己的挂单**（买不了自己的蛋，列出来只会占位）。
 * 卡片顺序 = 挂单出现顺序；展开行由页面按价格升序排。
 */
export function browseGroups(data: MarketData, me: string): MarketGroup[] {
  const rows = data.listings
    .filter((listing) => listing.status === 'active' && listing.sellerAccountId !== me)
    .map((listing) => {
      const egg = data.eggs[listing.eggId];
      return egg
        ? { listing, egg, sellerName: sellerNameOf(data, listing.sellerAccountId) }
        : null;
    })
    .filter((row): row is MarketRow => row !== null);
  if (rows.length === 0) return [];

  const grouped = groupEggStock(
    rows.map((row) => fakeEgg(row.listing, row.egg)),
    groupFacts,
  );
  const rowById = new Map(rows.map((row) => [row.listing.id, row] as const));
  return grouped.map((group) => ({ group, rowById }));
}

/** 我的挂单：在售 / 已售出；已下架的蛋回到上架池，不在这里重复出现。 */
export function myListingRows(data: MarketData, me: string): MarketRow[] {
  return data.listings
    .filter(
      (listing) =>
        listing.sellerAccountId === me &&
        (listing.status === 'active' || listing.status === 'sold'),
    )
    .map((listing) => {
      const egg = data.eggs[listing.eggId];
      return egg ? { listing, egg, sellerName: sellerNameOf(data, me) } : null;
    })
    .filter((row): row is MarketRow => row !== null);
}

export interface MyOrderRow {
  order: MarketOrder;
  egg?: MarketEgg;
  sellerName: string;
}

export function myOrderRows(data: MarketData, me: string): MyOrderRow[] {
  return data.orders
    .filter((order) => order.buyerAccountId === me)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((order) => ({
      order,
      egg: data.eggs[order.eggId],
      sellerName: sellerNameOf(data, order.sellerAccountId),
    }));
}

/** 挂单状态文案（我的挂单 / 集市行共用）。 */
export function listingStatusText(state: MarketState, listing: MarketListing): string {
  if (listing.status === 'sold') return '已售出';
  if (listing.status === 'unlisted') return '已下架';
  return activeOrderOf(state, listing.id) ? '已被下单' : '在售';
}

/** 订单状态文案（我的订单）。 */
export function orderStatusText(order: MarketOrder): string {
  switch (order.status) {
    case 'placed':
      return '已下单，等卖家交付';
    case 'delivered':
      return '卖家已交付，等确认';
    case 'done':
      return '已完成';
    case 'cancelled':
      return '已撤单';
  }
}
