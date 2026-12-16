# 原型 vs 实现 对比（2026/12/7 08:55:01）

- 原型：`D:\roco-build\wt-market-1206\docs\preview\my-page.html`
- 实现：http://localhost:5173（已播种 `src/domain/__fixtures__/backup-sample.json`）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 109 个：可文本/结构比对 72 个，**缺失 0 个**，跳过 37 个（原型当前状态为空文字）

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
| `prototype-phone` | 9:41 小布助手 100% 小布助手 刷新 教程 本 本机模式 · 未登录 注 | 跳过：原型手机外壳 | 跳过 |
| `phone-status` | 9:41 小布助手 100% | 跳过：原型手机状态栏 | 跳过 |
| `phone-time` | 9:41 | 跳过：原型手机状态栏 | 跳过 |
| `phone-brand` | 小布助手 | 跳过：原型手机状态栏 | 跳过 |
| `phone-battery` | 100% | 跳过：原型手机状态栏 | 跳过 |
| `app-header` | 小布助手 刷新 教程 | 有 [data-testid=app-refresh] | ✓ |
| `app-header-row` | 小布助手 刷新 教程 | 有 [data-testid=app-refresh] | ✓ |
| `app-title` | 小布助手 | 命中 /小布助手/ | ✓ |
| `app-refresh` | 刷新 | 有 [data-testid=app-refresh]；命中 /刷新/ | ✓ |
| `app-tour` | 教程 | 有 [data-testid=guide-open]；命中 /教程/ | ✓ |
| `profile-page` | 本 本机模式 · 未登录 注册 登录 暂无角色 我的蛋仓 待标注 5 采集覆盖  | 有 [data-testid=profile-home] | ✓ |
| `profile-home` | 本 本机模式 · 未登录 注册 登录 暂无角色 我的蛋仓 待标注 5 采集覆盖  | 有 [data-testid=profile-home] | ✓ |
| `identity-card` | 本 本机模式 · 未登录 注册 登录 暂无角色 | 有 [data-testid=profile-header]；命中 /本机模式 · 未登录|已登录/ | ✓ |
| `identity-main` | 本 本机模式 · 未登录 注册 登录 | 有 [data-testid=profile-header-identity]；命中 /本机模式 · 未登录|已登录/ | ✓ |
| `identity-avatar` | 本 | 有 [data-testid=profile-header-avatar] | ✓ |
| `identity-name-btn` | 本机模式 · 未登录 | 有 [data-testid=profile-header-identity] | ✓ |
| `identity-name` | 本机模式 · 未登录 | 有 [data-testid=profile-header-name]；命中 /本机模式 · 未登录|已登录/ | ✓ |
| `identity-actions` | 注册 登录 | 命中 /注册|同步/ | ✓ |
| `identity-register` | 注册 | 命中 /注册/ | ✓ |
| `identity-login` | 登录 | 命中 /登录/ | ✓ |
| `identity-roles` | 暂无角色 | 有 [data-testid=profile-header-roles] | ✓ |
| `identity-role-chip` | 暂无角色 | 有 [data-testid=profile-header-roles] | ✓ |
| `quick-entries` | 我的蛋仓 待标注 5 采集覆盖 · 标注 我的订单 3 待发货 1 · 待确认  | 有 [data-testid=profile-quick-entries] | ✓ |
| `entry-egg` | 我的蛋仓 待标注 5 采集覆盖 · 标注 | 有 [data-testid=profile-egg-card]；命中 /我的蛋仓/ | ✓ |
| `entry-egg-iconbox` | (空) | 有 [data-testid=profile-entry-egg-icon] | ✓ |
| `entry-egg-icon` | (空) | 有 [data-testid=profile-entry-egg-icon] | ✓ |
| `entry-egg-title` | 我的蛋仓 | 有 [data-testid=profile-entry-egg-stock]；命中 /我的蛋仓/ | ✓ |
| `entry-egg-badge` | 待标注 5 | 有 [data-testid=profile-egg-badge]；命中 /待标注\s*\d+/ | ✓ |
| `entry-egg-sub` | 采集覆盖 · 标注 | 有 [data-testid=profile-egg-sub]；命中 /采集覆盖 · 标注/ | ✓ |
| `entry-orders` | 我的订单 3 待发货 1 · 待确认 2 | 有 [data-testid=profile-order-card]；命中 /我的订单/ | ✓ |
| `entry-orders-iconbox` | (空) | 有 [data-testid=profile-entry-orders-icon] | ✓ |
| `entry-orders-icon` | (空) | 有 [data-testid=profile-entry-orders-icon] | ✓ |
| `entry-orders-title` | 我的订单 | 有 [data-testid=profile-entry-orders]；命中 /我的订单/ | ✓ |
| `entry-orders-badge` | 3 | 有 [data-testid=profile-order-badge]；命中 /\d+/ | ✓ |
| `entry-orders-sub` | 待发货 1 · 待确认 2 | 有 [data-testid=profile-order-sub]；命中 /待发货\s*\d+\s*·\s*待确认\s*\d+/ | ✓ |
| `entry-shelf` | 我的货架 2 在售 2 颗 | 有 [data-testid=profile-shelf-card]；命中 /我的货架/ | ✓ |
| `entry-shelf-iconbox` | (空) | 有 [data-testid=profile-entry-shelf-icon] | ✓ |
| `entry-shelf-icon` | (空) | 有 [data-testid=profile-entry-shelf-icon] | ✓ |
| `entry-shelf-title` | 我的货架 | 有 [data-testid=profile-entry-shelf]；命中 /我的货架/ | ✓ |
| `entry-shelf-badge` | 2 | 有 [data-testid=profile-shelf-badge]；命中 /\d+/ | ✓ |
| `entry-shelf-sub` | 在售 2 颗 | 有 [data-testid=profile-shelf-sub]；命中 /在售\s*\d+\s*颗/ | ✓ |
| `entry-points` | 我的积分 签到 1,240 分 | 有 [data-testid=profile-entry-points]；命中 /我的积分/ | ✓ |
| `entry-points-iconbox` | (空) | 有 [data-testid=profile-entry-points-icon] | ✓ |
| `entry-points-icon` | (空) | 有 [data-testid=profile-entry-points-icon] | ✓ |
| `entry-points-title` | 我的积分 | 有 [data-testid=profile-entry-points-title]；命中 /我的积分/ | ✓ |
| `entry-points-signin` | 签到 | 有 [data-testid=profile-entry-points-signin]；命中 /签到|已签/ | ✓ |
| `entry-points-sub` | 1,240 分 | 有 [data-testid=profile-entry-points-line] | ✓ |
| `entry-points-value` | 1,240 | 有 [data-testid=profile-entry-points-value]；命中 /[\d,]+/ | ✓ |
| `entry-points-unit` | 分 | 有 [data-testid=profile-entry-points-unit]；命中 /分/ | ✓ |
| `collect-nearby` | 采集 已导入 上次 今天 08:40 +2 只 · 1 个角色 历史 3 条 › | 有 [data-testid=profile-collect-card]；命中 /采集[\s\S]*附近精灵/ | ✓ |
| `collect-card` | 采集 已导入 上次 今天 08:40 +2 只 · 1 个角色 历史 3 条 › | 有 [data-testid=profile-collect-card]；命中 /采集/ | ✓ |
| `collect-head` | 采集 已导入 | 命中 /采集/ | ✓ |
| `collect-title` | 采集 | 命中 /采集/ | ✓ |
| `collect-status` | 已导入 | 命中 /已停止|采集中|已导入/ | ✓ |
| `collect-last` | 上次 今天 08:40 | 命中 /上次/ | ✓ |
| `collect-result` | +2 只 · 1 个角色 | 命中 /新增|采集/ | ✓ |
| `collect-history` | 历史 3 条 › | 有 [data-testid=profile-collect-history]；命中 /历史 \d+ 条/ | ✓ |
| `collect-single` | 单次采集 | 未登记规则（退回文字包含） | ✓ |
| `nearby-card` | 附近精灵 完整列表 › 12 只 稀有 2 · 目标 1 只 战斗 跑图 持续采 | 有 [data-testid=profile-nearby-card]；命中 /附近精灵/ | ✓ |
| `nearby-head` | 附近精灵 完整列表 › | 命中 /附近精灵/ | ✓ |
| `nearby-title` | 附近精灵 | 命中 /附近精灵/ | ✓ |
| `nearby-more` | 完整列表 › | 命中 /完整列表 ›/ | ✓ |
| `nearby-count` | 12 只 | 有 [data-testid=profile-nearby-count]；命中 /\d+\s*只/ | ✓ |
| `nearby-meta` | 稀有 2 · 目标 1 只 | 命中 /稀有 \d+ · 目标 \d+ 只/ | ✓ |
| `nearby-mode` | 战斗 跑图 | 命中 /战斗 .*跑图/ | ✓ |
| `nearby-mode-battle` | 战斗 | 命中 /战斗/ | ✓ |
| `nearby-mode-map` | 跑图 | 命中 /跑图/ | ✓ |
| `nearby-live` | 持续采集 | 有 [data-testid=profile-nearby-live]；命中 /持续采集/ | ✓ |
| `settings-list` | 新手引导 重看一遍 › 导出 / 数据来源 设置 › 使用统计 已开启 外观画风 | 有 [data-testid=profile-settings-list] | ✓ |
| `settings-guide` | 新手引导 重看一遍 › | 有 [data-testid=profile-guide]；命中 /新手引导/ | ✓ |
| `settings-export` | 导出 / 数据来源 设置 › | 有 [data-testid=profile-settings-more]；命中 /导出/ | ✓ |
| `settings-analytics` | 使用统计 已开启 | 命中 /使用统计/ | ✓ |
| `settings-analytics-toggle` | 已开启 | 命中 /已开启|已关闭/ | ✓ |
| `settings-theme` | 外观画风 原生 › | 有 [data-testid=profile-settings-theme]；命中 /外观画风/ | ✓ |
| `settings-clear` | 清空本机数据 不可撤销 › | 有 [data-testid=profile-settings-clear]；命中 /清空本机数据/ | ✓ |
| `version-row` | 版本 1.3.6 · 内测 | 有 [data-testid=app-version] | ✓ |
| `version-text` | 版本 1.3.6 · 内测 | 命中 /版本 / | ✓ |
| `points-detail` | ‹ 我的 积分明细 可用积分1,240 结算中积分75 流水列表 +50签到 · | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-detail-head` | ‹ 我的 积分明细 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-back` | ‹ 我的 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-detail-title` | 积分明细 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-detail-body` | 可用积分1,240 结算中积分75 流水列表 +50签到 · 昨天09:20 - | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-summary` | 可用积分1,240 结算中积分75 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-available-box` | 可用积分1,240 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-available` | 1,240 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-settling-box` | 结算中积分75 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-settling` | 75 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-ledger` | 流水列表 +50签到 · 昨天09:20 -45买蛋 · 恶魔叮今天 09:12 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-ledger-title` | 流水列表 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `points-ledger-rows` | +50签到 · 昨天09:20 -45买蛋 · 恶魔叮今天 09:12 -50买 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `ledger-row-1` | +50签到 · 昨天09:20 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `ledger-row-2` | -45买蛋 · 恶魔叮今天 09:12 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `ledger-row-3` | -50买蛋 · 火鸡今天 08:40 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `ledger-row-4` | +30卖蛋 · 地鼠昨天 21:05 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `ledger-row-5` | +100初始积分12-01 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `signin-records` | 签到记录 昨天 09:20+50 12-05 09:18+50 12-04 09 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `signin-records-title` | 签到记录 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `signin-record-rows` | 昨天 09:20+50 12-05 09:18+50 12-04 09:30+5 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `signin-record-1` | 昨天 09:20+50 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `signin-record-2` | 12-05 09:18+50 | 跳过：原型当前隐藏（无可见文字） | 跳过 |
| `signin-record-3` | 12-04 09:30+50 | 跳过：原型当前隐藏（无可见文字） | 跳过 |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
