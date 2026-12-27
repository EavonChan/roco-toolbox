// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { route } from './router';
import { handleEggBotBridge } from './eggBotBridge';
import type { Env } from './util';

const TOKEN = 'test-token-0123456789abcdef';

describe('API 顶层异常兜底', () => {
  test('route：未捕获异常返回带 CORS 的结构化 JSON 500，并记录 console.error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const env = {
        ALLOWED_ORIGINS: 'https://app.example',
        DB: { prepare() { throw new Error('db down'); } },
      } as unknown as Env;
      const request = new Request('https://example.com/api/me', {
        headers: { Origin: 'https://app.example', Authorization: 'Bearer dummy-token' },
      });
      const response = await route(request, env);
      expect(response.status).toBe(500);
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
      expect(await response.json()).toEqual({
        ok: false,
        error: '服务暂时开小差，请稍后重试',
      });
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  test('handleEggBotBridge：未捕获异常返回带 CORS 的结构化 JSON 500，并记录 console.error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const env = {
        EGG_BOT_BRIDGE_TOKEN: TOKEN,
        DB: { prepare() { throw new Error('db down'); } },
      } as unknown as Env;
      const request = new Request('https://example.com/api/egg-bot/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify({ botId: '123456', qqGroupId: '123456' }),
      });
      const response = await handleEggBotBridge(request, env, 1000);
      expect(response.status).toBe(500);
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeTruthy();
      expect(await response.json()).toEqual({
        ok: false,
        error: '服务暂时开小差，请稍后重试',
      });
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
