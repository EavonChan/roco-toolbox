import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  MarketApiError,
  cancelMarketOrder,
  confirmMarketOrder,
  createMarketListing,
  createMarketOrder,
  deleteMarketListing,
  fetchMarketLedger,
  fetchMarketListings,
  fetchMarketOrders,
  fetchMarketPoints,
  shipMarketOrder,
  signInMarketPoints,
  updateMarketListingPrice,
} from './market';

/**
 * S30 集市 API 客户端：fetch mock 覆盖成功 / 401 / 409 / 403 / 网络失败五类，
 * 并断言请求路径、方法、body。
 */
const TOKEN_KEY = 'roco.deviceToken';
const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(TOKEN_KEY, 'tok');
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const fetchMock = (impl: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    impl(String(input), init ?? {}));
  vi.stubGlobal('fetch', mock);
  return mock;
};

const pathOf = (url: string): string => new URL(url).pathname;

test('成功：上架 POST /api/market/listings，body 带 eggKey / eggSnapshot / price', async () => {
  const mock = fetchMock(() => jsonResponse({ ok: true, listing: { id: 'l1', price: 30 } }));
  await createMarketListing({ eggKey: 'egg-1', eggSnapshot: { id: 'egg-1', chuanwo: false }, price: 30 });
  const [url, init] = mock.mock.calls[0]!;
  expect(pathOf(String(url))).toBe('/api/market/listings');
  expect(init!.method).toBe('POST');
  expect(JSON.parse(String(init!.body))).toEqual({
    eggKey: 'egg-1',
    eggSnapshot: { id: 'egg-1', chuanwo: false },
    price: 30,
  });
});

test('成功：改价 PATCH、下架 DELETE、下单 / 发货 / 确认 / 撤单的路径与方法', async () => {
  const mock = fetchMock(() => jsonResponse({
    ok: true,
    listing: { id: 'l1' },
    order: { id: 'o1' },
    points: { available: 1, settling: 0 },
  }));
  await updateMarketListingPrice('l1', 50);
  await deleteMarketListing('l1');
  await createMarketOrder('l1');
  await shipMarketOrder('o1');
  await confirmMarketOrder('o1');
  await cancelMarketOrder('o1');
  expect(mock.mock.calls.map(([url, init]) => [pathOf(String(url)), init!.method])).toEqual([
    ['/api/market/listings/l1', 'PATCH'],
    ['/api/market/listings/l1', 'DELETE'],
    ['/api/market/orders', 'POST'],
    ['/api/market/orders/o1/ship', 'POST'],
    ['/api/market/orders/o1/confirm', 'POST'],
    ['/api/market/orders/o1/cancel', 'POST'],
  ]);
  expect(JSON.parse(String(mock.mock.calls[0]![1]!.body))).toEqual({ price: 50 });
  expect(JSON.parse(String(mock.mock.calls[2]![1]!.body))).toEqual({ listingId: 'l1' });
});

test('成功：列表 / 订单 / 积分 / 流水 / 签到读服务端字段', async () => {
  fetchMock((url) => {
    const path = String(url);
    if (path.endsWith('/api/market/listings')) return jsonResponse({ ok: true, listings: [{ id: 'l1' }] });
    if (path.endsWith('/api/market/orders')) return jsonResponse({ ok: true, orders: [{ id: 'o1' }] });
    if (path.endsWith('/api/points/ledger')) return jsonResponse({ ok: true, ledger: [{ id: 'p1', kind: 'signin' }] });
    if (path.endsWith('/api/points/signin')) return jsonResponse({ ok: true, signedIn: true, points: { available: 150, settling: 0 } });
    return jsonResponse({ ok: true, points: { available: 100, settling: 20 } });
  });
  await expect(fetchMarketListings()).resolves.toEqual([{ id: 'l1' }]);
  await expect(fetchMarketOrders()).resolves.toEqual([{ id: 'o1' }]);
  await expect(fetchMarketPoints()).resolves.toEqual({ available: 100, settling: 20 });
  await expect(fetchMarketLedger()).resolves.toEqual([{ id: 'p1', kind: 'signin' }]);
  await expect(signInMarketPoints()).resolves.toMatchObject({ signedIn: true });
});

test('401：authFetch 清会话后，客户端仍抛 UNAUTHENTICATED，界面可提示登录', async () => {
  fetchMock(() => jsonResponse({ ok: false, code: 'UNAUTHENTICATED', error: '未登录' }, 401));
  await expect(fetchMarketListings()).rejects.toMatchObject({
    status: 401,
    code: 'UNAUTHENTICATED',
  });
  expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
});

test('409：已有订单 / 上架资格不合格，保留服务端 error 与 reason', async () => {
  fetchMock(() => jsonResponse({
    ok: false,
    code: 'LISTING_BLOCKED',
    error: '这颗蛋还没标注，先标注性格 / 体型 / 声音',
    reason: 'unlabeled',
  }, 409));
  const failure = await createMarketListing({ eggKey: 'e', eggSnapshot: {}, price: 20 })
    .catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(MarketApiError);
  expect(failure).toMatchObject({
    status: 409,
    code: 'LISTING_BLOCKED',
    reason: 'unlabeled',
    message: '这颗蛋还没标注，先标注性格 / 体型 / 声音',
  });
});

test('403：非本人操作，保留服务端文案', async () => {
  fetchMock(() => jsonResponse({
    ok: false,
    code: 'NOT_LISTING_OWNER',
    error: '只能改自己的挂单',
  }, 403));
  await expect(updateMarketListingPrice('l1', 30)).rejects.toMatchObject({
    status: 403,
    code: 'NOT_LISTING_OWNER',
    message: '只能改自己的挂单',
  });
});

test('网络失败：fetch 抛错 → status 0 / NETWORK，文案可重试', async () => {
  const mock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', mock);
  await expect(fetchMarketPoints()).rejects.toMatchObject({
    status: 0,
    code: 'NETWORK',
    message: '网络连接失败，请重试',
  });
});
