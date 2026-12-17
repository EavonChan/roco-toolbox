import { authFetch } from './session';

/**
 * 手动配对跨设备同步（2026-12-13，服务端 `functions/_lib/manualPairs/*`）。
 *
 * 一条记录 = 登录账号 + 角色 + 蛋物种（母本物种）的唯一一对父母；
 * 服务端只存 petId，展示时由前端用本机收集池按 id 解析。
 */
export interface ManualPairRecord {
  id: string;
  gameAccountKey: string;
  eggGameId: number;
  motherPetId: string;
  fatherPetId: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface ManualPairInput {
  gameAccountKey: string;
  eggGameId: number;
  motherPetId: string;
  fatherPetId: string;
}

export class ManualPairsApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'ManualPairsApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await authFetch(path, init);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/登录|401|UNAUTHENTICATED/i.test(message)) {
      throw new ManualPairsApiError(401, 'UNAUTHENTICATED', message || '请先登录');
    }
    throw new ManualPairsApiError(0, 'NETWORK', '网络连接失败，请重试');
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
    throw new ManualPairsApiError(response.status, code, message);
  }
  if (!data || data.ok !== true) {
    throw new ManualPairsApiError(502, 'INVALID_RESPONSE', '服务返回格式不正确，请刷新重试');
  }
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** GET /api/manual-pairs?gameAccountKey=...；默认只取有效行。 */
export async function fetchManualPairs(
  gameAccountKey: string,
  options: { includeDeleted?: boolean; eggGameId?: number } = {},
): Promise<ManualPairRecord[]> {
  const params = new URLSearchParams({ gameAccountKey });
  if (options.includeDeleted) params.set('includeDeleted', '1');
  if (options.eggGameId !== undefined) params.set('eggGameId', String(options.eggGameId));
  const data = await request<{ pairs: ManualPairRecord[] }>(`/api/manual-pairs?${params.toString()}`);
  return Array.isArray(data.pairs) ? data.pairs : [];
}

/** PUT /api/manual-pairs：按唯一范围覆盖 / 复活。 */
export async function putManualPair(input: ManualPairInput): Promise<ManualPairRecord> {
  const data = await request<{ pair: ManualPairRecord }>('/api/manual-pairs', json('PUT', input));
  return data.pair;
}

/** DELETE /api/manual-pairs/:id：软删并返回 tombstone。 */
export async function deleteManualPair(id: string): Promise<ManualPairRecord> {
  const data = await request<{ pair: ManualPairRecord }>(
    `/api/manual-pairs/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  return data.pair;
}
