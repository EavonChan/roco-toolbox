#!/usr/bin/env node
/**
 * 自迭代指标统计（2026-12-06，S14）。
 *
 * 为什么有它：`docs/汇报/Agent自迭代-对照与改进-2026-12-06.md` §3 指出「没有指标：
 * REV 每轮 P1/P2 数、验收返工率、发版回滚次数、PR 一次通过率」——没有度量就没法判断
 * 流程改动是变好还是变坏。本脚本从仓库里已经存在的产物（回执 / 审阅 / 待修表 / 现状）
 * 算出四个指标，生成 `docs/汇报/指标-<YYYY-MM-DD>.md`，并留一份机器可读 JSON。
 *
 * 四个指标（口径写死在这里；解释与局限见 `docs/流程/指标口径.md`）：
 *   1. 回执一次通过率 = 通过 `tools/check-receipt.mjs` 的回执数 / 回执总数；
 *   2. P1 密度        = 审阅报告里 `P1` 提及次数 / 报告份数（P2 同式，分开输出）；
 *   3. 返工率        = `docs/待修.md` + `docs/待修清单.md` 里「已修 / 已完成」条目 / 总条目；
 *   4. 回滚/误发     = `docs/项目记忆/现状.md` 与 `docs/汇报/*.md` 里「回滚 / 误发 / 恢复」
 *                      命中的**日期条数**（同一日期算一条）。
 *
 * 用法：
 *   node scripts/metrics.mjs                      # 写 docs/汇报/指标-<今天>.md
 *   node scripts/metrics.mjs --json               # 只打印结构化结果（不写文件）
 *   node scripts/metrics.mjs --since 2026-12-01   # 只统计该日期之后的文档
 *   node scripts/metrics.mjs --date 2026-12-06    # 报告日期（默认本机今天）
 *   node scripts/metrics.mjs --out docs/汇报/指标-x.md
 *   node scripts/metrics.mjs --previous <文件>    # 指定「上期」，默认自动找上一份指标
 *   node scripts/metrics.mjs --root <目录>        # 统计另一个仓库根（测试用）
 *
 * 只读、不联网：只读文件 + 起 `node tools/check-receipt.mjs` 子进程；只写一个输出文件。
 * 退出码：0 正常（个别文档读不到只在明细里记 ⚠️，不中断）；1 写不了输出文件；2 用法错误。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..');

/** 回执：`docs/汇报/*回执*.md`。 */
export const RECEIPT_NAME_RE = /回执.*\.md$/;
/** 审阅：`docs/汇报/审阅-*.md`。 */
export const REVIEW_NAME_RE = /^审阅-.*\.md$/;
/** 指标文件自己：`docs/汇报/指标-<日期>.md`。 */
export const METRICS_NAME_RE = /^指标-(\d{4}-\d{2}-\d{2})\.md$/;
/** 返工率的两张表。 */
export const REWORK_FILES = ['docs/待修.md', 'docs/待修清单.md'];
/** 回滚/误发扫描源（`docs/汇报/*.md` 另行展开）。 */
export const INCIDENT_STATE_FILES = ['docs/项目记忆/现状.md'];
/** 回滚/误发关键词。 */
export const INCIDENT_KEYWORDS = ['回滚', '误发', '恢复'];
/**
 * 「发版语境」：把真正的发版事故与流程叙述分开（「宿主恢复后延迟投递」「PR 恢复合并」
 * 这类行不含发版语境，只在明细里出现，不进 `releaseDates`）。
 */
export const RELEASE_CONTEXT_RE =
  /发版|发布|部署|上线|正式站|测试站|线上|清单|APK|apk|latest|version\.json|回滚|误发|bundle|dist|构建|主页|主站/;
/** 指标文件里的机器可读块（上一期靠它读回，不靠解析人读的表格）。 */
export const METRICS_JSON_RE = /<!--\s*metrics-json\s+(\{[\s\S]*?\})\s*-->/;
/** 从文件名 / 标题 / 小节标题里认日期。 */
export const DATE_RE = /(20\d{2})-(\d{2})-(\d{2})/;
/** 行里的 `MM-DD`（年份取所在文档/小节的年份）。 */
const SHORT_DATE_RE = /(?<!\d)(\d{2})-(\d{2})(?!\d)/;
/** 表格分隔行。 */
const SEPARATOR_CELL_RE = /^:?-{2,}:?$/;
/**
 * 待修条目的编号形态：`OV-1` / `RUI-H01` / `R4-11` / `MISC-01` / `D01`。
 * 反例（故意不匹配）：`B1 手感止血`、`1`、`D01 / UI-07`（`§5 不做清单` 的合并写法）。
 */
