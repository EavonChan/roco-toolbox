#!/usr/bin/env node
/**
 * 工作流健康报告（2026-12-20，T-20261220-02）。
 *
 * 只读统计仓库里的六类治理信号，默认打印 Markdown；`--write` 写
 * `docs/汇报/工作流健康-YYYY-MM-DD.md`；`--json` 只向 stdout 输出结构化 JSON。
 * 零第三方依赖、不联网、不改任何输入文件。缺失文件/空目录不崩溃：
 * 缺数据的比率用 null / Markdown 的「—」表示，摘要给 no_data，不虚报健康。
 *
 * 用法：
 *   node scripts/workflow-health.mjs [--root <目录>] [--date YYYY-MM-DD]
 *   node scripts/workflow-health.mjs --json
 *   node scripts/workflow-health.mjs --write
 *
 * 退出码：0 正常（包括 no_data）；1 写输出文件失败；2 用法/参数错误。
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TASK_STATES = ['intake', 'ready', 'running', 'review', 'blocked', 'done', 'cancelled'];
export const ACTIVE_OVERDUE_STATES = ['ready', 'running', 'review', 'blocked'];
const TASK_ID_RE = /^T-\d{8}-\d{2}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_IN_TEXT_RE = /\b(20\d{2}-\d{2}-\d{2})\b/;
const APPROX_DIVISOR = 2.2;
const PLACEHOLDER_EXACT_RE =
  /^(?:null|none|nil|n\/?a|na|—+|-+|–+|_+|\/+|\\+|·+|…+|\.+|\?+|？+|空|空缺|待|未)$/i;
const PLACEHOLDER_PREFIX_RE =
  /^(?:待|未|pending\b|todo\b|tbd\b|to\s*do\b|to\s*be\b|unassigned\b|placeholder\b)/i;
const PLACEHOLDER_NO_PREFIX_RE =
  /^(?:无|暂无|没有)(?:$|[\s,，;；/]|产物|修复|验证|复核|测试|内容|实际|负责人|执行人|执行者)/i;

/**
 * 占位值判别（owner / executor / acceptance / 人名 / 修复产物共用口径）：
 * - 空串、<> 占位、纯破折号/斜杠/省略号、显式「空/空缺/待/未」；
 * - 以「待」「未」开头（待派/待补/待定/待复核/待独立复核/待冷启动复核/未复核/未验证/未指派…）；
 * - 英文占位前缀 pending/todo/tbd/to do/to be/unassigned/placeholder；
 * - 「无/暂无/没有」本身或后接产物/修复/验证/复核/测试/内容/负责人等（如「无产物」「暂无负责人」）；
 * - null/none/nil/n/a。
 * 比较前去掉粗体/反引号、括注说明和行内日期；不把「lead（待补全）」误判为占位。
 */
