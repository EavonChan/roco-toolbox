import { PRICE_MAX, PRICE_MIN } from '../../domain/market';
import { activeOrderForEgg, type MarketData } from './marketModel';

/**
 * 集市页的价格动作（2026-12-06 第 2 段；2026-12-08 收缩）。
 *
 * 2026-12-08 用户口径「积分只存服务端」后，本文件只剩**不涉及积分**的本地价格写入：
 * 未登录时集市只是只读演示，上架 / 改价仍是本地演示数据。签到 / 买 / 卖 / 退款
 * 全部走 `/api/points/*`、`/api/market/*`（见 `MarketPane`），不再有本地积分路径。
 */
const fail = (message: string): never => {
  throw new Error(message);
};

const assertPrice = (price: number): void => {
  if (!Number.isInteger(price) || price < PRICE_MIN || price > PRICE_MAX) {
    fail(`价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
  }
};

/**
 * 上架价 / 改价。蛋仓「挂出」只负责可换标记，价格在这里写：
 * 没填价的蛋不进在售，填完价并上架后才成为可买的商品。
 */
export function setPrice(
  data: MarketData,
  eggId: string,
  price: number,
  at: number,
): MarketData {
  assertPrice(price);
  if (activeOrderForEgg(data, eggId)) fail('已有订单，需先撤单或等单子结束');
  return { ...data, prices: { ...data.prices, [eggId]: { price, at } } };
}

/** 下架即清空价格：价格只在集市里有意义（2026-12-09 用户口径）。 */
export function clearPrice(data: MarketData, eggId: string): MarketData {
  if (data.prices[eggId] == null) return data;
  const prices = { ...data.prices };
  delete prices[eggId];
  return { ...data, prices };
}
