/**
 * `tools/verify-scope.mjs` 映射自测（2026-12-08，S12）。
 *
 * 跑法：`node --test tools/verify-scope.test.mjs`
 *
 * 只测纯映射函数；真正跑测试由 CLI 做。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { auditRules, isEvidencePath, mapChangedFiles } from "./verify-scope.mjs";

const exists = () => true;

test('src/ui/plan 改动 → src/ui/plan + src/ui/market + src/ui/profile', () => {
  const scope = mapChangedFiles(["src/ui/plan/EggMatchingHub.tsx"], { exists });
  assert.deepEqual(scope.vitest, ["src/ui/market", "src/ui/plan", "src/ui/profile"]);
  assert.equal(scope.docsOnly, false);
  assert.equal(scope.nodeTests, false);
});

test('src/ui/market 改动 → 三个 UI 目录 + src/api/market.test.ts', () => {
  const scope = mapChangedFiles(["src/ui/market/MarketPage.tsx"], { exists });
  assert.deepEqual(scope.vitest, [
    "src/api/market.test.ts",
    "src/ui/market",
    "src/ui/plan",
    "src/ui/profile",
  ]);
});

test('src/shared 改动 → src/shared + src/ui/plan', () => {
  const scope = mapChangedFiles(["src/shared/eggStore.ts"], { exists });
  assert.deepEqual(scope.vitest, ["src/shared", "src/ui/plan"]);
});

test('只有 docs / png / md → docsOnly，且不选任何单测', () => {
  const scope = mapChangedFiles(
    ["docs/汇报/回执.md", "docs/pr/账号选择-2026-12-07/看板-改前.png", "README.md"],
    { exists },
  );
  assert.equal(scope.docsOnly, true);
  assert.deepEqual(scope.vitest, []);
  assert.equal(scope.functionsFull, false);
  assert.equal(scope.nodeTests, false);
});

test('functions / scripts / android-shell 各自映射到对应阶段', () => {
  const scope = mapChangedFiles(
    ["functions/_lib/eggPatrol.ts", "scripts/review-pr.mjs", "android-shell/app/src/main/java/MainActivity.java"],
    { exists },
  );
  assert.equal(scope.functionsFull, true);
  assert.equal(scope.nodeTests, true);
  assert.equal(scope.android, true);
  assert.deepEqual(scope.vitest, []);
});

test('src/api 改动 → 对应 *.test.ts + src/ui/market', () => {
  const scope = mapChangedFiles(["src/api/analytics.ts"], { exists });
  assert.deepEqual(scope.vitest, ["src/api/analytics.test.ts", "src/ui/market"]);
});

test('未登记模块 → 按最近父目录回退，并留下 unregistered（不静默）', () => {
  const dir = mapChangedFiles(["src/ui/unknown/Widget.tsx"], { exists });
  assert.deepEqual(dir.vitest, ["src/ui/unknown"]);
  assert.equal(dir.unregistered.length, 1);
  assert.equal(dir.unregistered[0].dir, "src/ui/unknown");

  const rootFile = mapChangedFiles(["src/App.tsx"], { exists });
  assert.equal(rootFile.vitestFull, true);
  assert.equal(rootFile.unregistered.length, 1);
  assert.equal(rootFile.unregistered[0].dir, "(全量)");
});

test('规则覆盖率：src 下所有模块都能被规则或同目录测试覆盖', () => {
  const { uncovered } = auditRules();
  assert.deepEqual(uncovered, [], `未覆盖模块：${uncovered.join(", ")}`);
});

test('pcap-decoder 与 test 目录有显式规则（不是靠回退）', () => {
  const decoder = mapChangedFiles(["src/pcap-decoder/eggProtocol.js"], { exists });
  assert.deepEqual(decoder.vitest, ["src/pcap"]);
  assert.equal(decoder.unregistered.length, 0);

  const setup = mapChangedFiles(["src/test/setup.ts"], { exists });
  assert.equal(setup.vitestFull, true);
  assert.equal(setup.unregistered.length, 0);
});

test('isEvidencePath：docs / 图片 / 文档算证据，代码不算', () => {
  assert.equal(isEvidencePath("docs/pr/说明.md"), true);
  assert.equal(isEvidencePath("docs/pr/图.png"), true);
  assert.equal(isEvidencePath("docs/preview/x.html"), true);
  assert.equal(isEvidencePath("src/ui/plan/a.tsx"), false);
  assert.equal(isEvidencePath("tools/verify-scope.mjs"), false);
});
