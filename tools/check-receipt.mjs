#!/usr/bin/env node
/**
 * 回执校验（2026-12-06，S11 验证基建）。
 *
 * 背景：回执/汇报文全靠人读——「命令 + 输出」有没有带、改了哪些文件、没做什么，
 * 每轮都要人工确认（见 `docs/汇报/Agent自迭代-对照与改进-2026-12-06.md` §4②）。
 * 这个脚本把最低门槛变成机械检查。
 *
 * 用法：
 *   node tools/check-receipt.mjs <文件.md> [--strict]
 *
 * 合格 = 同时满足四条：
 *   R1 有一个「命令 + 输出」代码块：围栏块内有命令行（node / npx / npm / git …），
 *      且命令之后还有非空输出行；
 *   R2 有「改了什么」段，且段内至少一处具体对象（文件路径 / 行内代码 / 数字）；
 *   R3 有「没做什么」或「边界」段（不能只有标题）；「改了什么」的每个条目也要有具体对象
 *      （文件路径 / 行内代码 / 数字），只写「修好了字体」不算；
 *   R4 结论条目不许只有形容词（「已完成」「一切正常」「稳定性良好」这类）——
 *      命中即不合格（词表在 ADJECTIVE_TOKENS，可扩充）。
 *
 * 交接段（2026-12-20 新协议，默认 warning，旧回执不破坏）：
 *   识别二级标题 `## 交接`（允许标题前缀/后缀，如 `## 交接（必填）`），
 *   字段行形如 `- 字段：值` / `- 字段: 值`，键允许中英文别名（见 HANDOFF_FIELDS）。
 *   最小字段：task_id、已完成、未做或边界、已定决策、未决或需拍板、下一步、
 *   停止条件、流程摩擦、证据路径。缺失时默认只在报告里打印 warning（不影响 exit 0）；
 *   加 `--strict` 才把缺失项列为不合格（exit 1）。
 *
 * 退出码：0 合格；1 不合格；2 用法错误 / 文件读不到。
 *
 * 已知取舍：
 *   - 只认「围栏代码块」里的命令，`> node xx` 引用块不算（引用块常是转述别人的话）；
 *   - 命令识别是白名单前缀，不解析 shell；
 *   - 「只有形容词」是启发式（词表 + 整句由词表拼成），不是语法分析。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** 常见验证/构建命令的前缀白名单（只用于识别代码块里的命令行）。 */
export const COMMAND_RE =
  /^\s*(?:[$>]\s*)?(?:npx|npm|pnpm|yarn|node|git|wrangler|gradlew|\.\/gradlew|java|pwsh|powershell|python3?|tsc|vitest|curl|gh)\b/;

/** 正文里提到命令（不要求在行首），用来判断「结论有没有具体对象」。 */
const COMMAND_INLINE_RE =
  /\b(?:npx|npm|pnpm|node|git|wrangler|gradlew|java|pwsh|powershell|curl|gh|tsc|vitest)\b/;

/** 带扩展名的文件路径（含 `file:line` 前缀）。 */
export const FILE_PATH_RE =
  /[A-Za-z0-9_@./\\-]+\.(?:tsx?|mjs|cjs|jsx?|md|json|java|kt|css|html|sql|ya?ml|ps1|sh|toml)\b/;

