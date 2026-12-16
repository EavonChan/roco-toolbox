#!/usr/bin/env node
/**
 * verify-scope.mjs — 按改动范围选测试（2026-12-08，S12）。
 *
 * 目的：分支测试 / 合并后测试 / 发版测试三段不要重复跑同一批全量。
 * 分支与合并后都跑本脚本（各自范围），发版才跑全量。
 *
 * 用法：
 *   node tools/verify-scope.mjs --base origin/test        # 打印范围并运行
 *   node tools/verify-scope.mjs --base origin/test --dry  # 只打印范围与将执行的命令
 *
 * 行为：
 *   1. `git diff --name-only <base>...HEAD` 取改动；
 *   2. 按下面的规则表映射测试范围（多处改动取并集、去重）；
 *   3. 依次跑 `tsc -b` → 选中的 vitest / node --test → `lint-copy`，任一步失败即停；
 *   4. 结束打印可直接贴进回执的汇总。
 *
 * 规则表（改这里即可维护）：
 *   src/ui/plan/**         → src/ui/plan + src/ui/market + src/ui/profile
 *   src/ui/market/**       → src/ui/market + src/ui/plan + src/ui/profile + src/api/market.test.ts
 *   src/ui/profile/**      → src/ui/profile + src/ui/Profile.test.tsx + src/ui/market
 *   src/ui/Profile*        → 同上
 *   src/api/**             → 对应 src/api/*.test.ts + src/ui/market
 *   src/nativeDecoder/**   → src/nativeDecoder + src/ui/BattleHudOrb.test.tsx
 *   src/shared/**          → src/shared + src/ui/plan
 *   functions/**           → vitest.functions.config.ts 全套
 *   scripts/** tools/**    → node --test scripts/*.test.mjs tools/*.test.mjs
 *   android-shell/**       → gradlew :app:compileDebugJavaWithJavac（找不到 gradlew 打印「需手动」）
 *   只有 docs/** 等证据    → 跳过单测，只跑 tsc + lint-copy
 *   其它未列出的代码改动   → 保守起见跑全量 vitest（避免漏测）
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** 证据文件：文档 / 图片 / 原型 HTML，不触发单测。 */
export function isEvidencePath(filePath) {
  const p = String(filePath).replace(/\\/g, "/");
  return /^docs\//i.test(p) || /\.(?:md|markdown|html?|png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i.test(p);
}

/** 由改动文件算出测试范围（纯函数，便于自测）。 */
export function mapChangedFiles(files, { exists = existsSync } = {}) {
  const scope = {
    vitest: new Set(),
    vitestFull: false,
    functionsFull: false,
    nodeTests: false,
    android: false,
    docsOnly: files.length > 0 && files.every(isEvidencePath),
    unregistered: [],
  };
  const add = (...paths) => paths.forEach((p) => scope.vitest.add(p));
  const addIfExists = (p) => {
    if (exists(p)) scope.vitest.add(p);
  };

  for (const file of files) {
    if (isEvidencePath(file)) continue;
    const p = file.replace(/\\/g, "/");

    if (p.startsWith("src/ui/plan/")) {
      // 换蛋页嵌了集市货架与「我的」入口；只跑 plan 会漏掉被引用的 market/profile 组件。
      add("src/ui/plan", "src/ui/market", "src/ui/profile");
    } else if (p.startsWith("src/ui/market/")) {
      // 集市复用换蛋的蛋卡/计划模型，并共用 profile 的货架入口；api/market 断言集市数据结构。
      add("src/ui/market", "src/ui/plan", "src/ui/profile");
      addIfExists("src/api/market.test.ts");
    } else if (p.startsWith("src/ui/profile/") || /^src\/ui\/Profile[^/]*$/.test(p)) {
      // 我的页四入口与集市货架互相引用；Profile 根组件的测试在 src/ui/Profile.test.tsx。
      add("src/ui/profile", "src/ui/market");
      addIfExists("src/ui/Profile.test.tsx");
    } else if (p.startsWith("src/api/")) {
      // api 字段变化会直接影响集市卡片渲染，所以连带 market 的组件测试。
      const testFile = p.replace(/\.(tsx?)$/, ".test.$1");
      addIfExists(/\.test\.tsx?$/.test(p) ? p : testFile);
      add("src/ui/market");
    } else if (p.startsWith("src/nativeDecoder/")) {
      // 解码状态直接驱动战斗悬浮球（BattleHudOrb）的显示，必须一起跑。
      add("src/nativeDecoder");
      addIfExists("src/ui/BattleHudOrb.test.tsx");
    } else if (p.startsWith("src/shared/")) {
      // 共享蛋仓/巡查模型被换蛋页（plan）消费，改共享层要回归 plan。
      add("src/shared", "src/ui/plan");
    } else if (p.startsWith("src/pcap-decoder/")) {
      // pcap-decoder 是 pcap 解析的数据表/协议实现，测试挂在 src/pcap，不在自己目录。
      add("src/pcap");
    } else if (p.startsWith("src/test/")) {
      // 测试 setup 与共享夹具影响全部单测，改这里只能跑全量。
      scope.vitestFull = true;
    } else if (p.startsWith("functions/")) {
      scope.functionsFull = true;
    } else if (p.startsWith("scripts/") || p.startsWith("tools/")) {
      scope.nodeTests = true;
    } else if (p.startsWith("android-shell/")) {
      scope.android = true;
    } else {
      // 未登记模块：不静默跑全量，也不假装安全——按最近父目录回退，并留下 WARN / --strict 报错。
      const dir = p.startsWith("src/") ? posix.dirname(p) : ".";
      const fallback = dir === "src" || dir === "." || dir === "" ? null : dir;
      if (fallback) scope.vitest.add(fallback);
      else scope.vitestFull = true;
      scope.unregistered.push({ file: p, dir: fallback ?? "(全量)" });
    }
  }

  scope.vitest = [...scope.vitest].sort();
  return scope;
}

