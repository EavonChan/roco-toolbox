// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handleSyncGet } from './sync';
import { sha256Hex, type Env } from './util';
import { asD1, openFullDb } from './market/testing/sqliteD1';

const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);

async function setup() {
  const raw = openFullDb();
  const token = 'sync-test-token';
  const hash = await sha256Hex(token);
  raw.prepare('INSERT INTO tokens (token_hash, account_id, created_at, last_used_at) VALUES (?, ?, ?, ?)')
    .run(hash, 'acc-seller', NOW, Date.now());
  raw.prepare(
    `INSERT INTO snapshots (account_id, version, updated_at, device_id, payload, bytes)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('acc-seller', 3, NOW, 'dev-1', 'gzip-base64-payload', 19);

  const base = asD1(raw);
  const queries: string[] = [];
  const db = {
    prepare(sql: string) {
      queries.push(sql);
      return base.prepare(sql);
    },
  } as unknown as D1Database;
  const env: Env = {
    DB: db,
    ALLOWED_ORIGINS: '',
    STATS_TOKEN: '',
  };
  return { raw, env, queries, token };
}

const snapshotQueries = (queries: string[]) => queries.filter((sql) => sql.includes('FROM snapshots'));

describe('GET /api/sync', () => {
  test('不带 full=1 只读元信息列，不 SELECT payload', async () => {
    const { raw, env, queries, token } = await setup();
    const response = await handleSyncGet(
      new Request('https://test/api/sync', { headers: { Authorization: `Bearer ${token}` } }),
      env,
      null,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      snapshot: { version: 3, updatedAt: NOW, deviceId: 'dev-1', bytes: 19 },
    });
    expect(snapshotQueries(queries)).toEqual([
      'SELECT version, updated_at, device_id, bytes FROM snapshots WHERE account_id = ?',
    ]);
    raw.close();
  });

  test('带 full=1 才读取并返回 payload', async () => {
    const { raw, env, queries, token } = await setup();
    const response = await handleSyncGet(
      new Request('https://test/api/sync?full=1', { headers: { Authorization: `Bearer ${token}` } }),
      env,
      null,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      snapshot: {
        version: 3,
        updatedAt: NOW,
        deviceId: 'dev-1',
        bytes: 19,
        payload: 'gzip-base64-payload',
      },
    });
    expect(snapshotQueries(queries)[0]).toContain('payload');
    raw.close();
  });
});
