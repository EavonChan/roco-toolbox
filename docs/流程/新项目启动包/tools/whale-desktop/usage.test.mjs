import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const usage = require('./usage.cjs');

const SAMPLE_CSV =
  '\uFEFFday,user_type,model,requests,cost_micro_cents,cost_usd\r\n' +
  '"2026-12-27",member,"deepseek, ""v4""",526,114958112,1.14958112\r\n' +
  '"2026-12-26",member,glm,10,100000000,1.0\r\n' +
  '\r\n' +
  '"2026-12-27",member,"multi\nline",4,50000000,0.5\r\n' +
  '"2026-12-27",member,x,2,25000000,\r\n';

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'whale-usage-test-'));
}

/* ------------------------------------------------------------------ */
/* CSV 解析                                                            */
/* ------------------------------------------------------------------ */

test('CSV: 支持 BOM、CRLF、引号、字段内逗号、转义引号与字段内换行', () => {
  const rows = usage.parseOpenCodeUsageCsv(SAMPLE_CSV);

  assert.equal(rows.length, 4);
  assert.deepEqual(Object.keys(rows[0]).slice(0, 3), ['day', 'user_type', 'model']);
  assert.equal(Object.keys(rows[0])[0], 'day', 'BOM 不应粘在表头上');

  assert.equal(rows[0].day, '2026-12-27');
  assert.equal(rows[0].model, 'deepseek, "v4"');
  assert.equal(rows[0].requests, '526');
  assert.equal(rows[0].cost_usd, '1.14958112');

  assert.equal(rows[1].day, '2026-12-26');
  assert.equal(rows[2].model, 'multi\nline');
  assert.equal(rows[3].cost_usd, '');
});

test('CSV: 仅 LF、末尾无换行、空输入、未闭合引号都不崩溃', () => {
  const rows = usage.parseOpenCodeUsageCsv('day,requests,cost_usd\n2026-12-27,3,0.25\n2026-12-28,1,0.1');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].cost_usd, '0.1');

  assert.deepEqual(usage.parseOpenCodeUsageCsv(''), []);
  assert.deepEqual(usage.parseOpenCodeUsageCsv(null), []);

  const broken = usage.parseOpenCodeUsageCsv('day,model\n2026-12-27,"unclosed');
  assert.equal(broken.length, 1);
  assert.equal(broken[0].model, 'unclosed');
});

/* ------------------------------------------------------------------ */
/* UTC 日期筛选与汇总                                                   */
/* ------------------------------------------------------------------ */

test('今日账单: 仅汇总 UTC 指定日期的 cost_usd / requests（缺 cost_usd 用 micro_cents 回退）', () => {
  const rows = usage.parseOpenCodeUsageCsv(SAMPLE_CSV);

  const today = usage.summarizeUsageDay(rows, '2026-12-27');
  assert.equal(today.day, '2026-12-27');
  assert.equal(today.rows, 3);
  assert.equal(today.requests, 532);
  assert.ok(Math.abs(today.costUsd - 1.89958112) < 1e-9, `期望 1.89958112，实际 ${today.costUsd}`);

  const other = usage.summarizeUsageDay(rows, '2026-12-26');
  assert.equal(other.rows, 1);
  assert.equal(other.requests, 10);
  assert.equal(other.costUsd, 1);

  const none = usage.summarizeUsageDay(rows, '2026-12-25');
  assert.deepEqual(none, { day: '2026-12-25', costUsd: 0, requests: 0, rows: 0 });
});

test('UTC 日期归一化: 带时区时间戳换算到 UTC 日', () => {
  assert.equal(usage.normalizeDay('2026-12-27'), '2026-12-27');
  assert.equal(usage.normalizeDay('2026-12-27T23:30:00-05:00'), '2026-12-28');
  assert.equal(usage.normalizeDay('2026-12-27T00:30:00+08:00'), '2026-12-26');
  assert.equal(usage.normalizeDay('2026-12-27T12:00:00'), '2026-12-27');
  assert.equal(usage.normalizeDay('not-a-date'), null);
  assert.equal(usage.normalizeDay(''), null);
  assert.equal(usage.normalizeDay(null), null);
  assert.equal(usage.utcDay(new Date('2026-12-27T23:59:59Z')), '2026-12-27');
});

