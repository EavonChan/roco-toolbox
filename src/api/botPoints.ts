import { authFetch } from './session';
import { MarketApiError } from './market';

/**
 * 小阿布 QQ 群积分绑定接口（T-20261227-16）。
 *
 * 契约来自 `functions/_lib/botPoints.ts`：
 * - GET `/api/bot-points/binding`：`{ ok:true, bound:false }` 或 `{ ok:true, bound:true, qqUserId, boundAt }`；
 * - POST `/api/bot-points/bind-code`：`{ ok:true, code, expiresAt }`（6 位码，10 分钟有效）；
 * - DELETE `/api/bot-points/binding`：`{ ok:true }`。
 */
export interface BotPointsBinding {
  bound: boolean;
  qqUserId?: string;
  boundAt?: number;
}

export interface BotPointsBindCode {
  code: string;
  expiresAt: number;
}

const networkError = (): MarketApiError =>
  new MarketApiError(0, 'NETWORK', '网络连接失败，请重试');

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await authFetch(path, init);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/登录|401|UNAUTHENTICATED/i.test(message)) {
      throw new MarketApiError(401, 'UNAUTHENTICATED', message || '请先登录');
    }
    throw networkError();
  }

  const text = await response.text().catch(() => '');
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const code = typeof data?.code === 'string' ? data.code : `HTTP_${response.status}`;
    const message = typeof data?.error === 'string' ? data.error : `请求失败（${response.status}）`;
    if (response.status === 401) {
      throw new MarketApiError(401, 'UNAUTHENTICATED', message);
    }
    throw new MarketApiError(response.status, code, message);
  }
  if (!data || data.ok !== true) {
    throw new MarketApiError(502, 'INVALID_RESPONSE', '服务返回格式不正确，请刷新重试');
  }
  return data as T;
}

/** GET /api/bot-points/binding：当前账号的 QQ 绑定状态。 */
export async function fetchBotPointsBinding(): Promise<BotPointsBinding> {
  const data = await request<Record<string, unknown>>('/api/bot-points/binding');
  if (data.bound === true) {
    return {
      bound: true,
      ...(typeof data.qqUserId === 'string' ? { qqUserId: data.qqUserId } : {}),
      ...(typeof data.boundAt === 'number' ? { boundAt: data.boundAt } : {}),
    };
  }
  return { bound: false };
}

/** POST /api/bot-points/bind-code：生成 6 位绑定码。 */
export async function createBotPointsBindCode(): Promise<BotPointsBindCode> {
  const data = await request<Record<string, unknown>>('/api/bot-points/bind-code', {
    method: 'POST',
  });
  if (typeof data.code !== 'string' || typeof data.expiresAt !== 'number') {
    throw new MarketApiError(502, 'INVALID_RESPONSE', '服务返回格式不正确，请刷新重试');
  }
  return { code: data.code, expiresAt: data.expiresAt };
}

/** DELETE /api/bot-points/binding：解除当前账号的 QQ 绑定。 */
export async function unbindBotPoints(): Promise<void> {
  await request<Record<string, unknown>>('/api/bot-points/binding', { method: 'DELETE' });
}
