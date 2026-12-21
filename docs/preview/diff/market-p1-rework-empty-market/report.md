# 原型 vs 实现 对比（2026/12/21 08:58:50）

- 原型：`docs/preview/diff/market-p1-rework-empty-market/proto-entry.html`
- 实现：http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#empty-market（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 6 个：可文本/结构比对 3 个，**缺失 0 个**，跳过 3 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `wallet` | 可用 100 分 · 结算中 0 分 签到 +50 | 有 [data-testid=market-balance]；命中 /可用\s*\d+\s*分\s*·\s*结算中\s*\d+\s*分/ | ✓ |
| `result-summary` | 集市暂无在售 | 有 [data-testid=market-result-summary]；命中 /共\s*\d+\s*种\s*·\s*\d+\s*只在售|集市暂无在售/ | ✓ |
| `market-toolbar` | 搜索物种、性格或卖家 × 筛选▾ 排序▾ | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `active-chips` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `compare-grid` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `empty-market` | 集市暂时没有在售的蛋 有新蛋上架后会出现在这里。稍后再来看看。 刷新看看 | 有 [data-testid=market-empty-market]；命中 /集市暂时没有在售的蛋/ | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
