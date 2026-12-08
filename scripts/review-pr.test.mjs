/**
 * `scripts/review-pr.mjs` 自测（2026-12-07，S12）。
 *
 * 跑法：`node --test scripts/review-pr.test.mjs`
 *
 * 重点：文件数 / 行数只算代码，docs、截图、md、html 都算证据（朋友给证据不该被判超限）。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyFiles, isCodePath, sumCodeLines } from "./review-pr.mjs";

test('代码路径：src/ scripts/ functions/ android-shell/ tools/ 与根目录配置', () => {
  for (const file of [
    "src/ui/AccountFilterBar.tsx",
    "scripts/review-pr.mjs",
    "functions/_lib/eggPatrol.ts",
    "android-shell/app/src/main/java/MainActivity.java",
    "tools/check-gate.mjs",
    "package.json",
    "vite.config.ts",
    "tsconfig.node.json",
    "tailwind.config.js",
  ]) {
    assert.equal(isCodePath(file), true, `${file} 应算代码`);
  }
});

test('证据路径：docs/、截图、md、html 一律不算代码', () => {
  for (const file of [
    "docs/汇报/回执.md",
    "docs/pr/账号选择-2026-12-07/看板-改前.png",
    "docs/pr/账号选择-2026-12-07/说明.md",
    "docs/preview/集市-交易流程-2026-12-06.html",
    "docs/流程/产品评审工作流.mjs",
    "tools/annotator/SOURCE.md",
    "README.md",
    "index.html",
    "docs/preview/handoff.zip",
  ]) {
    assert.equal(isCodePath(file), false, `${file} 应算证据`);
  }
});

test('classifyFiles：PR#77 的 5 源码 + 10 证据', () => {
  const files = [
    "src/index.css",
    "src/ui/AccountFilterBar.test.tsx",
    "src/ui/AccountFilterBar.tsx",
    "src/ui/Dashboard.tsx",
    "src/ui/Home.tsx",
    ...Array.from({ length: 9 }, (_, i) => `docs/pr/账号选择-2026-12-07/图-${i + 1}.png`),
    "docs/pr/账号选择-2026-12-07/说明.md",
  ];
  const { code, evidence } = classifyFiles(files);
  assert.equal(code.length, 5, `代码：${code.join(", ")}`);
  assert.equal(evidence.length, 10, `证据：${evidence.join(", ")}`);
});

test('sumCodeLines：只累加代码文件，二进制 / docs 不计', () => {
  const numstat = [
    "10\t2\tsrc/a.ts",
    "5\t0\tdocs/汇报/回执.md",
    "-\t-\tdocs/pr/shot.png",
    "3\t1\tpackage.json",
    "7\t0\ttools/fixtures/check-receipt/ok-01.md",
  ].join("\n");
  assert.deepEqual(sumCodeLines(numstat), { add: 13, del: 3 });
});

test('classifyFiles：普通 docs / 截图混入时仍按路径分组', () => {
  const { code, evidence } = classifyFiles([
    "docs/a.md",
    "src/b.ts",
    "shot.png",
    "scripts/c.mjs",
    "README.md",
  ]);
  assert.deepEqual(code, ["src/b.ts", "scripts/c.mjs"]);
  assert.deepEqual(evidence, ["docs/a.md", "shot.png", "README.md"]);
});
