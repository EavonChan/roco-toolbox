'use strict';

/**
 * usage.cjs — 小鲸鱼数据模块（零第三方依赖，仅使用 Node 原生 fetch + fs）
 *
 * - 运行时读取 ~/.local/share/opencode/auth.json 中 data['opencode-go'].key
 * - 绝不硬编码密钥、绝不打印/记录密钥
 * - 所有网络解析失败都静默降级（返回 null），不抛错
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const USAGE_URL = 'https://opencode.ai/zen/go/v1/usage';
const EXPORT_URL = 'https://opencode.ai/console/api/v2/usage/export?range=7d';
const DEFAULT_STATE_PATH = 'D:\\roco-build\\_wt-state.json';
const DEFAULT_EVENTS_PATH = 'D:\\roco-build\\_whale-events.json';
const DEFAULT_STATS_PATH = 'D:\\roco-build\\_worker-stats.json';
const DEFAULT_RELEASE_PATH = 'D:\\roco-build\\_release-manifest.json';
const DEFAULT_PROJECT_DIR = 'D:\\roco-build\\lead';
const DEFAULT_PERSONAS_PATH = path.join(__dirname, 'personas.json');
const DEFAULT_TIMEOUT_MS = 15000;

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

function stripBom(text) {
  if (typeof text !== 'string') return '';
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[$,%\s]/g, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/* ------------------------------------------------------------------ */
/* 密钥读取（运行时）                                                   */
/* ------------------------------------------------------------------ */

function defaultAuthPath() {
  return path.join(os.homedir(), '.local', 'share', 'opencode', 'auth.json');
}

function parseAuthKey(rawText) {
  try {
    const data = JSON.parse(stripBom(String(rawText == null ? '' : rawText)));
    const entry = data && typeof data === 'object' ? data['opencode-go'] : null;
    const key = entry && typeof entry === 'object' ? entry.key : null;
    return typeof key === 'string' && key.trim() ? key.trim() : null;
  } catch {
    return null;
  }
}

function getAuthKey(authPath) {
  try {
    const file = authPath || defaultAuthPath();
    return parseAuthKey(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* CSV 解析（引号 / 逗号 / CRLF / BOM）                                 */
/* ------------------------------------------------------------------ */

function parseCsvRows(text) {
  const src = stripBom(String(text == null ? '' : text));
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0 || inQuotes) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
}

function parseOpenCodeUsageCsv(text) {
  const rows = parseCsvRows(text);
  if (!rows.length) return [];
  const header = rows[0].map((h) => stripBom(String(h)).trim().toLowerCase());
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const record = {};
    for (let j = 0; j < header.length; j++) {
      const name = header[j];
      if (!name) continue;
      const raw = cells[j];
      record[name] = raw === undefined ? '' : String(raw).trim();
    }
    out.push(record);
  }
  return out;
}

function utcDay(date) {
  const d = date instanceof Date ? date : new Date();
  return d.toISOString().slice(0, 10);
}

function normalizeDay(value) {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  if (Number.isFinite(t)) return new Date(t).toISOString().slice(0, 10);
  return null;
}

/**
 * 汇总 UTC 某一天（默认今天）的 cost_usd 与 requests。
 * 缺 cost_usd 时回退到 cost_micro_cents / 1e8。
 */
function summarizeUsageDay(rows, day) {
  const target = day || utcDay(new Date());
  let costUsd = 0;
  let requests = 0;
  let matched = 0;

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const rowDay = normalizeDay(row.day != null ? row.day : row.date != null ? row.date : row.timestamp);
    if (rowDay !== target) continue;

    let cost = toNumber(row.cost_usd);
    if (cost === null) {
      const micro = toNumber(row.cost_micro_cents);
      cost = micro === null ? 0 : micro / 1e8;
    }
    const req = toNumber(row.requests != null ? row.requests : row.request_count);
    costUsd += cost;
    requests += req === null ? 0 : req;
    matched++;
  }

  return {
    day: target,
    costUsd: Math.round(costUsd * 1e8) / 1e8,
    requests: Math.round(requests),
    rows: matched,
  };
}

