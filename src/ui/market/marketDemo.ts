import { placeOrder } from '../../domain/market';
import { ensureAccountInit, listEgg } from './marketActions';
import { emptyMarketData, type MarketData, type MarketEgg } from './marketModel';

/**
 * 本地阶段的演示数据（只在 `import.meta.env.DEV` 且本机没有任何集市状态时铺一次）。
 *
 * 服务端表与列表接口落地后整块删除；生产构建不会走到这里（空集市是 S0）。
 * 数据用领域函数生成（init / 上架 / 下单），所以余额、冻结和单据自洽。
 */
const MINUTE = 60_000;

const egg = (patch: Partial<MarketEgg> & Pick<MarketEgg, 'eggId' | 'eggGameId'>): MarketEgg => ({
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  ...patch,
});

export function demoMarket(me: string, at: number): MarketData {
  const start = at - 10 * MINUTE;
  let data: MarketData = {
    ...emptyMarketData(),
    sellerNames: { 'acc-jia': '阿甲', 'acc-yi': '阿乙', 'acc-bing': '阿丙' },
  };
  data = ensureAccountInit(data, me, start);
  data = ensureAccountInit(data, 'acc-yi', start);

  const list = (eggInfo: MarketEgg, seller: string, price: number, step: number): void => {
    data = listEgg(data, { egg: eggInfo, price }, seller, start + step * 1_000);
  };

  // 尺寸 / 重量 / 亲本：e1 三项都有；e4 有尺寸与重量、但只有母本（父本显示「—」）；
  // e2、e5 只有数值；e3 三项全缺（尺寸与重量显示「—」、不渲染「查看亲本」）。
  list(
    egg({
      eggId: 'e1',
      eggGameId: 3227,
      nature: '平和',
      heightCm: 34,
      weightGrams: 2320,
      parents: { mother: '菊花梨 · 大块头', father: '柴渣虫 · 小不点' },
    }),
    'acc-jia',
    30,
    1,
  );
  list(
    egg({
      eggId: 'e2',
      eggGameId: 3227,
      nature: '平和',
      body: '小不点',
      voice: '粗嗓门',
      heightCm: 29,
      weightGrams: 1100,
    }),
    'acc-jia',
    45,
    2,
  );
  list(egg({ eggId: 'e3', eggGameId: 3227, nature: '冷静', body: '大块头' }), 'acc-bing', 60, 3);
  list(
    egg({
      eggId: 'e4',
      eggGameId: 3436,
      nature: '平和',
      heightCm: 31,
      weightGrams: 1450,
      parents: { mother: '柴渣虫 · 大块头' },
    }),
    'acc-yi',
    45,
    4,
  );
  list(
    egg({
      eggId: 'e5',
      eggGameId: 3436,
      nature: '平和',
      body: '小不点',
      voice: '粗嗓门',
      heightCm: 27,
      weightGrams: 980,
    }),
    'acc-yi',
    60,
    5,
  );
  list(
    egg({ eggId: 'e6', eggGameId: 3198, nature: '任性', body: '小不点', special: true }),
    'acc-jia',
    42,
    6,
  );

  // 我的挂单：一条在售、一条已被下单（用来展示两个按钮同时禁用）
  list(egg({ eggId: 'e7', eggGameId: 3227, nature: '平和' }), me, 30, 7);
  list(egg({ eggId: 'e8', eggGameId: 3436, nature: '平和', body: '小不点' }), me, 45, 8);
  // 别人挂的、我已经下单的一颗（我的订单里可撤单）
  list(
    egg({
      eggId: 'e9',
      eggGameId: 3227,
      nature: '平和',
      body: '小不点',
      voice: '粗嗓门',
      heightCm: 33,
      weightGrams: 2100,
      parents: { mother: '菊花梨 · 大块头', father: '柴渣虫 · 小不点' },
    }),
    'acc-yi',
    45,
    9,
  );

  data = placeOrder(data, { listingId: `l-e8-${start + 8_000}`, buyerAccountId: 'acc-yi', at: start + 20_000 });
  data = placeOrder(data, { listingId: `l-e9-${start + 9_000}`, buyerAccountId: me, at: start + 21_000 });

  // 上架池：我的特殊蛋，还没定价（原型里的「异色粉粉星 · 未上架」）
  return {
    ...data,
    shelf: [egg({ eggId: 's1', eggGameId: 3198, nature: '任性', body: '小不点', special: true })],
  };
}
