# 原型 vs 实现 对比（2026/12/21 08:59:40）

- 原型：`docs/preview/diff/market-p1-rework-filter-empty/proto-entry.html`
- 实现：http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#filter-empty（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 6 个：可文本/结构比对 6 个，**缺失 0 个**，跳过 0 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `wallet` | 可用 100 分 · 结算中 0 分 签到 +50 | 有 [data-testid=market-balance]；命中 /可用\s*\d+\s*分\s*·\s*结算中\s*\d+\s*分/ | ✓ |
| `result-summary` | 共 0 种 · 0 只在售 | 有 [data-testid=market-result-summary]；命中 /共\s*\d+\s*种\s*·\s*\d+\s*只在售|集市暂无在售/ | ✓ |
| `market-toolbar` | 搜索物种、性格或卖家 × 筛选 ▾ 排序 ▾ | 有 [data-testid=market-toolbar]；命中 /排序/ | ✓ |
| `active-chips` | 只看 ≤ 100 分 搜索 “zzz” × 清除筛选 | 有 [data-testid=market-filter-panel]；有 [data-testid=market-filter-toggle]；命中 /筛选/ | ✓ |
| `compare-grid` | (空) | 有 [data-testid=market-grid] | ✓ |
| `filter-empty` | 没有符合条件的蛋 当前筛选下没有在售的蛋。放宽条件，或清除筛选后再看看。 清除筛 | 有 [data-testid=market-empty-filtered]；命中 /没有符合条件的蛋/ | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