/* ------------------------------------------------------------------ */
/* 额度百分比解析（兼容不同字段命名）                                   */
/* ------------------------------------------------------------------ */

function normalizeKey(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

const WINDOW_ALIASES = {
  fiveHour: [
    'rolling', 'fivehour', '5h', 'window5h', 'rolling5h', '5hour', 'fivehourwindow',
    '5hwindow', 'hour5', 'session', 'rollingwindow', 'rollingwindow5h', '5hourly',
  ],
  week: [
    'weekly', 'week', 'weekwindow', 'windowweek', '7d', '7day', 'sevenday',
    'weeklywindow', 'weekusage', 'weeklyusage', '7daywindow', 'weeklyrolling',
  ],
  month: [
    'monthly', 'month', 'monthwindow', 'windowmonth', '30d', '30day', 'thirtyday',
    'monthlywindow', 'monthusage', 'monthlyusage', '30daywindow', 'monthlyrolling',
  ],
};

const PERCENT_FIELDS = [
  'percent', 'usedPercent', 'used_percent', 'percentUsed', 'percent_used',
  'usedPercentage', 'used_percentage', 'usagePercent', 'usage_percent',
  'utilization', 'pct', 'percentage', 'usedPct', 'used_pct', 'ratioPercent',
];
const USED_FIELDS = ['used', 'usage', 'usedAmount', 'used_amount', 'current'];
const LIMIT_FIELDS = ['limit', 'total', 'max', 'cap', 'quota', 'allowance', 'maximum'];
const REMAINING_FIELDS = ['remaining', 'left', 'remainingAmount', 'remaining_amount'];

function extractPercent(entry, depth = 0) {
  if (entry == null) return null;
  if (typeof entry === 'number') return Number.isFinite(entry) ? entry : null;
  if (typeof entry === 'string') {
    const m = entry.trim().match(/^(-?\d+(?:\.\d+)?)\s*%?$/);
    return m ? Number(m[1]) : null;
  }
  if (depth > 3) return null;
  if (Array.isArray(entry)) {
    for (const item of entry) {
      const v = extractPercent(item, depth + 1);
      if (v !== null) return v;
    }
    return null;
  }
  if (typeof entry !== 'object') return null;

  const keyByNorm = new Map();
  for (const k of Object.keys(entry)) {
    const nk = normalizeKey(k);
    if (!keyByNorm.has(nk)) keyByNorm.set(nk, k);
  }

  for (const field of PERCENT_FIELDS) {
    const k = keyByNorm.get(normalizeKey(field));
    if (k !== undefined) {
      const v = toNumber(entry[k]);
      if (v !== null) return v;
    }
  }

  let used = null;
  for (const field of USED_FIELDS) {
    const k = keyByNorm.get(normalizeKey(field));
    if (k !== undefined) {
      const v = toNumber(entry[k]);
      if (v !== null) {
        used = v;
        break;
      }
    }
  }
  let limit = null;
  for (const field of LIMIT_FIELDS) {
    const k = keyByNorm.get(normalizeKey(field));
    if (k !== undefined) {
      const v = toNumber(entry[k]);
      if (v !== null && v > 0) {
        limit = v;
        break;
      }
    }
  }
  let remaining = null;
  for (const field of REMAINING_FIELDS) {
    const k = keyByNorm.get(normalizeKey(field));
    if (k !== undefined) {
      const v = toNumber(entry[k]);
      if (v !== null) {
        remaining = v;
        break;
      }
    }
  }
  if (limit !== null) {
    if (used !== null) return (used / limit) * 100;
    if (remaining !== null) return ((limit - remaining) / limit) * 100;
  } else if (used !== null && remaining !== null && used + remaining > 0) {
    return (used / (used + remaining)) * 100;
  }

  // 兜底：`{ used: { percent } }` 或 `{ percent: { ... } }` 之类的嵌套结构
  for (const k of Object.keys(entry)) {
    const v = entry[k];
    if (v && typeof v === 'object' && depth < 2) {
      const nested = extractPercent(v, depth + 1);
      if (nested !== null) return nested;
    }
  }
  return null;
}

function clampPercent(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  const n = Number(v);
  const clamped = Math.min(100, Math.max(0, n));
  return Math.round(clamped * 10) / 10;
}

function collectObjects(root) {
  const out = [];
  const seen = new Set();
  const queue = [{ v: root, d: 0 }];
  while (queue.length) {
    const { v, d } = queue.shift();
    if (!v || typeof v !== 'object' || seen.has(v) || d > 4) continue;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item && typeof item === 'object') queue.push({ v: item, d: d + 1 });
      }
      continue;
    }
    out.push(v);
    for (const k of Object.keys(v)) {
      const child = v[k];
      if (child && typeof child === 'object') queue.push({ v: child, d: d + 1 });
    }
  }
  return out;
}

