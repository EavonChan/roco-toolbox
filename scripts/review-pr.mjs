#!/usr/bin/env node
/**
 * review-pr.mjs — 合并前只读预检。
 *
 * 用途：在任何 fork / PR 分支被合并进主线之前，先看清它到底会动什么。
 * 只读：不 fetch、不合并、不改工作区、不联网。
 *
 * 文件数 / 行数只统计「代码」：src/、scripts/、functions/、android-shell/、tools/ 与根目录配置；
 * docs/、图片、*.md、*.html 算「证据」，单独报数，不参与阈值判断
 * （2026-12-07：朋友 PR#77 给足了截图证据反被判超限，协议不该惩罚证据）。
 *
 * 用法：
 *   node scripts/review-pr.mjs <ref> [--base=test] [--max-files=8] [--max-lines=400]
 *                                  [--block-files=30] [--block-lines=1500]
 *
 * 例：
 *   node scripts/review-pr.mjs fd877a1
 *   node scripts/review-pr.mjs eavon/friend/20261119 --base=test
 *
 * 退出码：0 = 通过（可能有提醒）；1 = 阻断；2 = 参数或 git 错误。
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { reportChecklists } from "../tools/checklist-freshness.mjs";

/** 计入「代码」的目录（相对仓库根）。 */
export const CODE_DIRS = ["src/", "scripts/", "functions/", "android-shell/", "tools/"];

/**
 * 代码目录（文件数/行数只统计这些；新增顶级代码目录必须同步）
 * 最近核对：2026-12-08
 * 核对方式：`ls -d src scripts functions android-shell tools`
 * 下次核对：新增/重命名代码目录后，或每季度
 */
const CHECKLISTS = [
  { name: "代码目录", checkedAt: "2026-12-08", items: CODE_DIRS },
  /**
   * 禁区示例路径（对应下面 FORBIDDEN 的前缀；文件消失说明禁区规则要复核）
   * 最近核对：2026-12-08
   * 核对方式：`git ls-files .github/CONTRIBUTING.md scripts/deploy-web.mjs functions/schema.sql android-shell/app/build.gradle`
   * 下次核对：禁区目录增删/改名后，或每季度
   */
  {
    name: "禁区示例路径",
    checkedAt: "2026-12-08",
    items: [
      ".github/CONTRIBUTING.md",
      "scripts/deploy-web.mjs",
      "functions/schema.sql",
      "android-shell/app/build.gradle",
    ],
  },
];

/** 根目录配置文件（`package.json`、`vite.config.*` 等）。 */
const ROOT_CONFIG_RE =
  /^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|vite\.config\.[cm]?[jt]s|tsconfig(?:\..+)?\.json|tailwind\.config\.[cm]?[jt]s|postcss\.config\.[cm]?[jt]s|playwright\.config\.[cm]?[jt]s|vitest(?:\..+)?\.config\.[cm]?[jt]s|wrangler\.toml|\.eslintrc(?:\..+)?|\.prettierrc(?:\..+)?|electron-builder\.(?:json|ya?ml))$/;

