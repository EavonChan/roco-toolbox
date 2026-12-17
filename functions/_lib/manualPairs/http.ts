/**
 * 手动配对 HTTP 接口（2026-12-13，S31）。
 *
 * 统一前缀 `/api/manual-pairs`；全部要求登录态，沿用 `authenticate()` 的 Bearer 校验
 * （与 /api/me、/api/market/* 同一套）。
 *
 * 路由：
 *   GET    /api/manual-pairs[?gameAccountKey=uid:x&eggGameId=3005&includeDeleted=1]
 *   PUT    /api/manual-pairs           { gameAccountKey, eggGameId, motherPetId, fatherPetId }
 *   DELETE /api/manual-pairs/:id
 *
 * 错误形状：`{ ok:false, code, error }`；400 / 401 / 403 / 404 / 500 与集市同风格。
 */
import { authenticate, json, readJson, type Env } from '../util';
import {
  ManualPairError,
  type ManualPairErrorCode,
  deleteManualPair,
  listManualPairs,
  upsertManualPair,
} from './store';

const STATUS: Record<ManualPairErrorCode, number> = {
  UNAUTHENTICATED: 401,
  INVALID_INPUT: 400,
  PAIR_NOT_FOUND: 404,
  NOT_PAIR_OWNER: 403,
  NOT_FOUND: 404,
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
): Response => {
  const response = json({ ok: false, code, error }, status, origin);
  response.headers.set('Cache-Control', 'no-store');
  return response;
};

const toErrorResponse = (error: unknown, origin: string | null): Response => {
  if (error instanceof ManualPairError) {
    return fail(origin, STATUS[error.code] ?? 500, error.code, error.message);
  }
  console.error('manual-pairs:', error);
  return fail(origin, 500, 'INTERNAL', '服务器出错了');
};

const segmentsOf = (request: Request): string[] =>
  new URL(request.url).pathname.split('/').filter(Boolean).slice(2);

const eggGameIdOfQuery = (raw: string | null): number | undefined => {
  if (raw === null) return undefined;
  if (!/^\d+$/.test(raw)) {
    throw new ManualPairError('INVALID_INPUT', 'eggGameId 必须是正整数');
  }
  return Number(raw);
};

export async function handleManualPairs(
  request: Request,
  env: Env,
  origin: string | null,
): Promise<Response> {
  try {
    const accountId = await authenticate(request, env);
    if (!accountId) throw new ManualPairError('UNAUTHENTICATED', '未登录');

    const method = request.method.toUpperCase();
    const rest = segmentsOf(request);

    if (rest.length === 0) {
      if (method === 'GET') {
        const url = new URL(request.url);
        const gameAccountKey = url.searchParams.get('gameAccountKey') ?? undefined;
        const eggGameId = eggGameIdOfQuery(url.searchParams.get('eggGameId'));
        const includeDeleted = ['1', 'true'].includes(
          (url.searchParams.get('includeDeleted') ?? '').toLowerCase(),
        );
        return ok(origin, {
          pairs: await listManualPairs(env.DB, accountId, {
            ...(gameAccountKey === undefined ? {} : { gameAccountKey }),
            ...(eggGameId === undefined ? {} : { eggGameId }),
            includeDeleted,
          }),
        });
      }
      if (method === 'PUT') {
        const body = (await readJson<Record<string, unknown>>(request)) ?? {};
        const pair = await upsertManualPair(env.DB, {
          accountId,
          gameAccountKey: body.gameAccountKey as string,
          eggGameId: body.eggGameId as number,
          motherPetId: body.motherPetId as string,
          fatherPetId: body.fatherPetId as string,
        });
        return ok(origin, { pair });
      }
      throw new ManualPairError('NOT_FOUND', '没有这个接口');
    }

    if (rest.length === 1 && method === 'DELETE') {
      return ok(origin, { pair: await deleteManualPair(env.DB, accountId, rest[0]) });
    }

    throw new ManualPairError('NOT_FOUND', '没有这个接口');
  } catch (error) {
    return toErrorResponse(error, origin);
  }
}