function isPlaceholderText(value) {
  const raw = String(value ?? '').replace(/\*\*/g, '').replace(/`/g, '').trim();
  if (!raw) return true;
  if (/^<.*>$/.test(raw)) return true;
  const normalized = raw
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:：\-—–_/\\·]+|[\s:：\-—–_/\\·]+$/g, '')
    .trim()
    .toLowerCase();
  if (!normalized) return true;
  return (
    PLACEHOLDER_EXACT_RE.test(normalized) ||
    PLACEHOLDER_PREFIX_RE.test(normalized) ||
    PLACEHOLDER_NO_PREFIX_RE.test(normalized)
  );
}

const posix = (value) => String(value).split(sep).join('/');

/** 本机今天 YYYY-MM-DD（本地时区）。 */
export function todayLocal(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 校验真实存在的 YYYY-MM-DD。 */
export function isValidDate(value) {
  const text = String(value ?? '').trim();
  const match = text.match(DATE_RE);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function utcMs(value) {
  if (!isValidDate(value)) return null;
  const [year, month, day] = String(value).trim().split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/** 两个日期相差天数（later - earlier）；任一非法返回 null。 */
export function diffDays(later, earlier) {
  const a = utcMs(later);
  const b = utcMs(earlier);
  if (a == null || b == null) return null;
  return Math.round((a - b) / 86400000);
}

function dateInText(text) {
  const match = String(text ?? '').match(DATE_IN_TEXT_RE);
  const value = match?.[1] ?? '';
  return isValidDate(value) ? value : null;
}

/** 读文本；读不到返回 null。 */
function readText(absolutePath) {
  try {
    return readFileSync(absolutePath, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
}

function listFiles(dir) {
  try {
    return readdirSync(dir)
      .filter((name) => {
        try {
          return statSync(join(dir, name)).isFile();
        } catch {
          return false;
        }
      })
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/** 行数：按换行符计（末尾单个换行不额外算一行，与 wc -l 一致）。 */
export function countLines(text) {
  if (text == null || text === '') return 0;
  const normalized = String(text).replace(/\r\n?/g, '\n');
  const parts = normalized.split('\n');
  if (parts[parts.length - 1] === '') parts.pop();
  return parts.length;
}

const approxTokens = (chars) => Math.round(chars / APPROX_DIVISOR);

function computeEntryFile(root, rel) {
  const text = readText(join(root, ...rel.split('/')));
  if (text == null) {
    return { path: rel, exists: false, lines: null, chars: null, approxTokens: null };
  }
  return {
    path: rel,
    exists: true,
    lines: countLines(text),
    chars: text.length,
    approxTokens: approxTokens(text.length),
  };
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

export function computeEntry(root) {
  const agents = computeEntryFile(root, 'AGENTS.md');
  const bootPack = computeEntryFile(root, 'docs/项目记忆/开工包.md');
  const files = [agents, bootPack];
  const present = files.filter((file) => file.exists);
  const totalChars = present.length ? present.reduce((sum, file) => sum + file.chars, 0) : null;
  const totalLines = present.length ? present.reduce((sum, file) => sum + file.lines, 0) : null;
  return {
    agents,
    bootPack,
    total: {
      lines: totalLines,
      chars: totalChars,
      approxTokens: totalChars == null ? null : approxTokens(totalChars),
    },
    approxMethod: 'chars/2.2（粗估，非精确 tokenizer）',
  };
}

// ---------------------------------------------------------------------------
// 简单 frontmatter（任务卡）
// ---------------------------------------------------------------------------

export function parseFrontmatter(text) {
  const normalized = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  let start = 0;
  while (start < lines.length && lines[start].trim() === '') start += 1;
  if (lines[start]?.trim() !== '---') {
    return { hasFrontmatter: false, data: {}, body: normalized };
  }
  let end = -1;
  for (let i = start + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === '---' || trimmed === '...') {
      end = i;
      break;
    }
  }
  if (end < 0) return { hasFrontmatter: false, data: {}, body: normalized };
  const data = {};
  for (let i = start + 1; i < end; i += 1) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    data[match[1]] = value;
  }
  return { hasFrontmatter: true, data, body: lines.slice(end + 1).join('\n') };
}

function isMissingValue(value) {
  return isPlaceholderText(value);
}

function bodyHasAcceptanceCommand(body) {
  const lines = String(body ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const inline = lines[i].match(/^\s*(?:[-*+]\s*)?(?:验收命令|测试命令)\s*[：:]\s*(.+)$/);
    if (inline && !isMissingValue(inline[1].trim())) return true;
    const heading = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (!heading || !/(?:验收命令|测试命令)/.test(heading[1])) continue;
    for (let j = i + 1; j < lines.length; j += 1) {
      if (/^#{1,6}\s+/.test(lines[j])) break;
      const text = lines[j].trim();
      if (text && !isMissingValue(text.replace(/^[-*+]\s+/, '').trim())) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// 任务卡
// ---------------------------------------------------------------------------

export function computeTaskCards(root, date) {
  const dir = join(root, 'docs', '任务卡');
  const sourceExists = listFiles(dir).length > 0 || (() => {
    try {
      return statSync(dir).isDirectory();
    } catch {
      return false;
    }
  })();
  const names = listFiles(dir).filter((name) => name.toLowerCase().endsWith('.md'));
  const states = Object.fromEntries(TASK_STATES.map((state) => [state, 0]));
  states.invalid = 0;
  const items = [];
  let completed = 0;

  for (const name of names) {
    const abs = join(dir, name);
    const file = `docs/任务卡/${name}`;
    const text = readText(abs);
    const missing = [];
    if (text == null) {
      missing.push('file');
    }
    const parsed = text == null ? { hasFrontmatter: false, data: {}, body: '' } : parseFrontmatter(text);
    const fm = parsed.data;
    if (text != null && !parsed.hasFrontmatter) missing.push('frontmatter');
    const id = String(fm.id ?? '').trim();
    if (!TASK_ID_RE.test(id)) missing.push('id');
    const state = String(fm.state ?? '').trim();
    if (!TASK_STATES.includes(state)) missing.push('state');
    const owner = String(fm.owner ?? '').trim();
    if (isMissingValue(owner)) missing.push('owner');
    const executor = String(fm.executor ?? '').trim();
    if (isMissingValue(executor)) missing.push('executor');
    const acceptance = String(fm.acceptance ?? '').trim();
    if (isMissingValue(acceptance) && !bodyHasAcceptanceCommand(parsed.body)) missing.push('acceptance');
    const nextCheck = String(fm.next_check ?? '').trim();
    if (!isValidDate(nextCheck)) missing.push('next_check');
    const updated = String(fm.updated ?? '').trim();
    const complete = missing.length === 0;
    if (complete) completed += 1;
    if (TASK_STATES.includes(state)) states[state] += 1;
    else states.invalid += 1;

    const overdueReasons = [];
    if (ACTIVE_OVERDUE_STATES.includes(state)) {
      if (isValidDate(nextCheck) && nextCheck < date) {
        overdueReasons.push(`next_check ${nextCheck} 早于 ${date}`);
      }
      if (isValidDate(updated)) {
        const age = diffDays(date, updated);
        if (age != null && age > 2) {
          overdueReasons.push(`updated ${updated} 距今 ${age} 天（>2 天）`);
        }
      }
    }
    items.push({
      file,
      id,
      title: String(fm.title ?? '').trim(),
      state,
      owner,
      executor,
      acceptance,
      nextCheck,
      updated,
      complete,
      missing,
      overdue: overdueReasons.length > 0,
      overdueReasons,
    });
  }

  const total = items.length;
  const overdue = items.filter((item) => item.overdue);
  const incomplete = items.filter((item) => !item.complete);
  return {
    sourceExists,
    total,
    complete: completed,
    completeRate: total === 0 ? null : completed / total,
    states,
    overdueCount: overdue.length,
    overdue,
    incompleteCount: incomplete.length,
    incomplete,
    items,
  };
}

// ---------------------------------------------------------------------------
// 回执
// ---------------------------------------------------------------------------

const RECEIPT_PATTERN = /^回执-.*\.md$/;
const RECEIPT_FILENAME_DATE = /-(\d{4}-\d{2}-\d{2})\.md$/;
const RECEIPT_PROTOCOL_START = '2026-12-21';
const RECEIPT_WINDOW_DAYS = 7;
const HANDOFF_HEADING_RE = /^##\s+[^\n]*交接[^\n]*$/m;

/** 回执里是否真的写了 `task_id` 字段（行首 `- task_id：T-…` / 表格 `| task_id | T-… |`），不是只提到这个词。 */
function hasTaskIdField(text) {
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const match = line.match(
      /(?:^|[\s|`*])task[_-]id(?:[*`]+)?\s*(?:[：:]|\||=)\s*(.+)$/i,
    );
    if (!match) continue;
    const value = match[1]
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .replace(/^\|\s*|\s*\|$/g, '')
      .replace(/^[：:|\s]+/, '')
      .trim();
    if (!value || /^(?:无|暂无|null|none|n\/a|—|-|待补|待填|tbd)$/i.test(value)) continue;
    return true;
  }
  return false;
}

function receiptCoverage(files) {
  const total = files.length;
  const withTaskId = files.filter((file) => file.hasTaskId).length;
  const withHandoff = files.filter((file) => file.hasHandoff).length;
  return {
    total,
    withTaskId,
    withHandoff,
    taskIdCoverage: total === 0 ? null : withTaskId / total,
    handoffCoverage: total === 0 ? null : withHandoff / total,
    files,
  };
}

export function computeReceipts(root, reportDate = todayLocal()) {
  const dir = join(root, 'docs', '汇报');
  const names = listFiles(dir).filter((name) => RECEIPT_PATTERN.test(name));
  const files = names.map((name) => {
    const text = readText(join(dir, name));
    return {
      file: `docs/汇报/${name}`,
      readable: text != null,
      hasTaskId: text != null && hasTaskIdField(text),
      hasHandoff: text != null && HANDOFF_HEADING_RE.test(text),
    };
  });
  const protocolFiles = files.filter(({ file }) => {
    const fileDate = file.match(RECEIPT_FILENAME_DATE)?.[1];
    if (!fileDate || fileDate < RECEIPT_PROTOCOL_START) return false;
    const age = diffDays(reportDate, fileDate);
    return age != null && age >= 0 && age < RECEIPT_WINDOW_DAYS;
  });
  return {
    sourceExists: files.length > 0,
    ...receiptCoverage(files),
    protocolWindow: {
      cutoverDate: RECEIPT_PROTOCOL_START,
      days: RECEIPT_WINDOW_DAYS,
      reportDate,
      ...receiptCoverage(protocolFiles),
    },
  };
}

// ---------------------------------------------------------------------------
// Markdown 表格（待决策 / WF 台账共用）
// ---------------------------------------------------------------------------

function splitTableRow(line) {
  const text = String(line).trim();
  if (!text.startsWith('|')) return null;
  let inner = text.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  return inner.split('|').map((cell) => cell.trim());
}

const SEPARATOR_CELL_RE = /^:?-{2,}:?$/;

/** 解析 Markdown 表格：连续 `|` 行，首个非分隔行为表头；遇到非表格行即结束。 */
export function parseMarkdownTables(text) {
  const tables = [];
  let current = null;
  for (const line of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const cells = splitTableRow(line);
    if (!cells) {
      current = null;
      continue;
    }
    if (cells.every((cell) => SEPARATOR_CELL_RE.test(cell) || cell === '')) continue;
    if (!current) {
      current = { header: cells, rows: [] };
      tables.push(current);
      continue;
    }
    current.rows.push(cells);
  }
  return tables;
}

const stripBold = (value) => String(value ?? '').replace(/\*\*/g, '').replace(/`/g, '').trim();

// ---------------------------------------------------------------------------
// 待决策
// ---------------------------------------------------------------------------

function isOpenDecisionStatus(status) {
  const text = stripBold(status);
  if (!text) return false;
  if (/^(?:open|opened|pending)\b/i.test(text)) return true;
  if (/^(?:未决|待拍板|待决策|等你拍板|待你拍板)$/.test(text)) return true;
  if (text.includes('🔵') || text.includes('🟡')) return true;
  return false;
}

export function computeDecisions(root, date) {
  const rel = 'docs/待决策.md';
  const text = readText(join(root, ...rel.split('/')));
  if (text == null) {
    return { exists: false, openCount: 0, oldestDays: null, oldest: null, undatedOpen: 0, items: [] };
  }
  const tables = parseMarkdownTables(text);
  const items = [];
  const seen = new Set();
  for (const table of tables) {
    const header = table.header.map((cell) => stripBold(cell));
    const statusIdx = header.findIndex((cell) => /状态|status/i.test(cell));
    if (statusIdx < 0) continue;
    const idIdx = header.findIndex((cell) => /^(?:编号|ID|事项|id)$/i.test(cell) || /编号/.test(cell));
    if (idIdx < 0) continue;
    const dateIdx = header.findIndex((cell) => /日期|date|时间|提出日/.test(cell));
    const questionIdx = header.findIndex(
      (cell) => /一句话|问题|事项|question|decision/i.test(cell) && !/选项|建议|影响|状态/.test(cell),
    );
    for (const row of table.rows) {
      if (!row.some((cell) => cell)) continue;
      const id = stripBold(row[idIdx]);
      if (!id || /^(?:编号|ID|事项)$/i.test(id)) continue;
      const status = row[statusIdx] ?? '';
      if (!isOpenDecisionStatus(status)) continue;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const rowDate = dateIdx >= 0 ? dateInText(row[dateIdx]) : null;
      const itemDate = rowDate ?? dateInText(row.join(' '));
      const days = itemDate ? Math.max(0, diffDays(date, itemDate) ?? 0) : null;
      items.push({
        id,
        question: questionIdx >= 0 ? stripBold(row[questionIdx]) : '',
        date: itemDate,
        days,
        status: stripBold(status),
      });
    }
  }
  let oldest = null;
  for (const item of items) {
    if (item.days == null) continue;
    if (oldest == null || item.days > oldest.days) oldest = item;
  }
  return {
    exists: true,
    openCount: items.length,
    oldestDays: oldest ? oldest.days : null,
    oldest,
    undatedOpen: items.filter((item) => item.days == null).length,
    items,
  };
}

// ---------------------------------------------------------------------------
// WF / 流程摩擦台账
// ---------------------------------------------------------------------------

function priorityOf(value) {
  const match = String(value ?? '').match(/\bP([123])\b/i);
  return match ? `P${match[1]}` : '';
}

export function isClosedStatus(status) {
  const normalized = stripBold(status)
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[。.;；,，、!！?？/|]+$/g, '')
    .trim()
    .toLowerCase();
  if (!normalized) return false;
  // 明确关闭词整词匹配；未关闭 / not done / not closed / unclosed / 待关闭 等否定或未完成说法不算
  return /^(?:closed|done|completed|complete|resolved|fixed|已关闭|已解决|已完成|已修复|已修|关闭|完成|解决)$/.test(
    normalized,
  );
}