/** 扫描 `src/` 的模块目录：src/* 与 src/ui/*（二级目录）。 */
export function collectModules(srcDir = "src") {
  const modules = [];
  const entries = readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const top = `${srcDir}/${entry.name}`;
    if (entry.name === "ui") {
      for (const sub of readdirSync(top, { withFileTypes: true })) {
        if (sub.isDirectory()) modules.push(`${top}/${sub.name}`);
      }
    } else {
      modules.push(top);
    }
  }
  return modules.sort();
}

/** 目录下（含子目录）是否有 vitest 测试文件。 */
function hasTests(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  return entries.some((entry) => {
    if (entry.isDirectory()) return hasTests(join(dir, entry.name));
    return /\.test\.(?:ts|tsx|mjs|js)$/.test(entry.name);
  });
}

/**
 * 规则覆盖率自检：每个 src 模块目录要么有显式规则，要么「同目录有测试」可由回退兜住。
 * 新加模块既没规则又没测试 → uncovered，`--audit` exit 1，单测也红。
 */
export function auditRules({ modules = collectModules(), exists = existsSync } = {}) {
  const covered = [];
  const uncovered = [];
  for (const dir of modules) {
    const probe = mapChangedFiles([`${dir}/__verify_scope_probe__.ts`], { exists });
    const explicit = probe.unregistered.length === 0;
    const sameDir = probe.unregistered.some((entry) => entry.dir === dir) && hasTests(dir);
    if (explicit || sameDir) covered.push({ dir, by: explicit ? "rule" : "same-dir" });
    else uncovered.push(dir);
  }
  return { modules, covered, uncovered };
}

/** 解析 `--base` / `--dry` / `--strict` / `--audit`。 */
export function parseArgs(argv) {
  const opts = { base: "origin/test", dry: false, strict: false, audit: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry") {
      opts.dry = true;
    } else if (arg === "--strict") {
      opts.strict = true;
    } else if (arg === "--audit") {
      opts.audit = true;
    } else if (arg === "--base") {
      opts.base = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--base=")) {
      opts.base = arg.slice("--base=".length);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!opts.base) throw new Error("--base 不能为空");
  return opts;
}

function git(args) {
  const run = spawnSync("git", ["-c", "core.quotePath=false", ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: run.status ?? 1, out: (run.stdout ?? "").trim(), err: (run.stderr ?? "").trim() };
}

function runCommand(cmd, args, options = {}) {
  const started = Date.now();
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    shell: process.platform === "win32",
    maxBuffer: 64 * 1024 * 1024,
    timeout: options.timeout ?? 20 * 60 * 1000,
    cwd: options.cwd,
  });
  return {
    code: result.status ?? 1,
    out: result.stdout ?? "",
    err: result.stderr ?? "",
    ms: Date.now() - started,
  };
}

