# 原型 vs 实现 对比（2026/12/20 21:56:05）

- 原型：`docs/preview/diff/shelf-v4-s0/proto-entry.html`
- 实现：http://localhost:5173/src/ui/market/__preview__/shelfV4Preview.html#s0（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 23 个：可文本/结构比对 21 个，**缺失 0 个**，跳过 2 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `demo-panel` | 演示状态 · v4 弹窗蛋详情 · 仅评审 在售货架（有数据） 备货仓库（有数据 | 跳过：原型演示面板（仅评审） | 跳过 |
| `prototype-phone` | 9:41 小布助手 ●●● 100% 看板 家园 收集 换蛋 我的 计划收集 集 | 跳过：原型手机外壳 | 跳过 |
| `app-nav` | 看板 家园 收集 换蛋 我的 | 有 [data-testid=tab-nav-segments]；命中 /看板[\s\S]*家园[\s\S]*收集[\s\S]*换蛋[\s\S]*我的/ | ✓ |
| `app-tab-dashboard` | 看板 | 有 [data-testid=tab-nav-segments]；命中 /看板/ | ✓ |
| `app-tab-home` | 家园 | 有 [data-testid=tab-nav-segments]；命中 /家园/ | ✓ |
| `app-tab-collection` | 收集 | 有 [data-testid=tab-nav-segments]；命中 /收集/ | ✓ |
| `app-tab-groups` | 换蛋 | 有 [data-testid=tab-nav-segments]；命中 /换蛋/ | ✓ |
| `app-tab-profile` | 我的 | 有 [data-testid=tab-nav-segments]；命中 /我的/ | ✓ |
| `hub-nav` | 计划收集 集市 蛋仓 17 货架 0 订单 3 | 有 [data-testid=egg-hub-nav]；命中 /计划收集[\s\S]*集市[\s\S]*蛋仓[\s\S]*货架[\s\S]*订单/ | ✓ |
| `egg-hub-entry-mine` | 计划收集 | 有 [data-testid=egg-hub-tab-mine]；命中 /计划收集/ | ✓ |
| `egg-hub-entry-market` | 集市 | 有 [data-testid=egg-hub-tab-market]；命中 /集市/ | ✓ |
| `egg-hub-entry-stock` | 蛋仓 17 | 有 [data-testid=egg-hub-entry-stock]；命中 /蛋仓/ | ✓ |
| `egg-hub-entry-shelf` | 货架 0 | 有 [data-testid=egg-hub-entry-shelf]；命中 /货架/ | ✓ |
| `egg-hub-entry-orders` | 订单 3 | 有 [data-testid=egg-hub-entry-orders]；命中 /订单/ | ✓ |
| `shelf-sub-tabs` | 在售货架 0 备货仓库 16 | 有 [data-testid=shelf-sub-tabs]；命中 /在售货架[\s\S]*备货仓库/ | ✓ |
| `shelf-tab-onsale` | 在售货架 0 | 有 [data-testid=shelf-tab-onsale]；命中 /在售货架/ | ✓ |
| `shelf-tab-onsale-count` | 0 | 有 [data-testid=shelf-tab-onsale-count] | ✓ |
| `shelf-tab-warehouse` | 备货仓库 16 | 有 [data-testid=shelf-tab-warehouse]；命中 /备货仓库/ | ✓ |
| `shelf-tab-warehouse-count` | 16 | 有 [data-testid=shelf-tab-warehouse-count] | ✓ |
| `shelf-ordered-notice` | ! 1 颗已被下单，不在在售货架；去订单页处理 去订单 → | 有 [data-testid=shelf-ordered-notice]；命中 /颗已被下单，不在在售货架；去订单页处理/ | ✓ |
| `shelf-ordered-go` | 去订单 → | 有 [data-testid=shelf-ordered-go]；命中 /去订单/ | ✓ |
| `shelf-empty` | 在售货架是空的 备货仓库有 16 颗可卖，填好价格即可上架。 去备货仓库上架 | 有 [data-testid=shelf-empty]；命中 /在售货架是空的/ | ✓ |
| `shelf-empty-go-warehouse` | 去备货仓库上架 | 有 [data-testid=shelf-empty-go-warehouse]；命中 /去备货仓库上架/ | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