export const ENTRY_ID_RE = /^(?:[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+|[A-Z]{1,4}\d{1,3})$/;
/** 「已修 / 已完成」判定。 */
const DONE_RE = /已修|已完成/;

/** 审阅 P1/P2 提及：前后都不能紧贴字母数字（避开 `P10` / `AP1`）。 */
const SEVERITY_RE = /(?<![A-Za-z0-9])P([12])(?![0-9A-Za-z])/g;
/**
 * 「零」断言：这些写法出现 P1/P2 时说明**没有**该等级问题，不能算一次提及。
 * 只丢掉命中片段里的那一个 P1/P2，同一行其他地方仍照常计数
 * （例如「P1 清零；余 2 条 P2」只丢 P1）。
 */
const SEVERITY_ZERO_RES = [
  /(?:P1|P2)\s*(?:=|:|：)\s*0(?:\s*条)?/g,
  /0\s*条\s*(?:P1|P2)/g,
  /(?:P1|P2)\s*清零/g,
  /(?:无|没有|没发现|未见|不存在|不新增)[^。；;|\n]{0,10}?(?:P1|P2)/g,
];
/** 回滚/误发的「零」断言与纯规则句。 */
const INCIDENT_ZERO_RES = [
  /不(?:要求|需要|必须|会|用)回滚/g,
  /无(?:回滚|误发)/g,
  /没(?:有|发生|出现)(?:过)?(?:回滚|误发)/g,
  /(?:回滚|误发)(?:次数)?\s*(?:=|:|：|为|是)\s*0(?:\s*次)?/g,
  /0\s*次(?:回滚|误发)/g,
];

const posix = (p) => p.split(sep).join('/');
const relTo = (root, abs) => posix(relative(root, abs));

/** 读文本；读不到返回 null（指标里记 error，不让整个脚本崩）。 */
function readText(abs) {
  try {
    return readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
}

/** 目录列文件（不存在 = 空目录）。 */
function listFiles(dir) {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((name) => {
        try {
          return statSync(join(dir, name)).isFile();
        } catch {
          return false;
        }
      })
      .sort();
  } catch {
    return [];
  }
}

/** 文件名里的日期（`YYYY-MM-DD`），没有就 null。 */
export function dateFromName(name) {
  const hit = String(name).match(DATE_RE);
  return hit ? hit[0] : null;
}

/** 文档里第一个标题带的日期（正文前 40 行），没有就 null。 */
function dateFromTitle(text) {
  const lines = String(text).split(/\r?\n/).slice(0, 40);
  for (const line of lines) {
    if (!/^\s*#{1,6}\s+/.test(line)) continue;
    const hit = line.match(DATE_RE);
    if (hit) return hit[0];
  }
  return null;
}

/**
 * 小节标题的日期：**必须以日期开头**才算这一段的日期（`## 2026-12-05 10:20 正式发版`）。
 * 「## 3. 规格轴（对照 `docs/方案-…-2026-12-02.md`）」这种顺带提到别的文档日期的，不算。
 */
function dateFromSectionHeading(title) {
  const trimmed = String(title).trim();
  const hit = trimmed.match(DATE_RE);
  return hit && hit.index === 0 ? hit[0] : null;
}

/** 文档日期 = 文件名里的日期，退回标题里的日期。 */
export function docDate(file, text) {
  return dateFromName(basename(file)) ?? dateFromTitle(text);
}

/** 收集 `docs/汇报/` 下匹配的文件（返回 {file, abs, text, date}）。 */
function collectReportDocs(root, matcher) {
  const dir = join(root, 'docs', '汇报');
  const out = [];
  for (const name of listFiles(dir)) {
    if (!matcher.test(name)) continue;
    const abs = join(dir, name);
    const text = readText(abs);
    if (text == null) {
      out.push({ file: relTo(root, abs), abs, text: '', date: dateFromName(name), error: true });
      continue;
    }
    out.push({ file: relTo(root, abs), abs, text, date: docDate(name, text) });
  }
  return out;
}

/** `--since` 过滤：有日期且 >= since 才留；没日期的文档在限定区间时不统计。 */
function withinSince(date, since) {
  if (!since) return true;
  return Boolean(date) && date >= since;
}

// ---------------------------------------------------------------------------
// 指标 1：回执一次通过率
// ---------------------------------------------------------------------------

/** 从 check-receipt 的 stdout 里抽出「缺什么」（最多 3 条）。 */
function parseCheckerIssues(stdout) {
  const issues = [];
  for (const line of String(stdout).split(/\r?\n/)) {
    const hit = line.match(/^\s*-\s+(?:L\d+\s+)?(.+)$/);
    if (hit) issues.push(hit[1].trim());
    if (issues.length >= 3) break;
  }
  return issues;
}

/** 跑一次 `tools/check-receipt.mjs`（子进程，exit 0 才算通过）。 */
export function checkReceiptFile(absPath, checkerPath) {
  const res = spawnSync(process.execPath, [checkerPath, absPath], { encoding: 'utf8' });
  if (res.error) return { ok: false, error: true, issues: [`跑不起校验脚本：${res.error.message}`] };
  if (res.status === 0) return { ok: true, issues: [] };
  if (res.status === 1) return { ok: false, issues: parseCheckerIssues(res.stdout) };
  return {
    ok: false,
    error: true,
    issues: [`校验脚本退出码 ${res.status}（用法错误或文件读不到）`],
  };
}

/**
 * 回执一次通过率。
 * @returns {{passed:number,total:number,rate:number|null,files:Array}}
 */
export function computeReceipts({ root, since = null, checkerPath = null }) {
  // 校验器始终用本仓库的（`--root` 只换被统计的数据，不换工具）
  const checker = checkerPath ?? join(REPO_ROOT, 'tools', 'check-receipt.mjs');
  const docs = collectReportDocs(root, RECEIPT_NAME_RE).filter((doc) =>
    withinSince(doc.date, since),
  );
  const files = [];
  let passed = 0;
  for (const doc of docs) {
    if (doc.error) {
      files.push({ file: doc.file, date: doc.date, ok: false, error: true, issues: ['文件读不到'] });
      continue;
    }
    const result = existsSync(checker)
      ? checkReceiptFile(doc.abs, checker)
      : { ok: false, error: true, issues: ['找不到 tools/check-receipt.mjs'] };
    if (result.ok) passed += 1;
    files.push({
      file: doc.file,
      date: doc.date,
      ok: result.ok,
      ...(result.error ? { error: true } : {}),
      issues: result.issues,
    });
  }
  const total = docs.length;
  return { passed, total, rate: total === 0 ? null : passed / total, files };
}

// ---------------------------------------------------------------------------
// 指标 2：P1 / P2 密度
// ---------------------------------------------------------------------------

/** 一行里「算数」的 P1/P2 等级（剔除零断言片段覆盖到的那些）。 */
function severityHits(line) {
  const spans = [];
  for (const re of SEVERITY_ZERO_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(line)) !== null) spans.push([m.index, m.index + m[0].length]);
  }
  const inside = (index) => spans.some(([from, to]) => index >= from && index < to);
  const hits = [];
  SEVERITY_RE.lastIndex = 0;
  let m;
  while ((m = SEVERITY_RE.exec(line)) !== null) {
    if (!inside(m.index)) hits.push(Number(m[1]));
  }
  return hits;
}

