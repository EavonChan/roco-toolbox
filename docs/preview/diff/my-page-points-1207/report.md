# 原型 vs 实现 对比（2026/12/7 08:55:46）

- 原型：`D:\roco-build\wt-market-1206\docs\preview\my-page.html`
- 实现：http://localhost:5173（已播种 `src/domain/__fixtures__/backup-sample.json`）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 109 个：可文本/结构比对 29 个，**缺失 0 个**，跳过 80 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `rail-title` | 小布助手 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-refresh` | 刷新 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-tutorial` | 教程 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-dashboard` | 看板 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-home` | 家园 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-collection` | 收集 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-groups` | 换蛋 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `rail-profile` | 我的 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `prototype-phone` | 9:41 小布助手 100% 小布助手 刷新 教程 ‹ 我的 积分明细 可用积分 | 跳过：原型手机外壳 | 跳过 |
| `phone-status` | 9:41 小布助手 100% | 跳过：原型手机状态栏 | 跳过 |
| `phone-time` | 9:41 | 跳过：原型手机状态栏 | 跳过 |
| `phone-brand` | 小布助手 | 跳过：原型手机状态栏 | 跳过 |
| `phone-battery` | 100% | 跳过：原型手机状态栏 | 跳过 |
| `app-header` | 小布助手 刷新 教程 | 有 [data-testid=app-refresh] | ✓ |
| `app-header-row` | 小布助手 刷新 教程 | 有 [data-testid=app-refresh] | ✓ |
| `app-title` | 小布助手 | 命中 /小布助手/ | ✓ |
| `app-refresh` | 刷新 | 有 [data-testid=app-refresh]；命中 /刷新/ | ✓ |
| `app-tour` | 教程 | 有 [data-testid=guide-open]；命中 /教程/ | ✓ |
| `profile-page` | 本 本机模式 · 未登录 注册 登录 暂无角色 我的蛋仓 待标注 5 采集覆盖  | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `profile-home` | 本 本机模式 · 未登录 注册 登录 暂无角色 我的蛋仓 待标注 5 采集覆盖  | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-card` | 本 本机模式 · 未登录 注册 登录 暂无角色 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-main` | 本 本机模式 · 未登录 注册 登录 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-avatar` | 本 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-name-btn` | 本机模式 · 未登录 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-name` | 本机模式 · 未登录 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-actions` | 注册 登录 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-register` | 注册 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-login` | 登录 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-roles` | 暂无角色 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `identity-role-chip` | 暂无角色 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `quick-entries` | 我的蛋仓 待标注 5 采集覆盖 · 标注 我的订单 3 待发货 1 · 待确认  | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-egg` | 我的蛋仓 待标注 5 采集覆盖 · 标注 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-egg-iconbox` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-egg-icon` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-egg-title` | 我的蛋仓 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-egg-badge` | 待标注 5 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-egg-sub` | 采集覆盖 · 标注 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-orders` | 我的订单 3 待发货 1 · 待确认 2 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-orders-iconbox` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-orders-icon` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-orders-title` | 我的订单 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-orders-badge` | 3 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-orders-sub` | 待发货 1 · 待确认 2 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-shelf` | 我的货架 2 在售 2 颗 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-shelf-iconbox` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-shelf-icon` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-shelf-title` | 我的货架 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-shelf-badge` | 2 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-shelf-sub` | 在售 2 颗 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points` | 我的积分 签到 1,240分 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-iconbox` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-icon` | (空) | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-title` | 我的积分 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-signin` | 签到 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-sub` | 1,240分 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-value` | 1,240 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `entry-points-unit` | 分 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-nearby` | 采集 已导入 上次 今天 08:40 +2 只 · 1 个角色 历史 3 条 › | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-card` | 采集 已导入 上次 今天 08:40 +2 只 · 1 个角色 历史 3 条 › | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-head` | 采集 已导入 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-title` | 采集 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-status` | 已导入 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-last` | 上次 今天 08:40 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-result` | +2 只 · 1 个角色 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-history` | 历史 3 条 › | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `collect-single` | 单次采集 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-card` | 附近精灵 完整列表 › 12只 稀有 2 · 目标 1 只 战斗 跑图 持续采集 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-head` | 附近精灵 完整列表 › | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-title` | 附近精灵 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-more` | 完整列表 › | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-count` | 12只 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-meta` | 稀有 2 · 目标 1 只 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-mode` | 战斗 跑图 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-mode-battle` | 战斗 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-mode-map` | 跑图 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `nearby-live` | 持续采集 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-list` | 新手引导重看一遍› 导出 / 数据来源设置› 使用统计已开启 外观画风原生› 清 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-guide` | 新手引导重看一遍› | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-export` | 导出 / 数据来源设置› | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-analytics` | 使用统计已开启 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-analytics-toggle` | 已开启 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-theme` | 外观画风原生› | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `settings-clear` | 清空本机数据不可撤销› | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `version-row` | 版本 1.3.6 · 内测 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `version-text` | 版本 1.3.6 · 内测 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-detail` | ‹ 我的 积分明细 可用积分 1,240 结算中积分 75 流水列表 +50 签 | 有 [data-testid=profile-points-detail] | ✓ |
| `points-detail-head` | ‹ 我的 积分明细 | 有 [data-testid=profile-points-head] | ✓ |
| `points-back` | ‹ 我的 | 有 [data-testid=profile-points-back]；命中 /我的/ | ✓ |
| `points-detail-title` | 积分明细 | 有 [data-testid=profile-points-title]；命中 /积分明细/ | ✓ |
| `points-detail-body` | 可用积分 1,240 结算中积分 75 流水列表 +50 签到 · 昨天09:2 | 有 [data-testid=profile-points-detail] | ✓ |
| `points-summary` | 可用积分 1,240 结算中积分 75 | 有 [data-testid=points-summary] | ✓ |
| `points-available-box` | 可用积分 1,240 | 有 [data-testid=points-available-box] | ✓ |
| `points-available` | 1,240 | 有 [data-testid=points-available]；命中 /[\d,]+/ | ✓ |
| `points-settling-box` | 结算中积分 75 | 有 [data-testid=points-settling-box] | ✓ |
| `points-settling` | 75 | 有 [data-testid=points-settling]；命中 /[\d,]+/ | ✓ |
| `points-ledger` | 流水列表 +50 签到 · 昨天09:20 -45 买蛋 · 恶魔叮今天 09: | 有 [data-testid=points-ledger]；命中 /流水列表/ | ✓ |
| `points-ledger-title` | 流水列表 | 命中 /流水列表/ | ✓ |
| `points-ledger-rows` | +50 签到 · 昨天09:20 -45 买蛋 · 恶魔叮今天 09:12 -5 | 有 [data-testid=points-ledger-rows] | ✓ |
| `ledger-row-1` | +50 签到 · 昨天09:20 | 有 [data-testid=points-ledger-row] | ✓ |
| `ledger-row-2` | -45 买蛋 · 恶魔叮今天 09:12 | 有 [data-testid=points-ledger-row] | ✓ |
| `ledger-row-3` | -50 买蛋 · 火鸡今天 08:40 | 有 [data-testid=points-ledger-row] | ✓ |
| `ledger-row-4` | +30 卖蛋 · 地鼠昨天 21:05 | 有 [data-testid=points-ledger-row] | ✓ |
| `ledger-row-5` | +100 初始积分12-01 | 有 [data-testid=points-ledger-row] | ✓ |
| `signin-records` | 签到记录 昨天 09:20 +50 12-05 09:18 +50 12-04  | 有 [data-testid=signin-records]；命中 /签到记录/ | ✓ |
| `signin-records-title` | 签到记录 | 命中 /签到记录/ | ✓ |
| `signin-record-rows` | 昨天 09:20 +50 12-05 09:18 +50 12-04 09:30 | 有 [data-testid=signin-record-rows] | ✓ |
| `signin-record-1` | 昨天 09:20 +50 | 有 [data-testid=signin-record-row] | ✓ |
| `signin-record-2` | 12-05 09:18 +50 | 有 [data-testid=signin-record-row] | ✓ |
| `signin-record-3` | 12-04 09:30 +50 | 有 [data-testid=signin-record-row] | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
