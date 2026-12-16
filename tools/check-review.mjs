#!/usr/bin/env node
/**
 * 审阅报告校验（2026-12-06，S11 验证基建）。
 *
 * 背景：REV 的每一条结论是否真的带证据，现在全靠人读（见
 * `docs/汇报/Agent自迭代-对照与改进-2026-12-06.md` §4②）。这个脚本先做机械判断：
 *
 *   1. 必须有「漏审自评」段（写清这轮没审到什么），且不能是空标题；
 *   2. 每条结论（列表项 / 表格数据行）必须带证据；
 *   3. 「范围与基线」「本轮没做的事」「漏审自评」这几段属于边界/自述，不做逐条要求。
 *
 * 证据的认定口径（按强度从高到低）：
 *   - `文件:行号`（如 `src/ui/MotherView.tsx:214`）——最强，优先用这个；
 *   - 可运行文件（`*.test.ts(x)` / `*.spec.ts`），因为它对应一条能复跑的命令；
 *   - 行内代码或正文里的命令（`npx vitest run …`、`git show --stat 0b0b375`）；
 *   - 提交哈希（7–40 位十六进制）；
 *   - URL；
 *   - 目录/绝对路径（截图、归档目录没有扩展名，但可追溯）。
 * 只有形容词 / 只有数字 / 只写「已通过」的结论不算带证据；
 * 「结论」「本轮最终」这类总结行、以及给子条目引话的行（以冒号结尾）不做逐条要求。
 *
 * 用法：
 *   node tools/check-review.mjs <文件.md>
 *
 * 退出码：0 合格；1 不合格；2 用法错误 / 文件读不到。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** `文件:行号`（行号可带范围 `:214-215`）。 */
export const FILE_LINE_RE =
  /[A-Za-z0-9_@./\\-]+\.(?:tsx?|mjs|cjs|jsx?|md|json|java|kt|css|html|sql|ya?ml|ps1|sh|toml):\d+(?:[-–]\d+)?/;

/** 可运行文件：单测 / e2e。 */
export const TEST_FILE_RE = /[A-Za-z0-9_@./\\-]+\.(?:test|spec)\.(?:tsx?|jsx?|mjs|cjs)/;

/** 正文里出现的命令（带至少一个参数）。 */
export const COMMAND_RE =
  /\b(?:npx|npm|pnpm|node|git|wrangler|gradlew|java|pwsh|powershell|curl|gh)\s+[-\w./\\@:]+/;

/** 提交哈希（7–40 位十六进制，两侧不能再接字母数字）。 */
export const SHA_RE = /(?<![0-9A-Za-z])[0-9a-f]{7,40}(?![0-9A-Za-z])/i;

const URL_RE = /https?:\/\/\S+/;
const INLINE_CODE_RE = /`[^`\n]+`/;

/** 目录路径 / 绝对路径：截图或归档目录没有扩展名，但同样是可追溯的证据。 */
const DIR_PATH_RE = /(?:[A-Za-z]:\\[^\s`"'）)]+|\bdocs\/[A-Za-z0-9_.\/-]+)/;

/** 总结/口径行：它是对全文的归纳，本身不需要再补一条证据。 */
const VERDICT_RE = /^(?:结论|本轮最终|最终口径|最终|口径|结论不变)/;

/** 这些段的条目属于边界/自述，不逐条要求证据。 */
export const EXEMPT_SECTION_RE = /漏审自评|没做|未做|不做什么|边界|范围|基线|背景|触发|用法|如何跑|怎么跑/;

const has = (re, text) => re.test(text);

/** 行内代码里的路径 / 测试文件 / 命令 / 哈希也算证据。 */
function inlineCodeHasEvidence(text) {
  const spans = text.match(new RegExp(INLINE_CODE_RE.source, 'g')) ?? [];
  return spans.some((span) => {
    const body = span.replace(/^`+|`+$/g, '');
    return (
      has(FILE_LINE_RE, body) ||
      has(TEST_FILE_RE, body) ||
      has(COMMAND_RE, body) ||
      has(SHA_RE, body) ||
      has(URL_RE, body) ||
      has(DIR_PATH_RE, body)
    );
  });
}

/** 一段文字是否带证据。 */
export function hasEvidence(text) {
  return (
    has(FILE_LINE_RE, text) ||
    has(TEST_FILE_RE, text) ||
    has(COMMAND_RE, text) ||
    has(SHA_RE, text) ||
    has(URL_RE, text) ||
    has(DIR_PATH_RE, text) ||
    inlineCodeHasEvidence(text)
  );
}

