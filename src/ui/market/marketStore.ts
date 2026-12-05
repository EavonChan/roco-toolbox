import { createModuleStore } from '../createModuleStore';
import { ensureAccountInit } from './marketActions';
import { demoMarket } from './marketDemo';
import { emptyMarketData, type MarketData } from './marketModel';

/**
 * 集市本地状态（2026-12-06，第 2 段）。
 *
 * 第 3 段接服务端前，整份状态放在本机 localStorage：账号各自一份账本，
 * 挂单 / 订单 / 上架池都在这里；页面通过 `MarketScreen` 读写。
 * 服务端落地后把 `set` 换成同步动作，页面与纯函数不用改。
 */
const PERSIST_KEY = 'roco.market.v1';

export const marketStore = createModuleStore<MarketData>(emptyMarketData(), {
  persistKey: PERSIST_KEY,
  migrate: (loaded) => ({
    ...emptyMarketData(),
    ...loaded,
    eggs: loaded.eggs ?? {},
    shelf: loaded.shelf ?? [],
    sellerNames: loaded.sellerNames ?? {},
  }),
});

/**
 * 首次进入：账号补初始分（只发一次）；开发环境再铺一份演示挂单。
 * 已有任何账本 / 挂单的本机状态不覆盖（用户改过的数据不会被演示数据冲掉）。
 */
export function ensureMarketReady(data: MarketData, me: string, at: number): MarketData {
  const fresh = data.ledger.length === 0 && data.listings.length === 0;
  const seeded = import.meta.env.DEV && fresh ? demoMarket(me, at) : data;
  return ensureAccountInit(seeded, me, at);
}

/** 只给测试用：模块级状态在 vitest 多文件间共享，需要显式复位。 */
export function resetMarketStoreForTest(): void {
  marketStore.set(emptyMarketData());
}
