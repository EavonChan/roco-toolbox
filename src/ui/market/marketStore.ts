import { createModuleStore } from '../createModuleStore';
import { emptyMarketData, type MarketData } from './marketModel';

/**
 * 集市本地状态（2026-12-06 第 2 段）。
 *
 * 只存「价格 / 订单 / 旧演示账本」；**积分不再是本地数据**（2026-12-08 用户口径：
 * 积分只存服务端，本地旧账本作废）。未登录时这里只供集市商品 / 蛋的只读演示，
 * 不再补初始分、不再写签到 / 买卖 / 退款。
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

/** 只给测试用：模块级状态在 vitest 多文件间共享，需要显式复位。 */
export function resetMarketStoreForTest(): void {
  marketStore.set(emptyMarketData());
}