/** 一份审阅报告里的 P1 / P2 提及次数（只数正文，代码块里的引文也算——它们同样是结论）。 */
export function countSeverities(text) {
  let p1 = 0;
  let p2 = 0;
  for (const line of String(text).split(/\r?\n/)) {
    for (const level of severityHits(line)) {
      if (level === 1) p1 += 1;
      else p2 += 1;
    }
  }
  return { p1, p2 };
}

/**
 * P1 / P2 密度（次/份）。
 * @returns {{reports:number,p1:number,p2:number,p1PerReport:number|null,p2PerReport:number|null,combinedPerReport:number|null,files:Array}}
 */
export function computeReviews({ root, since = null }) {
  const docs = collectReportDocs(root, REVIEW_NAME_RE).filter((doc) => withinSince(doc.date, since));
  const files = [];
  let p1 = 0;
  let p2 = 0;
  for (const doc of docs) {
    const counts = doc.text ? countSeverities(doc.text) : { p1: 0, p2: 0 };
    p1 += counts.p1;
    p2 += counts.p2;
    files.push({
      file: doc.file,
      date: doc.date,
      p1: counts.p1,
      p2: counts.p2,
      ...(doc.error ? { error: true } : {}),
    });
  }
  const reports = docs.length;
  const per = (value) => (reports === 0 ? null : value / reports);
  return {
    reports,
    p1,
    p2,
    p1PerReport: per(p1),
    p2PerReport: per(p2),
    combinedPerReport: per(p1 + p2),
    files,
  };
}

