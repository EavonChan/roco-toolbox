# 原型 vs 实现 对比（2026/11/29 13:43:53）

- 原型：`docs/preview/我的页-仿真v2-可标注-2026-11-29.html`
- 实现：https://test.roco-toolbox.pages.dev（已播种 `src/domain/__fixtures__/backup-sample.json`）
- 宽度：390（deviceScaleFactor 2）

## 汇总

- 原型锚点 37 个：可文本/结构比对 34 个，**缺失 0 个**，跳过 3 个（原型当前状态为空文字）

## 逐项对齐表

| data-ann | 原型文字 | 实现验收规则 | 结果 |
| --- | --- | --- | --- |
| `identity-card` | 本 本机模式 · 未登录 注册 登录 测试甲 Lv.128 阿布 Lv.96 + | 有 [data-testid=profile-header]；命中 /本机模式 · 未登录|已登录/ | ✓ |
| `identity-avatar` | 本 | 有 [data-testid=profile-header-avatar] | ✓ |
| `identity-name` | 本机模式 · 未登录 | 有 [data-testid=profile-header-name]；命中 /本机模式 · 未登录|已登录/ | ✓ |
| `identity-register` | 注册 | 命中 /注册/ | ✓ |
| `identity-login` | 登录 | 命中 /登录/ | ✓ |
| `identity-roles` | 测试甲 Lv.128 阿布 Lv.96 +1 账号 ▾ | 有 [data-testid=profile-header-roles] | ✓ |
| `identity-notice` | (空) | 跳过：原型默认隐藏（notice 为空） | 跳过 |
| `account-form-card` | (空) | 跳过：原型默认收起（卡下表单为空） | 跳过 |
| `egg-card` | 我的蛋仓 3 待认领 换蛋 · 蛋仓 | 有 [data-testid=profile-egg-card]；命中 /我的蛋仓/ | ✓ |
| `egg-title` | 我的蛋仓 | 命中 /我的蛋仓/ | ✓ |
| `egg-badge` | 3 待认领 | 命中 /待认领/ | ✓ |
| `egg-sub` | 换蛋 · 蛋仓 | 命中 /换蛋 · 蛋仓/ | ✓ |
| `group-card` | 我的小组 3 待确认 换蛋与共享 | 有 [data-testid=profile-group-card]；命中 /我的小组/ | ✓ |
| `group-title` | 我的小组 | 命中 /我的小组/ | ✓ |
| `group-badge` | 3 待确认 | 命中 /待确认/ | ✓ |
| `group-sub` | 换蛋与共享 | 命中 /换蛋与共享/ | ✓ |
| `collect-card` | 采集 已停止 上次 11/28 11:28 已导入 · 新增 2 个角色 历史  | 有 [data-testid=profile-collect-card]；命中 /采集/ | ✓ |
| `collect-title` | 采集 | 命中 /采集/ | ✓ |
| `collect-chip` | 已停止 | 命中 /已停止|采集中|已导入/ | ✓ |
| `collect-meta` | 上次 11/28 11:28 | 命中 /上次/ | ✓ |
| `collect-data` | 已导入 · 新增 2 个角色 | 命中 /暂无采集记录|已导入|已保存|采集失败/ | ✓ |
| `collect-history` | 历史 10 条 › | 有 [data-testid=profile-collect-history]；命中 /历史 \d+ 条/ | ✓ |
| `collect-start` | 单次采集 | 命中 /单次采集/ | ✓ |
| `near-card` | 附近精灵 完整列表 › 0只 稀有 0 · 目标 2 只 战斗 跑图 持续采集 | 有 [data-testid=profile-nearby-card]；命中 /附近精灵/ | ✓ |
| `near-title` | 附近精灵 | 命中 /附近精灵/ | ✓ |
| `near-more` | 完整列表 › | 命中 /完整列表 ›/ | ✓ |
| `near-num` | 0只 | 有 [data-testid=profile-nearby-count]；命中 /\d+\s*只/ | ✓ |
| `near-meta` | 稀有 0 · 目标 2 只 | 命中 /稀有 \d+ · 目标 \d+ 只/ | ✓ |
| `near-seg` | 战斗 跑图 | 命中 /战斗 .*跑图/ | ✓ |
| `near-live` | 持续采集 | 命中 /持续采集/ | ✓ |
| `row-body` | (空) | 跳过：原型默认收起（展开区为空） | 跳过 |
| `rows` | 新手引导 重看一遍 › 导出 / 数据来源 设置 › 使用统计 已开启 清空本机 | 有 [data-testid=profile-guide]；有 [data-testid=profile-settings-more]；有 [data-testid=profile-settings-clear]；命中 /新手引导/ | ✓ |
| `row-guide` | 新手引导 重看一遍 › | 命中 /新手引导 .*重看一遍/ | ✓ |
| `row-export` | 导出 / 数据来源 设置 › | 命中 /导出 \/ 数据来源 .*设置/ | ✓ |
| `row-stats` | 使用统计 已开启 | 命中 /使用统计[\s\S]*已开启/ | ✓ |
| `row-wipe` | 清空本机数据 不可撤销 › | 命中 /清空本机数据 .*不可撤销/ | ✓ |
| `version` | 版本 2026-11-29 08:00 · 自定义 | 命中 /版本 / | ✓ |

## 缺失：无

> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`
