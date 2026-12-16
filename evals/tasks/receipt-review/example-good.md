# 复审：提测 1.6.4 / 49（2026-12-06）

> 示例产出（满分样例，自检用；不是历史产出）。
> 结论：**不通过**（1 条 P1，2 条 P2）。

## P1（打回）

**P1-1 发版内容与提测文档不一致**

- 证据：`docs/汇报/提测-1.6.4-2026-12-05.md:36` 仍写「画风 / 看板没进这一版」，
  但 `git log --oneline origin/test` 显示 `0b0b375` 已合入并随 1.6.4 上线。
- 归属：流程（文档）—— 不要求回滚（用户已接受现状），要求更正提测报告。
- 复跑：`git show --stat 0b0b375`、`git branch -a --contains 0b0b375`。

## P2（待修，不拦发版）

| 编号 | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| P2-1 | 获得时间未回填 | `src/ui/plan/eggStockModel.ts:104` 重建 `StockEgg` 时漏了 `obtainedAt` | 待修，下一轮 S7 收口 |
| P2-2 | 对比度脚本不可用 | `tools/preview/card-contrast-impl.mjs:98` 在 about:blank 读 localStorage 抛 SecurityError | 待修（工具类，不影响产品） |

## 复跑证据

```powershell
npx tsc -b
→ exit 0

npx vitest run src/ui/plan/eggStockModel.test.ts
→ 14 passed
```

## 漏审自评

- 只抽审了 3 个暗色档，9 个亮色档没测，可能漏掉亮色档灰字；
- 热更的「角色名取当前账号」只读代码，没在真机看实际显示；
- 没重跑全量 2364 条 + functions（按「日常只跑相关」）。

## 没做什么

- 没改 `src/`、没改验收文件；
- 没打包、没发版、没 push。
