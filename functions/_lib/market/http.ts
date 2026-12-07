/**
 * 集市 / 积分 HTTP 接口（2026-12-07）。
 *
 * 统一前缀：`/api/market/*`、`/api/points/*`；全部要求登录态，沿用 `authenticate()`
 * 的 Bearer 令牌校验（与 /api/me、/api/collection-groups 同一套）。
 *
 * 错误形状：`{ ok:false, code, error }`；上架资格不合格额外带 `reason`
 * （chuanwo / unlabeled / medal / unavailable），前端按 reason 出提示。
 */
import { authenticate, type Env, json, readJson } from '../util';
import {
  MarketError,
  type MarketErrorCode,
  assertPrice,
  cancelListing,
  cancelOrder,
  confirmOrder,
  createListing,
  listListings,
  listOrders,
  placeOrder,
  readLedger,
  readPoints,
  shipOrder,
  signIn,
  updateListingPrice,
} from './store';

const STATUS: Record<MarketErrorCode, number> = {
  UNAUTHENTICATED: 401,
  INVALID_INPUT: 400,
  INVALID_PRICE: 400,
  NOT_FOUND: 404,
  LISTING_NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  NOT_LISTING_OWNER: 403,
  NOT_SELLER: 403,
  NOT_BUYER: 403,
  NOT_ORDER_PARTY: 403,
  CANNOT_BUY_OWN: 403,
  LISTING_NOT_ACTIVE: 409,
  LISTING_HAS_ORDER: 409,
  EGG_ALREADY_LISTED: 409,
  LISTING_BLOCKED: 409,
  INSUFFICIENT_POINTS: 409,
  ORDER_NOT_SHIPPED: 409,
  ORDER_NOT_SHIPPABLE: 409,
  ORDER_COMPLETED: 409,
  ORDER_CANCELLED: 409,
  CANCEL_NOT_ALLOWED: 409,
  INCONSISTENT_BALANCE: 500,
};

const ok = (origin: string | null, data: Record<string, unknown>): Response => {
  const response = json({ ok: true, ...data }, 200, origin);
  response.headers.set('Cache-Control', 'no-store');
  return response;
};

const fail = (
  origin: string | null,
  status: number,
  code: string,
  error: string,
  reason?: string,
): Response => {
  const response = json({ ok: false, code, error, ...(reason ? { reason } : {}) }, status, origin);
  response.headers.set('Cache-Control', 'no-store');
  return response;
};

const toErrorResponse = (error: unknown, origin: string | null): Response => {
  if (error instanceof MarketError) {
    return fail(origin, STATUS[error.code] ?? 500, error.code, error.message, error.reason);
  }
  console.error('market:', error);
  return fail(origin, 500, 'INTERNAL', '服务器出错了');
};

const requiredString = (value: unknown, field: string, maxLength = 256): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new MarketError('INVALID_INPUT', `${field} 无效`);
  }
  return value.trim();
};

const requiredSnapshot = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MarketError('INVALID_INPUT', '蛋快照无效');
  }
  return value as Record<string, unknown>;
};

const segmentsOf = (request: Request): string[] =>
  new URL(request.url).pathname.split('/').filter(Boolean).slice(2);

export async function handleMarket(
  request: Request,
  env: Env,
  origin: string | null,
): Promise<Response> {
  try {
    const accountId = await authenticate(request, env);
    if (!accountId) throw new MarketError('UNAUTHENTICATED', '未登录');

    const method = request.method.toUpperCase();
    const rest = segmentsOf(request);

    if (rest.length === 1 && rest[0] === 'listings') {
      if (method === 'GET') return ok(origin, { listings: await listListings(env.DB) });
      if (method === 'POST') {
        const body = (await readJson<Record<string, unknown>>(request)) ?? {};
        const price = body.price;
        assertPrice(price);
        const listing = await createListing(env.DB, {
          accountId,
          eggKey: requiredString(body.eggKey, 'eggKey'),
          eggSnapshot: requiredSnapshot(body.eggSnapshot),
          price,
        });
        return ok(origin, { listing });
      }
      throw new MarketError('NOT_FOUND', '没有这个接口');
    }

    if (rest.length === 2 && rest[0] === 'listings') {
      const listingId = requiredString(rest[1], 'listingId', 64);
      if (method === 'PATCH') {
        const body = (await readJson<Record<string, unknown>>(request)) ?? {};
        assertPrice(body.price);
        return ok(origin, {
          listing: await updateListingPrice(env.DB, accountId, listingId, body.price),
        });
      }
      if (method === 'DELETE') {
        return ok(origin, { listing: await cancelListing(env.DB, accountId, listingId) });
      }
      throw new MarketError('NOT_FOUND', '没有这个接口');
    }

    if (rest.length === 1 && rest[0] === 'orders') {
      if (method === 'GET') return ok(origin, { orders: await listOrders(env.DB, accountId) });
      if (method === 'POST') {
        const body = (await readJson<Record<string, unknown>>(request)) ?? {};
        const listingId = requiredString(body.listingId, 'listingId', 64);
        const result = await placeOrder(env.DB, { buyerAccountId: accountId, listingId });
        return ok(origin, { order: result.order, points: result.points });
      }
      throw new MarketError('NOT_FOUND', '没有这个接口');
    }

    if (rest.length === 3 && rest[0] === 'orders' && method === 'POST') {
      const orderId = requiredString(rest[1], 'orderId', 64);
      if (rest[2] === 'ship') {
        return ok(origin, { order: await shipOrder(env.DB, accountId, orderId) });
      }
      if (rest[2] === 'confirm') {
        const result = await confirmOrder(env.DB, accountId, orderId);
        return ok(origin, { order: result.order, points: result.points });
      }
      if (rest[2] === 'cancel') {
        const result = await cancelOrder(env.DB, accountId, orderId);
        return ok(origin, { order: result.order, points: result.points });
      }
      throw new MarketError('NOT_FOUND', '没有这个接口');
    }

    throw new MarketError('NOT_FOUND', '没有这个接口');
  } catch (error) {
    return toErrorResponse(error, origin);
  }
}

export async function handlePoints(
  request: Request,
  env: Env,
  origin: string | null,
): Promise<Response> {
  try {
    const accountId = await authenticate(request, env);
    if (!accountId) throw new MarketError('UNAUTHENTICATED', '未登录');

    const method = request.method.toUpperCase();
    const rest = segmentsOf(request);

    if (rest.length === 0 && method === 'GET') {
      return ok(origin, { points: await readPoints(env.DB, accountId) });
    }
    if (rest.length === 1 && rest[0] === 'ledger' && method === 'GET') {
      return ok(origin, { ledger: await readLedger(env.DB, accountId) });
    }
    if (rest.length === 1 && rest[0] === 'signin' && method === 'POST') {
      const result = await signIn(env.DB, accountId);
      return ok(origin, {
        signedIn: result.signedIn,
        alreadySignedIn: result.alreadySignedIn,
        pointsAwarded: result.pointsAwarded,
        day: result.day,
        points: result.points,
      });
    }
    throw new MarketError('NOT_FOUND', '没有这个接口');
  } catch (error) {
    return toErrorResponse(error, origin);
  }
}