const URL_RE = /https?:\/\/\S+/;
const DIGIT_RE = /\d/;
const INLINE_CODE_RE = /`[^`\n]+`/;

/** 判定「只有形容词」用的词表：整句由这些词拼成（去掉标点后）即视为没有内容。 */
export const ADJECTIVE_TOKENS = [
  '已全部完成',
  '基本完成',
  '基本可用',
  '一切正常',
  '顺利完成',
  '均已修复',
  '已解决',
  '已修复',
  '已优化',
  '已通过',
  '已完成',
  '已搞定',
  '没问题',
  '无问题',
  '可用性',
  '稳定性',
  '正常',
  '稳定',
  '良好',
  '优秀',
  '完善',
  '可用',
  '合理',
  '正确',
  '清晰',
  '干净',
  '顺畅',
  '顺利',
  '成功',
  '完成',
  '修好',
  '修复',
  '解决',
  '优化',
  '通过',
  '搞定',
  '可以',
  '到位',
  '齐全',
  '妥当',
  '健康',
  '完美',
  'OK',
  'ok',
  'done',
  // 副词 / 语助词：允许和形容词组合（「都已修复」「已经完成」）
  '基本',
  '一切',
  '已经',
  '已',
  '都',
  '很',
  '非常',
  '整体',
  '目前',
  '现在',
  '也',
  '均',
  '全部',
  '全',
  '了',
  '的',
  '是',
  '和',
  '与',
  '并且',
  '且',
  '再',
  '又',
  '还',
  '仍',
];

const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ADJECTIVE_RE = new RegExp(
  `^(?:${[...ADJECTIVE_TOKENS].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})+$`,
);

/** `## 交接` 段的最小字段；键允许中英文别名（归一化时忽略大小写、空格、下划线和括号注释）。 */
export const HANDOFF_FIELDS = [
  {
    key: 'task_id',
    label: 'task_id',
    aliases: ['task_id', 'task-id', 'task id', '任务卡', '任务卡ID', '任务ID', '任务编号', '任务'],
  },
  {
    key: 'done',
    label: '已完成',
    aliases: ['已完成', '完成', '完成了什么', '完成内容', 'done', 'completed', 'completed_items', 'what_done'],
  },
  {
    key: 'boundary',
    label: '未做或边界',
    aliases: [
      '未做或边界',
      '未做/边界',
      '未做',
      '没做什么',
      '边界',
      '没做什么/边界',
      '边界/未做',
      'boundary',
      'not_done',
      'not_done_or_boundary',
      'out_of_scope',
    ],
  },
  {
    key: 'decisions',
    label: '已定决策',
    aliases: [
      '已定决策',
      '已定决策（含被否方案）',
      '已定决策(含被否方案)',
      '已定决策/被否方案',
      '决策',
      '已定方案',
      'decisions',
      'decision',
      'decisions_made',
    ],
  },
  {
    key: 'pending',
    label: '未决或需拍板',
    aliases: [
      '未决或需拍板',
      '未决/需拍板',
      '未决 / 需拍板',
      '未决/需要拍板',
      '未决 / 需要拍板',
      '未决或需要拍板',
      '未决',
      '需拍板',
      '待拍板',
      '待用户拍板',
      '需要拍板',
      'pending',
      'pending_decisions',
      'open_questions',
      'open',
    ],
  },
  {
    key: 'next_step',
    label: '下一步',
    aliases: [
      '下一步',
      '下一步（可执行）',
      '下一步(可执行)',
      '下一步动作',
      'next_step',
      'next_steps',
      'next step',
      'next',
    ],
  },
  {
    key: 'stop_condition',
    label: '停止条件',
    aliases: [
      '停止条件',
      '停止/暂停条件',
      'stop_condition',
      'stop_conditions',
      'stop condition',
      'stop conditions',
      'stop',
    ],
  },
  {
    key: 'friction',
    label: '流程摩擦',
    aliases: ['流程摩擦', '摩擦', 'friction', 'frictions', 'workflow_friction'],
  },
  {
    key: 'evidence',
    label: '证据路径',
    aliases: [
      '证据路径',
      '证据',
      '证据/命令输出',
      '证据路径/命令',
      'evidence',
      'evidence_path',
      'evidence_paths',
    ],
  },
];

/** 字段键归一化：去掉括注、空格、下划线、连字符和粗体，统一小写。 */
function normalizeFieldKey(raw) {
  return String(raw)
    .replace(/\*\*/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s_\-]+/g, '')
    .trim()
    .toLowerCase();
}

const HANDOFF_ALIAS_INDEX = (() => {
  const index = new Map();
  for (const field of HANDOFF_FIELDS) {
    for (const alias of [field.key, field.label, ...field.aliases]) {
      const normalized = normalizeFieldKey(alias);
      if (normalized && !index.has(normalized)) index.set(normalized, field);
    }
  }
  return index;
})();

/** 找出 `## 交接` 段：二级标题且标题含「交接」（允许编号/前后缀）。 */
export function findHandoffSection(doc) {
  return doc.sections.find((section) => section.level === 2 && /交接/.test(section.title));
}

/**
 * 解析回执的 `## 交接` 段。
 * @returns {{present:boolean,startLine:number|null,fields:Record<string,string>,missing:string[],missingLabels:string[]}}
 */
