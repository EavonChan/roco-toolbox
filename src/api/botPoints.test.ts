import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MarketApiError } from './market';
import {
  createBotPointsBindCode,
  fetchBotPointsBinding,
  unbindBotPoints,
} from './botPoints';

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

test('绑定状态 / 生成绑定码 / 解绑：路径与方法正确', async () => {
  const mock = fetchMock((url) => {
    const path = pathOf(url);
    if (path.endsWith('/api/bot-points/bind-code')) {
      return jsonResponse({ ok: true, code: 'AB23CD', expiresAt: 2000 });
    }
    if (path.endsWith('/api/bot-points/binding')) {
      return jsonResponse({ ok: true, bound: true, qqUserId: '10001', boundAt: 1000 });
    }
    return jsonResponse({ ok: true, bound: false });
  });

  await createBotPointsBindCode();
  const binding = await fetchBotPointsBinding();
  await unbindBotPoints();

  expect(binding).toEqual({ bound: true, qqUserId: '10001', boundAt: 1000 });
  expect(mock.mock.calls.map(([url, init]) => [pathOf(String(url)), init!.method ?? 'GET'])).toEqual([
    ['/api/bot-points/bind-code', 'POST'],
    ['/api/bot-points/binding', 'GET'],
    ['/api/bot-points/binding', 'DELETE'],
  ]);
});

test('解析未绑定与绑定码响应', async () => {
  fetchMock((url) => {
    if (pathOf(url).endsWith('/bind-code')) {
      return jsonResponse({ ok: true, code: 'ZX89AB', expiresAt: 12345 });
    }
    return jsonResponse({ ok: true, bound: false });
  });
  await expect(fetchBotPointsBinding()).resolves.toEqual({ bound: false });
  await expect(createBotPointsBindCode()).resolves.toEqual({ code: 'ZX89AB', expiresAt: 12345 });
});

test('401：抛 UNAUTHENTICATED 并清会话', async () => {
  fetchMock(() => jsonResponse({ ok: false, code: 'UNAUTHENTICATED', error: '未登录' }, 401));
  await expect(fetchBotPointsBinding()).rejects.toMatchObject({
    status: 401,
    code: 'UNAUTHENTICATED',
  });
  expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
});

test('服务端返回非 ok：抛错并带服务端文案', async () => {
  fetchMock(() => jsonResponse({ ok: false, error: '服务忙' }, 500));
  const failure = await createBotPointsBindCode().catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(MarketApiError);
  expect(failure).toMatchObject({ status: 500, message: '服务忙' });
});

test('绑定码响应缺字段：按格式错误处理', async () => {
  fetchMock(() => jsonResponse({ ok: true }));
  await expect(createBotPointsBindCode()).rejects.toMatchObject({
    status: 502,
    code: 'INVALID_RESPONSE',
  });
});
