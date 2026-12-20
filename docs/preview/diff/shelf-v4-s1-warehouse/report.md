# 原型 vs 实现 对比（2026/12/20 21:56:15）

- 原型：`docs/preview/diff/shelf-v4-s1-warehouse/proto-entry.html`
- 实现：http://localhost:5173/src/ui/market/__preview__/shelfV4Preview.html#s1（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 86 个：可文本/结构比对 84 个，**缺失 0 个**，跳过 2 个（原型当前状态为空文字）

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
| `hub-nav` | 计划收集 集市 蛋仓 17 货架 8 订单 3 | 有 [data-testid=egg-hub-nav]；命中 /计划收集[\s\S]*集市[\s\S]*蛋仓[\s\S]*货架[\s\S]*订单/ | ✓ |
| `egg-hub-entry-mine` | 计划收集 | 有 [data-testid=egg-hub-tab-mine]；命中 /计划收集/ | ✓ |
| `egg-hub-entry-market` | 集市 | 有 [data-testid=egg-hub-tab-market]；命中 /集市/ | ✓ |
| `egg-hub-entry-stock` | 蛋仓 17 | 有 [data-testid=egg-hub-entry-stock]；命中 /蛋仓/ | ✓ |
| `egg-hub-entry-shelf` | 货架 8 | 有 [data-testid=egg-hub-entry-shelf]；命中 /货架/ | ✓ |
| `egg-hub-entry-orders` | 订单 3 | 有 [data-testid=egg-hub-entry-orders]；命中 /订单/ | ✓ |
| `shelf-sub-tabs` | 在售货架 8 备货仓库 8 | 有 [data-testid=shelf-sub-tabs]；命中 /在售货架[\s\S]*备货仓库/ | ✓ |
| `shelf-tab-onsale` | 在售货架 8 | 有 [data-testid=shelf-tab-onsale]；命中 /在售货架/ | ✓ |
| `shelf-tab-onsale-count` | 8 | 有 [data-testid=shelf-tab-onsale-count] | ✓ |
| `shelf-tab-warehouse` | 备货仓库 8 | 有 [data-testid=shelf-tab-warehouse]；命中 /备货仓库/ | ✓ |
| `shelf-tab-warehouse-count` | 8 | 有 [data-testid=shelf-tab-warehouse-count] | ✓ |
| `warehouse-tools` | 全选上架 全部 绿窝 自产 | 有 [data-testid=warehouse-tools] | ✓ |
| `warehouse-all-list` | 全选上架 | 有 [data-testid=warehouse-all-list]；命中 /全选上架/ | ✓ |
| `warehouse-search-box` | (空) | 有 [data-testid=warehouse-search-box]；有 [data-testid=warehouse-search] | ✓ |
| `warehouse-search` | (空) | 有 [data-testid=warehouse-search] | ✓ |
| `warehouse-filters` | 全部 绿窝 自产 | 有 [data-testid=warehouse-filters] | ✓ |
| `warehouse-filter-all` | 全部 | 有 [data-testid=warehouse-filter-all]；命中 /全部/ | ✓ |
| `warehouse-filter-green` | 绿窝 | 有 [data-testid=warehouse-filter-green]；命中 /绿窝/ | ✓ |
| `warehouse-filter-self` | 自产 | 有 [data-testid=warehouse-filter-self]；命中 /自产/ | ✓ |
| `warehouse-list` | 布是石 绿窝 自产 放心买 冷静·大块头·婉转声 高 0.410m · 重 18 | 有 [data-testid=warehouse-list] | ✓ |
| `warehouse-row-w1` | 布是石 绿窝 自产 放心买 冷静·大块头·婉转声 高 0.410m · 重 18 | 有 [data-testid=warehouse-row-w1] | ✓ |
| `warehouse-check-w1` | (空) | 有 [data-testid=warehouse-check-w1] | ✓ |
| `warehouse-name-w1` | 布是石 | 有 [data-testid=warehouse-name-w1] | ✓ |
| `warehouse-trust-w1` | 放心买 | 有 [data-testid=warehouse-trust-w1] | ✓ |
| `warehouse-traits-w1` | 冷静·大块头·婉转声 | 有 [data-testid=warehouse-traits-w1] | ✓ |
| `warehouse-measure-w1` | 高 0.410m · 重 18.300kg | 有 [data-testid=warehouse-measure-w1] | ✓ |
| `warehouse-lastprice-w1` | 上次定价 55 分 | 有 [data-testid=warehouse-lastprice-w1]；命中 /上次定价/ | ✓ |
| `warehouse-list-w1` | 上架 | 有 [data-testid=warehouse-list-w1] | ✓ |
| `warehouse-row-w2` | 火豆丁 自产 胆小·小不点·婉转声 高 0.350m · 重 13.800kg  | 有 [data-testid=warehouse-row-w2] | ✓ |
| `warehouse-check-w2` | (空) | 有 [data-testid=warehouse-check-w2] | ✓ |
| `warehouse-name-w2` | 火豆丁 | 有 [data-testid=warehouse-name-w2] | ✓ |
| `warehouse-traits-w2` | 胆小·小不点·婉转声 | 有 [data-testid=warehouse-traits-w2] | ✓ |
| `warehouse-measure-w2` | 高 0.350m · 重 13.800kg | 有 [data-testid=warehouse-measure-w2] | ✓ |
| `warehouse-list-w2` | 上架 | 有 [data-testid=warehouse-list-w2] | ✓ |
| `warehouse-row-w3` | 圣剑侍从 自产 放心买 固执·大块头·粗嗓门 高 0.440m · 重 18.9 | 有 [data-testid=warehouse-row-w3] | ✓ |
| `warehouse-check-w3` | (空) | 有 [data-testid=warehouse-check-w3] | ✓ |
| `warehouse-name-w3` | 圣剑侍从 | 有 [data-testid=warehouse-name-w3] | ✓ |
| `warehouse-trust-w3` | 放心买 | 有 [data-testid=warehouse-trust-w3] | ✓ |
| `warehouse-traits-w3` | 固执·大块头·粗嗓门 | 有 [data-testid=warehouse-traits-w3] | ✓ |
| `warehouse-measure-w3` | 高 0.440m · 重 18.900kg | 有 [data-testid=warehouse-measure-w3] | ✓ |
| `warehouse-lastprice-w3` | 上次定价 42 分 | 有 [data-testid=warehouse-lastprice-w3]；命中 /上次定价/ | ✓ |
| `warehouse-list-w3` | 上架 | 有 [data-testid=warehouse-list-w3] | ✓ |
| `warehouse-row-w4` | 白发懒人 绿窝 平和·大块头·婉转声 高 0.400m · 重 17.600kg | 有 [data-testid=warehouse-row-w4] | ✓ |
| `warehouse-check-w4` | (空) | 有 [data-testid=warehouse-check-w4] | ✓ |
| `warehouse-name-w4` | 白发懒人 | 有 [data-testid=warehouse-name-w4] | ✓ |
| `warehouse-traits-w4` | 平和·大块头·婉转声 | 有 [data-testid=warehouse-traits-w4] | ✓ |
| `warehouse-measure-w4` | 高 0.400m · 重 17.600kg | 有 [data-testid=warehouse-measure-w4] | ✓ |
| `warehouse-list-w4` | 上架 | 有 [data-testid=warehouse-list-w4] | ✓ |
| `warehouse-row-w5` | 可立鸡 自产 放心买 开朗·小不点·+100 高 0.290m · 重 15.4 | 有 [data-testid=warehouse-row-w5] | ✓ |
| `warehouse-check-w5` | (空) | 有 [data-testid=warehouse-check-w5] | ✓ |
| `warehouse-name-w5` | 可立鸡 | 有 [data-testid=warehouse-name-w5] | ✓ |
| `warehouse-trust-w5` | 放心买 | 有 [data-testid=warehouse-trust-w5] | ✓ |
| `warehouse-traits-w5` | 开朗·小不点·+100 | 有 [data-testid=warehouse-traits-w5] | ✓ |
| `warehouse-measure-w5` | 高 0.290m · 重 15.400kg | 有 [data-testid=warehouse-measure-w5] | ✓ |
| `warehouse-lastprice-w5` | 上次定价 38 分 | 有 [data-testid=warehouse-lastprice-w5]；命中 /上次定价/ | ✓ |
| `warehouse-list-w5` | 上架 | 有 [data-testid=warehouse-list-w5] | ✓ |
| `warehouse-row-w6` | 可爱猿 绿窝 自产 放心买 胆小·小不点·粗嗓门 高 0.285m · 重 14 | 有 [data-testid=warehouse-row-w6] | ✓ |
| `warehouse-check-w6` | (空) | 有 [data-testid=warehouse-check-w6] | ✓ |
| `warehouse-name-w6` | 可爱猿 | 有 [data-testid=warehouse-name-w6] | ✓ |
| `warehouse-trust-w6` | 放心买 | 有 [data-testid=warehouse-trust-w6] | ✓ |
| `warehouse-traits-w6` | 胆小·小不点·粗嗓门 | 有 [data-testid=warehouse-traits-w6] | ✓ |
| `warehouse-measure-w6` | 高 0.285m · 重 14.600kg | 有 [data-testid=warehouse-measure-w6] | ✓ |
| `warehouse-list-w6` | 上架 | 有 [data-testid=warehouse-list-w6] | ✓ |
| `warehouse-row-w7` | 柴渣虫 绿窝 平和·大块头·婉转声 高 0.360m · 重 16.200kg  | 有 [data-testid=warehouse-row-w7] | ✓ |
| `warehouse-check-w7` | (空) | 有 [data-testid=warehouse-check-w7] | ✓ |
| `warehouse-name-w7` | 柴渣虫 | 有 [data-testid=warehouse-name-w7] | ✓ |
| `warehouse-traits-w7` | 平和·大块头·婉转声 | 有 [data-testid=warehouse-traits-w7] | ✓ |
| `warehouse-measure-w7` | 高 0.360m · 重 16.200kg | 有 [data-testid=warehouse-measure-w7] | ✓ |
| `warehouse-list-w7` | 上架 | 有 [data-testid=warehouse-list-w7] | ✓ |
| `warehouse-row-w8` | 布是石 自产 固执·大块头·粗嗓门 高 0.420m · 重 18.500kg  | 有 [data-testid=warehouse-row-w8] | ✓ |
| `warehouse-check-w8` | (空) | 有 [data-testid=warehouse-check-w8] | ✓ |
| `warehouse-name-w8` | 布是石 | 有 [data-testid=warehouse-name-w8] | ✓ |
| `warehouse-traits-w8` | 固执·大块头·粗嗓门 | 有 [data-testid=warehouse-traits-w8] | ✓ |
| `warehouse-measure-w8` | 高 0.420m · 重 18.500kg | 有 [data-testid=warehouse-measure-w8] | ✓ |
| `warehouse-lastprice-w8` | 上次定价 60 分 | 有 [data-testid=warehouse-lastprice-w8]；命中 /上次定价/ | ✓ |
| `warehouse-list-w8` | 上架 | 有 [data-testid=warehouse-list-w8] | ✓ |
| `warehouse-unsellable-note` | 待标注、父母不全或缺奖牌的蛋不在这里，统一在蛋仓处理。 去蛋仓 → | 有 [data-testid=warehouse-unsellable-note]；命中 /待标注、父母不全或缺奖牌的蛋不在这里，统一在蛋仓处理。/ | ✓ |
| `warehouse-go-stock` | 去蛋仓 → | 有 [data-testid=warehouse-go-stock]；命中 /去蛋仓/ | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
