import { expect, test } from 'vitest';
import type { MarketLedgerEntry, MarketListing, MarketOrderView } from '../../api/market';
import { MarketApiError } from '../../api/market';
import {
  marketErrorText,
  mergeServerEggs,
  serverEggOf,
  serverLedgerToDomain,
  serverMarketData,
  serverOrderBadgeOf,
  serverOrderToDomain,
} from './marketServerModel';

const snapshot = {
  id: 'egg-1',
  accountId: 'seller',
  gameAccountKey: 'uid:9',
  accountName: '阿甲',
  eggGameId: 3227,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'manual',
  kind: 'ordinary',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'manual',
  heightCm: 30,
  weightGrams: 18_000,
};

const listing = (overrides: Partial<MarketListing> = {}): MarketListing => ({
  id: 'l-1',
  accountId: 'seller',
  eggKey: 'egg-1',
  eggSnapshot: snapshot,
  price: 40,
  status: 'active',
  createdAt: 100,
  updatedAt: 100,
  sellerName: '阿甲',
  ...overrides,
});

const order = (overrides: Partial<MarketOrderView> = {}): MarketOrderView => ({
  id: 'o-1',
  listingId: 'l-1',
  buyerAccountId: 'me',
  sellerAccountId: 'seller',
  price: 40,
  status: 'settling',
  createdAt: 200,
  shippedAt: null,
  remindCount: 0,
  completedAt: null,
  cancelledAt: null,
  eggKey: 'egg-1',
  eggSnapshot: snapshot,
  listingStatus: 'ordered',
  buyerName: '我',
  sellerName: '阿甲',
  side: 'buy',
  ...overrides,
});

test('服务端上架记录的 eggSnapshot → 蛋；坏快照不渲染', () => {
  const egg = serverEggOf(listing());
  expect(egg).toMatchObject({
    id: 'egg-1',
    accountId: 'seller',
    accountName: '阿甲',
    eggGameId: 3227,
    nature: '平和',
    listed: true,
    location: 'bag',
  });
  expect(serverEggOf(listing({ eggSnapshot: { eggGameId: 0 } }))).toBeNull();
  expect(serverEggOf(listing({ eggSnapshot: null }))).toBeNull();
});

test('合并服务端蛋：同 id 用上架快照，本地独有的蛋保留', () => {
  const local = [
    { ...snapshot, id: 'egg-1', accountId: 'me', listed: false } as never,
    { ...snapshot, id: 'egg-2', accountId: 'me' } as never,
  ];
  const merged = mergeServerEggs(local, [listing()]);
  expect(merged).toHaveLength(2);
  expect(merged[0]).toMatchObject({ id: 'egg-1', accountId: 'seller', listed: true });
  expect(merged[1].id).toBe('egg-2');
});

test('合并服务端蛋：历史 cancelled / completed 订单不把本地已下架蛋标回在售', () => {
  const local = [{ ...snapshot, id: 'egg-1', accountId: 'me', listed: false } as never];
  const merged = mergeServerEggs(local, [], [
    order({ id: 'o1', eggKey: 'egg-1', status: 'cancelled', cancelledAt: 300 }),
    order({ id: 'o2', eggKey: 'egg-1', status: 'completed', completedAt: 400 }),
  ]);
  expect(merged).toHaveLength(1);
  expect(merged[0]).toMatchObject({ id: 'egg-1', accountId: 'me', listed: false });
});

test('合并服务端蛋：历史订单补全本地缺少的蛋时 listed:false；进行中订单补全才 listed:true', () => {
  const orders = [
    order({ id: 'o1', eggKey: 'egg-cancelled', status: 'cancelled', cancelledAt: 300 }),
    order({ id: 'o2', eggKey: 'egg-completed', status: 'completed', completedAt: 400 }),
    order({ id: 'o3', eggKey: 'egg-settling', status: 'settling' }),
    order({ id: 'o4', eggKey: 'egg-shipped', status: 'shipped', shippedAt: 500 }),
  ];
  const merged = mergeServerEggs([], [], orders);
  const byId = new Map(merged.map((egg) => [egg.id, egg]));
  expect(byId.get('egg-cancelled')?.listed).toBe(false);
  expect(byId.get('egg-completed')?.listed).toBe(false);
  expect(byId.get('egg-settling')?.listed).toBe(true);
  expect(byId.get('egg-shipped')?.listed).toBe(true);
});

test('合并服务端蛋：有进行中订单且本地已存在同 id 时仍保留本地真实状态', () => {
  const local = [{ ...snapshot, id: 'egg-1', accountId: 'me', listed: false } as never];
  const merged = mergeServerEggs(local, [], [order({ status: 'settling' })]);
  expect(merged[0]).toMatchObject({ id: 'egg-1', accountId: 'me', listed: false });
});

