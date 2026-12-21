# 原型 vs 实现 对比（2026/12/21 08:59:19）

- 原型：`docs/preview/diff/market-p1-rework-insufficient/proto-entry.html`
- 实现：http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#insufficient（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 21 个：可文本/结构比对 19 个，**缺失 0 个**，跳过 2 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `wallet` | 可用 100 分 · 结算中 0 分 签到 +50 | 有 [data-testid=market-balance]；命中 /可用\s*\d+\s*分\s*·\s*结算中\s*\d+\s*分/ | ✓ |
| `result-summary` | 共 7 种 · 18 只在售 · 43–118 分 | 有 [data-testid=market-result-summary]；命中 /共\s*\d+\s*种\s*·\s*\d+\s*只在售|集市暂无在售/ | ✓ |
| `market-toolbar` | 搜索物种、性格或卖家 筛选 ▾ 排序 ▾ | 有 [data-testid=market-toolbar]；命中 /排序/ | ✓ |
| `active-chips` | 只看 ≤ 100 分 | 有 [data-testid=market-filter-panel]；有 [data-testid=market-filter-toggle]；命中 /筛选/ | ✓ |
| `compare-grid` | 布是石 在售 4 颗 45 分起 区间 45–55 分 固执 大胆 大块头 婉转 | 有 [data-testid=market-grid] | ✓ |
| `compare-card-布是石` | 布是石 在售 4 颗 45 分起 区间 45–55 分 固执 大胆 大块头 婉转 | 有 [data-testid=compare-card]；命中 /布是石/ | ✓ |
| `compare-card-火豆丁` | 火豆丁 在售 3 颗 66 分起 区间 66–118 分 大胆 固执 +1 小不 | 有 [data-testid=compare-card]；命中 /火豆丁/ | ✓ |
| `compare-card-可立鸡` | 可立鸡 在售 2 颗 52 分起 区间 52–58 分 固执 开朗 大块头 粗嗓 | 有 [data-testid=compare-card]；命中 /可立鸡/ | ✓ |
| `compare-card-小不点` | 小不点 在售 3 颗 49 分起 区间 49–63 分 胆小 ×2 大胆 小不点 | 跳过：预览夹具物种替换为圣剑侍从（图鉴无小不点） | 跳过 |
| `compare-card-喵喵` | 喵喵 在售 2 颗 79 分起 区间 79–88 分 保守 ×2 大块头 婉转声 | 有 [data-testid=compare-card]；命中 /喵喵/ | ✓ |
| `compare-card-水蓝蓝` | 水蓝蓝 在售 2 颗 47 分起 区间 47–51 分 开朗 ×2 小不点 婉转 | 有 [data-testid=compare-card]；命中 /水蓝蓝/ | ✓ |
| `compare-card-毛毛虫` | 毛毛虫 在售 2 颗 43 分起 区间 43–46 分 固执 ×2 小不点 粗嗓 | 跳过：预览夹具物种替换为可爱猿（图鉴无毛毛虫） | 跳过 |
| `detail-sheet` | 蛋详情 火豆丁 · 本种在售 3 条 × 66 分 68 分 118 分 火豆丁 | 有 [data-testid=detail-dialog] | ✓ |
| `sheet-body` | 66 分 68 分 118 分 火豆丁 118 分 固执 绿窝 放心买 大块头  | 有 [data-testid=sheet-body] | ✓ |
| `sibling-strip` | 66 分 68 分 118 分 | 有 [data-testid=sibling-strip] | ✓ |
| `egg-info` | 火豆丁 118 分 固执 绿窝 放心买 大块头 婉转声 身高 0.46 m 体重 | 有 [data-testid=egg-info]；命中 /身高[\s\S]*体重[\s\S]*获取时间[\s\S]*标注来源/ | ✓ |
| `parents` | 亲本 母本 1 只 · 父本 2 只（全部） 母本 巨灵组 拟人组 大块头 婉转 | 有 [data-testid=parents-section]；命中 /亲本/ | ✓ |
| `parent-card-0` | 巨灵组 拟人组 大块头 婉转声 火 ♀ 固执 100dB 高 91% 重 95% | 有 [data-testid=pairing-pet-card] | ✓ |
| `parent-card-1` | 陆上组 妖精组 大块头 婉转声 喵 ♂ 固执 100dB 高 86% 重 89% | 有 [data-testid=pairing-pet-card] | ✓ |
| `parent-card-2` | 巨灵组 妖精组 大块头 婉转声 布 ♂ 固执 100dB 高 80% 重 85% | 有 [data-testid=pairing-pet-card] | ✓ |
| `sheet-foot` | 积分不足，还差 18 分 可用 100 分 · 售价 118 分 · 签到可得  | 有 [data-testid=sheet-foot] | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