test('汇总: 带时间戳与非 cost_usd 字段的行按 UTC 日期归入正确的一天', () => {
  const rows = usage.parseOpenCodeUsageCsv(
    'day,requests,cost_micro_cents,cost_usd\n' +
    '2026-12-27T23:30:00-05:00,5,200000000,2\n' +
    '2026-12-27T00:30:00+08:00,7,300000000,3\n' +
    '2026-12-27,1,150000000,\n'
  );
  const d27 = usage.summarizeUsageDay(rows, '2026-12-27');
  assert.equal(d27.rows, 1);
  assert.equal(d27.requests, 1);
  assert.equal(d27.costUsd, 1.5);

  const d28 = usage.summarizeUsageDay(rows, '2026-12-28');
  assert.equal(d28.requests, 5);
  assert.equal(d28.costUsd, 2);

  const d26 = usage.summarizeUsageDay(rows, '2026-12-26');
  assert.equal(d26.requests, 7);
  assert.equal(d26.costUsd, 3);
});

/* ------------------------------------------------------------------ */
/* 额度百分比解析                                                       */
/* ------------------------------------------------------------------ */

test('额度解析: 官方 rolling / weekly / monthly 结构', () => {
  const parsed = usage.extractUsagePercentages({
    usage: {
      rolling: { status: 'ok', percent: 0, resetsAt: '2026-12-27T12:00:00.000Z' },
      weekly: { status: 'ok', percent: 2, resetsAt: '2026-12-28T00:00:00.000Z' },
      monthly: { status: 'ok', percent: 1, resetsAt: '2027-01-27T00:00:00.000Z' },
    },
  });
  assert.deepEqual(parsed, { fiveHour: 0, week: 2, month: 1 });
});

test('额度解析: 兼容 fiveHour / window5h / five_hour、week/weekly、month/monthly 等命名', () => {
  assert.deepEqual(
    usage.extractUsagePercentages({
      data: {
        usage: {
          five_hour: { utilization: 61.5 },
          week: { used_percent: 70 },
          month: { percent_used: 90 },
        },
      },
    }),
    { fiveHour: 61.5, week: 70, month: 90 }
  );

  assert.deepEqual(
    usage.extractUsagePercentages({
      fiveHour: { used: 4, limit: 10 },
      weekly: '8%',
      month: { used: 1, limit: 4 },
    }),
    { fiveHour: 40, week: 8, month: 25 }
  );

  assert.deepEqual(
    usage.extractUsagePercentages({
      rolling: { used: 3, limit: 10 },
      windowWeek: { utilization: '12.5%' },
      windowMonth: 7,
    }),
    { fiveHour: 30, week: 12.5, month: 7 }
  );

  assert.deepEqual(
    usage.extractUsagePercentages({
      windows: {
        window5h: { used: 9, remaining: 1 },
        seven_day: 120,
        thirty_day: -5,
      },
    }),
    { fiveHour: 90, week: 100, month: 0 }
  );
});

test('额度解析: 缺失/未知结构返回全 null，0 不被当成缺失', () => {
  assert.deepEqual(usage.extractUsagePercentages({}), { fiveHour: null, week: null, month: null });
  assert.deepEqual(usage.extractUsagePercentages(null), { fiveHour: null, week: null, month: null });
  assert.deepEqual(
    usage.extractUsagePercentages({ foo: { bar: 1 }, rolling: { percent: 0 } }),
    { fiveHour: 0, week: null, month: null }
  );
});

/* ------------------------------------------------------------------ */
/* 密钥读取容错                                                         */
/* ------------------------------------------------------------------ */

test('密钥解析: 去 UTF-8 BOM、取 opencode-go.key、异常返回 null', () => {
  assert.equal(
    usage.parseAuthKey('\uFEFF{"opencode":{"key":"other"},"opencode-go":{"type":"api","key":"  sk-test-demo  "}}'),
    'sk-test-demo'
  );
  assert.equal(usage.parseAuthKey('{"opencode-go":{"key":""}}'), null);
  assert.equal(usage.parseAuthKey('{"opencode-go":{"key":123}}'), null);
  assert.equal(usage.parseAuthKey('{"opencode-go":null}'), null);
  assert.equal(usage.parseAuthKey('{}'), null);
  assert.equal(usage.parseAuthKey('not-json'), null);
  assert.equal(usage.parseAuthKey(null), null);
});

