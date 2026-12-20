# 原型 vs 实现 对比（2026/12/20 21:55:57）

- 原型：`docs/prototypes/shelf-warehouse-2026-12-20-v4.html`
- 实现：http://localhost:5173/src/ui/market/__preview__/shelfV4Preview.html#s1（无数据状态）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 90 个：可文本/结构比对 88 个，**缺失 0 个**，跳过 2 个（原型当前状态为空文字）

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
| `shelf-ordered-notice` | ! 1 颗已被下单，不在在售货架；去订单页处理 去订单 → | 有 [data-testid=shelf-ordered-notice]；命中 /颗已被下单，不在在售货架；去订单页处理/ | ✓ |
| `shelf-ordered-go` | 去订单 → | 有 [data-testid=shelf-ordered-go]；命中 /去订单/ | ✓ |
| `onsale-list` | 布是石 绿窝 自产 45 分 放心买 固执 大块头 婉转声 高 0.430m · | 有 [data-testid=onsale-list] | ✓ |
| `onsale-card-s1` | 布是石 绿窝 自产 45 分 放心买 固执 大块头 婉转声 高 0.430m · | 有 [data-testid=onsale-card-s1] | ✓ |
| `onsale-name-s1` | 布是石 | 有 [data-testid=onsale-name-s1] | ✓ |
| `onsale-badges-s1` | 绿窝 自产 | 有 [data-testid=onsale-badges-s1] | ✓ |
| `onsale-price-s1` | 45 分 | 有 [data-testid=onsale-price-s1] | ✓ |
| `onsale-trust-s1` | 放心买 | 有 [data-testid=onsale-trust-s1] | ✓ |
| `onsale-traits-s1` | 固执 大块头 婉转声 | 有 [data-testid=onsale-traits-s1] | ✓ |
| `onsale-measure-s1` | 高 0.430m · 重 18.800kg | 有 [data-testid=onsale-measure-s1] | ✓ |
| `onsale-edit-s1` | 改价 | 有 [data-testid=onsale-edit-s1] | ✓ |
| `onsale-delist-s1` | 下架 | 有 [data-testid=onsale-delist-s1] | ✓ |
| `onsale-card-s2` | 火豆丁 绿窝 自产 60 分 急躁 大块头 +100 高 0.390m · 重  | 有 [data-testid=onsale-card-s2] | ✓ |
| `onsale-name-s2` | 火豆丁 | 有 [data-testid=onsale-name-s2] | ✓ |
| `onsale-badges-s2` | 绿窝 自产 | 有 [data-testid=onsale-badges-s2] | ✓ |
| `onsale-price-s2` | 60 分 | 有 [data-testid=onsale-price-s2] | ✓ |
| `onsale-traits-s2` | 急躁 大块头 +100 | 有 [data-testid=onsale-traits-s2] | ✓ |
| `onsale-measure-s2` | 高 0.390m · 重 17.200kg | 有 [data-testid=onsale-measure-s2] | ✓ |
| `onsale-edit-s2` | 改价 | 有 [data-testid=onsale-edit-s2] | ✓ |
| `onsale-delist-s2` | 下架 | 有 [data-testid=onsale-delist-s2] | ✓ |
| `onsale-card-s3` | 可爱猿 自产 30 分 平和 小不点 粗嗓门 高 0.280m · 重 14.9 | 有 [data-testid=onsale-card-s3] | ✓ |
| `onsale-name-s3` | 可爱猿 | 有 [data-testid=onsale-name-s3] | ✓ |
| `onsale-badges-s3` | 自产 | 有 [data-testid=onsale-badges-s3] | ✓ |
| `onsale-price-s3` | 30 分 | 有 [data-testid=onsale-price-s3] | ✓ |
| `onsale-traits-s3` | 平和 小不点 粗嗓门 | 有 [data-testid=onsale-traits-s3] | ✓ |
| `onsale-measure-s3` | 高 0.280m · 重 14.900kg | 有 [data-testid=onsale-measure-s3] | ✓ |
| `onsale-edit-s3` | 改价 | 有 [data-testid=onsale-edit-s3] | ✓ |
| `onsale-delist-s3` | 下架 | 有 [data-testid=onsale-delist-s3] | ✓ |
| `onsale-card-s4` | 圣剑侍从 绿窝 自产 88 分 放心买 固执 大块头 婉转声 高 0.450m  | 有 [data-testid=onsale-card-s4] | ✓ |
| `onsale-name-s4` | 圣剑侍从 | 有 [data-testid=onsale-name-s4] | ✓ |
| `onsale-badges-s4` | 绿窝 自产 | 有 [data-testid=onsale-badges-s4] | ✓ |
| `onsale-price-s4` | 88 分 | 有 [data-testid=onsale-price-s4] | ✓ |
| `onsale-trust-s4` | 放心买 | 有 [data-testid=onsale-trust-s4] | ✓ |
| `onsale-traits-s4` | 固执 大块头 婉转声 | 有 [data-testid=onsale-traits-s4] | ✓ |
| `onsale-measure-s4` | 高 0.450m · 重 19.100kg | 有 [data-testid=onsale-measure-s4] | ✓ |
| `onsale-edit-s4` | 改价 | 有 [data-testid=onsale-edit-s4] | ✓ |
| `onsale-delist-s4` | 下架 | 有 [data-testid=onsale-delist-s4] | ✓ |
| `onsale-card-s5` | 白发懒人 绿窝 52 分 平和 大块头 粗嗓门 高 0.410m · 重 17. | 有 [data-testid=onsale-card-s5] | ✓ |
| `onsale-name-s5` | 白发懒人 | 有 [data-testid=onsale-name-s5] | ✓ |
| `onsale-badges-s5` | 绿窝 | 有 [data-testid=onsale-badges-s5] | ✓ |
| `onsale-price-s5` | 52 分 | 有 [data-testid=onsale-price-s5] | ✓ |
| `onsale-traits-s5` | 平和 大块头 粗嗓门 | 有 [data-testid=onsale-traits-s5] | ✓ |
| `onsale-measure-s5` | 高 0.410m · 重 17.900kg | 有 [data-testid=onsale-measure-s5] | ✓ |
| `onsale-edit-s5` | 改价 | 有 [data-testid=onsale-edit-s5] | ✓ |
| `onsale-delist-s5` | 下架 | 有 [data-testid=onsale-delist-s5] | ✓ |
| `onsale-card-s6` | 可立鸡 自产 28 分 放心买 开朗 小不点 +100 高 0.300m · 重 | 有 [data-testid=onsale-card-s6] | ✓ |
| `onsale-name-s6` | 可立鸡 | 有 [data-testid=onsale-name-s6] | ✓ |
| `onsale-badges-s6` | 自产 | 有 [data-testid=onsale-badges-s6] | ✓ |
| `onsale-price-s6` | 28 分 | 有 [data-testid=onsale-price-s6] | ✓ |
| `onsale-trust-s6` | 放心买 | 有 [data-testid=onsale-trust-s6] | ✓ |
| `onsale-traits-s6` | 开朗 小不点 +100 | 有 [data-testid=onsale-traits-s6] | ✓ |
| `onsale-measure-s6` | 高 0.300m · 重 15.200kg | 有 [data-testid=onsale-measure-s6] | ✓ |
| `onsale-edit-s6` | 改价 | 有 [data-testid=onsale-edit-s6] | ✓ |
| `onsale-delist-s6` | 下架 | 有 [data-testid=onsale-delist-s6] | ✓ |
| `onsale-card-s7` | 柴渣虫 放心买 20 分 开朗 小不点 粗嗓门 高 0.310m · 重 14. | 有 [data-testid=onsale-card-s7] | ✓ |
| `onsale-name-s7` | 柴渣虫 | 有 [data-testid=onsale-name-s7] | ✓ |
| `onsale-badges-s7` | 放心买 | 有 [data-testid=onsale-badges-s7] | ✓ |
| `onsale-trust-s7` | 放心买 | 有 [data-testid=onsale-trust-s7] | ✓ |
| `onsale-price-s7` | 20 分 | 有 [data-testid=onsale-price-s7] | ✓ |
| `onsale-traits-s7` | 开朗 小不点 粗嗓门 | 有 [data-testid=onsale-traits-s7] | ✓ |
| `onsale-measure-s7` | 高 0.310m · 重 14.200kg | 有 [data-testid=onsale-measure-s7] | ✓ |
| `onsale-edit-s7` | 改价 | 有 [data-testid=onsale-edit-s7] | ✓ |
| `onsale-delist-s7` | 下架 | 有 [data-testid=onsale-delist-s7] | ✓ |
| `onsale-card-s8` | 火豆丁 绿窝 自产 120 分 急躁 大块头 婉转声 高 0.395m · 重  | 有 [data-testid=onsale-card-s8] | ✓ |
| `onsale-name-s8` | 火豆丁 | 有 [data-testid=onsale-name-s8] | ✓ |
| `onsale-badges-s8` | 绿窝 自产 | 有 [data-testid=onsale-badges-s8] | ✓ |
| `onsale-price-s8` | 120 分 | 有 [data-testid=onsale-price-s8] | ✓ |
| `onsale-traits-s8` | 急躁 大块头 婉转声 | 有 [data-testid=onsale-traits-s8] | ✓ |
| `onsale-measure-s8` | 高 0.395m · 重 17.500kg | 有 [data-testid=onsale-measure-s8] | ✓ |
| `onsale-edit-s8` | 改价 | 有 [data-testid=onsale-edit-s8] | ✓ |
| `onsale-delist-s8` | 下架 | 有 [data-testid=onsale-delist-s8] | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
