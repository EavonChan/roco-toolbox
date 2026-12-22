#!/usr/bin/env node
/**
 * 开工包 / 任务看板生成器（T-20261220-01，2026-12-20）。
 *
 * 单一来源：docs/任务卡/*.md（frontmatter + 正文「## 下一步 / ## 未决 / ## 验收」）、
 * docs/待决策.md 的 Markdown 表、docs/项目记忆/现状.md、docs/项目记忆/决策.md。
 * 生成物（视图，不反向改源文件）：
 *   docs/项目记忆/开工包.md   —— 一页开工入口（≤150 行，目标 ≤8k token 粗估 chars/2.2）
 *   docs/项目记忆/任务看板.md —— 全部任务卡按状态/priority 排序
 *
 * 用法：
 *   node tools/boot-pack.mjs                 写入两份生成物
 *   node tools/boot-pack.mjs --check         只比较不写；新鲜 exit 0，过期/缺失 exit 1
 *   node tools/boot-pack.mjs --root <dir>    指定项目根目录（默认：本脚本所在仓库根）
 *   node tools/boot-pack.mjs --json          机器可读 JSON 输出（不打印人类摘要）
 *   node tools/boot-pack.mjs --stdout        不写文件，把开工包 Markdown 打到 stdout
 *   node tools/boot-pack.mjs --stdout --json 不写文件，JSON 内含两份生成物全文
 *
 * 约束：零第三方依赖（Node ESM，>=22）；UTF-8 无 BOM；输出统一 LF；
 * 读取/比较先剥 BOM、CRLF→LF（避免 Windows 换行导致 --check 误报）；
 * 缺失输入给空状态；非法/缺字段任务卡保留并警告（⚠），不静默丢卡、不伪造状态；
 * 只有写模式会创建输出目录。`--check` 只比较、不写任何文件。
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const REL = Object.freeze({
  taskDir: 'docs/任务卡',
  pending: 'docs/待决策.md',
  snapshot: 'docs/项目记忆/现状.md',
  decisions: 'docs/项目记忆/决策.md',
  bootPack: 'docs/项目记忆/开工包.md',
  taskBoard: 'docs/项目记忆/任务看板.md',
});

export const MAX_BOOT_PACK_LINES = 150;
export const TARGET_TOKENS = 8000;
export const TOKEN_DIVISOR = 2.2;

/** 状态机（lead 维护）：intake → ready → running → review → done；旁路 blocked / cancelled。 */
export const VALID_STATES = Object.freeze([
  'intake',
  'ready',
  'running',
  'review',
  'blocked',
  'done',
  'cancelled',
]);
const VALID_STATE_SET = new Set(VALID_STATES);
/** 看板展示顺序：在跑 → 复核 → 阻塞 → 待办 → 非法状态 → 已收口。 */
const STATE_RANK = new Map([
  ['running', 0],
  ['review', 1],
  ['blocked', 2],
  ['ready', 3],
  ['intake', 4],
  ['done', 6],
  ['cancelled', 7],
]);
const INVALID_STATE_RANK = 5;
const TERMINAL_STATES = new Set(['done', 'cancelled']);

const REQUIRED_FIELDS = [
  'id',
  'title',
  'state',
  'priority',
  'owner',
  'executor',
  'next_check',
  'acceptance',
];
const FIELD_LABEL = {
  id: 'id',
  title: 'title',
  state: 'state',
  priority: 'priority',
  owner: 'owner',
  executor: 'executor',
  next_check: 'next_check',
  acceptance: 'acceptance/验收命令',
};

export const RECAP_QUESTIONS = [
  '当前基线是什么？今天必须守住什么？',
  '现在哪几个任务在跑？各自的下一步/卡点是什么？',
  '哪些事等用户拍板，推荐是什么？',
  '最近最重要的决定/被否方案是什么？',
  '我接到的任务卡是哪张，验收命令是什么？',
  '我的写入白名单和禁止项是什么？',
  '完成后交给谁、回执放哪、什么情况必须停？',
];

export const USAGE = [
  '用法：node tools/boot-pack.mjs [选项]',
  '',
  '从 docs/任务卡/*.md、docs/待决策.md、docs/项目记忆/现状.md、docs/项目记忆/决策.md',
  '生成 docs/项目记忆/开工包.md（≤150 行）与 docs/项目记忆/任务看板.md。',
  '',
  '选项：',
  '  --check          只比较不写文件；新鲜 exit 0，过期/缺失 exit 1',
  '  --root <dir>     项目根目录（默认：本脚本所在仓库根）',
  '  --json           输出机器可读 JSON（不打印人类摘要）',
  '  --stdout         不写文件，把开工包 Markdown 打到 stdout',
  '                   （与 --json 同用：JSON 内含两份生成物全文）',
  '  -h, --help       显示本帮助',
  '',
  '退出码：0 成功/新鲜；1 --check 发现过期或缺失；2 用法错误或读写失败。',
].join('\n');

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

/** 规范换行 + 剥 BOM：读取、比较、解析统一走这里。 */
export function normalizeText(text) {
  return String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
}

export function estimateTokens(text) {
  return Math.round(String(text ?? '').length / TOKEN_DIVISOR);
}

export function countLines(text) {
  const s = String(text ?? '');
  if (s === '') return 0;
  const n = s.split('\n').length;
  return s.endsWith('\n') ? n - 1 : n;
}

function cmpText(a, b) {
  const x = String(a ?? '');
  const y = String(b ?? '');
  return x < y ? -1 : x > y ? 1 : 0;
}