/** 汇总里的一行：取 vitest 的 Test Files / Tests 通过数。 */
function parseVitest(out) {
  const files = Number((out.match(/Test Files\s+(\d+) passed/) ?? [])[1] ?? 0);
  const tests = Number((out.match(/Tests\s+(\d+) passed/) ?? [])[1] ?? 0);
  return { files, tests };
}

function printTail(result, maxLines = 40) {
  const text = `${result.out}\n${result.err}`.trim();
  if (!text) return;
  const lines = text.split(/\r?\n/);
  for (const line of lines.slice(-maxLines)) console.error(line);
}

function describeScope(scope) {
  if (scope.vitestFull) return "全量 vitest（有未匹配规则的改动）";
  const parts = [];
  if (scope.vitest.length) parts.push(...scope.vitest);
  if (scope.functionsFull) parts.push("functions 全套");
  if (scope.nodeTests) parts.push("scripts/tools node --test");
  if (scope.android) parts.push("android-shell 编译");
  return parts.length ? parts.join(", ") : "跳过单测（仅文档/证据改动）";
}

/** 主流程；返回退出码。 */
export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    console.error("用法：node tools/verify-scope.mjs --base origin/test [--dry] [--strict] [--audit]");
    return 2;
  }

  // 规则覆盖率自检：新加模块没登记又没同目录测试 → 这里直接红
  if (opts.audit) {
    const { modules, covered, uncovered } = auditRules();
    console.log("=== verify-scope audit ===");
    console.log(`模块: ${modules.length}（src/* 与 src/ui/*）`);
    console.log(`已覆盖: ${covered.length}`);
    if (uncovered.length) {
      console.log("未覆盖:");
      for (const dir of uncovered) console.log(`  - ${dir}`);
      console.log("结论      : FAIL");
      return 1;
    }
    console.log("未覆盖: 无");
    console.log("结论      : PASS");
    return 0;
  }

  const head = git(["rev-parse", "--verify", "HEAD"]);
  const base = git(["rev-parse", "--verify", `${opts.base}^{commit}`]);
  if (head.code !== 0 || base.code !== 0) {
    console.error(`找不到 base 或 HEAD：${opts.base}`);
    return 2;
  }
  const baseShort = base.out.slice(0, 7);
  const diff = git(["diff", "--name-only", `${opts.base}...HEAD`]);
  if (diff.code !== 0) {
    console.error(`git diff 失败：${diff.err}`);
    return 2;
  }
  const files = diff.out.split(/\r?\n/).filter(Boolean);
  const scope = mapChangedFiles(files);

  const vitestCommands = [];
  if (scope.vitestFull) vitestCommands.push([["run"], "全量"]);
  else if (scope.vitest.length) vitestCommands.push([["run", ...scope.vitest], "选中目录"]);
  if (scope.functionsFull) vitestCommands.push([["run", "--config", "vitest.functions.config.ts"], "functions"]);
  const nodeTestArgs = ["--test", "scripts/*.test.mjs", "tools/*.test.mjs"];
  const androidDir = resolve("android-shell");
  const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
  const androidAvailable = existsSync(resolve(androidDir, gradlew));

  console.log("=== verify-scope ===");
  console.log(`base: ${opts.base} (${baseShort})`);
  console.log(`改动: ${files.length ? files.join(", ") : "无"}`);
  console.log(`范围: ${files.length === 0 ? "无改动" : describeScope(scope)}`);

  for (const entry of scope.unregistered) {
    const fallback = entry.dir === "(全量)" ? "全量" : `目录 ${entry.dir} `;
    console.log(
      `WARN 未登记模块：${entry.dir}（改动 ${entry.file}；已按${fallback}回退，请在 tools/verify-scope.mjs 规则表登记）`,
    );
  }
  if (opts.strict && scope.unregistered.length > 0) {
    console.log("结论      : FAIL（--strict：存在未登记模块）");
    return 1;
  }

  if (opts.dry) {
    console.log("\n将运行：");
    console.log("  npx tsc -b");
    for (const [args] of vitestCommands) console.log(`  npx vitest ${args.join(" ")}`);
    if (scope.nodeTests) console.log(`  node ${nodeTestArgs.join(" ")}`);
    if (scope.android) console.log(`  gradlew :app:compileDebugJavaWithJavac${androidAvailable ? "" : "（找不到 gradlew，将打印需手动）"}`);
    console.log("  node tools/lint-copy.mjs");
    return 0;
  }

  const summary = [];
  const printFinal = (conclusion) => {
    console.log("\n=== verify-scope ===");
    console.log(`base: ${opts.base} (${baseShort})`);
    console.log(`改动: ${files.length ? files.join(", ") : "无"}`);
    console.log(`范围: ${files.length === 0 ? "无改动" : describeScope(scope)}`);
    for (const line of summary) console.log(line);
    console.log(`结论      : ${conclusion}`);
  };
  const fail = (phase, detail) => {
    summary.push(`${phase.padEnd(10)}: FAIL`);
    if (detail) console.error(`\n${detail}`);
    printFinal("FAIL");
    return 1;
  };

  if (files.length === 0) {
    summary.push(`${"tsc".padEnd(10)}: 跳过`);
    printFinal("PASS");
    return 0;
  }

  // 1) tsc
  const tsc = runCommand("npx", ["tsc", "-b"]);
  if (tsc.code !== 0) return fail("tsc", tsc.err || tsc.out);
  summary.push(`${"tsc".padEnd(10)}: 0`);
  console.log(`tsc       : 0  (${Math.round(tsc.ms / 1000)}s)`);

  // 2) vitest（目录 / 全量 / functions 任一失败即停）
  if (vitestCommands.length === 0) {
    console.log("vitest    : 跳过单测（仅文档/证据改动）");
    summary.push(`${"vitest".padEnd(10)}: 跳过单测`);
  } else {
    let filesPassed = 0;
    let testsPassed = 0;
    for (const [args, label] of vitestCommands) {
      console.log(`\n[vitest:${label}] npx vitest ${args.join(" ")}`);
      const res = runCommand("npx", ["vitest", ...args]);
      if (res.code !== 0) {
        printTail(res);
        return fail("vitest", `vitest 失败（${label}）`);
      }
      const parsed = parseVitest(`${res.out}\n${res.err}`);
      filesPassed += parsed.files;
      testsPassed += parsed.tests;
    }
    console.log(`\nvitest    : ${filesPassed} files / ${testsPassed} tests passed`);
    summary.push(`${"vitest".padEnd(10)}: ${filesPassed} files / ${testsPassed} tests passed`);
  }

  // 3) scripts/tools 的 node --test
  if (scope.nodeTests) {
    console.log(`\n[node-test] node ${nodeTestArgs.join(" ")}`);
    const res = runCommand("node", nodeTestArgs);
    if (res.code !== 0) {
      const failed = `${res.out}\n${res.err}`
        .split(/\r?\n/)
        .filter((line) => /^(?:✖|not ok|ℹ fail [1-9])/.test(line.trim()));
      printTail(res);
      return fail("node-test", failed.length ? `失败：${failed.join("；")}` : "node --test 失败");
    }
    const pass = Number((res.out.match(/ℹ pass (\d+)/) ?? [])[1] ?? 0);
    console.log(`node-test : ${pass} passed`);
    summary.push(`${"node-test".padEnd(10)}: ${pass} passed`);
  }

  // 4) android-shell（能跑就跑；跑不了标「需手动」）
  if (scope.android) {
    if (!androidAvailable) {
      console.log("android   : 需手动（找不到 gradlew）");
      summary.push(`${"android".padEnd(10)}: 需手动（找不到 gradlew）`);
    } else {
      console.log(`\n[android] ${gradlew} :app:compileDebugJavaWithJavac`);
      const res = runCommand(gradlew, [":app:compileDebugJavaWithJavac"], { cwd: androidDir, timeout: 30 * 60 * 1000 });
      if (res.code !== 0) {
        printTail(res);
        return fail("android", "android-shell 编译失败");
      }
      console.log("android   : 0");
      summary.push(`${"android".padEnd(10)}: 0`);
    }
  }

  // 5) lint-copy
  const lint = runCommand("node", ["tools/lint-copy.mjs"]);
  if (lint.code !== 0) {
    printTail(lint);
    return fail("lint-copy", "lint-copy 拦截了新增文案");
  }
  const added = (lint.out.match(/新增\s*(\d+)/) ?? [])[1] ?? "?";
  console.log(`\nlint-copy : 新增 ${added}`);
  summary.push(`${"lint-copy".padEnd(10)}: 新增 ${added}`);

  printFinal("PASS");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
