import type { PatrolSceneSource } from '../shared/eggPatrol';
import type { RemoteHomePairs } from '../shared/homePairs';
import { authFetch } from './session';

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function remoteHomeOf(value: unknown): RemoteHomePairs | null {
  if (!isObject(value)) return null;
  const source = value.source === 'rc-ingest' ? 'rc-ingest' : value.source === 'patrol' ? 'patrol' : null;
  if (!source || typeof value.uid !== 'string' || !value.uid) return null;
  if (typeof value.accountName !== 'string') return null;
  if (typeof value.capturedAt !== 'string' || !Number.isFinite(Date.parse(value.capturedAt))) return null;
  if (!Array.isArray(value.pairs) || !Array.isArray(value.sceneEggs)) return null;
  return {
    uid: value.uid,
    accountName: value.accountName,
    capturedAt: value.capturedAt,
    source: source as PatrolSceneSource,
    pairs: value.pairs as RemoteHomePairs['pairs'],
    sceneEggs: value.sceneEggs as RemoteHomePairs['sceneEggs'],
  };
}

/** 读服务端 rc 上报 / 巡查缓存的家园配窝；失败或格式不完整按无远程数据回退本机。 */
export async function getRemoteHomePairs(signal?: AbortSignal): Promise<RemoteHomePairs[]> {
  const response = await authFetch('/api/home-pairs', { signal });
  if (!response.ok) return [];
  const data: unknown = await response.json().catch(() => null);
  if (!isObject(data) || !Array.isArray(data.homes)) return [];
  return data.homes
    .map(remoteHomeOf)
    .filter((home): home is RemoteHomePairs => home !== null);
}