/**
 * 从任意 JSON 结构中提取 5h / 周 / 月 已用百分比。
 * 找不到的窗口为 null。
 */
function extractUsagePercentages(json) {
  const objects = collectObjects(json);
  const result = { fiveHour: null, week: null, month: null };
  for (const win of Object.keys(WINDOW_ALIASES)) {
    const aliases = new Set(WINDOW_ALIASES[win]);
    let found = null;
    for (const obj of objects) {
      for (const k of Object.keys(obj)) {
        if (!aliases.has(normalizeKey(k))) continue;
        const val = extractPercent(obj[k]);
        if (val !== null) {
          found = val;
          break;
        }
      }
      if (found !== null) break;
    }
    result[win] = clampPercent(found);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* 网络请求                                                            */
/* ------------------------------------------------------------------ */

async function request(url, key, opts, accept) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('fetch unavailable');
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const init = {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + key, Accept: accept },
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    init.signal = AbortSignal.timeout(timeoutMs);
  }
  const res = await fetchImpl(url, init);
  if (!res || !res.ok) throw new Error('http ' + (res ? res.status : 'error'));
  return res;
}

/**
 * 接口 1：OpenCode Go 窗口额度。
 * 成功返回 { fiveHour, week, month }（找不到的为 null），任何失败返回 null。
 */
async function fetchUsagePercentages(key, opts = {}) {
  if (!key || typeof key !== 'string') return null;
  try {
    const res = await request(opts.usageUrl || USAGE_URL, key, opts, 'application/json');
    let json;
    if (typeof res.json === 'function') json = await res.json();
    else json = JSON.parse(await res.text());
    const parsed = extractUsagePercentages(json);
    if (parsed.fiveHour === null && parsed.week === null && parsed.month === null) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 接口 2：OpenCode Console 官方今日账单（UTC）。
 * 成功返回 { day, costUsd, requests, rows }，任何失败返回 null。
 */
async function fetchTodayUsage(key, opts = {}) {
  if (!key || typeof key !== 'string') return null;
  try {
    const res = await request(opts.exportUrl || EXPORT_URL, key, opts, 'text/csv');
    const text = await res.text();
    const rows = parseOpenCodeUsageCsv(text);
    const day = typeof opts.today === 'string'
      ? opts.today
      : utcDay(opts.now instanceof Date ? opts.now : new Date());
    return summarizeUsageDay(rows, day);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 本地工位状态                                                        */
/* ------------------------------------------------------------------ */

const IDLE_STATES = new Set([
  'idle', 'free', 'available', 'empty', 'released', 'unclaimed', 'none', 'open', 'vacant', 'ready',
]);

function normalizeSlotEntry(name, raw) {
  if (raw == null) return null;
  const slot = { slot: String(name), state: '', task: '', branch: '', owner: '', claimedAt: '' };
  if (typeof raw === 'string') {
    slot.state = raw.trim();
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    const pick = (...keys) => {
      for (const k of keys) {
        if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== '') return String(raw[k]).trim();
      }
      return '';
    };
    slot.state = pick('state', 'status');
    slot.task = pick('task', 'taskId', 'ticket');
    slot.branch = pick('branch', 'branchName');
    slot.owner = pick('owner', 'agent', 'user');
    slot.claimedAt = pick('claimedAt', 'claimed_at', 'startedAt');
  } else {
    return null;
  }
  return slot;
}

function isOccupiedSlot(slot) {
  if (!slot) return false;
  const state = slot.state.toLowerCase();
  if (state) return !IDLE_STATES.has(state);
  return Boolean(slot.task || slot.owner || slot.branch);
}

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), 'en', { numeric: true });
}