// ---------------------------------------------------------------------------
// 指标 3：返工率
// ---------------------------------------------------------------------------

/** 把一行拆成表格单元；不是表格行返回 null。 */
function tableCells(line) {
  const text = String(line).trim();
  if (!text.startsWith('|')) return null;
  const inner = text.replace(/^\|/, '').replace(/\|$/, '');
  return inner.split('|').map((cell) => cell.trim());
}

/**
 * 解析「带 ID + 状态列」的表：只认表头同时有 `ID`/`编号` 与 `状态` 的表，
 * 所以 `docs/待修清单.md` 里 §5/§6/§7 那些 ID 表不会被误当成待修条目。
 * 空行不结束表：`docs/待修.md` 同一张表被空行拆成了几段。
 * 碰到「有 ID 但没有状态列」的表头，就关掉，之后再遇到合格表头才重新开。
 * @returns {Array<{id:string,status:string}>}
 */
export function parseRepairEntries(text) {
  const entries = [];
  let statusIndex = -1;
  for (const line of String(text).split(/\r?\n/)) {
    const cells = tableCells(line);
    if (!cells) continue;
    if (cells.every((cell) => SEPARATOR_CELL_RE.test(cell))) continue;
    if (cells.some((cell) => /^(?:ID|编号)$/i.test(cell))) {
      statusIndex = cells.findIndex((cell) => /^状态$/.test(cell));
      continue;
    }
    if (statusIndex < 0) continue;
    const id = cells[0] ?? '';
    if (!ENTRY_ID_RE.test(id)) continue;
    entries.push({ id, status: cells[statusIndex] ?? '' });
  }
  return entries;
}

/**
 * 返工率：两张待修表里「已修 / 已完成」条目 ÷ 总条目。
 * @returns {{total:number,done:number,rate:number|null,files:Array}}
 */
export function computeRework({ root }) {
  const files = [];
  let total = 0;
  let done = 0;
  for (const rel of REWORK_FILES) {
    const abs = join(root, ...rel.split('/'));
    const text = readText(abs);
    if (text == null) {
      files.push({ file: rel, total: 0, done: 0, error: true });
      continue;
    }
    const entries = parseRepairEntries(text);
    const doneCount = entries.filter((entry) => DONE_RE.test(entry.status)).length;
    total += entries.length;
    done += doneCount;
    files.push({ file: rel, total: entries.length, done: doneCount });
  }
  return { total, done, rate: total === 0 ? null : done / total, files };
}

// ---------------------------------------------------------------------------
// 指标 4：发版回滚 / 误发
// ---------------------------------------------------------------------------

/** 行内直接写的日期（`YYYY-MM-DD`）。 */
function datesInLine(line) {
  const out = [];
  const re = new RegExp(DATE_RE.source, 'g');
  let m;
  while ((m = re.exec(line)) !== null) out.push(m[0]);
  return out;
}

/** 命中行上是否写了「零」断言 / 纯规则句。 */
function isZeroClaim(line) {
  return INCIDENT_ZERO_RES.some((re) => {
    re.lastIndex = 0;
    return re.test(line);
  });
}

/**
 * 回滚 / 误发：关键词命中的**日期条数**。
 * 日期取值顺序：行内 `YYYY-MM-DD` → 行内 `MM-DD`（年份取所在小节标题）→ 所在小节标题的日期。
 * 三处都没有就记成「无日期」，不进主指标（明细里报数）。文件顶部的 H1 不算小节标题，
 * 免得把「文档日期」当成事故日期。
 */
