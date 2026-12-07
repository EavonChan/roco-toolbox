import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  API_BASE_KEY,
  analyticsEnabled,
  deviceId,
  flushEvents,
  normalizeApiBase,
  platform,
  resolveApiBase,
  setAnalyticsEnabled,
  track,
} from './analytics';

describe('匿名埋点', () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];

  beforeEach(() => {
    window.localStorage.clear();
    // 测试环境默认不上报（canSend 只认线上构建），显式放开
    window.localStorage.setItem('roco.analyticsForce', '1');
    calls.length = 0;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
      return Promise.resolve(new Response('{"ok":true}', { status: 200 }));
    });
  });

  afterEach(() => {
    setAnalyticsEnabled(true); // 清空队列
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test('设备 id 生成一次后固定不变', () => {
    const first = deviceId();
    expect(first).toMatch(/[0-9a-f-]{30,}/);
    expect(deviceId()).toBe(first);
  });

  test('track 攒批后 flush 才发出去，带上设备 id 与事件名', async () => {
    track('app_open', { platform: platform() });
    expect(calls).toHaveLength(0); // 没到批大小，不立刻发
    await flushEvents();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/api/event');
    expect(calls[0].body.deviceId).toBe(deviceId());
    expect(calls[0].body.events).toEqual([
      expect.objectContaining({ name: 'app_open', props: { platform: 'web' } }),
    ]);
  });

  test('关掉统计后不再上报', async () => {
    setAnalyticsEnabled(false);
    expect(analyticsEnabled()).toBe(false);
    track('app_open');
    await flushEvents();
    expect(calls).toHaveLength(0);
  });

  test('上报失败不丢事件：留在队列里下次重试', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    track('app_open');
    await flushEvents();
    // 再把网络修好，事件还应该发得出去
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
      return Promise.resolve(new Response('{"ok":true}', { status: 200 }));
    });
    await flushEvents();
    expect(calls).toHaveLength(1);
    expect((calls[0].body.events as Array<{ name: string }>)[0].name).toBe('app_open');
  });
});

describe('API 基址（构建期 / 浏览器覆盖）', () => {
  test('规范化：去首尾空白与末尾斜杠', () => {
    expect(normalizeApiBase('  https://a.example.com///  ')).toBe('https://a.example.com');
    expect(normalizeApiBase('')).toBe('');
    expect(normalizeApiBase(null)).toBe('');
    expect(normalizeApiBase(undefined)).toBe('');
  });

  test('localStorage 覆盖优先于构建期变量，构建期变量优先于 dev 兜底', () => {
    expect(
      resolveApiBase({ storedBase: ' https://custom.example.com/ ', envBase: 'https://env.example.com', isDev: false }),
    ).toBe('https://custom.example.com');
    expect(
      resolveApiBase({ storedBase: '', envBase: ' https://env.example.com/ ', isDev: false }),
    ).toBe('https://env.example.com');
    expect(resolveApiBase({ storedBase: '', envBase: undefined, isDev: true })).toBe(
      'https://roco-toolbox.pages.dev',
    );
    expect(resolveApiBase({ storedBase: '', envBase: undefined, isDev: false })).toBe('');
  });

  test('测试构建（VITE_ANNOTATOR=1）：模块加载时先读 localStorage 覆盖，再读 VITE_API_BASE', async () => {
    vi.stubEnv('VITE_ANNOTATOR', '1');
    vi.stubEnv('VITE_API_BASE', 'https://env.example.com');
    window.localStorage.setItem(API_BASE_KEY, 'https://stored.example.com/');
    vi.resetModules();
    const fresh = await import('./analytics');
    expect(fresh.apiOverrideAllowed()).toBe(true);
    expect(fresh.API_BASE).toBe('https://stored.example.com');
  });

  test('正式构建（无 VITE_ANNOTATOR）：localStorage 有值也完全不生效', async () => {
    vi.stubEnv('VITE_ANNOTATOR', '0');
    window.localStorage.setItem(API_BASE_KEY, 'https://stored.example.com');
    vi.resetModules();
    const fresh = await import('./analytics');
    expect(fresh.apiOverrideAllowed()).toBe(false);
    expect(fresh.storedApiBase()).toBe('');
    expect(fresh.API_BASE).not.toContain('stored.example.com');
  });

  test('正式构建：忽略 localStorage，但仍用构建期 VITE_API_BASE', async () => {
    vi.stubEnv('VITE_ANNOTATOR', '0');
    vi.stubEnv('VITE_API_BASE', 'https://env.example.com');
    window.localStorage.setItem(API_BASE_KEY, 'https://stored.example.com');
    vi.resetModules();
    const fresh = await import('./analytics');
    expect(fresh.API_BASE).toBe('https://env.example.com');
  });

  test('没有浏览器覆盖时，构建期 VITE_API_BASE 生效', async () => {
    vi.stubEnv('VITE_API_BASE', 'https://env.example.com/');
    window.localStorage.removeItem(API_BASE_KEY);
    vi.resetModules();
    const fresh = await import('./analytics');
    expect(fresh.API_BASE).toBe('https://env.example.com');
  });
});