/**
 * 把 _wt-state.json 原始对象汇总为工位概况。
 */
function summarizeWorkstation(raw) {
  const container = raw && typeof raw === 'object' && raw.slots !== undefined
    ? raw.slots
    : raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' && raw.data.slots !== undefined
      ? raw.data.slots
      : raw;

  let entries = [];
  if (Array.isArray(container)) {
    entries = container.map((item, i) => {
      const name = item && typeof item === 'object' && item.slot != null ? item.slot : 'slot-' + (i + 1);
      return normalizeSlotEntry(name, item);
    });
  } else if (container && typeof container === 'object') {
    entries = Object.keys(container).map((k) => normalizeSlotEntry(k, container[k]));
  }
  entries = entries.filter(Boolean).sort((a, b) => naturalCompare(a.slot, b.slot));

  const occupied = entries.filter(isOccupiedSlot);
  const idle = entries.filter((s) => !isOccupiedSlot(s));
  const declared = raw && typeof raw === 'object' && Number.isFinite(Number(raw.slotCount))
    ? Number(raw.slotCount)
    : 0;

  return {
    slotCount: Math.max(declared, entries.length),
    activeCount: occupied.length,
    idleCount: idle.length,
    occupied,
    slots: entries,
  };
}

function readWorkstationState(statePath, opts = {}) {
  const file = statePath || opts.statePath || process.env.WHALE_WT_STATE || DEFAULT_STATE_PATH;
  try {
    const text = stripBom(fs.readFileSync(file, 'utf8'));
    const raw = JSON.parse(text);
    return { ...summarizeWorkstation(raw), ok: true };
  } catch {
    return { slotCount: 0, activeCount: 0, idleCount: 0, occupied: [], slots: [], ok: false };
  }
}

function readLatestEvent(eventsPath, opts = {}) {
  const file = eventsPath || opts.eventsPath || process.env.WHALE_EVENTS_PATH || DEFAULT_EVENTS_PATH;
  try {
    const text = stripBom(fs.readFileSync(file, 'utf8'));
    const raw = JSON.parse(text);
    const ev = raw && typeof raw === 'object' ? (raw.latest || raw) : null;
    if (!ev || typeof ev !== 'object' || !ev.id) return null;
    return {
      id: String(ev.id),
      type: String(ev.type || 'info'),
      slot: String(ev.slot || ''),
      title: String(ev.title || ''),
      result: String(ev.result || ''),
      at: String(ev.at || ''),
    };
  } catch {
    return null;
  }
}