export function extractHandoff(text) {
  const doc = parseDoc(text);
  const section = findHandoffSection(doc);
  if (!section) {
    return {
      present: false,
      startLine: null,
      fields: {},
      missing: HANDOFF_FIELDS.map((field) => field.key),
      missingLabels: HANDOFF_FIELDS.map((field) => field.label),
    };
  }
  const fields = {};
  for (const line of section.lines) {
    if (line.inCode || !line.text) continue;
    if (!/^[-*+]\s+/.test(line.text)) continue;
    const match = line.text.match(/^[-*+]\s+(.*)$/);
    if (!match) continue;
    const fieldMatch = match[1].match(/^(?:\*\*)?([^：:\n]+?)(?:\*\*)?\s*[：:]\s*(.*)$/);
    if (!fieldMatch) continue;
    const field = HANDOFF_ALIAS_INDEX.get(normalizeFieldKey(fieldMatch[1]));
    if (!field) continue;
    const value = fieldMatch[2].replace(/\*\*/g, '').trim();
    if (value && !fields[field.key]) fields[field.key] = value;
  }
  const missingFields = HANDOFF_FIELDS.filter((field) => !fields[field.key]);
  return {
    present: true,
    startLine: section.startLine,
    fields,
    missing: missingFields.map((field) => field.key),
    missingLabels: missingFields.map((field) => field.label),
  };
}