function stripControls(text) {
  return String(text ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/** 压成单行并去掉 md 的列表标记/加粗（保留行内代码）。 */
export function cleanInline(text) {
  return stripControls(
    String(text ?? '')
      .replace(/^\s*>\s?/, '')
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/^\s*\[[ xX]\]\s+/, '')
      .replace(/\*\*|__/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

/** 截断到 max 个字符（按码点），被截时补 …。 */
export function clip(text, max = 80) {
  const s = cleanInline(text);
  const chars = Array.from(s);
  if (chars.length <= max) return s;
  return `${chars.slice(0, Math.max(0, max - 1)).join('')}…`;
}

/** Markdown 表格单元格转义。 */
function cell(text, max = Infinity) {
  let s = stripControls(String(text ?? ''))
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|');
  if (Number.isFinite(max)) {
    const chars = Array.from(s);
    if (chars.length > max) s = `${chars.slice(0, Math.max(0, max - 1)).join('')}…`;
  }
  return s;
}

function isMissingRaw(value) {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value)) return value.length === 0;
  const s = String(value).trim();
  return s === '' || /^(?:null|~|无)$/i.test(s);
}

function scalar(value) {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.join(', ');
  return String(value).trim();
}

// ---------------------------------------------------------------------------
// 任务卡：frontmatter 子集 + 正文兜底
// ---------------------------------------------------------------------------

/**
 * 解析任务卡 frontmatter（简单 YAML 子集：`key: value`、引号标量、行内数组）。
 * 不剥行内 `#`：本仓库标题里会出现 “PR #141”（`#` 前有空格），按数据保留。
 */
export function parseFrontmatter(raw) {
  const text = normalizeText(raw);
  const lines = text.split('\n');
  const empty = { data: {}, body: text, hasFrontmatter: false, closed: false };
  if (lines.length === 0 || lines[0].trim() !== '---') return empty;
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    const t = lines[i].trim();
    if (t === '---' || t === '...') {
      end = i;
      break;
    }
  }
  if (end < 0) return empty;
  const data = Object.create(null);
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    const rawValue = m[2].trim();
    let value = rawValue;
    if (rawValue.startsWith('"')) {
      const quoted = rawValue.match(/^"(?:[^"\\]|\\.)*"$/);
      if (quoted) {
        try {
          value = JSON.parse(rawValue);
        } catch {
          value = rawValue.slice(1, -1).replace(/\\"/g, '"');
        }
      } else {
        value = rawValue.replace(/^"/, '').replace(/"\s*$/, '');
      }
    } else if (rawValue.startsWith("'") && rawValue.endsWith("'") && rawValue.length >= 2) {
      value = rawValue.slice(1, -1).replace(/''/g, "'");
    } else if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      value = rawValue
        .slice(1, -1)
        .split(',')
        .map((part) => part.trim().replace(/^(['"])(.*)\1$/, '$2'))
        .filter((part) => part !== '');
    }
    data[key] = value;
  }
  return {
    data,
    body: lines.slice(end + 1).join('\n'),
    hasFrontmatter: true,
    closed: true,
  };
}

/** 取一个 `## 标题` 段的正文行（到下一个同级或更高级标题为止）；找不到返回 null。 */
export function extractSection(body, headingPattern) {
  const lines = normalizeText(body).split('\n');
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^(#{1,6})\s+(.*)$/);
    if (m && headingPattern.test(m[2].trim())) {
      start = i;
      level = m[1].length;
      break;
    }
  }
  if (start < 0) return null;
  const out = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const m = lines[i].match(/^(#{1,6})\s+/);
    if (m && m[1].length <= level) break;
    out.push(lines[i]);
  }
  return out;
}

function firstSectionText(sectionLines) {
  if (!sectionLines) return '';
  let inFence = false;
  for (const raw of sectionLines) {
    const t = raw.trim();
    if (!t) continue;
    if (/^`{3,}|^~{3,}/.test(t)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      if (t.length > 0) return cleanInline(t);
      continue;
    }
    if (/^#{1,6}\s+/.test(t)) continue;
    if (/^\|?\s*:?-{2,}/.test(t)) continue;
    if (/^<!--.*-->$/.test(t)) continue;
    return cleanInline(t);
  }
  return '';
}

function looksLikeNone(text) {
  return /^无(?:$|[；;。，,（(、/\s])/.test(cleanInline(text));
}

/** 下一步：正文「## 下一步」首条 → 「## 未决」首条（非“无”）→ acceptance → 正文验收段。 */
export function extractNextStep(body, acceptance) {
  const nextText = firstSectionText(extractSection(body, /^下一步/));
  if (nextText && !looksLikeNone(nextText)) return { text: nextText, source: '下一步' };
  const unresolvedText = firstSectionText(extractSection(body, /^未决/));
  if (unresolvedText && !looksLikeNone(unresolvedText)) {
    return { text: unresolvedText, source: '未决' };
  }
  // 验收兜底：frontmatter 的 acceptance 常只是验收文档指针；正文「## 验收…」往往写着
  // 可执行的完成标准（命令/复核项）。两者都有时合并（正文已含指针则不重复），避免“只剩指针”。
  const pointer = isMissingRaw(acceptance) ? '' : scalar(acceptance);
  const bodyAcceptance = firstSectionText(extractSection(body, /^验收/));
  if (pointer && bodyAcceptance) {
    const merged = bodyAcceptance.includes(pointer) ? bodyAcceptance : `${pointer}；${bodyAcceptance}`;
    return { text: `验收：${merged}`, source: 'acceptance' };
  }
  if (pointer) return { text: `验收：${pointer}`, source: 'acceptance' };
  if (bodyAcceptance) return { text: `验收：${bodyAcceptance}`, source: '验收段' };
  return { text: '待补：下一步/验收（见任务卡）', source: 'none' };
}

function firstHeading(body) {
  const m = normalizeText(body).match(/^#\s+(.+)$/m);
  return m ? cleanInline(m[1]) : '';
}

/** 解析单张任务卡；非法/缺字段也返回卡对象（issues 列出问题），绝不丢卡。 */
export function parseTaskCard(raw, fileName = 'T-未知.md') {
  const text = normalizeText(raw);
  const fm = parseFrontmatter(text);
  const data = fm.data;
  const fallbackId = fileName.replace(/\.md$/i, '');
  const issues = [];
  if (!fm.hasFrontmatter) issues.push('缺 YAML frontmatter（或未闭合），按正文/文件名兜底');

  const missing = {};
  const rawFields = {};
  for (const field of REQUIRED_FIELDS) rawFields[field] = data[field];

  // acceptance 可由正文「## 验收」兜底（S 轻卡允许验收命令写在正文）。
  let acceptance = scalar(data.acceptance);
  if (isMissingRaw(data.acceptance)) {
    const bodyAcceptance = firstSectionText(extractSection(fm.body, /^验收/));
    if (bodyAcceptance) acceptance = bodyAcceptance;
  }
  rawFields.acceptance = acceptance;

  for (const field of REQUIRED_FIELDS) {
    if (isMissingRaw(rawFields[field])) missing[field] = true;
  }

  const id = isMissingRaw(data.id) ? fallbackId : scalar(data.id);
  const heading = firstHeading(fm.body);
  const title = isMissingRaw(data.title) ? heading || fallbackId : scalar(data.title);
  const state = isMissingRaw(data.state) ? '' : scalar(data.state);
  const priority = isMissingRaw(data.priority) ? '' : scalar(data.priority);

  if (missing.id) issues.push(`缺 id（暂用文件名 ${fallbackId}）`);
  if (missing.title) issues.push(`缺 title（暂用${heading ? '正文标题' : '文件名'}）`);
  if (missing.state) issues.push('缺 state');
  else if (!VALID_STATE_SET.has(state)) {
    issues.push(`非法 state「${state}」（允许：${VALID_STATES.join('/')}）`);
  }
  if (missing.priority) issues.push('缺 priority');
  else if (!/^P\d+$/.test(priority)) issues.push(`priority 可疑「${priority}」（建议 P0–P3）`);
  for (const field of ['owner', 'executor']) {
    if (missing[field]) issues.push(`缺 ${field}`);
  }
  if (missing.next_check) issues.push('缺 next_check');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(scalar(data.next_check))) {
    issues.push(`next_check 格式可疑「${scalar(data.next_check)}」（应为 YYYY-MM-DD）`);
  }
  if (missing.acceptance) issues.push('缺 acceptance/验收命令');

  const nextStep = extractNextStep(fm.body, acceptance);
  return {
    file: fileName,
    relPath: `${REL.taskDir}/${fileName}`,
    id,
    title,
    state,
    priority,
    owner: missing.owner ? '' : scalar(data.owner),
    executor: missing.executor ? '' : scalar(data.executor),
    next_check: missing.next_check ? '' : scalar(data.next_check),
    updated: scalar(data.updated),
    acceptance,
    effectiveAcceptance: acceptance,
    branch: scalar(data.branch),
    nextStep,
    missing,
    issues,
    invalid: issues.length > 0,
    hasFrontmatter: fm.hasFrontmatter,
  };
}

export function stateRank(card) {
  if (VALID_STATE_SET.has(card.state)) return STATE_RANK.get(card.state);
  return INVALID_STATE_RANK;
}

function priorityRank(priority) {
  const m = String(priority ?? '').match(/^P(\d+)$/);
  return m ? Number(m[1]) : 99;
}

/** 任务卡排序：状态（在跑→复核→阻塞→待办→非法→完成→取消）→ priority → next_check → id。 */
export function compareCards(a, b) {
  return (
    stateRank(a) - stateRank(b) ||
    priorityRank(a.priority) - priorityRank(b.priority) ||
    cmpText(a.next_check || '9999-99-99', b.next_check || '9999-99-99') ||
    cmpText(a.id, b.id) ||
    cmpText(a.file, b.file)
  );
}

export function displayId(card) {
  return card.missing.id ? `${card.id}（⚠缺 id）` : card.id;
}

export function displayState(card) {
  if (card.missing.state || !card.state) return '⚠缺失';
  return VALID_STATE_SET.has(card.state) ? card.state : `${card.state}（⚠非法）`;
}

function displayField(card, field) {
  if (card.missing[field]) {
    // title 有正文标题/文件名兜底：保留可读标题，同时明确标 ⚠缺失（不伪造 frontmatter）。
    if (field === 'title') return `⚠缺失（暂用：${card.title}）`;
    return '⚠缺失';
  }
  return card[field];
}

function isActiveCard(card) {
  return !TERMINAL_STATES.has(card.state);
}

function warningLines(cards) {
  return cards
    .filter((card) => card.issues.length > 0)
    .map((card) => `${card.relPath}（${card.id}）：${card.issues.join('；')}`);
}

function summarize(cards, warnings) {
  const counts = {
    running: 0,
    ready: 0,
    intake: 0,
    review: 0,
    blocked: 0,
    done: 0,
    cancelled: 0,
    invalidState: 0,
  };
  for (const card of cards) {
    if (VALID_STATE_SET.has(card.state)) counts[card.state] += 1;
    else counts.invalidState += 1;
  }
  return {
    total: cards.length,
    running: counts.running,
    ready: counts.ready,
    intake: counts.intake,
    todo: counts.ready + counts.intake,
    review: counts.review,
    blocked: counts.blocked,
    done: counts.done,
    cancelled: counts.cancelled,
    invalidState: counts.invalidState,
    warningCards: cards.filter((card) => card.invalid).length,
    warningCount: warnings.length,
  };
}

function summaryLine(summary) {
  return (
    `状态摘要：在跑 ${summary.running} · 待办 ${summary.todo} · 复核 ${summary.review}` +
    ` · 阻塞 ${summary.blocked} · 完成 ${summary.done} · 取消 ${summary.cancelled}` +
    ` · 状态非法 ${summary.invalidState} · 合计 ${summary.total}` +
    ` · 数据警告 ${summary.warningCards} 张（待办=ready+intake）`
  );
}

// ---------------------------------------------------------------------------
// docs/待决策.md：Markdown 表 → open 项
// ---------------------------------------------------------------------------

const DECISION_ID_RE = /^[A-Z]{1,8}-[A-Za-z0-9][A-Za-z0-9-]*$/;

function headerField(header) {
  const h = String(header ?? '').replace(/\s+/g, '');
  if (/^(编号|ID|id|序号|#)$/.test(h)) return 'id';
  if (/日期|date/i.test(h)) return 'date';
  // 先判「选项」：模板列名是「选项（推荐第一）」，里面含“推荐”二字，不能被误判成建议列。
  if (/选项|可选方案|候选|options?/i.test(h)) return 'options';
  if (/我的建议|建议|推荐|suggestion|recommend/i.test(h)) return 'suggestion';
  if (/等谁|等.*天数|天数|wait/i.test(h)) return 'wait';
  if (/影响|后果|impact/i.test(h)) return 'impact';
  if (/状态|status/i.test(h)) return 'status';
  if (/结论|conclusion/i.test(h)) return 'conclusion';
  if (/问题|一句话|事项|标题|内容|描述|question|title/i.test(h)) return 'question';
  return '';
}

/** 判定待决策状态：open（🔵/🟡/⚪/open/待定…） / closed（🟢/已关闭…） / unknown。 */
export function classifyDecisionStatus(rawStatus, fallbackText = '') {
  const candidates = [String(rawStatus ?? ''), String(fallbackText ?? '')];
  for (const text of candidates) {
    if (!text) continue;
    if (/🔵|🟡|⚪/.test(text)) return 'open';
    if (/🟢/.test(text)) return 'closed';
  }
  const text = candidates.filter(Boolean).join(' ');
  if (!text) return 'unknown';
  if (/(?:^|[^A-Za-z])(?:open|pending|todo|doing)(?:$|[^A-Za-z])/i.test(text)) return 'open';
  if (/(?:已关闭|已定|已拍板|已执行|已完成|已清|已补|已发|已归档|作废|closed|resolved|done)/i.test(text)) {
    return 'closed';
  }
  if (/(?:进行中|待回传|等你|待.{0,3}拍板|等待.{0,3}决定|未决|待定|待答|待确认|open)/.test(text)) {
    return 'open';
  }
  return 'unknown';
}

/**
 * 解析待决策表。兼容：
 *  - 多张表、各表表头不同（编号/问题/我的建议/选项/状态；模板的 日期/一句话问题/…）；
 *  - 同一行被写成两条（`… || Q-109 | …`，真实文件 12-13 节有这种脏行）；
 *  - 同一编号多次出现（后出现的状态覆盖先前，例如 Q-111 先 open 后 closed）；
 *  - 状态列缺失时，从其它单元格的 🔵/🟡/⚪/🟢 等标记兜底判定。
 */
export function parseDecisionTable(raw) {
  const lines = normalizeText(raw).split('\n');
  const byId = new Map();
  const order = [];
  let headers = null;
  for (let lineNo = 0; lineNo < lines.length; lineNo += 1) {
    const t = lines[lineNo].trim();
    if (!t.startsWith('|')) {
      if (t !== '') headers = null;
      continue;
    }
    const cells = t
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.length === 0) continue;
    if (cells.every((c) => c === '' || /^:?-{2,}:?$/.test(c))) continue;
    if (cells.some((c) => /^(编号|ID)$/i.test(c)) && !cells.some((c) => DECISION_ID_RE.test(c))) {
      headers = cells;
      continue;
    }
    if (!headers) continue;
    const idCol = headers.findIndex((h) => headerField(h) === 'id');
    if (idCol < 0) continue;
    const records = [];
    let current = null;
    for (let i = 0; i < cells.length; i += 1) {
      const c = cells[i];
      if (DECISION_ID_RE.test(c)) {
        if (current) records.push(current);
        current = { start: i, cells: [c] };
      } else if (current) {
        current.cells.push(c);
      }
    }
    if (current) records.push(current);
    for (const rec of records) {
      const record = {
        id: rec.cells[0],
        date: '',
        question: '',
        options: '',
        suggestion: '',
        impact: '',
        wait: '',
        status: '',
        conclusion: '',
      };
      for (let j = 1; j < rec.cells.length; j += 1) {
        const header = headers[idCol + j] ?? '';
        const field = headerField(header);
        if (!field || field === 'id') continue;
        const cleaned = cleanInline(rec.cells[j]);
        if (record[field]) record[field] = `${record[field]} / ${cleaned}`;
        else record[field] = cleaned;
      }
      const joined = rec.cells.join(' ');
      const kind = classifyDecisionStatus(record.status || record.conclusion, joined);
      record.statusKind = kind;
      record.line = lineNo + 1;
      if (!byId.has(record.id)) order.push(record.id);
      byId.set(record.id, record); // 后者覆盖前者（关闭项覆盖早期 open）
    }
  }
  return order.map((id) => byId.get(id));
}

// ---------------------------------------------------------------------------
// docs/项目记忆/决策.md：按日期标题取最近几条
// ---------------------------------------------------------------------------

function extractLabeledEntry(entryLines, keywords) {
  for (const raw of entryLines) {
    const t = raw.trim();
    if (!/^(?:[-*+]|\d+[.)])\s+/.test(t)) continue;
    const text = cleanInline(t);
    if (keywords.some((k) => text.includes(k))) return text;
  }
  return '';
}

function extractReasonEntries(entryLines) {
  const parts = [];
  for (const raw of entryLines) {
    const t = raw.trim();
    if (!/^(?:[-*+]|\d+[.)])\s+/.test(t)) continue;
    const text = cleanInline(t);
    if (!/(?:替代|被否|为什么)/.test(text)) continue;
    if (!parts.includes(text)) parts.push(text);
  }
  return parts.join('；');
}

/** 解析决策记录：`## YYYY-MM-DD HH:MM · 标题`，按日期/时间倒序（与文件内实际顺序无关）。 */
export function parseDecisionLog(raw) {
  const lines = normalizeText(raw).split('\n');
  const headingRe = /^##\s+(\d{4}-\d{2}-\d{2})(?:\s+([0-9]{1,2}:[0-9xX]{1,2}(?::[0-9xX]{1,2})?))?\s*(?:[·\-—:：]\s*)?(.*)$/;
  const entries = [];
  let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const h = line.match(/^##\s+(.*)$/);
    if (h) {
      if (current) entries.push(current);
      current = null;
      const m = line.match(headingRe);
      if (m) {
        current = {
          date: m[1],
          time: m[2] || '',
          title: cleanInline(m[3] || ''),
          lines: [],
          index: i,
        };
      }
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) entries.push(current);
  const parsed = entries.map((entry) => {
    const decision = extractLabeledEntry(entry.lines, ['决定']) || entry.title;
    const reason = extractReasonEntries(entry.lines) || '详见 决策.md';
    const timeKey = entry.time ? entry.time.replace(/[xX]/g, '0') : '00:00';
    return {
      date: entry.date,
      time: entry.time,
      title: entry.title,
      decision,
      reason,
      sortKey: `${entry.date} ${timeKey}`,
      index: entry.index,
    };
  });
  parsed.sort((a, b) => cmpText(b.sortKey, a.sortKey) || b.index - a.index);
  return parsed;
}

// ---------------------------------------------------------------------------
// docs/项目记忆/现状.md：只取快照头几段/一句话
// ---------------------------------------------------------------------------

function snapshotSectionItems(sectionLines) {
  const items = [];
  let inFence = false;
  for (const raw of sectionLines) {
    const t = raw.trim();
    if (!t) continue;
    if (/^`{3,}|^~{3,}/.test(t)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (/^<!--.*-->$/.test(t)) continue;
    if (/^\|?\s*:?-{2,}/.test(t)) continue;
    if (t.startsWith('|')) {
      const cells = t
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => cleanInline(c));
      if (cells.every((c) => c === '')) continue;
      if (/^(项|项目|指标)$/.test(cells[0]) && /^(值|状态)$/.test(cells[1] ?? '')) continue;
      if (cells.length === 1) items.push(cells[0]);
      else if (cells.length === 2) items.push(`${cells[0]}：${cells[1]}`);
      else items.push(`${cells[0]}：${cells.slice(1).filter(Boolean).join('｜')}`);
      continue;
    }
    if (/^#{1,6}\s+/.test(t)) {
      items.push(cleanInline(t.replace(/^#{1,6}\s+/, '')));
      continue;
    }
    const cleaned = cleanInline(t);
    if (cleaned) items.push(cleaned);
  }
  return items.filter(Boolean);
}

/** 只取真正的列表 bullet（- / * / + / 1.）；跳过空行、围栏代码、占位“无”。 */
function snapshotBulletItems(sectionLines) {
  const items = [];
  let inFence = false;
  for (const raw of sectionLines) {
    const t = raw.trim();
    if (!t) continue;
    if (/^`{3,}|^~{3,}/.test(t)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = t.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (!m) continue;
    const cleaned = cleanInline(m[1]);
    if (!cleaned || /^(?:无|—|--|暂无|N\/A|none)$/i.test(cleaned)) continue;
    items.push(cleaned);
  }
  return items;
}

/** 现状.md 基线节标题打分：版本/基线 > 分支 > 环境；同分取文件里靠前的。 */
function baselineSectionScore(title) {
  let score = 0;
  if (/版本/.test(title)) score += 3;
  if (/基线/.test(title)) score += 3;
  if (/分支/.test(title)) score += 2;
  if (/环境/.test(title)) score += 1;
  return score;
}

function emptySnapshot(missing, empty) {
  return {
    missing,
    empty,
    title: '',
    updated: '',
    sectionTitle: '',
    items: [],
    oneLiner: '',
    baselineTitle: '',
    baselineItems: [],
    recentSummaryTitle: '',
    recentSummaryItems: [],
  };
}

/**
 * 提取现状快照：标题/最后更新/第一段小节条目/一句话（不整篇照抄）；
 * 另取「版本/分支/环境/基线」节至多 4 条 bullet、「最近决定/最近决定摘要」节至多 5 条 bullet。
 * bullet 原文可保留至 220 字（渲染时 clip），不整节复制。
 */
export function parseSnapshot(raw) {
  if (raw === null || raw === undefined) return emptySnapshot(true, false);
  const text = normalizeText(raw);
  if (!text.trim()) return emptySnapshot(false, true);
  const lines = text.split('\n');
  const h1 = lines.find((l) => /^#\s+/.test(l));
  const title = h1 ? cleanInline(h1.replace(/^#\s+/, '')) : '';
  let updated = '';
  for (let i = 0; i < Math.min(lines.length, 80); i += 1) {
    const m = lines[i].match(/最后更新[：:]\s*(.+)$/);
    if (m) {
      updated = cleanInline(m[1]);
      break;
    }
  }
  // 新快照把日期写在 H1 括号里（# 小布助手 · 项目现状快照（2026-12-20 13:25））。
  if (!updated && h1) {
    const m = h1.match(/[（(]\s*(\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?)[^）)]*[）)]/);
    if (m) updated = m[1].trim();
  }
  const h2Indexes = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i])) h2Indexes.push(i);
  }
  const sections = h2Indexes.map((start, k) => ({
    title: cleanInline(lines[start].replace(/^##\s+/, '')),
    lines: lines.slice(start + 1, h2Indexes[k + 1] ?? lines.length),
    start,
  }));
  let sectionTitle = '';
  let sectionLines = [];
  let firstSectionRange = null;
  if (h2Indexes.length > 0) {
    const start = h2Indexes[0];
    const end = h2Indexes[1] ?? lines.length;
    sectionTitle = cleanInline(lines[start].replace(/^##\s+/, ''));
    sectionLines = lines.slice(start + 1, end);
    firstSectionRange = [start, end];
  } else {
    const h1Idx = lines.findIndex((l) => /^#\s+/.test(l));
    sectionLines = lines.slice(h1Idx >= 0 ? h1Idx + 1 : 0);
    firstSectionRange = [h1Idx >= 0 ? h1Idx + 1 : 0, lines.length];
  }
  let items = snapshotSectionItems(sectionLines);
  // 跳过引用的“读法/谁维护”说明，只保留正文；没有条目时退回正文非标题行。
  items = items.filter((item) => !/^(谁维护|读法|目的)[：:]/.test(item));
  if (items.length === 0) {
    items = lines
      .slice(firstSectionRange[0], firstSectionRange[1])
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('>') && !/^#/.test(l))
      .map((l) => cleanInline(l))
      .filter(Boolean);
  }

  // 一句话：优先「这是什么/简介」小节的正文首段，否则全篇第一段正文。
  let oneLiner = '';
  for (let i = 0; i < h2Indexes.length; i += 1) {
    const start = h2Indexes[i];
    if (!/这是什么|是什么|简介|定位|项目介绍/.test(lines[start])) continue;
    const end = h2Indexes[i + 1] ?? lines.length;
    const section = lines.slice(start + 1, end);
    for (let j = 0; j < section.length; j += 1) {
      const raw = section[j];
      const t = raw.trim();
      if (!t || t.startsWith('>') || t.startsWith('|') || /^#{1,6}\s+/.test(t)) {
        if (oneLiner) break;
        continue;
      }
      if (/^`{3,}/.test(t) || /^(?:[-*+]|\d+[.)])\s+/.test(t)) continue;
      // 首段正文可能跨多行（真实现状.md 的「这是什么」即两行），拼到空行/块级标记为止。
      const paragraph = [t];
      while (j + 1 < section.length) {
        const next = section[j + 1].trim();
        if (
          !next ||
          next.startsWith('>') ||
          next.startsWith('|') ||
          next.startsWith('#') ||
          /^`{3,}|^~{3,}/.test(next) ||
          /^(?:[-*+]|\d+[.)])\s+/.test(next)
        ) {
          break;
        }
        paragraph.push(next);
        j += 1;
      }
      const joined = paragraph.reduce((acc, part) => {
        if (!acc) return part;
        const sep = /[A-Za-z0-9]$/.test(acc) && /^[A-Za-z0-9]/.test(part) ? ' ' : '';
        return `${acc}${sep}${part}`;
      }, '');
      const c = cleanInline(joined);
      if (c) {
        oneLiner = c;
        break;
      }
    }
    if (oneLiner) break;
  }
  if (!oneLiner) {
    for (const raw of lines) {
      const t = raw.trim();
      if (!t || t.startsWith('#') || t.startsWith('>') || t.startsWith('|')) continue;
      if (/^`{3,}/.test(t) || /^(?:[-*+]|\d+[.)])\s+/.test(t)) continue;
      const c = cleanInline(t);
      if (c) {
        oneLiner = c;
        break;
      }
    }
  }
  if (!oneLiner && items.length > 0) oneLiner = items[0];

  // 当前基线节：标题含 版本/分支/环境/基线，按得分选最相关的一节，至多 4 条有效 bullet。
  let baselineTitle = '';
  let baselineItems = [];
  let bestScore = 0;
  for (const section of sections) {
    const score = baselineSectionScore(section.title);
    if (score <= bestScore) continue;
    let bullets = snapshotBulletItems(section.lines);
    if (bullets.length === 0) {
      bullets = snapshotSectionItems(section.lines).filter(
        (item) => !/^(?:谁维护|读法|目的)[：:]/.test(item),
      );
    }
    if (bullets.length === 0) continue;
    bestScore = score;
    baselineTitle = section.title;
    baselineItems = bullets.slice(0, 4);
  }

  // 最近决定摘要节：标题含 最近决定 / 最近决定摘要，至多 5 条有效 bullet。
  let recentSummaryTitle = '';
  let recentSummaryItems = [];
  const recentSection = sections.find((section) => /最近决定|最近决定摘要/.test(section.title));
  if (recentSection) {
    let bullets = snapshotBulletItems(recentSection.lines);
    if (bullets.length === 0) {
      bullets = snapshotSectionItems(recentSection.lines).filter(
        (item) => !/^(?:谁维护|读法|目的)[：:]/.test(item),
      );
    }
    recentSummaryTitle = recentSection.title;
    recentSummaryItems = bullets.slice(0, 5);
  }

  return {
    missing: false,
    empty: false,
    title,
    updated,
    sectionTitle,
    items,
    oneLiner,
    baselineTitle,
    baselineItems,
    recentSummaryTitle,
    recentSummaryItems,
  };
}

// ---------------------------------------------------------------------------
// 读取项目源文件
// ---------------------------------------------------------------------------

function readSource(root, rel, warnings) {
  const full = join(root, ...rel.split('/'));
  if (!existsSync(full)) return null;
  try {
    return normalizeText(readFileSync(full, 'utf8'));
  } catch (error) {
    warnings.push(`读取 ${rel} 失败（${error.code || error.message}），按缺失处理`);
    return null;
  }
}

function readProjectName(root, snapshot, warnings) {
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      if (pkg && typeof pkg.productName === 'string' && pkg.productName.trim()) {
        return pkg.productName.trim();
      }
      if (pkg && typeof pkg.name === 'string' && pkg.name.trim()) return pkg.name.trim();
    } catch {
      warnings.push('package.json 解析失败，项目名改用现状标题/目录名');
    }
  }
  const h1 = snapshot.title
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/现状(?:快照)?$/u, '')
    .trim();
  if (h1) return h1;
  return basename(root) || '当前项目';
}

function latestDate(...candidates) {
  let best = '';
  for (const value of candidates) {
    const m = String(value ?? '').match(/\d{4}-\d{2}-\d{2}/);
    if (m && m[0] > best) best = m[0];
  }
  return best;
}

function loadTaskCards(root, warnings) {
  const dir = join(root, ...REL.taskDir.split('/'));
  let names = [];
  try {
    names = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
      .map((entry) => entry.name)
      .sort(cmpText);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
      warnings.push(`读取 ${REL.taskDir}/ 失败（${error.code || error.message}），按空目录处理`);
    }
    return { cards: [], dirExists: false };
  }
  const cards = [];
  for (const name of names) {
    try {
      const raw = readFileSync(join(dir, name), 'utf8');
      cards.push(parseTaskCard(raw, name));
    } catch (error) {
      // 文件存在但读失败：也保留为一张带 ⚠ 的卡，不静默丢。
      const id = name.replace(/\.md$/i, '');
      cards.push({
        file: name,
        relPath: `${REL.taskDir}/${name}`,
        id,
        title: `⚠ 读取失败：${name}`,
        state: '',
        priority: '',
        owner: '',
        executor: '',
        next_check: '',
        updated: '',
        acceptance: '',
        effectiveAcceptance: '',
        branch: '',
        nextStep: { text: '待补：读取失败（见任务卡文件）', source: 'none' },
        missing: {
          id: false,
          title: true,
          state: true,
          priority: true,
          owner: true,
          executor: true,
          next_check: true,
          acceptance: true,
        },
        issues: [`读取失败（${error.code || error.message}）`],
        invalid: true,
        hasFrontmatter: false,
      });
    }
  }
  const seen = new Map();
  for (const card of cards) {
    if (seen.has(card.id)) {
      card.issues.push(`id 重复（与 ${seen.get(card.id)} 同号）`);
      card.invalid = true;
    } else {
      seen.set(card.id, card.file);
    }
  }
  cards.sort(compareCards);
  return { cards, dirExists: true };
}

/** 读取所有源文件，构建内存模型（纯读取，不写文件）。 */
export function loadProject(root = DEFAULT_ROOT) {
  const absRoot = resolve(root);
  const projectWarnings = [];
  const { cards, dirExists } = loadTaskCards(absRoot, projectWarnings);
  const warnings = [...warningLines(cards), ...projectWarnings];

  const pendingRaw = readSource(absRoot, REL.pending, projectWarnings);
  const pendingRecords = pendingRaw === null ? [] : parseDecisionTable(pendingRaw);
  const openDecisions = pendingRecords.filter((record) => record.statusKind === 'open');

  const snapshotRaw = readSource(absRoot, REL.snapshot, warnings);
  const snapshot = parseSnapshot(snapshotRaw);

  const decisionsRaw = readSource(absRoot, REL.decisions, warnings);
  const decisionEntries = decisionsRaw === null ? [] : parseDecisionLog(decisionsRaw);

  const projectName = readProjectName(absRoot, snapshot, warnings);
  if (projectWarnings.length > 0) warnings.push(...projectWarnings.filter((w) => !warnings.includes(w)));

  const summary = summarize(cards, warnings);
  // 复查日可能在未来，生成视图日期只追踪已有记录。
  const date = latestDate(
    ...cards.map((card) => card.updated),
    ...decisionEntries.map((entry) => entry.date),
    snapshot.updated,
  );
  return {
    root: absRoot,
    projectName,
    date,
    cards,
    taskDirExists: dirExists,
    warnings,
    summary,
    pending: { rawAvailable: pendingRaw !== null, records: pendingRecords },
    openDecisions,
    decisions: { rawAvailable: decisionsRaw !== null, entries: decisionEntries },
    snapshot,
  };
}

// ---------------------------------------------------------------------------
// 渲染：任务看板
// ---------------------------------------------------------------------------

const TABLE_HEAD = '| 卡 ID | 标题 | 状态 | owner | executor | next_check | 下一步 |';
const TABLE_SEP = '|---|---|---|---|---|---|---|';

function renderCardRow(card) {
  const row = [
    cell(displayId(card), 44),
    cell(displayField(card, 'title'), 100),
    cell(displayState(card), 36),
    cell(displayField(card, 'owner'), 60),
    cell(displayField(card, 'executor'), 120),
    cell(displayField(card, 'next_check'), 24),
    cell(card.nextStep.text, 140),
  ];
  return `| ${row.join(' | ')} |`;
}

/** 任务看板：所有任务卡按状态/priority 排序（不截断、不丢卡）。 */
export function renderTaskBoard(model) {
  const lines = [];
  lines.push(`# 任务看板 · ${model.projectName}${model.date ? ` · ${model.date}` : ''}`);
  lines.push('');
  lines.push('> 生成物，勿手改；重跑 node tools/boot-pack.mjs');
  lines.push(
    '> 来源：docs/任务卡/*.md；排序：running → review → blocked → ready → intake → 非法状态 → done → cancelled，再按 priority/next_check/ID；状态以任务卡为准。',
  );
  lines.push('');
  lines.push(summaryLine(model.summary));
  lines.push('');
  lines.push('| 卡 ID | 标题 | 状态 | priority | owner | executor | next_check |');
  lines.push('|---|---|---|---|---|---|---|');
  if (model.cards.length === 0) {
    lines.push('| — | 无（docs/任务卡/ 缺失或为空） | — | — | — | — | — |');
  } else {
    for (const card of model.cards) {
      lines.push(
        `| ${cell(displayId(card), 44)} | ${cell(displayField(card, 'title'), 100)} | ${cell(
          displayState(card),
          36,
        )} | ${cell(displayField(card, 'priority'), 16)} | ${cell(
          displayField(card, 'owner'),
          60,
        )} | ${cell(displayField(card, 'executor'), 120)} | ${cell(
          displayField(card, 'next_check'),
          24,
        )} |`,
      );
    }
  }
  lines.push('');
  if (model.warnings.length > 0) {
    lines.push(`> ⚠ 数据警告（${model.warnings.length}）：`);
    for (const warning of model.warnings) lines.push(`> - ${clip(warning, 300)}`);
    lines.push('');
  }
  lines.push('> 完整任务卡在 docs/任务卡/；开工入口见 docs/项目记忆/开工包.md。');
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// 渲染：开工包（带 150 行 / 8k token 上限自适应截断）
// ---------------------------------------------------------------------------

function decisionChoice(record) {
  const parts = [];
  if (record.options) parts.push(record.options);
  if (record.suggestion) parts.push(`建议：${record.suggestion}`);
  if (parts.length > 0) return parts.join('；');
  // 真实表（三节起）用「结论」列承载建议/进展；没有选项列时用它兜底展示。
  return record.conclusion || '—';
}

function decisionImpact(record) {
  const parts = [];
  if (record.impact) parts.push(record.impact);
  if (record.wait) parts.push(`等：${record.wait}`);
  return parts.filter(Boolean).join('；') || '—';
}

function nextThreeItems(model) {
  const items = [];
  for (const card of model.cards) {
    if (items.length >= 3) break;
    if (!isActiveCard(card)) continue;
    const title = card.missing.title ? '（标题缺失）' : card.title;
    const standard = card.effectiveAcceptance
      ? `验收 ${card.effectiveAcceptance}`
      : card.nextStep.text;
    items.push(
      `${displayId(card)} ${clip(title, 100)} → 完成标准：${clip(standard, 140)}；owner：${displayField(
        card,
        'owner',
      )}`,
    );
  }
  for (const record of model.openDecisions) {
    if (items.length >= 3) break;
    items.push(
      `拍板 ${record.id}：${clip(record.question || '（缺问题描述）', 52)} → 完成标准：docs/待决策.md 该行有结论并关闭；owner：lead`,
    );
  }
  const fillers = [
    '无任务卡：在 docs/任务卡/ 新建任务卡（id/title/state/priority/owner/executor/acceptance/next_check）→ 完成标准：重跑 node tools/boot-pack.mjs 后看板出现该卡；owner：lead',
    '补现状：在 docs/项目记忆/现状.md 写当前基线（日期+命令+输出摘要）→ 完成标准：开工包 §1 出现快照；owner：lead',
    '补待决策/决策：把待拍板写进 docs/待决策.md、最近决定写进 docs/项目记忆/决策.md → 完成标准：重跑 node tools/boot-pack.mjs --check 退出 0；owner：lead',
  ];
  let fi = 0;
  while (items.length < 3) {
    items.push(fillers[fi % fillers.length]);
    fi += 1;
  }
  return items.slice(0, 3);
}

function truncationNotes(model, caps, activeTotal) {
  const notes = [];
  const snapshotTotal = model.snapshot.items.length;
  if (caps.snapshot < snapshotTotal) {
    notes.push(`现状快照仅节选 ${caps.snapshot}/${snapshotTotal} 条（全文见 docs/项目记忆/现状.md）`);
  }
  if (caps.active < activeTotal) {
    notes.push(`任务表仅显示前 ${caps.active}/${model.cards.length} 张（在办及状态异常共 ${activeTotal} 张；完整见 docs/项目记忆/任务看板.md）`);
  }
  if (caps.open < model.openDecisions.length) {
    notes.push(`待拍板仅显示前 ${caps.open}/${model.openDecisions.length} 条（其余见 docs/待决策.md）`);
  }
  const recentTotal = model.decisions.entries.length;
  if (caps.decisions < recentTotal && recentTotal > 0 && caps.decisions < 5) {
    notes.push(`最近决策仅显示 ${caps.decisions} 条（其余见 docs/项目记忆/决策.md）`);
  }
  if (caps.warnings < model.warnings.length) {
    notes.push(`数据警告仅显示前 ${caps.warnings}/${model.warnings.length} 条（完整见任务看板 / --json）`);
  }
  return notes;
}

function renderBootPackWithCaps(model, caps, activeCards) {
  const lines = [];
  const notes = truncationNotes(model, caps, activeCards.length);
  const snapshot = model.snapshot;
  const open = model.openDecisions;
  const decisions = model.decisions;

  lines.push(`# 开工包 · ${model.projectName}${model.date ? ` · ${model.date}` : ''}`);
  lines.push('');
  lines.push('> 生成物，勿手改；重跑 node tools/boot-pack.mjs');
  lines.push(
    '> 上限 150 行 / 约 8k token（chars/2.2 粗估）；只放今天开工必须知道，细节按下文指针按需读；状态以任务卡为准。',
  );
  lines.push('');
  if (notes.length > 0) {
    lines.push(`> ⚠ 一页上限（150 行 / 约 8k token）内已节选/截断：${notes.join('；')}。`);
    lines.push('');
  }

  // 0. 一页现状（≤3 条）
  lines.push('## 0. 一页现状');
  lines.push(`- 项目一句话：${clip(snapshot.oneLiner || '无（现状.md 未提供）', 180)}`);
  const focus = activeCards[0];
  lines.push(
    `- 当前最重要目标：${
      focus
        ? `${displayId(focus)} ${focus.missing.title ? '（标题缺失）' : clip(focus.title, 64)}`
        : '无（没有在跑/待办任务卡）'
    }`,
  );
  const blocked = model.cards.filter((card) => card.state === 'blocked');
  let risk;
  if (blocked.length > 0) {
    risk = `${blocked.length} 张阻塞：${blocked.slice(0, 2).map(displayId).join('、')}（卡点见任务卡/§2）`;
  } else if (model.warnings.length > 0) {
    risk = `任务卡/源数据警告 ${model.warnings.length} 条（见 §2 与看板；缺失字段未伪造）`;
  } else if (open.length > 0) {
    risk = `待拍板 ${open.length} 项：${open[0].id} ${clip(open[0].question || '', 44)}`;
  } else {
    risk = '无（源文件未登记阻塞或未决待拍板）';
  }
  lines.push(`- 最大风险/未知：${risk}`);
  lines.push('');

  // 1. 当前基线（版本/分支/环境/基线节）+ 首节快照节选
  lines.push('## 1. 当前基线（摘自 docs/项目记忆/现状.md）');
  if (snapshot.missing) {
    lines.push('- 无（docs/项目记忆/现状.md 缺失）');
  } else if (snapshot.empty) {
    lines.push('- 无（docs/项目记忆/现状.md 为空）');
  } else {
    lines.push(`- 最后更新：${snapshot.updated ? clip(snapshot.updated, 110) : '源文件未写'}`);
    const baselineItems = snapshot.baselineItems || [];
    if (baselineItems.length > 0) {
      lines.push(
        `**基线节选（${clip(snapshot.baselineTitle || '版本 / 分支 / 环境', 56)}）：**`,
      );
      for (const item of baselineItems.slice(0, 4)) lines.push(`- ${clip(item, 220)}`);
    }
    const shownItems = snapshot.items.slice(0, caps.snapshot);
    if (shownItems.length > 0) {
      lines.push(`**快照节选：${clip(snapshot.sectionTitle || '正文开头', 56)}**`);
      for (const item of shownItems) lines.push(`- ${clip(item, 200)}`);
    } else if (baselineItems.length === 0) {
      lines.push('- 未提取到快照条目，详见 docs/项目记忆/现状.md');
    }
  }
  lines.push('');

  // 2. 在跑 / 待处理任务
  lines.push('## 2. 在跑 / 待处理任务（状态以任务卡为准）');
  lines.push(summaryLine(model.summary));
  lines.push('已完成和已取消的任务见 `docs/项目记忆/任务看板.md`。');
  lines.push(TABLE_HEAD);
  lines.push(TABLE_SEP);
  if (model.cards.length === 0) {
    lines.push('| — | 无（docs/任务卡/ 缺失或为空） | — | — | — | — | — |');
  } else if (activeCards.length === 0) {
    lines.push('| — | 无在办或状态异常任务 | — | — | — | — | — |');
  } else {
    for (const card of activeCards.slice(0, caps.active)) lines.push(renderCardRow(card));
  }
  lines.push('');
  if (model.warnings.length > 0) {
    lines.push(`> ⚠ 数据警告（${model.warnings.length}）：`);
    for (const warning of model.warnings.slice(0, caps.warnings)) {
      lines.push(`> - ${clip(warning, 260)}`);
    }
    lines.push('');
  }

  // 3. 待拍板
  lines.push('## 3. 待拍板（只列 docs/待决策.md 中未决项）');
  if (open.length === 0) {
    lines.push(
      model.pending.rawAvailable ? '无（未发现 open/未决项）' : '无（docs/待决策.md 缺失）',
    );
  } else {
    lines.push('| 编号 | 一句话 | 选项/建议（推荐第一） | 影响/等的天数 | 状态 |');
    lines.push('|---|---|---|---|---|');
    for (const record of open.slice(0, caps.open)) {
      lines.push(
        `| ${cell(record.id, 24)} | ${cell(record.question || '—', 160)} | ${cell(
          decisionChoice(record),
          160,
        )} | ${cell(decisionImpact(record), 160)} | ${cell(record.status || '—', 24)} |`,
      );
    }
  }
  lines.push('');

  // 4. 最近决策
  lines.push('## 4. 最近决策（最近 5 条；更多看 docs/项目记忆/决策.md）');
  if (!decisions.rawAvailable) {
    lines.push('无（docs/项目记忆/决策.md 缺失）');
  } else if (decisions.entries.length === 0) {
    lines.push('详见 docs/项目记忆/决策.md（未解析到 `## YYYY-MM-DD` 日期条目）');
  } else {
    lines.push('| 日期 | 决定 | 为什么/否掉什么 | 来源 |');
    lines.push('|---|---|---|---|');
    for (const entry of decisions.entries.slice(0, caps.decisions)) {
      // 标题是决定摘要，正文「决定」条目是细节：两者都保留（截断），避免漏掉任一来源信息。
      const decisionText =
        entry.title && entry.decision && !entry.decision.includes(entry.title)
          ? `${entry.title}｜${entry.decision}`
          : entry.decision || entry.title;
      lines.push(
        `| ${entry.date} | ${cell(decisionText, 200)} | ${cell(entry.reason, 160)} | docs/项目记忆/决策.md |`,
      );
    }
  }
  // 现状.md 的「最近决定 / 最近决定摘要」短 bullet（最多 5 条，每条最多 220 字）。
  const recentSummaryItems = snapshot.recentSummaryItems || [];
  if (recentSummaryItems.length > 0) {
    lines.push('');
    lines.push('**最近决定摘要（摘自 docs/项目记忆/现状.md；完整见 docs/项目记忆/决策.md）：**');
    for (const item of recentSummaryItems.slice(0, 5)) lines.push(`- ${clip(item, 220)}`);
  }
  lines.push('');

  // 5. 最近合并 / PR 结论（不重复手写，只给指针）
  lines.push('## 5. 最近合并 / PR 结论（最近 3 条）');
  lines.push('- 不在开工包重复登记；按需看 docs/采择记录.md、docs/项目记忆/决策.md、docs/项目记忆/现状.md。');
  lines.push('');

  // 6. 下一步 3 件
  lines.push('## 6. 下一步 3 件（带验收标准）');
  nextThreeItems(model).forEach((item, index) => lines.push(`${index + 1}. ${item}`));
  lines.push('');

  // 7. 标准指针
  lines.push('## 7. 按需读的指针（不要全读）');
  lines.push('- 任务卡：`docs/任务卡/`（当前任务必读）；全量视图 `docs/项目记忆/任务看板.md`');
  lines.push('- 方案 / 原型 / 验收：看当前任务卡的 `spec` / `prototype` / `acceptance`（`docs/方案/`、`docs/验收/`）');
  lines.push('- 待决策 / 现状 / 决策：`docs/待决策.md`、`docs/项目记忆/现状.md`、`docs/项目记忆/决策.md`');
  lines.push('- 规则索引：`docs/流程/规则索引.md`（只查本任务相关行）；铁律 `AGENTS.md`');
  lines.push('- 经验卡（先看高频）：`docs/经验/README.md` → 本任务标签卡片');
  lines.push('- 历史：`docs/项目记忆/历史/`（只有追溯原因时读）');
  lines.push('- 生成器 / 模板：`node tools/boot-pack.mjs`；`docs/流程/新项目启动包/开工包.template.md`');
  lines.push('');

  // 8. 复述题（7 问，对齐模板）
  lines.push('## 8. 复述题（开工前自己能答；答不出先补开工包，不硬猜）');
  RECAP_QUESTIONS.forEach((q, index) => lines.push(`${index + 1}. ${q}`));

  return `${lines.join('\n')}\n`;
}

/**
 * 生成开工包：默认 cap 尽量展示，超出 150 行或 8k token 粗估时
 * 逐条收缩列表/摘要（优先级：警告/任务表/待拍板/决策/快照），并写明截断。
 */
export function buildBootPack(model) {
  const activeCards = model.cards.filter(isActiveCard);
  const activeTotal = activeCards.length;
  const openTotal = model.openDecisions.length;
  const recentTotal = model.decisions.entries.length;
  const snapshotTotal = model.snapshot.items.length;
  const warningTotal = model.warnings.length;
  const caps = {
    active: Math.min(activeTotal, 80),
    open: Math.min(openTotal, 30),
    decisions: Math.min(recentTotal, 5),
    snapshot: Math.min(snapshotTotal, 16),
    warnings: Math.min(warningTotal, 6),
  };
  const floors = {
    active: Math.min(activeTotal, 3),
    open: Math.min(openTotal, 2),
    decisions: Math.min(Math.min(recentTotal, 5), 2),
    snapshot: Math.min(snapshotTotal, 2),
    warnings: Math.min(warningTotal, 1),
  };
  let content = '';
  for (let guard = 0; guard < 1000; guard += 1) {
    content = renderBootPackWithCaps(model, caps, activeCards);
    const lines = countLines(content);
    const tokens = estimateTokens(content);
    if (lines <= MAX_BOOT_PACK_LINES && tokens <= TARGET_TOKENS) break;
    const dims = ['warnings', 'active', 'open', 'decisions', 'snapshot'];
    let chosen = '';
    let bestCount = -1;
    for (const dim of dims) {
      if (caps[dim] > floors[dim] && caps[dim] > bestCount) {
        chosen = dim;
        bestCount = caps[dim];
      }
    }
    if (!chosen) break; // 已到最小可用集合：不再裁（正常情况下此时远低于上限）
    caps[chosen] -= 1;
  }
  const notes = truncationNotes(model, caps, activeTotal);
  return {
    content,
    lines: countLines(content),
    chars: content.length,
    tokensEstimated: estimateTokens(content),
    caps,
    notes,
    truncated: notes.length > 0,
  };
}

// ---------------------------------------------------------------------------
// 运行器 / CLI
// ---------------------------------------------------------------------------

function fileInfo(path, content) {
  return {
    path,
    content,
    lines: countLines(content),
    chars: content.length,
    tokensEstimated: estimateTokens(content),
  };
}

/**
 * 执行一次生成/检查（不打印）。mode: write（默认）| check | stdout。
 * 返回值保留各文件全文，供 main 序列化；不修改除输出目录/文件外的任何东西。
 */
export function run(root = DEFAULT_ROOT, options = {}) {
  const absRoot = resolve(root);
  const check = Boolean(options.check);
  const stdout = Boolean(options.stdout);
  if (check && stdout) throw new Error('--check 与 --stdout 不能同时使用');
  const mode = check ? 'check' : stdout ? 'stdout' : 'write';
  const model = loadProject(absRoot);
  const boot = buildBootPack(model);
  const board = renderTaskBoard(model);
  const files = [
    { ...fileInfo(REL.bootPack, boot.content), kind: 'bootPack' },
    { ...fileInfo(REL.taskBoard, board), kind: 'taskBoard' },
  ];

  const outDir = join(absRoot, 'docs', '项目记忆');
  let ok = true;
  for (const file of files) {
    const abs = join(absRoot, ...file.path.split('/'));
    let actual = null;
    try {
      actual = readFileSync(abs, 'utf8');
    } catch {
      actual = null;
    }
    file.fresh = actual !== null && normalizeText(actual) === file.content;
    if (mode === 'check') {
      if (file.fresh) file.action = 'fresh';
      else if (actual === null) {
        file.action = 'missing';
        file.reason = '生成物不存在';
        ok = false;
      } else {
        file.action = 'stale';
        file.reason = '内容与源文件不一致（被手改或源文件已更新）';
        ok = false;
      }
    } else if (mode === 'stdout') {
      file.action = 'printed';
    } else {
      // 写模式：允许创建输出目录；内容相同则不改写（幂等，保留 mtime）。
      if (actual === file.content) {
        file.action = 'unchanged';
      } else {
        mkdirSync(outDir, { recursive: true });
        writeFileSync(abs, file.content, 'utf8');
        file.action = 'written';
      }
      file.fresh = true;
    }
  }
  return {
    ok,
    mode,
    root: absRoot,
    files,
    warnings: model.warnings,
    summary: model.summary,
    truncation: { truncated: boot.truncated, notes: boot.notes, caps: boot.caps },
    model,
  };
}

function serialize(result, options) {
  const payload = {
    ok: result.ok,
    mode: result.mode,
    root: result.root,
    projectName: result.model.projectName,
    date: result.model.date,
    files: result.files.map((file) => {
      const item = {
        path: file.path,
        kind: file.kind,
        lines: file.lines,
        chars: file.chars,
        tokensEstimated: file.tokensEstimated,
        fresh: file.fresh,
        action: file.action,
      };
      if (file.reason) item.reason = file.reason;
      if (options.stdout) item.content = file.content;
      return item;
    }),
    warnings: result.warnings,
    truncation: result.truncation,
    summary: {
      ...result.summary,
      openDecisions: result.model.openDecisions.length,
      recentDecisionsParsed: result.model.decisions.entries.length,
      snapshotItemsExtracted: result.model.snapshot.items.length,
    },
  };
  if (options.stdout) {
    payload.outputs = Object.fromEntries(result.files.map((file) => [file.path, file.content]));
  }
  return payload;
}

/** 解析 CLI 参数；非法选项/缺值抛错（由 main 转成 exit 2）。 */
export function parseArgs(argv = []) {
  const opts = { root: DEFAULT_ROOT, check: false, json: false, stdout: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') opts.check = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--stdout') opts.stdout = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--root') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--root 缺少目录参数');
      opts.root = resolve(value);
      i += 1;
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) throw new Error('--root 缺少目录参数');
      opts.root = resolve(value);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (opts.check && opts.stdout) throw new Error('--check 与 --stdout 不能同时使用');
  return opts;
}

/** CLI 入口；返回退出码（0 成功/新鲜；1 过期/缺失；2 用法/运行错误）。 */
export function main(argv = process.argv.slice(2), io = {}) {
  const out = io.stdout ?? process.stdout;
  const err = io.stderr ?? process.stderr;
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    err.write(`用法错误：${error.message}\n\n${USAGE}\n`);
    return 2;
  }
  if (opts.help) {
    out.write(`${USAGE}\n`);
    return 0;
  }
  let result;
  try {
    result = run(opts.root, opts);
  } catch (error) {
    err.write(`boot-pack 失败：${error.message}\n`);
    return 2;
  }

  if (opts.json) {
    out.write(`${JSON.stringify(serialize(result, opts), null, 2)}\n`);
    return opts.check ? (result.ok ? 0 : 1) : 0;
  }

  for (const warning of result.warnings) err.write(`⚠ boot-pack：${warning}\n`);

  if (opts.check) {
    if (result.ok) {
      out.write(
        `✓ 最新：${REL.bootPack}、${REL.taskBoard}（--check 退出 0；需要刷新时重跑 node tools/boot-pack.mjs）\n`,
      );
      return 0;
    }
    out.write('✗ 过期或缺失，需要重跑 node tools/boot-pack.mjs：\n');
    for (const file of result.files) {
      if (!file.fresh) out.write(`  - ${file.path}：${file.reason}\n`);
    }
    return 1;
  }

  if (opts.stdout) {
    out.write(result.files[0].content);
    return 0;
  }

  for (const file of result.files) {
    out.write(
      `✓ ${file.action === 'unchanged' ? '已是最新（未改写）' : '已生成'}：${file.path}（${file.lines} 行 / 约 ${file.tokensEstimated} token 粗估）\n`,
    );
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
