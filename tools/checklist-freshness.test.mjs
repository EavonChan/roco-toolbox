/**
 * `tools/checklist-freshness.mjs` 自测（2026-12-08，S12）。
 *
 * 跑法：`node --test tools/checklist-freshness.test.mjs`
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ageInDays, checkChecklist, reportChecklists } from "./checklist-freshness.mjs";

const now = new Date("2026-12-08T12:00:00");

test("超过 120 天 → WARN 清单已 N 天未核对", () => {
  const result = checkChecklist(
    { name: "受管业务目录", checkedAt: "2026-05-22", items: [] },
    { now, root: process.cwd(), exists: () => true },
  );
  assert.equal(result.days, 200);
  assert.ok(result.warnings.some((line) => line.includes("清单已 200 天未核对：受管业务目录")));
});

test("日期新鲜 → 无告警", () => {
  const result = checkChecklist(
    { name: "代码目录", checkedAt: "2026-12-08", items: [] },
    { now, root: process.cwd(), exists: () => true },
  );
  assert.equal(result.days, 0);
  assert.deepEqual(result.warnings, []);
});

test("清单里的路径不存在 → WARN；--strict 时 shouldExit", () => {
  const list = { name: "禁区示例路径", checkedAt: "2026-12-08", items: ["src/不存在.ts"] };
  const report = reportChecklists([list], { now, root: process.cwd(), exists: () => false, strict: true });
  assert.ok(report.warnings.some((line) => line.includes("清单过期：src/不存在.ts 不存在")));
  assert.equal(report.shouldExit, true);

  const lenient = reportChecklists([list], { now, root: process.cwd(), exists: () => false });
  assert.equal(lenient.shouldExit, false);
});

test("ageInDays：日期非法按过期处理", () => {
  assert.equal(Number.isFinite(ageInDays("2026-12-08", now)), true);
  assert.equal(Number.isFinite(ageInDays("不是日期", now)), false);
});