/** 只保留汉字与拉丁字母，用来判断「整句是不是只有形容词」。 */
function normalizeForAdjective(text) {
  return text.replace(/`[^`]*`/g, '').replace(/[^\p{Script=Han}A-Za-z]/gu, '');
}

/** 是否带「具体对象」：路径 / 行内代码 / 数字 / URL / 命令。 */
export function hasConcreteAnchor(text) {
  return (
    FILE_PATH_RE.test(text) ||
    INLINE_CODE_RE.test(text) ||
    DIGIT_RE.test(text) ||
    URL_RE.test(text) ||
    COMMAND_INLINE_RE.test(text)
  );
}

/** 结论是否只有形容词（先排除带具体对象的句子）。 */
export function isAdjectiveOnly(text) {
  if (hasConcreteAnchor(text)) return false;
  const normalized = normalizeForAdjective(text);
  if (normalized.length < 2) return false;
  return ADJECTIVE_RE.test(normalized);
}

/**
 * 把 Markdown 拆成行 / 段 / 代码块。
 * 只做本脚本需要的粗解析：围栏代码块、标题（含 `**粗体标题**`）、列表项、表格行。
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

  const codeBlocks = [];
  let current = null;
  for (const line of lines) {
    if (line.kind === 'fence-start') {
      current = { startLine: line.no, endLine: line.no, lines: [] };
      continue;
    }
    if (!current) continue;
    if (line.kind === 'fence-end') {
      current.endLine = line.no;
      codeBlocks.push(current);
      current = null;
      continue;
    }
    current.lines.push({ no: line.no, text: line.text });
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
    // `**改了什么**` / `**【改了什么】**` 这类整行粗体当小标题用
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
    if (t.startsWith('>')) {
      line.kind = 'quote';
    }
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

  return { lines, sections, codeBlocks };
}

/** 段内去掉标题行后的可见文本。 */
function sectionTexts(section) {
  return section.lines.filter((line) => line.text && line.kind !== 'blank');
}

/** 段内列表项（bullet / numbered）。 */
function sectionItems(section) {
  return sectionTexts(section).filter(
    (line) => line.kind === 'bullet' || line.kind === 'numbered',
  );
}

/** 找出第一个标题匹配的段。 */
export function findSection(doc, pattern) {
  return doc.sections.find((section) => pattern.test(section.title));
}

/** 判定一个围栏块是不是「命令 + 输出」证据块。 */
export function isEvidenceBlock(block) {
  const texts = block.lines.map((line) => line.text).filter(Boolean);
  const commandIndex = texts.findIndex((line) => COMMAND_RE.test(line));
  if (commandIndex < 0) return false;
  return texts
    .slice(commandIndex + 1)
    .some((line) => line.length > 0 && !line.startsWith('#'));
}

/** 返回证据块里的首个命令（给回执摘要用）。 */
function firstCommandOf(block) {
  const line = block.lines.find((item) => COMMAND_RE.test(item.text));
  return line ? line.text.replace(/^[$>]\s*/, '') : '';
}

/**
 * 校验回执正文。
 * @param {string} text Markdown 正文
 * @param {{ name?: string, strict?: boolean }} [options]
 * @returns {{ ok: boolean, issues: Array<{code: string, message: string, line?: number}>, warnings: string[], notes: string[], handoff: ReturnType<typeof extractHandoff> }}
 */
export function checkReceipt(text, options = {}) {
  const doc = parseDoc(text);
  const issues = [];
  const notes = [];
  const warnings = [];

  // R1 命令 + 输出证据块
  const evidenceBlocks = doc.codeBlocks.filter(isEvidenceBlock);
  if (evidenceBlocks.length === 0) {
    issues.push({
      code: 'no-evidence-block',
      message:
        '没有「命令 + 输出」证据块：需要一个围栏代码块，块内有命令行（node / npx / npm / git …），且命令之后还有非空输出行',
    });
  } else {
    notes.push(
      `证据块 ${evidenceBlocks.length} 个（首个在 L${evidenceBlocks[0].startLine}，命令：${firstCommandOf(evidenceBlocks[0])}）`,
    );
  }

  // R2 改了什么
  const changed = findSection(doc, /改(了)?什么|改动内容|改动清单/);
  if (!changed) {
    issues.push({
      code: 'no-changed-section',
      message: '缺少「改了什么」段：需要一个标题含「改了什么」的小节（`## 改了什么` 或 `**改了什么**`）',
    });
  } else {
    const items = sectionItems(changed);
    const body = sectionTexts(changed);
    if (body.length === 0) {
      issues.push({
        code: 'empty-changed-section',
        message: `「改了什么」段是空的（L${changed.startLine}）`,
        line: changed.startLine,
      });
    } else if (items.length === 0 && !body.some((line) => hasConcreteAnchor(line.text))) {
      issues.push({
        code: 'vague-changed-section',
        message: `「改了什么」段没有任何具体对象（文件路径 / 行内代码 / 数字），只有结论（L${changed.startLine}）`,
        line: changed.startLine,
      });
    } else {
      for (const item of items) {
        if (!hasConcreteAnchor(item.text)) {
          issues.push({
            code: 'vague-changed-item',
            message: `「改了什么」条目没有具体对象（文件路径 / 行内代码 / 数字）：${excerpt(item.text)}`,
            line: item.no,
          });
        }
      }
      notes.push(`「改了什么」：L${changed.startLine} 起，${items.length} 条`);
    }
  }

  // R3 没做什么 / 边界
  const boundary = findSection(doc, /没做|未做|不做什么|边界|没碰|不碰/);
  if (!boundary) {
    issues.push({
      code: 'no-boundary-section',
      message:
        '缺少「没做什么 / 边界」段：需要一个标题含「没做什么」或「边界」的小节，写清这次没碰什么',
    });
  } else {
    if (sectionTexts(boundary).length === 0) {
      issues.push({
        code: 'empty-boundary-section',
        message: `「没做什么 / 边界」段是空的（L${boundary.startLine}）`,
        line: boundary.startLine,
      });
    } else {
      notes.push(`「没做什么 / 边界」：L${boundary.startLine} 起`);
    }
    for (const item of sectionItems(boundary)) {
      if (isAdjectiveOnly(item.text)) {
        issues.push({
          code: 'adjective-only',
          message: `「没做什么」条目只有形容词，没有边界内容：${excerpt(item.text)}`,
          line: item.no,
        });
      }
    }
  }

  // R4 结论不许只有形容词（全文列表项；代码块里的不算）
  const claims = doc.lines.filter(
    (line) => (line.kind === 'bullet' || line.kind === 'numbered') && !line.inCode,
  );
  for (const claim of claims) {
    if (isAdjectiveOnly(claim.text)) {
      issues.push({
        code: 'adjective-only',
        message: `结论只有形容词，没有证据：${excerpt(claim.text)}`,
        line: claim.no,
      });
    }
  }
  notes.push(`结论条目 ${claims.length} 条`);

  // 交接段：新协议先 warning；只有 --strict 才作为不合格项（不改变旧 R1–R4）
  const handoff = extractHandoff(text);
  const handoffProblems = [];
  if (!handoff.present) {
    handoffProblems.push({
      code: 'handoff-missing',
      message:
        '缺少「## 交接」段：新协议要求二级标题 `## 交接`，并写清 task_id、已完成、未做或边界、已定决策、未决或需拍板、下一步、停止条件、流程摩擦、证据路径',
      line: null,
    });
  } else if (handoff.missing.length > 0) {
    handoffProblems.push({
      code: 'handoff-incomplete',
      message: `「## 交接」缺少必填字段：${handoff.missingLabels.join('、')}（缺失字段键：${handoff.missing.join(', ')}）`,
      line: handoff.startLine,
    });
  }
  if (handoffProblems.length > 0) {
    if (options.strict === true) {
      for (const problem of handoffProblems) issues.push(problem);
    } else {
      for (const problem of handoffProblems) {
        warnings.push(`${problem.message}（默认 warning，不阻断；--strict 会失败）`);
      }
    }
  } else {
    notes.push(
      `「## 交接」齐全：${HANDOFF_FIELDS.length} 个最小字段（L${handoff.startLine} 起，strict 也通过）`,
    );
  }

  // 同一行可能同时命中「形容词」和「没有具体对象」，只报一次
  const seen = new Set();
  const deduped = issues.filter((issue) => {
    const key = `${issue.code}:${issue.line ?? ''}:${issue.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    ok: deduped.length === 0,
    issues: deduped,
    warnings,
    notes,
    handoff,
    name: options.name ?? '',
  };
}

function excerpt(text, max = 60) {
  const cleaned = text.replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max)}…` : cleaned;
}

/** 渲染给人看的报告。 */
export function formatReport(result) {
  const title = result.name ? `：${result.name}` : '';
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const warningLines = warnings.length
    ? ['', '⚠️ 警告（默认不阻断；--strict 会失败）：', ...warnings.map((warning) => `  - ${warning}`)]
    : [];
  if (result.ok) {
    const lines = [`✅ 回执合格${title}`];
    for (const note of result.notes) lines.push(`   · ${note}`);
    lines.push(...warningLines);
    return lines.join('\n');
  }
  const lines = [`❌ 回执不合格${title}`, ''];
  if (warnings.length) {
    lines.push('警告：');
    for (const warning of warnings) lines.push(`  ⚠️ ${warning}`);
    lines.push('');
  }
  lines.push('缺失 / 不合格项：');
  for (const issue of result.issues) {
    const at = issue.line ? `L${issue.line} ` : '';
    lines.push(`  - ${at}${issue.message}`);
  }
  lines.push('');
  lines.push('修法：补一个「命令 + 输出」围栏块；补「改了什么」「没做什么 / 边界」两段；');
  lines.push('      每条结论写清文件 / 代码 / 数字，不要只写「已完成」「一切正常」。');
  lines.push('      新协议另需回执末尾有二级标题「## 交接」，逐行写 `- 字段：值`：');
  lines.push('      task_id、已完成、未做或边界、已定决策、未决或需拍板、下一步、停止条件、流程摩擦、证据路径；');
  lines.push('      旧回执默认只 warning；新任务/验收请加 `--strict`。');
  return lines.join('\n');
}

/** CLI 入口。 */
export function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(
      [
        '用法：node tools/check-receipt.mjs <文件.md> [--strict]',
        '',
        '  R1–R4（原有，始终生效）：命令+输出证据块 / 改了什么 / 没做什么或边界 / 结论不许只有形容词',
        '  ## 交接（2026-12-20 新协议）：默认 warning，不影响旧回执 exit 0',
        '  最小字段：task_id、已完成、未做或边界、已定决策、未决或需拍板、下一步、停止条件、流程摩擦、证据路径',
        '  --strict   交接段缺失或缺任一必填字段 → exit 1，并列出缺失项；齐全则正常通过',
        '  --help     显示本说明',
        '',
      ].join('\n'),
    );
    return 0;
  }
  const strict = argv.includes('--strict');
  const target = argv.find((arg) => !arg.startsWith('-'));
  if (!target) {
    process.stderr.write('用法：node tools/check-receipt.mjs <文件.md> [--strict]\n');
    return 2;
  }
  let text;
  try {
    text = readFileSync(resolve(target), 'utf8');
  } catch (error) {
    process.stderr.write(`读不到文件：${resolve(target)}（${error.message}）\n`);
    return 2;
  }
  const result = checkReceipt(text, { name: target, strict });
  process.stdout.write(`${formatReport(result)}\n`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
