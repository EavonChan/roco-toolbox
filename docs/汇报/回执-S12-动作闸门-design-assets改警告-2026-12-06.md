# 回执 · 闸门 design-assets 改「只警告」（S12 续二）

> 分支 `feat/gate-1206`。只推分支：未合 `test`、未部署、未改 `src/`。

## 结论

- `design-assets` 改为**只警告**：`node scripts/design-assets.mjs --check` 非 0 时打印
  `⚠️ 设计资产台账有存量漂移（不阻止本次派活）：<首行原因>`，`check` 记 `ok=true`，退出码不受影响；
  超时同样只警告；脚本缺失仍跳过并提示；
- `registry`（本次原型必须在台账里）保持**阻止**，`shell` 保持**阻止**；
- 测试 21 → 22 条：原「check 失败 → 拒绝」改成「失败 → 放行且输出含 ⚠️」，另加一条用 `--json` 断言
  `warnings` 带警告原文；全绿；
- `docs/流程/闸门检查.md` 写清两条阻止、一条警告，以及「全仓台账健康是独立维护事项，不进派活闸门」；
- `npx tsc -b` 退出码 0；`node tools/lint-copy.mjs` 新增 0（存量 9 条）。

## 命令 + 输出

```
$ node --test tools/check-gate.test.mjs
…
✔ ui：design-assets --check 失败 → 放行，但打印 ⚠️ 警告
✔ ui：design-assets 警告不影响退出码，--json 的 warnings 带原文
…
ℹ tests 22
ℹ pass 22
ℹ fail 0
```

```
$ node tools/check-gate.mjs ui --prototype "docs/preview/我的页-仿真v2-可标注-2026-11-29.html" --approval "用户确认这版"
❌ 拒绝：ui
  ✓ [prototype] 原型存在：docs/preview/我的页-仿真v2-可标注-2026-11-29.html
  ✓ [data-ann] 原型有 62 处 data-ann 锚点
  ✗ [shell] 原型没有引用共用外壳：整页 HTML 必须出现 toolbox-shell.css 或 toolbox-shell.js（规范见 docs/设计资产/原型与外壳规范.md）
  ✗ [registry] 原型未登记：docs/preview/我的页-仿真v2-可标注-2026-11-29.html（docs/设计资产/registry.json 的 assets[].files[].path 里没有）
  ✓ [design-assets] node scripts/design-assets.mjs --check 未通过（退出码 1，警告，不阻止）：Error: 扫描范围内路径不存在：卡片布局编辑器.html
  ✓ [approval] 带用户原话（6 字）：用户确认这版
  ⚠️ 设计资产台账有存量漂移（不阻止本次派活）：Error: 扫描范围内路径不存在：卡片布局编辑器.html
exit=1
# 这次 exit=1 只因为 shell / registry 两条阻止项；design-assets 只出现在 ⚠️ 行
```

```
$ npx tsc -b
tsc-exit=0

$ node tools/lint-copy.mjs
文案 lint 通过：存量 9 条，新增 0 条。
lint-exit=0
```

## 改了什么

- `tools/check-gate.mjs`（+15/−12）：`runDesignAssetsCheck` 失败/超时返回 `ok:true` + `warnings`；`evaluateUi` 汇总 warnings；`formatHuman` 原样打印警告行（deploy 的警告自带 `⚠ ` 前缀）；
- `tools/check-gate.test.mjs`（+29/−6）：改写 1 条 + 新增 `--json` 警告断言 1 条，共 22 条；
- `docs/流程/闸门检查.md`（+20/−14）：`ui` 三条改为「两条阻止 + 一条警告」，补「台账健康独立维护」说明，自测条数改 22。

## 没做什么 / 边界

- 没改 `src/`、`scripts/`、`functions/`；没动 `scripts/design-assets.mjs` 与 `registry.json`（存量漂移仍原样，单独排期修）；
- `registry` 与 `shell` 的阻止逻辑没放宽；`design-assets` 的警告**不等于**台账健康，只是不拦本次派活；
- 没合 `test`、没部署、没打包、没删文件。