test('密钥读取: 临时 auth.json 带 BOM 可读，缺失文件返回 null 不抛错', () => {
  const dir = makeTmpDir();
  try {
    const authFile = path.join(dir, 'auth.json');
    fs.writeFileSync(authFile, '\uFEFF' + JSON.stringify({ 'opencode-go': { type: 'api', key: 'sk-temp-file-key' } }), 'utf8');
    assert.equal(usage.getAuthKey(authFile), 'sk-temp-file-key');
    assert.equal(usage.getAuthKey(path.join(dir, 'missing.json')), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ */
/* 网络接口（注入 fetchImpl，不访问真实网络）                            */
/* ------------------------------------------------------------------ */

test('接口 1: 发送 Bearer 头并解析 5h/周/月，失败返回 null 不抛错', async () => {
  let seen = null;
  const okFetch = async (url, init) => {
    seen = { url, auth: init.headers.Authorization };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        usage: {
          rolling: { percent: 12 },
          weekly: { percent: 34 },
          monthly: { percent: 56 },
        },
      }),
    };
  };

  const parsed = await usage.fetchUsagePercentages('sk-test-key', { fetchImpl: okFetch });
  assert.equal(seen.url, usage.USAGE_URL);
  assert.equal(seen.auth, 'Bearer sk-test-key');
  assert.deepEqual(parsed, { fiveHour: 12, week: 34, month: 56 });

  const down = await usage.fetchUsagePercentages('sk-test-key', {
    fetchImpl: async () => ({ ok: false, status: 503 }),
  });
  assert.equal(down, null);

  const thrown = await usage.fetchUsagePercentages('sk-test-key', {
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(thrown, null);

  const badJson = await usage.fetchUsagePercentages('sk-test-key', {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad json'); } }),
  });
  assert.equal(badJson, null);

  const unknownShape = await usage.fetchUsagePercentages('sk-test-key', {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ hello: 'world' }) }),
  });
  assert.equal(unknownShape, null);

  let called = false;
  const noKey = await usage.fetchUsagePercentages(null, {
    fetchImpl: async () => { called = true; return { ok: true, json: async () => ({}) }; },
  });
  assert.equal(noKey, null);
  assert.equal(called, false);
});

