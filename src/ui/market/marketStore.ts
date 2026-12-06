import { createModuleStore } from '../createModuleStore';
import { ensureAccountInit } from './marketActions';
import { emptyMarketData, type MarketData } from './marketModel';

/**
 * 集市本地状态（2026-12-06 第 2 段）。
 *
 * 只存「价格 / 订单 / 积分」；**蛋本身不复制**——集市嵌在换蛋页里，
 * 直接吃 `EggMatchingHub` 的 `egg-matching` 数据。服务端落地后把这里换成
 * listing / ledger 接口，页面与聚合不用改。
 */
const PERSIST_KEY = 'roco.market.v2';

export const marketStore = createModuleStore<MarketData>(emptyMarketData(), {
  persistKey: PERSIST_KEY,
  migrate: (loaded) => ({
    ...emptyMarketData(),
    ...loaded,
    prices: loaded.prices ?? {},
  }),
});

/** 首次进入：账号补初始分（只发一次）。 */
export function ensureMarketReady(data: MarketData, me: string, at: number): MarketData {
  return ensureAccountInit(data, me, at);
}

/** 只给测试用：模块级状态在 vitest 多文件间共享，需要显式复位。 */
export function resetMarketStoreForTest(): void {
  marketStore.set(emptyMarketData());
}