function readWorkbenchSummary(projectDir, opts = {}) {
  const root = projectDir || opts.projectDir || process.env.WHALE_PROJECT_DIR || DEFAULT_PROJECT_DIR;
  const decisions = [];
  const tasks = [];
  let statusLine = '';

  const formatRelDate = (dateStr) => {
    const m = String(dateStr || '').match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((today - d) / 86400000);
    if (diffDays <= 0) return '今天';
    if (diffDays === 1) return '昨天';
    if (diffDays < 30) return diffDays + '天前';
    return `${Number(m[2])}月${Number(m[3])}日`;
  };

  const shortMD = (dateStr) => {
    const m = String(dateStr || '').match(/(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${Number(m[2])}/${Number(m[3])}` : '';
  };

  // 1. 解析 docs/待决策.md 表格中真正 status = open 的条目（忽略 ## 说明）
  try {
    const raw = stripBom(fs.readFileSync(path.join(root, 'docs', '待决策.md'), 'utf8'));
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('|')) continue;
      const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length < 7) continue;
      const id = cells[0];
      const status = cells[cells.length - 1];
      if (!/^Q-\d{8}-\d+$/i.test(id)) continue;
      if (!/^open\b/i.test(status)) continue;
      const qDateM = id.match(/^Q-(\d{4})(\d{2})(\d{2})-/i);
      const qDate = qDateM ? `${qDateM[1]}-${qDateM[2]}-${qDateM[3]}` : '';
      const question = (cells[2] || '').replace(/\*\*/g, '').trim();
      const firstOption = (cells[3] || '').split('/')[0].replace(/\*\*/g, '').trim();
      decisions.push({
        id,
        title: question.slice(0, 72),
        hint: firstOption.slice(0, 60),
        ageText: formatRelDate(qDate),
      });
    }
  } catch {}

  // 2. 扫描 docs/任务卡/ 下的活跃任务卡（解析 frontmatter，去掉无用编号，区分进度与推进归属）
  try {
    const dir = path.join(root, 'docs', '任务卡');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f.toLowerCase() !== 'readme.md');
    for (const file of files.slice(0, 30)) {
      try {
        const raw = stripBom(fs.readFileSync(path.join(dir, file), 'utf8'));
        const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        const fm = {};
        if (fmMatch) {
          for (const ln of fmMatch[1].split(/\r?\n/)) {
            const kv = ln.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
            if (kv) fm[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
          }
        }
        const rawState = fm.state || fm.status
          || ((raw.match(/(?:状态|state|status)\*{0,2}\s*[:：]\s*\*{0,2}([^\r\n|]+)/i) || [])[1] || '').trim()
          || 'running';
        if (/^(done|closed|cancelled|archived|已完成|已取消|已关闭|已归档)/i.test(rawState)) continue;

        const firstHeading = (raw.match(/^#\s+(.+)$/m) || [])[1] || file.replace(/\.md$/i, '');
        let title = (fm.title || firstHeading).trim();
        title = title.replace(/^T-\d{8}-\d+\s*[:：\-—]?\s*/i, '').trim();

        const updated = fm.updated || fm.created || '';
        const nextCheck = fm.next_check || '';
        const executor = fm.executor || '';
        const cardType = (fm.type || '').toLowerCase();
        const ageText = formatRelDate(updated);

        let kind = 'team_auto';
        let stageLabel = '开发中';
        let nextHint = '团队自动推进，做完会汇报';
        let sortRank = 2;

        if (/^(blocked|waiting|pending_user)/i.test(rawState)) {
          kind = 'wait_user';
          stageLabel = '等你拍板';
          nextHint = '需要你确认后才会继续';
          sortRank = 0;
        } else if (/^review/i.test(rawState)) {
          kind = 'wait_user';
          stageLabel = '待你确认收口';
          nextHint = /不合并|等用户|待决/.test(raw) ? '代码在分支，等你决定要不要合入' : '代码已落地，等你点头归档收口';
          sortRank = 1;
        } else if (cardType === 'ops' || /定时|观察|schedule|周健康/i.test(executor + ' ' + title)) {
          kind = 'auto_timer';
          const md = shortMD(nextCheck);
          stageLabel = md ? `到点自动复查 ${md}` : '定时自动观察';
          nextHint = '时间节点到了自动推进，不用手动催';
          sortRank = 3;
        } else {
          kind = 'team_auto';
          stageLabel = '团队推进中';
          nextHint = '小助手正在做，完成后小鲸鱼自动报喜';
          sortRank = 2;
        }

        tasks.push({
          file,
          title: title.slice(0, 60),
          status: stageLabel,
          kind,
          ageText,
          nextHint,
          sortRank,
        });
      } catch {}
    }
    tasks.sort((a, b) => a.sortRank - b.sortRank);
  } catch {}

  // 3. 读取 docs/项目记忆/现状.md 首条摘要
  try {
    const raw = stripBom(fs.readFileSync(path.join(root, 'docs', '项目记忆', '现状.md'), 'utf8'));
    const updated = (raw.match(/(?:最后更新|更新时间|校准)[^\r\n]*/) || [])[0] || '';
    statusLine = updated.replace(/^[>\s*-]+/, '').trim().slice(0, 90);
  } catch {}

  return {
    ok: fs.existsSync(root),
    projectDir: root,
    decisions,
    tasks,
    statusLine,
  };
}

function readWorkerStats(statsPath, opts = {}) {
  const file = statsPath || opts.statsPath || process.env.WHALE_STATS_PATH || DEFAULT_STATS_PATH;
  try {
    const raw = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    return raw && typeof raw === 'object' && raw.workers ? raw.workers : {};
  } catch {
    return {};
  }
}

function readPersonas(personasPath) {
  const file = personasPath || process.env.WHALE_PERSONAS_PATH || DEFAULT_PERSONAS_PATH;
  try {
    const raw = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

function readReleaseManifest(releasePath, opts = {}) {
  const file = releasePath || opts.releasePath || process.env.WHALE_RELEASE_PATH || DEFAULT_RELEASE_PATH;
  try {
    const raw = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

function readWorkerStatsFull(statsPath, opts = {}) {
  const file = statsPath || opts.statsPath || process.env.WHALE_STATS_PATH || DEFAULT_STATS_PATH;
  try {
    const raw = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    if (!raw || typeof raw !== 'object') return { lead: null, workers: {} };
    return {
      lead: raw.lead && typeof raw.lead === 'object' ? raw.lead : null,
      workers: raw.workers && typeof raw.workers === 'object' ? raw.workers : {},
    };
  } catch {
    return { lead: null, workers: {} };
  }
}

let sessionsCache = { at: 0, bySlot: {} };

/** 清洗会话标题：去掉过长路径前缀，限制长度让人一眼看懂在改什么 */
function cleanSessionTitle(rawTitle) {
  let s = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[A-Za-z]:\\[^\s]+/, '').trim();
  if (!s || /^New session/i.test(s)) return '未命名会话';
  return s.length > 28 ? s.slice(0, 27) + '…' : s;
}

/**
 * 异步读取本地 opencode 热会话列表并按工位（slot-1..6）归类，缓存 20 秒。
 * 超过 7 天的自动收纳隐藏，24 小时内标为热会话（hot），超过 24 小时标为冷却（cold）。
 */
function readWorkerSessions(projectDir, opts = {}) {
  const now = Date.now();
  if (!opts.force && now - sessionsCache.at < 20000) {
    return Promise.resolve(sessionsCache.bySlot);
  }
  const cwd = projectDir || opts.projectDir || process.env.WHALE_PROJECT_DIR || DEFAULT_PROJECT_DIR;
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const file = isWin ? 'cmd.exe' : 'opencode';
    const args = isWin
      ? ['/d', '/s', '/c', 'opencode session list --format json -n 40']
      : ['session', 'list', '--format', 'json', '-n', '40'];
    try {
      execFile(
        file,
        args,
        { cwd, timeout: 8000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
        (err, stdout) => {
          if (err || !stdout) {
            resolve(sessionsCache.bySlot);
            return;
          }
          try {
            const start = stdout.indexOf('[');
            const list = JSON.parse(start >= 0 ? stdout.slice(start) : stdout);
            const bySlot = {};
            const nowMs = Date.now();
            const ONE_DAY = 24 * 3600 * 1000;
            for (const item of Array.isArray(list) ? list : []) {
              const dir = String(item && item.directory ? item.directory : '');
              const m = dir.match(/[\\/](slot-\d+)$/i);
              if (!m) continue;
              const slotKey = m[1].toLowerCase();
              const updated = Number(item.updated || item.created || 0);
              if (!bySlot[slotKey]) bySlot[slotKey] = [];
              if (bySlot[slotKey].length >= 20) continue; // 保留最多 20 条，由前端简洁/完整开关控制展示
              bySlot[slotKey].push({
                id: String(item.id || ''),
                title: cleanSessionTitle(item.title),
                updated,
                hot: !updated || (nowMs - updated < ONE_DAY),
              });
            }
            sessionsCache = { at: Date.now(), bySlot };
            resolve(bySlot);
          } catch {
            resolve(sessionsCache.bySlot);
          }
        },
      );
    } catch {
      resolve(sessionsCache.bySlot);
    }
  });
}

let briefCache = { at: 0, data: null };

/**
 * 读取今日战报：今日提交亮点 + 测试站领先正式站提交数（缓存 30 秒）。
 */
function readDailyBrief(projectDir, opts = {}) {
  const now = Date.now();
  if (!opts.force && briefCache.data && now - briefCache.at < 30000) {
    return Promise.resolve(briefCache.data);
  }
  const cwd = projectDir || opts.projectDir || process.env.WHALE_PROJECT_DIR || DEFAULT_PROJECT_DIR;
  return new Promise((resolve) => {
    const todayStr = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD 本地日期
    execFile(
      'git',
      ['log', '--no-merges', '--since', todayStr + ' 00:00:00', '--format=%h|%s', '-n', '15'],
      { cwd, timeout: 4000, windowsHide: true },
      (err1, out1) => {
        const commits = [];
        if (!err1 && out1) {
          for (const line of out1.split(/\r?\n/)) {
            const idx = line.indexOf('|');
            if (idx <= 0) continue;
            const sha = line.slice(0, idx).trim();
            const msg = line.slice(idx + 1).trim();
            if (!msg) continue;
            commits.push({ sha, msg });
          }
        }
        execFile(
          'git',
          ['rev-list', '--count', '--no-merges', 'origin/release..HEAD', '--', 'src/', 'functions/', 'index.html', 'public/'],
          { cwd, timeout: 4000, windowsHide: true },
          (err2, out2) => {
            const aheadRelease = !err2 && out2 ? (parseInt(out2.trim(), 10) || 0) : null;
            execFile(
              'git',
              ['rev-list', '--count', '--no-merges', 'origin/release..HEAD'],
              { cwd, timeout: 4000, windowsHide: true },
              (err3, out3) => {
                const aheadTotal = !err3 && out3 ? (parseInt(out3.trim(), 10) || 0) : aheadRelease;
                const data = { day: todayStr, commits, aheadRelease, aheadTotal };
                briefCache = { at: Date.now(), data };
                resolve(data);
              },
            );
          },
        );
      },
    );
  });
}

/* ------------------------------------------------------------------ */
/* 聚合快照（供 Electron 主进程 / 自测使用）                             */
/* ------------------------------------------------------------------ */

async function getSnapshot(opts = {}) {
  const key = getAuthKey(opts.authPath);
  const [usage, today] = await Promise.all([
    key ? fetchUsagePercentages(key, opts) : Promise.resolve(null),
    key ? fetchTodayUsage(key, opts) : Promise.resolve(null),
  ]);
  const workstation = readWorkstationState(opts.statePath, opts);
  const latestEvent = readLatestEvent(opts.eventsPath, opts);
  return {
    updatedAt: new Date().toISOString(),
    hasKey: Boolean(key),
    usage,
    today,
    workstation,
    latestEvent,
  };
}

module.exports = {
  USAGE_URL,
  EXPORT_URL,
  DEFAULT_STATE_PATH,
  DEFAULT_EVENTS_PATH,
  DEFAULT_STATS_PATH,
  DEFAULT_RELEASE_PATH,
  DEFAULT_PROJECT_DIR,
  DEFAULT_PERSONAS_PATH,
  stripBom,
  parseAuthKey,
  getAuthKey,
  parseCsvRows,
  parseOpenCodeUsageCsv,
  summarizeUsageDay,
  utcDay,
  normalizeDay,
  extractUsagePercentages,
  fetchUsagePercentages,
  fetchTodayUsage,
  summarizeWorkstation,
  readWorkstationState,
  readLatestEvent,
  readWorkbenchSummary,
  readPersonas,
  readReleaseManifest,
  readWorkerStats,
  readWorkerStatsFull,
  readWorkerSessions,
  readDailyBrief,
  getSnapshot,
};