/** 一律算证据的扩展名（文档 / 图片 / 原型 HTML）。 */
const EVIDENCE_EXT_RE = /\.(?:md|markdown|html?|png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i;

/** 路径是否算「代码」：代码目录 + 根目录配置；docs/、证据扩展名一律不算。 */
export function isCodePath(filePath) {
  const p = String(filePath).replace(/\\/g, "/").replace(/^\.\//, "");
  if (EVIDENCE_EXT_RE.test(p)) return false;
  if (p.toLowerCase().startsWith("docs/")) return false;
  if (CODE_DIRS.some((dir) => p.startsWith(dir))) return true;
  return !p.includes("/") && ROOT_CONFIG_RE.test(p);
}

/** 把改动文件分成「代码」与「证据」两组，保持顺序。 */
export function classifyFiles(files) {
  const code = [];
  const evidence = [];
  for (const file of files) (isCodePath(file) ? code : evidence).push(file);
  return { code, evidence };
}

/** 解析 `--key=value` 参数。 */
export function parseArgs(raw) {
  const opts = {
    base: "test",
    maxFiles: 8,
    maxLines: 400,
    blockFiles: 30,
    blockLines: 1500,
    strict: false,
  };
  const flags = raw.filter((x) => x.startsWith("--"));
  for (const arg of flags) {
    const [key, value] = arg.replace(/^--/, "").split("=");
    if (key === "base") opts.base = value;
    else if (key === "max-files") opts.maxFiles = Number(value);
    else if (key === "max-lines") opts.maxLines = Number(value);
    else if (key === "block-files") opts.blockFiles = Number(value);
    else if (key === "block-lines") opts.blockLines = Number(value);
    else if (key === "strict") opts.strict = true;
    else throw new Error(`未知参数：--${key}`);
  }
  return opts;
}

/** 跑 git，返回 { code, out, err }，不抛异常。 */
function git(args, input) {
  try {
    const out = execFileSync("git", ["-c", "core.quotePath=false", ...args], {
      encoding: "utf8",
      input,
      stdio: ["pipe", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, out: out ?? "", err: "" };
  } catch (e) {
    return {
      code: typeof e.status === "number" ? e.status : 1,
      out: (e.stdout ?? "").toString(),
      err: (e.stderr ?? "").toString(),
    };
  }
}

/** 从 `git diff --numstat` 统计代码文件的增删行（二进制记 0）。 */
export function sumCodeLines(numstatOut) {
  let add = 0;
  let del = 0;
  for (const line of String(numstatOut).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [addText, delText, ...rest] = line.split("\t");
    const filePath = rest.join("\t");
    if (!isCodePath(filePath)) continue;
    add += Number.parseInt(addText, 10) || 0;
    del += Number.parseInt(delText, 10) || 0;
  }
  return { add, del };
}

/** 主流程；返回退出码，便于测试直接调。 */
export function main(argv = process.argv.slice(2)) {
  const ref = argv.find((a) => !a.startsWith("--"));
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  if (!ref) {
    console.error("用法：node scripts/review-pr.mjs <ref> [--base=test] [--strict]");
    return 2;
  }

  const freshness = reportChecklists(CHECKLISTS, { strict: opts.strict, root: process.cwd() });
  if (freshness.shouldExit) return 1;

  const head = git(["rev-parse", "--verify", `${ref}^{commit}`]);
  if (head.code !== 0) {
    console.error(`找不到 ref：${ref}`);
    return 2;
  }
  const baseSha = git(["rev-parse", "--verify", `${opts.base}^{commit}`]);
  if (baseSha.code !== 0) {
    console.error(`找不到 base：${opts.base}`);
    return 2;
  }

  const short = (s) => s.trim().slice(0, 10);
  const headSha = short(head.out);
  const baseShort = short(baseSha.out);

  // 1) 双向分歧
  const lr = git(["rev-list", "--left-right", "--count", `${opts.base}...${ref}`]).out.trim().split(/\s+/);
  const onlyBase = Number(lr[0] ?? 0);
  const onlyHead = Number(lr[1] ?? 0);

  // 2) 合并预演（只看有没有文本冲突）
  const merge = git(["merge-tree", "--write-tree", `${opts.base}`, `${ref}`]);
  const hasConflict = merge.code !== 0;
  const mergeTree = merge.out.split(/\r?\n/)[0]?.trim() ?? "";

  // 3) 相对 merge-base 的实际改动：文件数与行数都只算代码
  const files = git(["diff", "--name-only", `${opts.base}...${ref}`])
    .out.split(/\r?\n/)
    .filter(Boolean);
  const { code: codeFiles, evidence } = classifyFiles(files);
  const numstat = git(["diff", "--numstat", `${opts.base}...${ref}`]).out;
  const { add: nAdd, del: nDel } = sumCodeLines(numstat);
  const nCodeFiles = codeFiles.length;
  const nEvidence = evidence.length;
  const nLines = nAdd + nDel;

  // 4) 禁区：这些目录只有主线交付通道能碰
  const FORBIDDEN = [/^release\//, /^\.github\//, /^scripts\/deploy/, /^functions\/schema\.sql$/, /^android-shell\/.*\.gradle/];
  const forbiddenHits = files.filter((f) => FORBIDDEN.some((re) => re.test(f)));

  // 5) 重复补丁（同一改动被重放两次）
  const logPatch = git(["log", "-p", "--no-merges", `${opts.base}..${ref}`]);
  let dupGroups = 0;
  if (logPatch.code === 0 && logPatch.out) {
    const ids = git(["patch-id", "--stable"], logPatch.out).out.split(/\r?\n/).filter(Boolean);
    const seen = new Map();
    for (const line of ids) {
      const [id, sha] = line.trim().split(/\s+/);
      if (!id || !sha) continue;
      if (!seen.has(id)) seen.set(id, []);
      seen.get(id).push(sha.slice(0, 7));
    }
    dupGroups = [...seen.values()].filter((g) => g.length > 1).length;
  }

  // 6) 结论：阈值只看代码文件 / 代码行
  const blocks = [];
  if (nCodeFiles > opts.blockFiles) blocks.push(`代码文件 ${nCodeFiles} > 阻断阈值 ${opts.blockFiles}`);
  if (nLines > opts.blockLines) blocks.push(`代码改动行数 ${nLines} > 阻断阈值 ${opts.blockLines}`);
  if (forbiddenHits.length > 0) blocks.push(`命中禁区 ${forbiddenHits.length} 个文件`);

  const warns = [];
  if (nCodeFiles > opts.maxFiles) warns.push(`代码文件超过协议上限（${opts.maxFiles} 个）`);
  if (nLines > opts.maxLines) warns.push(`代码行数超过协议上限（${opts.maxLines} 行）`);
  if (hasConflict) warns.push("存在文本冲突");
  if (dupGroups > 0) warns.push(`含 ${dupGroups} 组重复补丁`);
  if (onlyBase > 0) warns.push(`落后 base ${onlyBase} 个提交，需要先 rebase`);

  console.log(`PR 预检：${opts.base}(${baseShort}) ← ${ref}(${headSha})`);
  console.log(`  分歧：base 独有 ${onlyBase} / head 独有 ${onlyHead}`);
  console.log(`  改动：代码文件 ${nCodeFiles} / 证据文件 ${nEvidence}`);
  console.log(`  代码行：+${nAdd} / -${nDel}`);
  console.log(`  合并：${hasConflict ? "有文本冲突" : "无文本冲突（注意：无冲突 ≠ 不覆盖）"}${mergeTree ? `  tree=${mergeTree.slice(0, 10)}` : ""}`);
  console.log(`  禁区：${forbiddenHits.length ? forbiddenHits.slice(0, 10).join(", ") : "无"}`);
  console.log(`  重复补丁：${dupGroups ? `${dupGroups} 组` : "无"}`);

  if (blocks.length) {
    console.log(`\n结论：BLOCK — ${blocks.join("；")}`);
    return 1;
  }
  if (warns.length) {
    console.log(`\n结论：WARN — ${warns.join("；")}（需要人工确认后再合并）`);
    return 0;
  }
  console.log("\n结论：PASS");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
