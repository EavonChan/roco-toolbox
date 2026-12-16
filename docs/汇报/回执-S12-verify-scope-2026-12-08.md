# 回执 · verify-scope 按改动范围选测试（S12 · 2026-12-08）

> 分支 `feat/gate-1206`。只新增 `tools/verify-scope.mjs` 与测试；未合 test、未部署。

## 结论

- 新增 `tools/verify-scope.mjs`：`git diff --name-only <base>...HEAD` → 按规则表映射 → `tsc -b` → 选中的 vitest / node --test → `lint-copy`，任一步失败即停并打印失败信息；
- 规则表带**跨目录理由注释**（例：`src/ui/plan/**` 还要跑 market/profile，因为换蛋页嵌了集市与「我的」入口）；
- **未登记模块不静默**：匹配不到规则时按最近父目录回退，打印 `WARN 未登记模块：<目录>（…请在 tools/verify-scope.mjs 规则表登记）`；`--strict` 时直接 exit 1；
- **规则覆盖率自检**：`--audit` 扫描 `src/*` 与 `src/ui/*` 共 21 个模块，无覆盖 → exit 1；单测里也断言「所有模块都被规则或同目录测试覆盖」，新模块没登记又没测试会直接红；
- 测试：`node --test tools/*.test.mjs` 58 条全绿（新增 `verify-scope.test.mjs` 10 条）；`tsc -b` 0；`lint-copy` 新增 0。

## 新增模块会被谁提醒（从「加目录」到「报错」）

1. 加 `src/新模块/foo.ts`、没登记规则也没同目录测试；
2. 分支跑 `node tools/verify-scope.mjs --base origin/test` → 打印 `WARN 未登记模块：src/新模块（…已按目录 src/新模块 回退，请在 tools/verify-scope.mjs 规则表登记）`，并回退跑该目录；
3. 同一分支加 `--strict` → `结论：FAIL（--strict：存在未登记模块）`，exit 1，不进入 tsc/测试；
4. `node tools/verify-scope.mjs --audit` → 未覆盖清单里出现 `src/新模块`，exit 1；
5. `node --test tools/verify-scope.test.mjs`（`tools/*.test.mjs` 一起跑）→ 「规则覆盖率」用例红，指向同一个目录。

> 如果新模块**自带同目录测试**：audit 视为已被回退兜住（绿），但运行时仍会 WARN；要消掉 WARN 必须在规则表显式登记。真正会红的是「没规则 + 没测试」。

## 命令 + 输出

```
$ node tools/verify-scope.mjs --base 734a068~1        # docs-only 改动
=== verify-scope ===
base: 734a068~1 (de1e19e)
改动: docs/汇报/回执-S12-review-pr证据不计入-2026-12-08.md
范围: 跳过单测（仅文档/证据改动）
tsc       : 0
vitest    : 跳过单测
lint-copy : 新增 0
结论      : PASS
exit=0
```

```
$ node tools/verify-scope.mjs --base HEAD~1          # 临时分支：src/ui/plan/eggStockGroups.ts
=== verify-scope ===
base: HEAD~1 (b93c863)
改动: src/ui/plan/eggStockGroups.ts
范围: src/ui/market, src/ui/plan, src/ui/profile
tsc       : 0
vitest    : 47 files / 375 tests passed
lint-copy : 新增 0
结论      : PASS
exit=0
# 三个目录是按规则一起跑的（换蛋页嵌集市/我的页）；跑完已切回并删除临时分支
```

```
$ node tools/verify-scope.mjs --audit
=== verify-scope audit ===
模块: 21（src/* 与 src/ui/*）
已覆盖: 21
未覆盖: 无
结论      : PASS
exit=0
```

```
$ node tools/verify-scope.mjs --base HEAD~1 --dry --strict    # 临时分支：src/unknown/demo.ts
=== verify-scope ===
base: HEAD~1 (b93c863)
改动: src/unknown/demo.ts
范围: src/unknown
WARN 未登记模块：src/unknown（改动 src/unknown/demo.ts；已按目录 src/unknown 回退，请在 tools/verify-scope.mjs 规则表登记）
结论      : FAIL（--strict：存在未登记模块）
exit=1
```

```
$ node --test tools/*.test.mjs
…
ℹ tests 58
ℹ pass 58
ℹ fail 0
```

## 改了什么

- `tools/verify-scope.mjs`（411 行）：`mapChangedFiles` 规则表 + 跨目录理由注释 + 未登记回退；`collectModules` / `hasTests` / `auditRules` 覆盖率检查；CLI 支持 `--base` / `--dry` / `--strict` / `--audit`，汇总按回执格式输出；
- `tools/verify-scope.test.mjs`（96 行 / 10 条）：plan / market / shared / api / functions / scripts / android 映射、docs-only、未登记回退、`--audit` 全覆盖断言、pcap-decoder/test 显式规则。

## 没做什么 / 边界

- 没改 `deploy-web` / `check-gate` 行为；没动 `src/`（两段临时 demo 分别在 `tmp/verify-scope-demo`、`tmp/verify-scope-unknown` 分支上做完即删，工作区已还原）；
- 没合 `test`、没部署、没打包；`--audit` 只扫 `src/*` 与 `src/ui/*`，更深层目录（如 `src/ui/profile/points`）由所属模块的规则覆盖；
- 未登记回退按「最近父目录」跑；若该目录没有 vitest 测试，vitest 会报 no test files（不静默通过），`--strict` 则更早拦截。