/**
 * 粗解析 Markdown：行（含围栏代码块）、段、表格行。
 * 与 `tools/check-receipt.mjs` 的解析口径一致，两边都只做本脚本需要的最小子集。
 */
export function parseDoc(text) {
  const rawLines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  const lines = rawLines.map((raw, index) => ({
    no: index + 1,
    raw,
    text: raw.trim(),
    kind: 'text',
    inCode: false,
  }));

  let fenceChar = null;
  for (const line of lines) {
    const t = line.text;
    if (fenceChar) {
      if (t.startsWith(fenceChar.repeat(3))) {
        line.kind = 'fence-end';
        line.inCode = true;
        fenceChar = null;
      } else {
        line.kind = 'code';
        line.inCode = true;
      }
      continue;
    }
    const open = t.match(/^(`{3,}|~{3,})/);
    if (open) {
      line.kind = 'fence-start';
      line.inCode = true;
      fenceChar = open[1][0];
    }
  }

  for (const line of lines) {
    if (line.inCode) continue;
    const t = line.text;
    if (!t) {
      line.kind = 'blank';
      continue;
    }
    if (/^#{1,6}\s+/.test(t)) {
      line.kind = 'heading';
      continue;
    }
    const bold = t.match(/^\*\*([^*]{1,40})\*\*[:：]?$/);
    if (bold) {
      line.kind = 'heading';
      line.headingText = bold[1].trim();
      continue;
    }
    if (/^[-*+]\s+/.test(t)) {
      line.kind = 'bullet';
      continue;
    }
    if (/^\d+[.)]\s+/.test(t)) {
      line.kind = 'numbered';
      continue;
    }
    if (t.startsWith('|')) {
      line.kind = 'table';
      continue;
    }
    if (t.startsWith('>')) line.kind = 'quote';
  }

  const sections = [];
  let section = { title: '(前言)', level: 0, startLine: 1, endLine: null, lines: [] };
  for (const line of lines) {
    if (line.kind === 'heading') {
      section.endLine = line.no - 1;
      sections.push(section);
      const title =
        line.headingText ??
        line.text
          .replace(/^#{1,6}\s+/, '')
          .replace(/\*\*/g, '')
          .trim();
      section = {
        title,
        level: (line.text.match(/^#+/) ?? [''])[0].length || 2,
        startLine: line.no,
        endLine: null,
        lines: [],
      };
      continue;
    }
    section.lines.push(line);
  }
  section.endLine = lines.length;
  sections.push(section);

  const sectionOf = new Map();
  for (const item of sections) {
    for (let no = item.startLine; no <= (item.endLine ?? lines.length); no += 1) {
      sectionOf.set(no, item);
    }
  }

  return { lines, sections, sectionOf };
}

const SEPARATOR_RE = /^\|[\s:|-]+\|$/;

/** 表格数据行：跳过表头（下一行是分隔行）与分隔行本身。 */
function tableDataRows(doc) {
  const rows = [];
  const byNo = new Map(doc.lines.map((line) => [line.no, line]));
  for (const line of doc.lines) {
    if (line.kind !== 'table') continue;
    if (SEPARATOR_RE.test(line.text)) continue;
    const next = byNo.get(line.no + 1);
    if (next && SEPARATOR_RE.test(next.text)) continue; // 表头
    rows.push(line);
  }
  return rows;
}

/** 列表项（bullet / numbered），代码块里的不算。 */
function listItems(doc) {
  return doc.lines.filter(
    (line) => (line.kind === 'bullet' || line.kind === 'numbered') && !line.inCode,
  );
}

/** 段内可见内容行。 */
function sectionTexts(section) {
  return section.lines.filter((line) => line.text && line.kind !== 'blank');
}

function excerpt(text, max = 70) {
  const cleaned = text
    .replace(/^[-*+]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > max ? `${cleaned.slice(0, max)}…` : cleaned;
}

/**
 * 校验审阅正文。
 * @param {string} text Markdown 正文
 * @param {{ name?: string }} [options]
 * @returns {{ ok: boolean, issues: Array<{code: string, message: string, line?: number}>, notes: string[], stats: {conclusions: number, evidenced: number} }}
 */
export function checkReview(text, options = {}) {
  const doc = parseDoc(text);
  const issues = [];
  const notes = [];

  // R1 漏审自评
  const selfAudit = doc.sections.find((section) => /漏审自评/.test(section.title));
  if (!selfAudit) {
    issues.push({
      code: 'no-self-audit',
      message:
        '缺少「漏审自评」段：需要一个标题含「漏审自评」的小节，写清这轮哪些没审到、哪些只有弱证据',
    });
  } else if (sectionTexts(selfAudit).length === 0) {
    issues.push({
      code: 'empty-self-audit',
      message: `「漏审自评」段是空的（L${selfAudit.startLine}）`,
      line: selfAudit.startLine,
    });
  } else {
    notes.push(
      `「漏审自评」：L${selfAudit.startLine} 起，${sectionTexts(selfAudit).length} 行`,
    );
  }

  // R2 每条结论带证据
  const exempt = (line) => {
    const section = doc.sectionOf.get(line.no);
    return Boolean(section && EXEMPT_SECTION_RE.test(section.title));
  };
  const conclusions = [...listItems(doc), ...tableDataRows(doc)]
    .filter((line) => !exempt(line) && !line.inCode)
    .filter((line) => line.text.replace(/[|\s\-*+>#]/g, '').length > 0)
    // 「**RV-1 由 P1 降为 P2（不关闭）**：」这种是给下面子条目引话的，不是独立结论
    .filter((line) => !/[:：]\s*$/.test(line.text.replace(/\*+/g, '').trim()))
    // 总结 / 口径行是对全文的归纳，不要求自身再带一条证据
    .filter(
      (line) =>
        !VERDICT_RE.test(
          line.text
            .replace(/^[-*+]\s+/, '')
            .replace(/^\d+[.)]\s+/, '')
            .replace(/[*`]/g, '')
            .trim(),
        ),
    );

  let evidenced = 0;
  for (const item of conclusions) {
    if (hasEvidence(item.text)) {
      evidenced += 1;
      continue;
    }
    issues.push({
      code: 'no-evidence',
      message: `结论没有证据（需要「文件:行号」/ 可运行测试文件 / 命令 / 提交哈希 / URL / 目录路径）：${excerpt(item.text)}`,
      line: item.no,
    });
  }
  notes.push(
    `结论条目 ${conclusions.length} 条，带证据 ${evidenced} 条，缺证据 ${
      conclusions.length - evidenced
    } 条`,
  );

  issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

  return {
    ok: issues.length === 0,
    issues,
    notes,
    stats: { conclusions: conclusions.length, evidenced },
    name: options.name ?? '',
  };
}

