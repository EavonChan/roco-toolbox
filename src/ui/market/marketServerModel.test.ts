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
  expect(data.prices['egg-1']).toEqual({ price: 40, at: 200 });
  expect(data.orders[0].eggId).toBe('egg-1');
  expect(data.ledger[0]).toMatchObject({ reason: 'init', accountId: 'me' });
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