test('接口 2: 拉取 CSV 并汇总 UTC 今日账单，失败返回 null', async () => {
  let seen = null;
  const okFetch = async (url, init) => {
    seen = { url, auth: init.headers.Authorization };
    return { ok: true, status: 200, text: async () => SAMPLE_CSV };
  };
  const result = await usage.fetchTodayUsage('sk-test-key', { fetchImpl: okFetch, today: '2026-12-27' });
  assert.equal(seen.url, usage.EXPORT_URL);
  assert.equal(seen.auth, 'Bearer sk-test-key');
  assert.equal(result.day, '2026-12-27');
  assert.equal(result.rows, 3);
  assert.equal(result.requests, 532);
  assert.ok(Math.abs(result.costUsd - 1.89958112) < 1e-9);

  const down = await usage.fetchTodayUsage('sk-test-key', {
    fetchImpl: async () => ({ ok: false, status: 401 }),
  });
  assert.equal(down, null);

  const thrown = await usage.fetchTodayUsage('sk-test-key', {
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(thrown, null);

  const empty = await usage.fetchTodayUsage('', { fetchImpl: okFetch });
  assert.equal(empty, null);
});

/* ------------------------------------------------------------------ */
/* 工位状态汇总                                                         */
/* ------------------------------------------------------------------ */

test('工位汇总: 统计占用数并保留 task/branch/owner 明细', () => {
  const raw = {
    version: 1,
    slotCount: 6,
    slots: {
      'slot-1': { state: 'claimed', task: 'RV-144', owner: 'ds-1', branch: 'fix/a', claimedAt: '2026-12-27T07:07:20.696Z' },
      'slot-2': { state: 'idle' },
      'slot-3': { state: 'claimed', task: 'RV-146', owner: 'ds-3', branch: 'feat/b' },
      'slot-10': { state: 'free' },
      'slot-11': { state: 'busy', task: 'RV-200', branch: 'fix/c' },
    },
  };
  const ws = usage.summarizeWorkstation(raw);
  assert.equal(ws.slotCount, 6);
  assert.equal(ws.activeCount, 3);
  assert.equal(ws.idleCount, 2);
  assert.deepEqual(ws.occupied.map((s) => s.slot), ['slot-1', 'slot-3', 'slot-11']);
  assert.deepEqual(
    ws.occupied.map((s) => [s.task, s.branch, s.owner]),
    [['RV-144', 'fix/a', 'ds-1'], ['RV-146', 'feat/b', 'ds-3'], ['RV-200', 'fix/c', '']]
  );
});

test('工位汇总: 字符串状态、数组结构、无 state 但有 task 均视为占用', () => {
  const ws = usage.summarizeWorkstation({
    slots: { 'slot-1': 'claimed', 'slot-2': 'idle', 'slot-3': 'released' },
  });
  assert.equal(ws.activeCount, 1);
  assert.equal(ws.occupied[0].slot, 'slot-1');

  const arr = usage.summarizeWorkstation({
    slotCount: 4,
    slots: [
      { slot: 'slot-2', state: 'idle' },
      { slot: 'slot-1', task: 'T-1', branch: 'b-1' },
    ],
  });
  assert.equal(arr.slotCount, 4);
  assert.equal(arr.activeCount, 1);
  assert.equal(arr.occupied[0].slot, 'slot-1');
  assert.equal(arr.occupied[0].task, 'T-1');
});

test('工位状态文件: 带 BOM 的 _wt-state.json 可读，缺失文件返回空概况', () => {
  const dir = makeTmpDir();
  try {
    const stateFile = path.join(dir, '_wt-state.json');
    fs.writeFileSync(
      stateFile,
      '\uFEFF' + JSON.stringify({
        slotCount: 2,
        slots: {
          'slot-1': { state: 'claimed', task: 'RV-1', branch: 'fix/one' },
          'slot-2': { state: 'idle' },
        },
      }),
      'utf8'
    );
    const ws = usage.readWorkstationState(stateFile);
    assert.equal(ws.ok, true);
    assert.equal(ws.activeCount, 1);
    assert.equal(ws.occupied[0].task, 'RV-1');
    assert.equal(ws.occupied[0].branch, 'fix/one');

    const missing = usage.readWorkstationState(path.join(dir, 'nope.json'));
    assert.equal(missing.ok, false);
    assert.equal(missing.activeCount, 0);
    assert.deepEqual(missing.occupied, []);

    const brokenFile = path.join(dir, 'broken.json');
    fs.writeFileSync(brokenFile, '{not json', 'utf8');
    assert.equal(usage.readWorkstationState(brokenFile).ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ */
/* 聚合快照                                                            */
/* ------------------------------------------------------------------ */

test('getSnapshot: 聚合额度/账单/工位，且快照中绝不包含密钥', async () => {
  const dir = makeTmpDir();
  try {
    const authFile = path.join(dir, 'auth.json');
    const stateFile = path.join(dir, 'state.json');
    const secret = 'sk-super-secret-test-key';
    fs.writeFileSync(authFile, '\uFEFF' + JSON.stringify({ 'opencode-go': { key: secret } }), 'utf8');
    fs.writeFileSync(stateFile, JSON.stringify({
      slotCount: 3,
      slots: {
        'slot-1': { state: 'claimed', task: 'RV-9', branch: 'fix/nine' },
        'slot-2': { state: 'idle' },
        'slot-3': { state: 'idle' },
      },
    }), 'utf8');

    const fetchImpl = async (url) => {
      if (url === usage.USAGE_URL) {
        return {
          ok: true,
          json: async () => ({ usage: { rolling: { percent: 11 }, weekly: { percent: 22 }, monthly: { percent: 33 } } }),
        };
      }
      return { ok: true, text: async () => SAMPLE_CSV };
    };

    const snap = await usage.getSnapshot({
      authPath: authFile,
      statePath: stateFile,
      fetchImpl,
      today: '2026-12-27',
    });

    assert.equal(snap.hasKey, true);
    assert.deepEqual(snap.usage, { fiveHour: 11, week: 22, month: 33 });
    assert.equal(snap.today.requests, 532);
    assert.ok(Math.abs(snap.today.costUsd - 1.89958112) < 1e-9);
    assert.equal(snap.workstation.activeCount, 1);
    assert.equal(snap.workstation.occupied[0].task, 'RV-9');
    assert.ok(!('key' in snap));
    assert.ok(!JSON.stringify(snap).includes(secret), '快照序列化后不应出现密钥');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getSnapshot: 无密钥时不发请求，仍返回工位概况', async () => {
  const dir = makeTmpDir();
  try {
    const stateFile = path.join(dir, 'state.json');
    fs.writeFileSync(stateFile, JSON.stringify({
      slotCount: 2,
      slots: { 'slot-1': { state: 'claimed', task: 'RV-1', branch: 'fix/one' }, 'slot-2': { state: 'idle' } },
    }), 'utf8');

    let fetchCalled = false;
    const snap = await usage.getSnapshot({
      authPath: path.join(dir, 'missing-auth.json'),
      statePath: stateFile,
      fetchImpl: async () => { fetchCalled = true; throw new Error('should not be called'); },
    });

    assert.equal(fetchCalled, false);
    assert.equal(snap.hasKey, false);
    assert.equal(snap.usage, null);
    assert.equal(snap.today, null);
    assert.equal(snap.workstation.activeCount, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