function normalizeLabel(label) {
  return String(label ?? '')
    .replace(/\*\*/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s_\-]+/g, '')
    .toLowerCase();
}

function isPlaceholderArtifact(value) {
  const text = stripBold(value);
  if (!text) return true;
  const normalized = text.replace(/\s+/g, ' ');
  // 模板注释原样照抄，不算实际产物
  if (
    /^规则\s*\/\s*模板\s*\/\s*检查\/测试\s*\/\s*生成器\/自动化(?:\s*\/\s*接受风险.*)?$/.test(
      normalized,
    )
  ) {
    return true;
  }
  // 「接受风险」不在这里判占位，由 hasArtifactValue 按优先级决定（P1/P2 不算产物，P3 可接受）
  if (/^接受风险/.test(normalized)) return false;
  // 其余占位（待补/待独立复核/未验证/无产物/—/TODO/TBD/…）与 owner/executor/reviewer 共用同一口径
  return isPlaceholderText(text);
}

function hasArtifactValue(value, priority) {
  if (isPlaceholderArtifact(value)) return false;
  const text = stripBold(value);
  if (/^接受风险/.test(text)) return priority === 'P3';
  return true;
}

function personValue(raw) {
  let text = stripBold(raw);
  if (!text) return '';
  text = text.replace(/（[^）]*）/g, ' ').replace(/\([^)]*\)/g, ' ');
  text = text.replace(/\b20\d{2}-\d{2}-\d{2}\b/g, ' ');
  const parts = text
    .split(/\s*(?:\/|｜|\||；|;|，|,)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const candidate = parts.find((part) => !/^(?:日期|date|复核人|验证者|修复人|独立复核)$/i.test(part));
  return candidate ?? '';
}

function isPlaceholderPerson(value) {
  return isPlaceholderText(value);
}

function samePerson(a, b) {
  const clean = (value) =>
    stripBold(value)
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/\s+/g, '')
      .toLowerCase();
  return clean(a) !== '' && clean(a) === clean(b);
}

function parseIssueDetailLines(lines) {
  const detail = {
    id: '',
    title: '',
    priority: '',
    status: '',
    created: null,
    closed: null,
    artifactLines: [],
    checkedArtifacts: [],
    fixer: '',
    reviewer: '',
    independentFlag: false,
    verificationLines: [],
  };
  let subheading = '';
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const heading = line.match(/^#{2,6}\s+(.*)$/);
    if (heading) {
      subheading = heading[1];
      continue;
    }
    // 复选清单：只有 [x]/[X] 才算已选择产物
    const checkbox = line.match(/^[-*+]\s+\[([ xX])\]\s*(.+)$/);
    if (checkbox) {
      if (checkbox[1].toLowerCase() === 'x' && /修复产物|选择的修复产物/.test(subheading || '')) {
        detail.checkedArtifacts.push(checkbox[2].trim());
      }
      const checkValue = checkbox[2].trim();
      if (/复核人/.test(checkValue)) {
        const m = checkValue.match(/(?:复核人|验证者)\s*[：:]\s*(.+)$/);
        if (m) detail.reviewer ||= personValue(m[1]);
      }
      continue;
    }
    const bullet = line.match(/^[-*+]\s+(.*)$/);
    const content = bullet ? bullet[1] : line;
    const field = content.match(/^(?:\*\*)?([^：:\n]{1,48}?)(?:\*\*)?\s*[：:]\s*(.*)$/);
    if (!field) {
      // 在「选择的修复产物」小节内，非模板的普通条目也当产物（防 fixture 不用复选框）
      if (/修复产物/.test(subheading || '') && !/至少一种|否则不算修/.test(content)) {
        detail.artifactLines.push(content);
      }
      continue;
    }
    const label = normalizeLabel(field[1]);
    const value = field[2].trim();
    if (/^(?:优先级|级别|priority)/.test(label)) {
      detail.priority ||= priorityOf(value);
    } else if (/^(?:状态|status)/.test(label)) {
      detail.status ||= stripBold(value);
    } else if (/^(?:记录日|发现日|创建日|开始日|created)/.test(label)) {
      detail.created ||= dateInText(value);
    } else if (/^(?:关闭日|关闭证据|完成日|closed)/.test(label)) {
      detail.closed ||= dateInText(value);
    } else if (/^(?:修复产物|选择的修复产物|产物|artifact)/.test(label)) {
      detail.artifactLines.push(value);
    } else if (/^(?:修复人|修复者|负责人|fixer)/.test(label)) {
      detail.fixer ||= personValue(value);
    } else if (/^(?:复核人|验证者|独立复核|复验人|reviewer)/.test(label)) {
      const v = value.trim();
      if (/^(?:是|yes|true|已完成|独立|独立复核|已复核)$/i.test(stripBold(v))) {
        detail.independentFlag = true;
      }
      const parsed = personValue(v);
      if (!isPlaceholderPerson(parsed)) detail.reviewer ||= parsed;
    } else if (/^验证/.test(label)) {
      detail.verificationLines.push(value);
      const nested = value.match(/(?:复核人|验证者)\s*[：:]\s*([^；;，,\n]+)/);
      if (nested) {
        const parsed = personValue(nested[1]);
        if (!isPlaceholderPerson(parsed)) detail.reviewer ||= parsed;
      }
      if (/验证者\s*[≠!=]\s*修复者[^。；;\n]*?(?:复核|验证)[^。；;\n]*?(?:已|通过|是)/.test(value)) {
        detail.independentFlag = true;
      }
    } else if (/^状态流水/.test(label)) {
      if (/closed|已关闭|关闭/.test(value)) {
        detail.closed ||= dateInText(value);
      }
    } else if (/修复产物/.test(subheading || '') && !/至少一种/.test(label)) {
      // 小节内自定义字段也接入产物
      if (value) detail.artifactLines.push(value);
    }
  }
  return detail;
}