test('服务端订单状态映射：settling→placed、shipped→delivered、completed→done、cancelled→cancelled', () => {
  expect(serverOrderToDomain(order()).status).toBe('placed');
  expect(serverOrderToDomain(order({ status: 'shipped', shippedAt: 3 })).status).toBe('delivered');
  expect(serverOrderToDomain(order({ status: 'completed', completedAt: 4 })).status).toBe('done');
  expect(serverOrderToDomain(order({ status: 'cancelled', cancelledAt: 5 })).status).toBe('cancelled');
});

test('服务端流水 kind → 本地点数 reason，并带上账号', () => {
  const entry: MarketLedgerEntry = { id: 'p1', delta: 50, kind: 'signin', refId: null, createdAt: 9 };
  expect(serverLedgerToDomain(entry, 'me')).toEqual({
    id: 'p1', accountId: 'me', delta: 50, reason: 'sign-in', at: 9,
  });
});

test('服务端小阿布流水：kind=bot 映射 bot-fee 并保留 label', () => {
  const entry: MarketLedgerEntry = {
    id: 'bot:req-1:charge',
    delta: -5,
    kind: 'bot',
    refId: 'req-1',
    createdAt: 9,
    label: '小阿布 · 生蛋了吗',
  };
  expect(serverLedgerToDomain(entry, 'me')).toEqual({
    id: 'bot:req-1:charge',
    accountId: 'me',
    delta: -5,
    reason: 'bot-fee',
    at: 9,
    orderId: 'req-1',
    label: '小阿布 · 生蛋了吗',
  });
});

test('服务端快照 → MarketData：价格 / 订单 / 积分 / serverMode', () => {
  const data = serverMarketData({
    listings: [listing()],
    orders: [order()],
    points: { available: 120, settling: 40 },
    ledger: [{ id: 'p1', delta: 100, kind: 'initial', refId: null, createdAt: 1 }],
  }, 'me');
  expect(data.serverMode).toBe(true);
  expect(data.points).toEqual({ available: 120, settling: 40 });
  expect(data.prices['egg-1']).toEqual({ price: 40, at: 100 });
  expect(data.orders[0].eggId).toBe('egg-1');
  expect(data.ledger[0]).toMatchObject({ reason: 'init', accountId: 'me' });
});

test('服务端快照价格：只回填进行中订单且不覆盖 listings；取消 / 完成订单不回填价格', () => {
  const data = serverMarketData({
    listings: [listing({ eggKey: 'egg-listed', price: 40, createdAt: 100 })],
    orders: [
      order({ id: 'o1', eggKey: 'egg-listed', status: 'settling', price: 45, createdAt: 200 }),
      order({ id: 'o2', eggKey: 'egg-settling', status: 'settling', price: 50, createdAt: 300 }),
      order({ id: 'o3', eggKey: 'egg-shipped', status: 'shipped', price: 55, createdAt: 400 }),
      order({ id: 'o4', eggKey: 'egg-completed', status: 'completed', price: 60, createdAt: 500 }),
      order({ id: 'o5', eggKey: 'egg-cancelled', status: 'cancelled', price: 65, createdAt: 600 }),
    ],
    points: { available: 0, settling: 0 },
    ledger: [],
  }, 'me');
  expect(data.prices['egg-listed']).toEqual({ price: 40, at: 100 });
  expect(data.prices['egg-settling']).toEqual({ price: 50, at: 300 });
  expect(data.prices['egg-shipped']).toEqual({ price: 55, at: 400 });
  expect(data.prices['egg-completed']).toBeUndefined();
  expect(data.prices['egg-cancelled']).toBeUndefined();
});

test('红点：卖家 settling 待发货；买家 settling / shipped 待确认', () => {
  const orders = [
    order({ id: 'o1', sellerAccountId: 'me', buyerAccountId: 'b', status: 'settling', side: 'sell' }),
    order({ id: 'o2', buyerAccountId: 'me', sellerAccountId: 's', status: 'settling' }),
    order({ id: 'o3', buyerAccountId: 'me', sellerAccountId: 's', status: 'shipped', shippedAt: 1 }),
    order({ id: 'o4', buyerAccountId: 'me', sellerAccountId: 's', status: 'completed', completedAt: 2 }),
  ];
  expect(serverOrderBadgeOf(orders, 'me')).toEqual({ toDeliver: 1, toConfirm: 2, total: 3 });
});

test('错误文案：401 提示登录，网络失败用可重试文案，其余用服务端原话', () => {
  expect(marketErrorText(new MarketApiError(401, 'UNAUTHENTICATED', '登录已失效'))).toBe('请先登录后再操作');
  expect(marketErrorText(new MarketApiError(0, 'NETWORK', '网络连接失败，请重试'))).toBe('网络连接失败，请重试');
  expect(marketErrorText(new MarketApiError(409, 'LISTING_HAS_ORDER', '已有订单，不能改价'))).toBe('已有订单，不能改价');
});
