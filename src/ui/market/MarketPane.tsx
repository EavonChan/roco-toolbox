import { useEffect, useMemo } from 'react';
import {
  cancelMarketOrder,
  confirmMarketOrder,
  createMarketListing,
  createMarketOrder,
  deleteMarketListing,
  shipMarketOrder,
  signInMarketPoints,
  updateMarketListingPrice,
} from '../../api/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { MarketPage, type MarketActions } from './MarketPage';
import { ensureMarketReady, marketStore } from './marketStore';
import { mergeServerEggs, serverMarketData } from './marketServerModel';
import { refreshServerMarket, useServerMarket } from './serverMarketStore';

/**
 * 集市内容（2026-12-06 入口改版后；2026-12-08 接服务端）。
 *
 * 已登录且有服务端快照：列表 / 订单 / 积分 / 流水都读同一份 `serverMarketStore`；
 * 未登录 / 401 / 首次加载失败：回退本地 `marketStore` 演示数据，页面不空。
 * 所有动作走 `/api/market/*`、`/api/points/*`，成功后刷新共享快照。
 */
export function MarketPane({
  eggs,
  me,
  busy,
  initialTab,
  onToggleListed,
}: {
  eggs: readonly WorkflowEgg[];
  me: string;
  busy: boolean;
  /** 从「我的」页的货架 / 订单入口进来时落地到对应视图（2026-12-07）。 */
  initialTab?: 'browse' | 'mine' | 'orders';
  onToggleListed: (eggId: string, listed: boolean) => Promise<void>;
}) {
  const local = marketStore.use();
  const server = useServerMarket(me || null);
  const serverMode = Boolean(me) && server.loaded && server.status !== 'unauthorized';

  useEffect(() => {
    if (!me || serverMode) return;
    const current = marketStore.get();
    const next = ensureMarketReady(current, me, Date.now());
    if (next !== current) marketStore.set(next);
  }, [local, me, serverMode]);

  const data = useMemo(
    () => (serverMode ? serverMarketData(server, me) : local),
    [serverMode, server, me, local],
  );
  const mergedEggs = useMemo(
    () => (serverMode ? mergeServerEggs(eggs, server.listings, server.orders) : eggs),
    [serverMode, eggs, server.listings, server.orders],
  );
  const listingIdByEgg = useMemo(
    () => new Map(server.listings.map((listing) => [listing.eggKey, listing.id])),
    [server.listings],
  );

  const actions = useMemo<MarketActions>(() => {
    const after = () => refreshServerMarket(me);
    const listingIdOfEgg = (egg: WorkflowEgg): string => {
      const id = listingIdByEgg.get(egg.id);
      if (!id) throw new Error('这个蛋还没有挂单，请刷新后重试');
      return id;
    };
    return {
      list: async (egg, price) => {
        await createMarketListing({ eggKey: egg.id, eggSnapshot: egg, price });
        await after();
      },
      reprice: async (egg, price) => {
        await updateMarketListingPrice(listingIdOfEgg(egg), price);
        await after();
      },
      unlist: async (egg) => {
        await deleteMarketListing(listingIdOfEgg(egg));
        await after();
      },
      buy: async (egg) => {
        const listing = server.listings.find((item) => item.eggKey === egg.id);
        if (!listing) throw new Error('这个挂单已经不在售，请刷新后重试');
        await createMarketOrder(listing.id);
        await after();
      },
      cancel: async (orderId) => {
        await cancelMarketOrder(orderId);
        await after();
      },
      ship: async (orderId) => {
        await shipMarketOrder(orderId);
        await after();
      },
      confirm: async (orderId) => {
        await confirmMarketOrder(orderId);
        await after();
      },
      signIn: async () => {
        await signInMarketPoints();
        await after();
      },
    };
  }, [me, listingIdByEgg, server.listings]);

  return (
    <MarketPage
      data={data}
      eggs={mergedEggs}
      me={me}
      now={Date.now()}
      busy={busy || (Boolean(me) && server.status === 'loading')}
      embedded
      initialTab={initialTab}
      onChange={(next) => marketStore.set(next)}
      onToggleListed={onToggleListed}
      actions={serverMode ? actions : undefined}
      server={{
        loading: Boolean(me) && server.status === 'loading',
        error: server.status === 'error' ? server.error ?? '集市读取失败' : undefined,
        unauthorized: server.status === 'unauthorized',
        onRetry: me ? () => { void refreshServerMarket(me); } : undefined,
      }}
    />
  );
}