/** 渲染给人看的报告。 */
export function formatReport(result) {
  const title = result.name ? `：${result.name}` : '';
  if (result.ok) {
    const lines = [`✅ 审阅报告合格${title}`];
    for (const note of result.notes) lines.push(`   · ${note}`);
    return lines.join('\n');
  }
  const lines = [`❌ 审阅报告不合格${title}`, ''];
  lines.push('缺失 / 不合格项：');
  const shown = result.issues.slice(0, 40);
  for (const issue of shown) {
    const at = issue.line ? `L${issue.line} ` : '';
    lines.push(`  - ${at}${issue.message}`);
  }
  if (result.issues.length > shown.length) {
    lines.push(`  …还有 ${result.issues.length - shown.length} 条，见上方文件`);
  }
  if (result.notes.length > 0) {
    lines.push('');
    lines.push('统计：');
    for (const note of result.notes) lines.push(`   · ${note}`);
  }
  lines.push('');
  lines.push('修法：给每条结论补「文件:行号」（首选）或一条能复跑的命令输出；');
  lines.push('      并补「漏审自评」段，写清这轮没审到什么。');
  return lines.join('\n');
}

/** CLI 入口。 */
export function main(argv = process.argv.slice(2)) {
  const target = argv.find((arg) => !arg.startsWith('-'));
  if (!target) {
    process.stderr.write('用法：node tools/check-review.mjs <文件.md>\n');
    return 2;
  }
  let text;
  try {
    text = readFileSync(resolve(target), 'utf8');
  } catch (error) {
    process.stderr.write(`读不到文件：${resolve(target)}（${error.message}）\n`);
    return 2;
  }
  const result = checkReview(text, { name: target });
  process.stdout.write(`${formatReport(result)}\n`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
