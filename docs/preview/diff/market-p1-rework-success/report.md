# 原型 vs 实现 对比（2026/12/21 08:59:11）

- 原型：`docs/preview/diff/market-p1-rework-success/proto-entry.html`
- 实现：http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#success（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 17 个：可文本/结构比对 15 个，**缺失 0 个**，跳过 2 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `wallet` | 可用 55 分 · 结算中 45 分 签到 +50 | 有 [data-testid=market-balance]；命中 /可用\s*\d+\s*分\s*·\s*结算中\s*\d+\s*分/ | ✓ |
| `result-summary` | 共 7 种 · 18 只在售 · 43–118 分 | 有 [data-testid=market-result-summary]；命中 /共\s*\d+\s*种\s*·\s*\d+\s*只在售|集市暂无在售/ | ✓ |
| `market-toolbar` | 搜索物种、性格或卖家 筛选 ▾ 排序 ▾ | 有 [data-testid=market-toolbar]；命中 /排序/ | ✓ |
| `active-chips` | 只看 ≤ 55 分 | 有 [data-testid=market-filter-panel]；有 [data-testid=market-filter-toggle]；命中 /筛选/ | ✓ |
| `compare-grid` | 布是石 在售 4 颗 55 分起 统一价 55 分 大胆 大块头 婉转声 蛋重  | 有 [data-testid=market-grid] | ✓ |
| `compare-card-布是石` | 布是石 在售 4 颗 55 分起 统一价 55 分 大胆 大块头 婉转声 蛋重  | 有 [data-testid=compare-card]；命中 /布是石/ | ✓ |
| `compare-card-火豆丁` | 火豆丁 在售 3 颗 66 分起 区间 66–118 分 大胆 固执 +1 小不 | 有 [data-testid=compare-card]；命中 /火豆丁/ | ✓ |
| `compare-card-可立鸡` | 可立鸡 在售 2 颗 52 分起 区间 52–58 分 固执 开朗 大块头 粗嗓 | 有 [data-testid=compare-card]；命中 /可立鸡/ | ✓ |
| `compare-card-小不点` | 小不点 在售 3 颗 49 分起 区间 49–63 分 胆小 ×2 大胆 小不点 | 跳过：预览夹具物种替换为圣剑侍从（图鉴无小不点） | 跳过 |
| `compare-card-喵喵` | 喵喵 在售 2 颗 79 分起 区间 79–88 分 保守 ×2 大块头 婉转声 | 有 [data-testid=compare-card]；命中 /喵喵/ | ✓ |
| `compare-card-水蓝蓝` | 水蓝蓝 在售 2 颗 47 分起 区间 47–51 分 开朗 ×2 小不点 婉转 | 有 [data-testid=compare-card]；命中 /水蓝蓝/ | ✓ |
| `compare-card-毛毛虫` | 毛毛虫 在售 2 颗 43 分起 区间 43–46 分 固执 ×2 小不点 粗嗓 | 跳过：预览夹具物种替换为可爱猿（图鉴无毛毛虫） | 跳过 |
| `detail-sheet` | 下单成功 布是石 × ✓ 下单成功 已冻结 45 分，等待卖家发货 可用余额 5 | 有 [data-testid=detail-dialog] | ✓ |
| `sheet-body` | ✓ 下单成功 已冻结 45 分，等待卖家发货 可用余额 55 分 结算中（冻结） | 有 [data-testid=sheet-body] | ✓ |
| `success-view` | ✓ 下单成功 已冻结 45 分，等待卖家发货 可用余额 55 分 结算中（冻结） | 有 [data-testid=success-view]；命中 /下单成功/ | ✓ |
| `success-rules` | 接下来 等待卖家发货 · 72 小时：卖家需在 12-23 21:50 前发货。 | 有 [data-testid=success-rules]；命中 /等待卖家发货 · 72 小时[\s\S]*48 小时/ | ✓ |
| `sheet-foot` | 继续逛集市 | 有 [data-testid=sheet-foot] | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