export function computeIncidents({ root, since = null }) {
  const reportDir = join(root, 'docs', '汇报');
  const sources = [...INCIDENT_STATE_FILES.map((rel) => ({ rel, abs: join(root, ...rel.split('/')) }))];
  for (const name of listFiles(reportDir)) {
    if (!name.endsWith('.md')) continue;
    // 指标文件自己也含「回滚 / 误发 / 恢复」这些词，扫进来会自己数自己
    if (METRICS_NAME_RE.test(name)) continue;
    // 回执是「本次改了什么」，常会复述指标口径或直接引用关键词；事故以 现状.md / 汇报 / 审阅 为准
    if (RECEIPT_NAME_RE.test(name)) continue;
    sources.push({ rel: `docs/汇报/${name}`, abs: join(reportDir, name) });
  }

  const hits = [];
  const byKeyword = Object.fromEntries(INCIDENT_KEYWORDS.map((word) => [word, 0]));
  const dateSet = new Set();
  const releaseDateSet = new Set();
  let undated = 0;
  let skippedByDate = 0;
  let errors = 0;

  for (const source of sources) {
    const text = readText(source.abs);
    if (text == null) {
      errors += 1;
      continue;
    }
    let sectionDate = null;
    for (const [index, line] of text.split(/\r?\n/).entries()) {
      const heading = line.match(/^(#{2,6})\s+(.*)$/);
      if (heading) {
        sectionDate = dateFromSectionHeading(heading[2]);
        continue;
      }
      const matched = INCIDENT_KEYWORDS.filter((word) => line.includes(word));
      if (matched.length === 0) continue;
      if (isZeroClaim(line)) continue;
      let date = datesInLine(line)[0] ?? null;
      if (!date) {
        const short = line.match(SHORT_DATE_RE);
        const year = (sectionDate ?? '').slice(0, 4);
        if (short && year) date = `${year}-${short[1]}-${short[2]}`;
      }
      if (!date) date = sectionDate;
      if (date && since && date < since) {
        skippedByDate += 1;
        continue;
      }
      for (const word of matched) byKeyword[word] += 1;
      const released = RELEASE_CONTEXT_RE.test(line);
      if (!date) {
        undated += 1;
        hits.push({ file: source.rel, line: index + 1, keywords: matched, date: null, released });
        continue;
      }
      dateSet.add(date);
      if (released) releaseDateSet.add(date);
      hits.push({ file: source.rel, line: index + 1, keywords: matched, date, released });
    }
  }

  const dates = [...dateSet].sort();
  const releaseDates = [...releaseDateSet].sort();
  return {
    count: dates.length,
    dates,
    releaseCount: releaseDates.length,
    releaseDates,
    byKeyword,
    undated,
    skippedByDate,
    errors,
    hits,
  };
}

// ---------------------------------------------------------------------------
// 汇总 + 上一期
// ---------------------------------------------------------------------------

/** 从一份指标 Markdown 里读回机器可读块；没有就 null。 */
export function parseEmbeddedMetrics(markdown) {
  const hit = String(markdown).match(METRICS_JSON_RE);
  if (!hit) return null;
  try {
    return JSON.parse(hit[1]);
  } catch {
    return null;
  }
}

/** 找当前日期之前最近的一份指标文件。 */
export function findPreviousMetricsFile(root, date) {
  const dir = join(root, 'docs', '汇报');
  let best = null;
  for (const name of listFiles(dir)) {
    const hit = name.match(METRICS_NAME_RE);
    if (!hit) continue;
    if (date && hit[1] >= date) continue;
    if (best === null || hit[1] > best.date) best = { date: hit[1], file: join(dir, name) };
  }
  return best;
}

/** 一期指标文件里的数值摘要（上期只用这几个数）。 */
export function summarize(result) {
  return {
    receipts: { passed: result.receipts.passed, total: result.receipts.total, rate: result.receipts.rate },
    reviews: {
      reports: result.reviews.reports,
      p1: result.reviews.p1,
      p2: result.reviews.p2,
      p1PerReport: result.reviews.p1PerReport,
      p2PerReport: result.reviews.p2PerReport,
    },
    rework: { total: result.rework.total, done: result.rework.done, rate: result.rework.rate },
    incidents: { count: result.incidents.count, dates: result.incidents.dates },
  };
}

/** 算四项变化（无上期 = null）。 */
export function computeDeltas(current, previous) {
  if (!previous) return null;
  const diff = (a, b) => (a == null || b == null ? null : a - b);
  return {
    receiptRate: diff(current.receipts.rate, previous.receipts.rate),
    p1PerReport: diff(current.reviews.p1PerReport, previous.reviews.p1PerReport),
    p2PerReport: diff(current.reviews.p2PerReport, previous.reviews.p2PerReport),
    reworkRate: diff(current.rework.rate, previous.rework.rate),
    incidentCount: diff(current.incidents.count, previous.incidents.count),
  };
}

/**
 * 一次算齐四个指标。
 * @param {{root?:string, since?:string|null, date?:string|null, previous?:string|null, checkerPath?:string|null}} options
 */
export function computeMetrics(options = {}) {
  const root = resolve(options.root ?? REPO_ROOT);
  const since = options.since ?? null;
  const date = options.date ?? todayLocal();
  const checkerPath = options.checkerPath ?? join(REPO_ROOT, 'tools', 'check-receipt.mjs');

  const result = {
    date,
    since,
    generatedAt: new Date().toISOString(),
    root: posix(root),
    receipts: computeReceipts({ root, since, checkerPath }),
    reviews: computeReviews({ root, since }),
    rework: computeRework({ root }),
    incidents: computeIncidents({ root, since }),
    previous: null,
    deltas: null,
  };

  const previousFile = options.previous
    ? resolve(root, options.previous)
    : findPreviousMetricsFile(root, date)?.file ?? null;
  if (previousFile && existsSync(previousFile)) {
    const parsed = parseEmbeddedMetrics(readText(previousFile) ?? '');
    if (parsed) {
      result.previous = {
        date: parsed.date ?? dateFromName(basename(previousFile)),
        file: relTo(root, previousFile),
        ...(parsed.summary ?? {}),
      };
      result.deltas = computeDeltas(result, result.previous);
    } else {
      result.previous = {
        date: dateFromName(basename(previousFile)),
        file: relTo(root, previousFile),
        unreadable: true,
      };
    }
  }
  result.summary = summarize(result);
  return result;
}

// ---------------------------------------------------------------------------
// 渲染
// ---------------------------------------------------------------------------

/** 本机今天的日期（用本地时区，避免 UTC 跨日）。 */
export function todayLocal(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const pct = (value) => (value == null ? '—' : `${(value * 100).toFixed(1)}%`);
const density = (value) => (value == null ? '—' : value.toFixed(2));

/** 比率变化：百分点。 */
function deltaPp(current, previous) {
  if (current == null || previous == null) return '—';
  const value = (current - previous) * 100;
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}pp`;
}

/** 密度变化。 */
function deltaDensity(current, previous) {
  if (current == null || previous == null) return '—';
  const value = current - previous;
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
}

/** 整数变化。 */
function deltaInt(current, previous) {
  if (current == null || previous == null) return '—';
  const value = current - previous;
  return `${value >= 0 ? '+' : ''}${value}`;
}

/** 渲染给人读的 Markdown（末尾带机器可读块，供下一期当「上期」）。 */
export function renderMarkdown(result) {
  const prev = result.previous && !result.previous.unreadable ? result.previous : null;
  const lines = [];

  lines.push(`# 指标 · ${result.date}`, '');
  lines.push(
    '> 生成：`node scripts/metrics.mjs`（只读、不联网）。口径与局限见 `docs/流程/指标口径.md`。',
  );
  lines.push(
    `> 统计范围：\`docs/汇报/\` 下 ${result.receipts.total} 份回执、${result.reviews.reports} 份审阅；` +
      `${REWORK_FILES.map((file) => `\`${file}\``).join('、')}；` +
      '`docs/项目记忆/现状.md` 与 `docs/汇报/*.md`。',
  );
  lines.push(
    prev
      ? `> 上期：\`${prev.file}\`（${prev.date}）。`
      : result.previous && result.previous.unreadable
        ? `> 上期：\`${result.previous.file}\` 没有机器可读块，变化列留「—」。`
        : '> 上期：无（这是第一份，变化列留「—」）。',
  );
  if (result.since) lines.push(`> \`--since ${result.since}\`：更早的文档与更早的事故日期已排除。`);
  lines.push('');

  lines.push('| 指标 | 本期 | 上期 | 变化 |');
  lines.push('| --- | --- | --- | --- |');

  const receiptsCurrent =
    result.receipts.total === 0
      ? '—（无回执）'
      : `${pct(result.receipts.rate)}（${result.receipts.passed}/${result.receipts.total}）`;
  const receiptsPrev =
    !prev || prev.receipts?.total == null
      ? '—'
      : prev.receipts.total === 0
        ? '—（无回执）'
        : `${pct(prev.receipts.rate)}（${prev.receipts.passed}/${prev.receipts.total}）`;
  lines.push(
    `| 回执一次通过率 | ${receiptsCurrent} | ${receiptsPrev} | ${deltaPp(result.receipts.rate, prev?.receipts?.rate ?? null)} |`,
  );

  for (const level of ['p1', 'p2']) {
    const value = result.reviews[`${level}PerReport`];
    const totalKey = level;
    const prevValue = prev?.reviews?.[`${level}PerReport`] ?? null;
    const label = level.toUpperCase();
    const currentCell =
      result.reviews.reports === 0
        ? '—（无审阅）'
        : `${density(value)}（${result.reviews[totalKey]} 次 / ${result.reviews.reports} 份）`;
    const prevCell =
      !prev || prev.reviews?.reports == null
        ? '—'
        : prev.reviews.reports === 0
          ? '—（无审阅）'
          : `${density(prevValue)}（${prev.reviews[totalKey]} 次 / ${prev.reviews.reports} 份）`;
    lines.push(`| ${label} 密度（次/份） | ${currentCell} | ${prevCell} | ${deltaDensity(value, prevValue)} |`);
  }

  const reworkCurrent =
    result.rework.total === 0
      ? '—（无条目）'
      : `${pct(result.rework.rate)}（${result.rework.done}/${result.rework.total}）`;
  const reworkPrev =
    !prev || prev.rework?.total == null
      ? '—'
      : prev.rework.total === 0
        ? '—（无条目）'
        : `${pct(prev.rework.rate)}（${prev.rework.done}/${prev.rework.total}）`;
  lines.push(
    `| 返工率（已修 / 总条目） | ${reworkCurrent} | ${reworkPrev} | ${deltaPp(result.rework.rate, prev?.rework?.rate ?? null)} |`,
  );

  const incidentCurrent =
    result.incidents.count === 0
      ? `0 个日期（关键词 ${result.incidents.hits.length} 处命中但都没日期）`
      : `${result.incidents.count} 个日期（回滚 ${result.incidents.byKeyword['回滚']} / 误发 ${result.incidents.byKeyword['误发']} / 恢复 ${result.incidents.byKeyword['恢复']} 处）`;
  const incidentPrev =
    !prev || prev.incidents?.count == null ? '—' : `${prev.incidents.count} 个日期`;
  lines.push(
    `| 发版回滚 / 误发（命中日期数） | ${incidentCurrent} | ${incidentPrev} | ${deltaInt(result.incidents.count, prev?.incidents?.count ?? null)} |`,
  );
  lines.push('');

  lines.push('## 明细', '');

  lines.push('### 回执（`node tools/check-receipt.mjs` 逐份跑）', '');
  if (result.receipts.files.length === 0) {
    lines.push('本期没有回执文件。', '');
  } else {
    lines.push('| 文件 | 日期 | 结果 | 缺什么 |', '| --- | --- | --- | --- |');
    for (const file of result.receipts.files) {
      const verdict = file.ok ? '✅ 通过' : file.error ? '⚠️ 跑不了' : '❌ 不合格';
      const details = (file.issues ?? []).join('；').replace(/\|/g, '\\|').slice(0, 160);
      lines.push(`| \`${file.file}\` | ${file.date ?? '—'} | ${verdict} | ${details || '—'} |`);
    }
    lines.push('');
  }

  lines.push('### 审阅（P1 / P2 出现次数）', '');
  if (result.reviews.files.length === 0) {
    lines.push('本期没有审阅报告。', '');
  } else {
    lines.push('| 文件 | 日期 | P1 | P2 |', '| --- | --- | --- | --- |');
    for (const file of result.reviews.files) {
      lines.push(`| \`${file.file}\` | ${file.date ?? '—'} | ${file.p1} | ${file.p2} |`);
    }
    lines.push('');
  }

  lines.push('### 返工（`docs/待修.md` / `docs/待修清单.md`）', '');
  lines.push('| 文件 | 条目 | 已修 / 已完成 |', '| --- | --- | --- |');
  for (const file of result.rework.files) {
    const note = file.error ? '读不到' : `${file.done} / ${file.total}`;
    lines.push(`| \`${file.file}\` | ${file.error ? '—' : file.total} | ${note} |`);
  }
  lines.push('');

  lines.push('### 回滚 / 误发 / 恢复（关键词命中）', '');
  if (result.incidents.hits.length === 0) {
    lines.push('本期没有命中。', '');
  } else {
    lines.push('| 日期 | 文件:行 | 命中 | 发版语境 |', '| --- | --- | --- | --- |');
    for (const hit of result.incidents.hits) {
      lines.push(
        `| ${hit.date ?? '—（无日期）'} | \`${hit.file}:${hit.line}\` | ${hit.keywords.join('、')} | ${hit.released ? '✅' : '—'} |`,
      );
    }
    lines.push('');
  }
  if (result.incidents.undated > 0) {
    lines.push(
      `> 另有 ${result.incidents.undated} 处命中所在行与小节都没有日期，未计入上面的日期条数（见明细「—（无日期）」）。`,
      '',
    );
  }
  if (result.incidents.errors > 0) {
    lines.push(`> ⚠️ 有 ${result.incidents.errors} 个扫描目标读不到，该部分可能不全。`, '');
  }
  if (result.incidents.count > 0) {
    lines.push(
      `> 其中带发版语境（发版 / 部署 / 正式站 / 清单 / 回滚 …）的日期 ${result.incidents.releaseCount} 个；` +
        '「恢复」在流程叙述里大量出现（如「宿主恢复后投递」），判读时以带语境的日期为准。',
      '',
    );
  }

  lines.push('## 口径提醒', '');
  lines.push('- 回执通过率 = 能过 `tools/check-receipt.mjs` 的份数 ÷ 总份数，判的是「格式与证据」，不是内容对不对；');
  lines.push('- P1/P2 密度数的是**提及次数**（同一问题在结论、表格、复审里各提一次就各算一次），只剔除「P1=0 / P1 清零 / 没发现 P1」这类零断言；');
  lines.push('- 返工率只认两张表里「已修 / 已完成」的状态列，是**存量快照**，不是本期返工量，也不能按 `--since` 切分；');
  lines.push('- 回滚/误发按**日期去重**计数；「恢复」关键词大量出现在流程叙述里，看主指标时请对照明细。');
  lines.push('');

  lines.push(
    `<!-- metrics-json ${JSON.stringify({ date: result.date, since: result.since, summary: result.summary, generatedAt: result.generatedAt })} -->`,
  );
  lines.push('');

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

/** 解析 CLI 参数（不认识的选项直接报错，别静默忽略）。 */
export function parseArgs(argv) {
  const options = {
    json: false,
    help: false,
    root: null,
    since: null,
    date: null,
    out: null,
    previous: null,
  };
  const withValue = new Set(['--root', '--since', '--date', '--out', '--previous']);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      options.json = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (withValue.has(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} 缺少参数`);
      options[arg.slice(2)] = value;
      i += 1;
      continue;
    }
    throw new Error(`不认识的参数：${arg}（--help 看用法）`);
  }
  if (options.since && !/^20\d{2}-\d{2}-\d{2}$/.test(options.since)) {
    throw new Error(`--since 要 YYYY-MM-DD：${options.since}`);
  }
  if (options.date && !/^20\d{2}-\d{2}-\d{2}$/.test(options.date)) {
    throw new Error(`--date 要 YYYY-MM-DD：${options.date}`);
  }
  return options;
}

/**
 * CLI 入口。
 * @returns {number} 退出码
 */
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
        '用法：node scripts/metrics.mjs [--json] [--since YYYY-MM-DD] [--date YYYY-MM-DD] [--out 文件] [--previous 文件] [--root 目录]',
        '',
        '  --json       只打印结构化结果，不写文件',
        '  --since      只统计该日期之后（含当天）的文档（待修表是存量快照，不受影响）',
        '  --date       报告日期，默认本机今天',
        '  --out        输出文件，默认 docs/汇报/指标-<date>.md',
        '  --previous   指定上期指标文件，默认自动找上一份',
        '',
      ].join('\n'),
    );
    return 0;
  }

  const root = resolve(options.root ?? REPO_ROOT);
  const result = computeMetrics({
    root,
    since: options.since,
    date: options.date,
    previous: options.previous,
  });

  if (options.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  }

  const markdown = renderMarkdown(result);
  const outPath = options.out
    ? resolve(root, options.out)
    : join(root, 'docs', '汇报', `指标-${result.date}.md`);
  try {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, markdown, 'utf8');
  } catch (error) {
    process.stderr.write(`写不了 ${outPath}：${error.message}\n`);
    return 1;
  }

  process.stdout.write(`已写 ${relTo(root, outPath)}\n`);
  process.stdout.write(
    `  回执一次通过率 ${pct(result.receipts.rate)}（${result.receipts.passed}/${result.receipts.total}）\n`,
  );
  process.stdout.write(
    `  P1 ${density(result.reviews.p1PerReport)} / P2 ${density(result.reviews.p2PerReport)} 次/份（${result.reviews.reports} 份审阅）\n`,
  );
  process.stdout.write(`  返工率 ${pct(result.rework.rate)}（${result.rework.done}/${result.rework.total}）\n`);
  process.stdout.write(`  回滚/误发 ${result.incidents.count} 个日期\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