export function parseWorkflowLedger(text) {
  const tables = parseMarkdownTables(text);
  const events = [];
  const tableIssues = new Map();
  const details = new Map();

  for (const table of tables) {
    const header = table.header.map((cell) => stripBold(cell));
    const hasStatus = header.some((cell) => /状态|status/i.test(cell));
    const hasLevel = header.some((cell) => /级别|优先级|priority/i.test(cell));
    const hasWfId = header.some((cell) => /WF\s*编号|WF编号|WF\s*ID|^WF$/i.test(cell) || /编号/.test(cell));
    if (hasStatus && hasLevel && hasWfId) {
      const idIdx = header.findIndex((cell) => /WF\s*编号|WF编号|WF\s*ID|编号|^WF$|^id$/i.test(cell));
      const titleIdx = header.findIndex((cell) => /一句话|问题|标题|title/i.test(cell));
      const levelIdx = header.findIndex((cell) => /级别|优先级|priority/i.test(cell));
      const statusIdx = header.findIndex((cell) => /状态|status/i.test(cell));
      const artifactIdx = header.findIndex((cell) => /修复产物|产物|artifact/i.test(cell));
      const verifyIdx = header.findIndex(
        (cell) => /^(?:验证|复核|独立复核|验证者|复核人)$/i.test(cell.replace(/\s+/g, '')),
      );
      const combinedIdx = header.findIndex(
        (cell) => /负责.*复核|复核.*负责|修复人.*复核|复核.*修复人/.test(cell.replace(/\s+/g, '')),
      );
      const responsibleIdx = header.findIndex(
        (cell) =>
          /负责|修复人|修复者/.test(cell) &&
          !/复核/.test(cell) &&
          !/验证/.test(cell) &&
          cell !== header[combinedIdx],
      );
      const reviewerIdx = header.findIndex(
        (cell) => /复核人|独立复核|复验人|验证者|reviewer/i.test(cell) && !/负责/.test(cell),
      );
      const createdIdx = header.findIndex((cell) => /记录日|创建日|发现日|提出日|开始日/.test(cell));
      const closedIdx = header.findIndex((cell) => /关闭日|完成日/.test(cell));
      for (const row of table.rows) {
        if (!row.some((cell) => cell)) continue;
        const rawId = stripBold(row[idIdx]);
        const idMatch = rawId.match(/^(WF[-_A-Za-z0-9]+)/i);
        if (!idMatch) continue;
        const id = idMatch[1].toUpperCase();
        const issue = {
          id,
          title: titleIdx >= 0 ? stripBold(row[titleIdx]) : '',
          priority: levelIdx >= 0 ? priorityOf(row[levelIdx]) : '',
          status: statusIdx >= 0 ? stripBold(row[statusIdx]) : '',
          artifactTexts: [],
          fixer: '',
          reviewer: '',
          flag: false,
          created: createdIdx >= 0 ? dateInText(row[createdIdx]) : null,
          closed: closedIdx >= 0 ? dateInText(row[closedIdx]) : null,
          fromTable: true,
          fromDetail: false,
        };
        if (artifactIdx >= 0) {
          const cell = stripBold(row[artifactIdx]);
          if (cell) issue.artifactTexts.push(cell);
        }
        if (combinedIdx >= 0) {
          const cell = stripBold(row[combinedIdx]);
          const parts = cell
            .split(/\s*(?:\/|｜|\||；|;)\s*/)
            .map((part) => part.trim())
            .filter(Boolean);
          if (parts.length >= 2) {
            issue.fixer = personValue(parts[0]);
            issue.reviewer = personValue(parts.slice(1).join(' '));
          } else if (parts.length === 1) {
            issue.fixer = personValue(parts[0]);
          }
        }
        if (responsibleIdx >= 0 && !issue.fixer) {
          issue.fixer = personValue(row[responsibleIdx]);
        }
        if (reviewerIdx >= 0) {
          const value = row[reviewerIdx] ?? '';
          if (/^(?:是|yes|true|已完成|独立复核|已复核|✓|✔|独立|已独立复核|已独立验证)$/i.test(stripBold(value))) {
            issue.flag = true;
          } else {
            const reviewer = personValue(value);
            if (!isPlaceholderPerson(reviewer)) issue.reviewer ||= reviewer;
          }
        }
        if (verifyIdx >= 0) {
          const value = row[verifyIdx] ?? '';
          const cleaned = stripBold(value);
          if (
            /^(?:是|yes|true|已完成|独立复核|已复核|✓|✔|独立|已独立复核|已独立验证)$/i.test(cleaned) ||
            /独立(?:复核|验证)/.test(cleaned)
          ) {
            issue.flag = true;
          } else if (!issue.reviewer) {
            const nested = cleaned.match(/(?:复核人|验证者)\s*[：:]\s*([^；;，,|\s]+)/);
            const maybe = nested ? personValue(nested[1]) : personValue(value);
            if (!isPlaceholderPerson(maybe) && !/通过|完成/.test(cleaned)) {
              issue.reviewer = maybe;
            }
          }
        }
        tableIssues.set(id, issue);
      }
      continue;
    }
    // 事件流水：表头有日期 + 事件/阶段/现象/证据/影响/记录人之一
    const dateIdx = header.findIndex((cell) => /^(?:日期|date)$/i.test(cell) || /日期/.test(cell));
    const isEventTable =
      dateIdx >= 0 &&
      header.some((cell) => /阶段|现象|事件|证据|影响|记录人/.test(cell)) &&
      !header.some((cell) => /级别|优先级|WF\s*编号/i.test(cell));
    if (isEventTable) {
      const idx = (pattern) => header.findIndex((cell) => pattern.test(cell));
      const stageIdx = idx(/阶段|类型|阶段/);
      const phenomenonIdx = idx(/现象|事件|问题/);
      const evidenceIdx = idx(/证据/);
      const impactIdx = idx(/影响/);
      const recorderIdx = idx(/记录人/);
      for (const row of table.rows) {
        if (!row.some((cell) => cell)) continue;
        if (row.every((cell) => SEPARATOR_CELL_RE.test(cell))) continue;
        events.push({
          date: row[dateIdx] ? dateInText(row[dateIdx]) ?? stripBold(row[dateIdx]) : null,
          stage: stageIdx >= 0 ? stripBold(row[stageIdx] ?? '') : '',
          phenomenon: phenomenonIdx >= 0 ? stripBold(row[phenomenonIdx] ?? '') : '',
          evidence: evidenceIdx >= 0 ? stripBold(row[evidenceIdx] ?? '') : '',
          impact: impactIdx >= 0 ? stripBold(row[impactIdx] ?? '') : '',
          recorder: recorderIdx >= 0 ? stripBold(row[recorderIdx] ?? '') : '',
        });
      }
    }
  }

  // 解析 `## WF-YYYY-NN · ...` 问题单详情节
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  let currentId = '';
  let currentLines = [];
  const flush = () => {
    if (!currentId) return;
    const parsed = parseIssueDetailLines(currentLines);
    parsed.id = currentId;
    const existing = details.get(currentId);
    if (existing) {
      // 同一编号多个详情节（如复制模板）：把行拼起来再解析
      existing.lines.push(...currentLines);
    } else {
      details.set(currentId, { lines: [...currentLines], title: parsed.title });
    }
  };
  let inIssue = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const heading = line.match(/^(#{2,3})\s+(.*)$/);
    if (heading) {
      const title = stripBold(heading[2]);
      const idMatch = title.match(/^(WF[-_A-Za-z0-9]+)/i);
      if (idMatch) {
        flush();
        currentId = idMatch[1].toUpperCase();
        currentLines = [];
        inIssue = true;
        const parsedTitle = title.replace(/^WF[-_A-Za-z0-9]+\s*[·:：\-—]?\s*/i, '').trim();
        details.set(currentId, { lines: [], title: parsedTitle });
        continue;
      }
      if (/问题单目录|事件流水/.test(title)) {
        flush();
        currentId = '';
        currentLines = [];
        inIssue = false;
        continue;
      }
      if (inIssue) {
        currentLines.push(rawLine);
        continue;
      }
    }
    if (inIssue) currentLines.push(rawLine);
  }
  flush();

  const detailMap = new Map();
  for (const [id, detail] of details) {
    const parsed = parseIssueDetailLines(detail.lines);
    parsed.id = id;
    parsed.title = detail.title || parsed.title;
    detailMap.set(id, parsed);
  }

  const ids = new Set([...tableIssues.keys(), ...detailMap.keys()]);
  const issues = [];
  for (const id of [...ids].sort()) {
    const tableIssue = tableIssues.get(id);
    const detail = detailMap.get(id);
    const priority = detail?.priority || tableIssue?.priority || '';
    const status = detail?.status || tableIssue?.status || '';
    const rawArtifacts = [...(tableIssue?.artifactTexts ?? []), ...(detail?.artifactLines ?? [])];
    const checked = detail?.checkedArtifacts ?? [];
    let hasArtifact = checked.some((item) => hasArtifactValue(item, priority));
    if (!hasArtifact) hasArtifact = rawArtifacts.some((item) => hasArtifactValue(item, priority));
    const fixer = detail?.fixer || tableIssue?.fixer || '';
    const reviewer = detail?.reviewer || tableIssue?.reviewer || '';
    const independentReview =
      Boolean(detail?.independentFlag) ||
      (!isPlaceholderPerson(reviewer) && (fixer === '' || !samePerson(reviewer, fixer)));
    const created = detail?.created || tableIssue?.created || null;
    const closedDate = detail?.closed || tableIssue?.closed || null;
    const closed =
      isClosedStatus(status) || (Boolean(closedDate) && stripBold(status).trim() === '');
    const closeDays =
      closed && created && closedDate ? Math.max(0, diffDays(closedDate, created) ?? 0) : null;
    issues.push({
      id,
      title: detail?.title || tableIssue?.title || '',
      priority,
      status,
      closed,
      hasArtifact,
      fixer,
      reviewer,
      independentReview,
      created,
      closedDate,
      closeDays,
      artifacts: rawArtifacts.filter((item) => !isPlaceholderArtifact(item)),
      checkedArtifacts: checked,
    });
  }
  return { events, issues };
}

export function computeWorkflow(root) {
  const rel = 'docs/流程/工作流问题台账.md';
  const text = readText(join(root, ...rel.split('/')));
  if (text == null) {
    return {
      ledgerExists: false,
      eventCount: 0,
      events: [],
      issueCount: 0,
      issues: [],
      openIssueCount: 0,
      p1Count: 0,
      p1WithArtifact: 0,
      p1ArtifactRate: null,
      p1WithIndependentReview: 0,
      p1ReviewRate: null,
      p2Count: 0,
      p2WithArtifact: 0,
      p2ArtifactRate: null,
      p2WithIndependentReview: 0,
      p2ReviewRate: null,
      reviewedCount: 0,
      reviewRate: null,
      closedCount: 0,
      closeDaySamples: 0,
      avgCloseDays: null,
    };
  }
  const { events, issues } = parseWorkflowLedger(text);
  const p1 = issues.filter((issue) => issue.priority === 'P1');
  const p1WithArtifact = p1.filter((issue) => issue.hasArtifact).length;
  const p1WithIndependentReview = p1.filter((issue) => issue.independentReview).length;
  const p2 = issues.filter((issue) => issue.priority === 'P2');
  const p2WithArtifact = p2.filter((issue) => issue.hasArtifact).length;
  const p2WithIndependentReview = p2.filter((issue) => issue.independentReview).length;
  const reviewedCount = issues.filter((issue) => issue.independentReview).length;
  const closed = issues.filter((issue) => issue.closed);
  const closeSamples = closed.filter((issue) => issue.closeDays != null);
  const avgCloseDays = closeSamples.length
    ? closeSamples.reduce((sum, issue) => sum + issue.closeDays, 0) / closeSamples.length
    : null;
  return {
    ledgerExists: true,
    eventCount: events.length,
    events,
    issueCount: issues.length,
    issues,
    openIssueCount: issues.filter((issue) => !issue.closed).length,
    p1Count: p1.length,
    p1WithArtifact,
    p1ArtifactRate: p1.length === 0 ? null : p1WithArtifact / p1.length,
    p1WithIndependentReview,
    p1ReviewRate: p1.length === 0 ? null : p1WithIndependentReview / p1.length,
    p2Count: p2.length,
    p2WithArtifact,
    p2ArtifactRate: p2.length === 0 ? null : p2WithArtifact / p2.length,
    p2WithIndependentReview,
    p2ReviewRate: p2.length === 0 ? null : p2WithIndependentReview / p2.length,
    reviewedCount,
    reviewRate: issues.length === 0 ? null : reviewedCount / issues.length,
    closedCount: closed.length,
    closeDaySamples: closeSamples.length,
    avgCloseDays,
  };
}

// ---------------------------------------------------------------------------
// 汇总 + 渲染
// ---------------------------------------------------------------------------

function buildSummary(result) {
  const missingSources = [];
  if (!result.entry.agents.exists) missingSources.push('AGENTS.md');
  if (!result.entry.bootPack.exists) missingSources.push('docs/项目记忆/开工包.md');
  if (!result.taskCards.sourceExists) missingSources.push('docs/任务卡/');
  if (!result.receipts.sourceExists) missingSources.push('docs/汇报/回执-*.md');
  if (!result.decisions.exists) missingSources.push('docs/待决策.md');
  if (!result.workflow.ledgerExists) missingSources.push('docs/流程/工作流问题台账.md');

  const hasAnyData =
    result.entry.agents.exists ||
    result.entry.bootPack.exists ||
    result.taskCards.sourceExists ||
    result.receipts.sourceExists ||
    result.decisions.exists ||
    result.workflow.ledgerExists;

  const cards = result.taskCards;
  const receipts = result.receipts.protocolWindow;
  const decisions = result.decisions;
  const wf = result.workflow;

  const problems = [];
  if (cards.incompleteCount > 0) problems.push(`任务卡缺字段 ${cards.incompleteCount} 张`);
  if (cards.overdueCount > 0) problems.push(`超期任务卡 ${cards.overdueCount} 张`);
  if (receipts.total > 0 && receipts.withTaskId < receipts.total) {
    problems.push(`近七日适用回执缺 task_id ${receipts.total - receipts.withTaskId} 份`);
  }
  if (receipts.total > 0 && receipts.withHandoff < receipts.total) {
    problems.push(`近七日适用回执缺 ## 交接 ${receipts.total - receipts.withHandoff} 份`);
  }
  if (decisions.openCount > 0) problems.push(`待拍板 ${decisions.openCount} 项`);
  if (wf.p1Count > 0 && wf.p1WithArtifact < wf.p1Count) {
    problems.push(`P1 无修复产物 ${wf.p1Count - wf.p1WithArtifact} 个`);
  }
  if (wf.p1Count > 0 && wf.p1WithIndependentReview < wf.p1Count) {
    problems.push(`P1 无独立复核 ${wf.p1Count - wf.p1WithIndependentReview} 个`);
  }
  const closedP2Missing = wf.issues.filter(
    (issue) =>
      issue.priority === 'P2' && issue.closed && (!issue.hasArtifact || !issue.independentReview),
  ).length;
  if (closedP2Missing > 0) problems.push(`已关闭 P2 缺产物或独立复核 ${closedP2Missing} 个`);
  if (wf.openIssueCount > 0) problems.push(`未关闭 WF 问题单 ${wf.openIssueCount} 个`);
  if (wf.eventCount > 0) problems.push(`流程摩擦事件 ${wf.eventCount} 条`);

  const pct = (value) => (value == null ? '—（无样本）' : `${(value * 100).toFixed(1)}%`);
  const actions = [];
  let status = 'ok';
  let headline = '';

  if (!hasAnyData) {
    status = 'no_data';
    headline = '无数据：入口、任务卡、回执、待决策、WF 台账均缺失，无法判断工作流健康（no_data，不代表健康）。';
    actions.push('先补齐 AGENTS.md、docs/项目记忆/开工包.md、任务卡、回执、待决策、WF 台账等输入，再重跑；无数据不能记为健康。');
    actions.push('数据补齐前不要用本报告做“全绿”结论；本周只改 1–2 件流程，先建立最小可核查输入。');
  } else {
    const parts = [];
    if (missingSources.length) parts.push(`缺失来源 ${missingSources.length} 个`);
    if (cards.total > 0) parts.push(`任务卡完整 ${cards.complete}/${cards.total}、超期 ${cards.overdueCount}`);
    if (receipts.total > 0) {
      parts.push(
        `近七日适用回执 ${receipts.total} 份（task_id ${pct(receipts.taskIdCoverage)}、交接 ${pct(receipts.handoffCoverage)}）`,
      );
    } else {
      parts.push('近七日适用回执无样本');
    }
    if (decisions.openCount > 0) {
      parts.push(`待拍板 ${decisions.openCount} 项（最老 ${decisions.oldestDays ?? '—'} 天）`);
    }
    if (wf.ledgerExists) {
      const p2Part =
        wf.p2Count > 0
          ? `、P2 ${wf.p2Count} 个（有产物 ${pct(wf.p2ArtifactRate)}、独立复核 ${pct(wf.p2ReviewRate)}）`
          : '';
      parts.push(
        `WF 事件 ${wf.eventCount} 条、P1 ${wf.p1Count} 个（有产物 ${pct(wf.p1ArtifactRate)}、独立复核 ${pct(wf.p1ReviewRate)}）${p2Part}、全部独立复核 ${pct(wf.reviewRate)}（${wf.reviewedCount}/${wf.issueCount}）`,
      );
    }
    if (problems.length === 0 && missingSources.length === 0) {
      status = 'ok';
      headline = `未发现待处理信号（数据来源齐全；仍只代表机械指标，不等于验收/质量合格）：${parts.join('；')}。`;
    } else {
      status = 'attention';
      const problemText = problems.length ? `问题：${problems.join('、')}` : '来源不完整';
      headline = `需关注（${problemText}）：${parts.join('；')}。`;
    }

    if (missingSources.length) {
      actions.push(`补齐缺失数据源：${missingSources.join('、')}（缺失会让指标为 0/null，不代表无问题）。`);
    }
    if (cards.incompleteCount > 0 || cards.overdueCount > 0) {
      actions.push(`优先处理任务卡：补全 ${cards.incompleteCount} 张缺字段卡、跟进 ${cards.overdueCount} 张超期卡。`);
    }
    if (receipts.total > 0 && receipts.withTaskId < receipts.total) {
      actions.push(`补齐近七日适用回执的 task_id（缺 ${receipts.total - receipts.withTaskId}/${receipts.total} 份）。`);
    }
    if (receipts.total > 0 && receipts.withHandoff < receipts.total) {
      actions.push(`补齐近七日适用回执的「## 交接」段（缺 ${receipts.total - receipts.withHandoff}/${receipts.total} 份），并按严格回执校验复核必填字段。`);
    }
    if (decisions.openCount > 0) {
      actions.push(
        `有 ${decisions.openCount} 项待拍板（最老 ${decisions.oldestDays ?? '—（缺日期）'} 天）：用带选项的问题卡片请用户拍板，不要只写在回执散文里。`,
      );
    }
    if (
      (wf.p1Count > 0 && (wf.p1WithArtifact < wf.p1Count || wf.p1WithIndependentReview < wf.p1Count)) ||
      closedP2Missing > 0
    ) {
      actions.push(
        `WF 台账：P1 缺修复产物 ${wf.p1Count - wf.p1WithArtifact} 个、缺独立复核 ${wf.p1Count - wf.p1WithIndependentReview} 个；已关闭 P2 缺产物/独立复核 ${closedP2Missing} 个；P1/P2 关闭必须有产物且验证者≠修复者，P1 不接受“接受风险”。`,
      );
    }
    if (wf.openIssueCount > 0 || wf.eventCount > 0) {
      actions.push(`WF 台账有 ${wf.eventCount} 条事件、${wf.openIssueCount} 个未关闭问题单：lead 分诊 P1/P2/P3，并补产物与独立验证。`);
    }
    actions.push('本周只改 1–2 件流程（从 P1/最高频摩擦里选），不靠改指标变绿；每周抽 3 份回执/交接独立复核。');
  }

  return { status, headline, actions, missingSources };
}

/**
 * 计算完整健康报告结果（纯函数，不写文件）。
 * @param {{ root?: string, date?: string }} [options]
 */
export function computeWorkflowHealth(options = {}) {
  const root = resolve(options.root ?? process.cwd());
  const date = options.date ?? todayLocal();
  const result = {
    date,
    entry: computeEntry(root),
    taskCards: computeTaskCards(root, date),
    receipts: computeReceipts(root, date),
    decisions: computeDecisions(root, date),
    workflow: computeWorkflow(root),
  };
  result.summary = buildSummary(result);
  return result;
}

const pctText = (value) => (value == null ? '—（无样本）' : `${(value * 100).toFixed(1)}%`);
const fractionText = (value) => (value == null ? '—（分母 0 / 无数据）' : `${(value * 100).toFixed(1)}%`);
const dash = (value) => (value == null ? '—' : String(value));

function renderReceiptTable(lines, files) {
  if (!files.length) return;
  lines.push('', '| 回执 | 可读 | 含 task_id | 含 ## 交接 |', '| --- | --- | --- | --- |');
  for (const file of files) {
    lines.push(
      `| \`${file.file}\` | ${file.readable ? '是' : '否'} | ${file.hasTaskId ? '✓' : '✗'} | ${file.hasHandoff ? '✓' : '✗'} |`,
    );
  }
}

/** 渲染 Markdown 报告（不含时间戳，重复运行输出一致）。 */
export function renderMarkdown(result, options = {}) {
  const lines = [];
  const date = result.date;
  const rootArg = options.root ? ` --root ${options.root}` : '';
  lines.push(`# 工作流健康 · ${date}`, '');
  lines.push(
    `> 生成物，勿手改；重跑：\`node scripts/workflow-health.mjs${rootArg} --date ${date} --write\`。零第三方依赖、只读统计、不联网。`,
  );
  lines.push(
    '> 缺失文件/空目录不会崩溃，也不会显示为健康：无分母的比率用「—」和 null，空仓结论为 no_data。',
  );
  lines.push('');

  // 摘要
  const summary = result.summary;
  lines.push('## 摘要', '');
  lines.push(`**结论**：${summary.headline}`, '');
  lines.push(`- 状态：\`${summary.status}\`（ok / attention / no_data）`);
  if (summary.missingSources.length) {
    lines.push(`- 缺失来源（${summary.missingSources.length}）：${summary.missingSources.map((item) => `\`${item}\``).join('、')}`);
  } else {
    lines.push('- 缺失来源（0）：无');
  }
  for (const action of summary.actions) lines.push(`- ${action}`);
  lines.push('');

  // 入口
  const entry = result.entry;
  lines.push('## 1. 入口', '');
  lines.push('| 来源 | 路径 | 文件 | 行数 | 字符数 | 粗估 token |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  const entryRow = (label, item) =>
    `| ${label} | \`${item.path}\` | ${item.exists ? '有' : '缺失'} | ${dash(item.lines)} | ${dash(item.chars)} | ${dash(item.approxTokens)} |`;
  lines.push(entryRow('AGENTS', entry.agents));
  lines.push(entryRow('开工包', entry.bootPack));
  lines.push(
    `| 合计 | — | ${entry.total.chars == null ? '缺失' : '已统计'} | ${dash(entry.total.lines)} | ${dash(entry.total.chars)} | ${dash(entry.total.approxTokens)} |`,
  );
  lines.push('');
  lines.push(
    `- 入口行数：AGENTS.md ${dash(entry.agents.lines)} 行、开工包 ${dash(entry.bootPack.lines)} 行、合计 ${dash(entry.total.lines)} 行；粗估 token：AGENTS ${dash(entry.agents.approxTokens)}、开工包 ${dash(entry.bootPack.approxTokens)}、合计 ${dash(entry.total.approxTokens)}。`,
  );
  lines.push(
    `- 粗估口径：token ≈ 字符数 ÷ ${APPROX_DIVISOR}（四舍五入取整，仅趋势参考，不是精确 tokenizer；缺失文件不计入合计）。`,
  );
  lines.push('');

  // 任务卡
  const cards = result.taskCards;
  lines.push('## 2. 任务卡', '');
  lines.push(
    `- 任务卡：总数 ${cards.total} 张；完整 ${cards.complete} 张；任务卡完整率：${cards.completeRate == null ? '—（无任务卡）' : `${pctText(cards.completeRate)}（${cards.complete}/${cards.total}）`}`,
  );
  const stateText = [...TASK_STATES, 'invalid']
    .map((state) => `${state} ${cards.states[state] ?? 0}`)
    .join('、');
  lines.push(`- 状态分布：${stateText}`);
  lines.push(
    `- 超期卡：${cards.overdueCount} 张（口径：仅活跃状态 ${ACTIVE_OVERDUE_STATES.join('/')}；next_check 早于报告日 ${date} 或 updated 距报告日超过 2 天，任一即算；done/cancelled/intake 不计）`,
  );
  if (cards.overdue.length) {
    lines.push('');
    lines.push('| 超期卡 ID | 文件 | 状态 | updated | next_check | 原因 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const item of cards.overdue) {
      lines.push(
        `| ${item.id || '—'} | \`${item.file}\` | ${item.state || '—'} | ${item.updated || '—'} | ${item.nextCheck || '—'} | ${item.overdueReasons.join('；')} |`,
      );
    }
  }
  if (cards.incomplete.length) {
    lines.push('');
    lines.push(
      `- 缺字段 / 不完整（${cards.incomplete.length} 张）：${cards.incomplete
        .map((item) => `\`${item.file}\`（${item.id || '无 id'}）缺：${item.missing.join('、')}`)
        .join('；')}`,
    );
  } else {
    lines.push('- 缺字段 / 不完整（0 张）：无');
  }
  lines.push(
    '- 完整口径：合法 frontmatter + id/state + 非空 owner + 非空 executor + acceptance（或正文有验收命令/测试命令）+ 合法 next_check（YYYY-MM-DD）。',
  );
  lines.push('');

  // 回执
  const receipts = result.receipts;
  const current = receipts.protocolWindow;
  lines.push('## 3. 回执', '');
  lines.push(
    `- 近七日适用回执共 ${current.total} 份。按文件名末尾真实日期计算，取报告日及前六天，且不早于 ${current.cutoverDate}。`,
    `- 近七日适用回执 task_id 覆盖率为 ${fractionText(current.taskIdCoverage)}（${current.withTaskId}/${current.total}）。`,
    `- 近七日适用回执 \`## 交接\` 覆盖率为 ${fractionText(current.handoffCoverage)}（${current.withHandoff}/${current.total}）。`,
  );
  renderReceiptTable(lines, current.files);
  lines.push('');
  lines.push('- 周报只检查 task_id 字段和二级交接标题是否存在。检查完整交接和回执内容时，运行 `node tools/check-receipt.mjs --strict <回执.md>`。');
  lines.push('');
  lines.push('<details>', '<summary>全库历史审计（不触发补缺）</summary>', '');
  lines.push(`- 总数：${receipts.total} 份（\`docs/汇报/回执-*.md\`）`);
  lines.push(
    `- 回执 task_id 覆盖率：${fractionText(receipts.taskIdCoverage)}（${receipts.withTaskId}/${receipts.total}${receipts.total === 0 ? '，无回执' : ''}）`,
  );
  lines.push(
    `- 回执 \`## 交接\` 覆盖率：${fractionText(receipts.handoffCoverage)}（${receipts.withHandoff}/${receipts.total}${receipts.total === 0 ? '，无回执' : ''}）`,
  );
  renderReceiptTable(lines, receipts.files);
  lines.push('', '</details>');
  lines.push('');

  // 待决策
  const decisions = result.decisions;
  lines.push('## 4. 待决策', '');
  if (!decisions.exists) {
    lines.push('- `docs/待决策.md` 缺失：open 项 0（无数据，不代表没有待拍板）；最老天数 —。');
  } else {
    lines.push(`- 待决策 open 项：${decisions.openCount}（口径：表格含编号/状态列，状态为 open/pending/未决/待拍板，兼容旧格式 🔵/🟡 未关闭项）`);
    lines.push(
      `- 最老天数：${decisions.oldestDays == null ? '—（无带日期的 open 项）' : `${decisions.oldestDays} 天（${decisions.oldest.id}，日期 ${decisions.oldest.date}）`}（按记录日期列/行内 YYYY-MM-DD 相对 ${date} 计算；无日期 open 项 ${decisions.undatedOpen} 个）`,
    );
    if (decisions.items.length) {
      lines.push('');
      lines.push('| 编号 | 日期 | 已等天数 | 问题 | 状态 |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const item of decisions.items) {
        lines.push(
          `| ${item.id} | ${item.date ?? '—'} | ${item.days ?? '—'} | ${item.question || '—'} | ${item.status} |`,
        );
      }
    }
  }
  lines.push('');

  // WF
  const wf = result.workflow;
  lines.push('## 5. WF / 流程摩擦', '');
  lines.push(`- 台账：\`docs/流程/工作流问题台账.md\`（${wf.ledgerExists ? '存在' : '缺失'}）`);
  if (!wf.ledgerExists) {
    lines.push('- 台账缺失：无数据；事件 0、问题单 0、P1 0，各项率为「—」/ null（不是健康）。');
  } else {
    lines.push(`- 摩擦事件 / 事件流水：${wf.eventCount} 条`);
    lines.push(
      `- 问题单：${wf.issueCount} 个（未关闭 ${wf.openIssueCount}；已关闭 ${wf.closedCount}）`,
    );
    lines.push(
      `- P1 问题数：${wf.p1Count}；P1 有产物率：${fractionText(wf.p1ArtifactRate)}（${wf.p1WithArtifact}/${wf.p1Count}）；P1 独立复核率：${fractionText(wf.p1ReviewRate)}（${wf.p1WithIndependentReview}/${wf.p1Count}）`,
    );
    lines.push(
      `- P2 问题数：${wf.p2Count}；P2 有产物率：${fractionText(wf.p2ArtifactRate)}（${wf.p2WithArtifact}/${wf.p2Count}）；P2 独立复核率：${fractionText(wf.p2ReviewRate)}（${wf.p2WithIndependentReview}/${wf.p2Count}）`,
    );
    lines.push(
      `- 平均关闭天数：${wf.avgCloseDays == null ? '—（无已关闭且起止日期齐全的问题单）' : `${wf.avgCloseDays.toFixed(1)} 天（${wf.closeDaySamples} 个样本）`}`,
    );
    lines.push(
      `- 独立复核（全部问题单）：${fractionText(wf.reviewRate)}（${wf.reviewedCount}/${wf.issueCount}）`,
    );
    if (wf.issues.length) {
      lines.push('');
      lines.push('| WF 编号 | 级别 | 状态 | 有产物 | 独立复核 | 记录日 → 关闭日 | 关闭天数 | 问题 |');
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const issue of wf.issues) {
        const span =
          issue.created || issue.closedDate
            ? `${issue.created ?? '—'} → ${issue.closedDate ?? '—'}`
            : '—';
        lines.push(
          `| ${issue.id} | ${issue.priority || '—'} | ${issue.status || '—'} | ${issue.hasArtifact ? '✓' : '✗'} | ${issue.independentReview ? '✓' : '✗'} | ${span} | ${issue.closeDays ?? '—'} | ${issue.title || '—'} |`,
        );
      }
    }
    if (wf.events.length) {
      lines.push('');
      lines.push('| 日期 | 阶段 | 一句话现象 | 证据 | 记录人 |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const event of wf.events) {
        lines.push(
          `| ${event.date ?? '—'} | ${event.stage || '—'} | ${event.phenomenon || '—'} | ${event.evidence || '—'} | ${event.recorder || '—'} |`,
        );
      }
    }
  }
  lines.push('');
  lines.push(
    '- WF 口径：解析问题单目录表（WF 编号/一句话问题/级别/状态/修复产物/验证/负责/复核人/复查日）与 `## WF-…` 详情节；事件数=事件流水表数据行；有产物=产物列/勾选修复产物条目为非占位文本且非 P1/P2 的“接受风险”（P3 才可接受风险）；独立复核=有真实复核人/验证者且与修复人不同（或明确独立复核）；占位值统一按「空/—/-/无/暂无/待…/未…/pending/todo/TBD/null/N/A/<…>」排除（如「待独立复核」「待冷启动复核」不算复核人）；P1/P2/全部独立复核率分母分别为 P1 数/P2 数/全部问题单数；平均关闭天数=已关闭且记录日/关闭日齐全的 (关闭日−记录日) 算术均值。',
  );
  lines.push('- 无数据边界：缺失来源记 0/null/— 并进摘要；0 分母的率一律 null，不写成 100%/0%。');
  lines.push(
    '- 既有四项指标（回执一次通过率 / P1、P2 密度 / 返工率 / 回滚误发）见 `scripts/metrics.mjs`；本报告不内嵌其数字，避免过期。',
  );
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export function parseArgs(argv) {
  const options = { json: false, write: false, help: false, root: null, date: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      options.json = true;
      continue;
    }
    if (arg === '--write') {
      options.write = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    let key = '';
    let value = '';
    if (arg.startsWith('--root=') || arg.startsWith('--date=')) {
      key = arg.slice(2, arg.indexOf('='));
      value = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--root' || arg === '--date') {
      key = arg.slice(2);
      value = argv[i + 1] ?? '';
      if (!value || value.startsWith('--')) throw new Error(`${arg} 缺少参数`);
      i += 1;
    } else {
      throw new Error(`不认识的参数：${arg}（--help 看用法）`);
    }
    if (!value) throw new Error(`--${key} 缺少参数`);
    options[key] = value;
  }
  if (options.date && !isValidDate(options.date)) {
    throw new Error(`--date 要真实日期 YYYY-MM-DD：${options.date}`);
  }
  return options;
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(
      [
        '用法：node scripts/workflow-health.mjs [--root <目录>] [--date YYYY-MM-DD] [--json] [--write]',
        '',
        '  --root <目录>   统计另一个仓库根（默认当前目录）',
        '  --date <日期>   报告日期，默认本机今天',
        '  --json          stdout 只输出结构化 JSON（不混日志）',
        '  --write         写 docs/汇报/工作流健康-YYYY-MM-DD.md',
        '  --help          显示本说明',
        '',
      ].join('\n'),
    );
    return 0;
  }
  const root = resolve(options.root ?? process.cwd());
  const date = options.date ?? todayLocal();
  const result = computeWorkflowHealth({ root, date });
  let writtenPath = null;
  if (options.write) {
    writtenPath = join(root, 'docs', '汇报', `工作流健康-${date}.md`);
    try {
      mkdirSync(dirname(writtenPath), { recursive: true });
      writeFileSync(writtenPath, renderMarkdown(result), 'utf8');
    } catch (error) {
      process.stderr.write(`写不了 ${writtenPath}：${error.message}\n`);
      return 1;
    }
    result.written = posix(relative(root, writtenPath));
  }
  if (options.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  }
  if (options.write) {
    process.stdout.write(`已写 ${relative(root, writtenPath).split(sep).join('/')}\n`);
    process.stdout.write(`${result.summary.headline}\n`);
    return 0;
  }
  process.stdout.write(renderMarkdown(result));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
