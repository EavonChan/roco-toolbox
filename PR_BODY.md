# 蛋仓 / 集市 / 货架 / 订单：卡片统一 + 筛选与弹窗重构

> 基线：`origin/test` @ `5a2af9d`；分支：`pr/market-stock-polish-1208`
> 范围：换蛋页四个同级视图（蛋仓 / 集市 / 货架 / 订单）的卡片与交互，以及「去集市筛选」入口。

## 改了什么

### 1. 蛋仓：蛋卡与组卡统一
- 单颗蛋卡：固定 119px 高，左上角状态位依次排「自产 / 串窝 / 不可交易 / 已上架」，右上是性格，右边缘竖排体型+声音奖牌。
- 分组卡：同款卡壳，蛋图居中 + 名字，底部一行「N 颗在售」；去掉蛋图上的 `×N` 角标（数量只在底部）。
- 蛋仓顶部加搜索框（按精灵名过滤，折叠分组同步过滤）。

### 2. 集市：筛选、卡片、弹窗
- 筛选手风琴改背包同款浮层（`popover + centered`），头部瓦片一行三个，浮层贴右对齐不再撑满整行。
- 排序栏「物种」右侧新增「未收集」开关（按本号已收集物种过滤）。
- 分组卡与悬浮窗内蛋卡沿用蛋卡视觉；`×N` 已移除。

### 3. 货架：卡片化 + 筛选 + 改价弹窗
- 我的挂单从行式列表改成 4 列蛋卡：左上「在售/已成交/未上架」，右上性格，右缘奖牌，名字下是价格。
- 标题下加筛选：`全部 / 预上架 / 在售 / 已下架`，上方加搜索框。
- 卡片上不再放「改价 / 下架」按钮：点卡片开居中弹窗，弹窗内左蛋卡、右侧「价格 → 输入框 + 积分」，最下一行 `[下架][取消][保存]`。

### 4. 订单：卡片化 + 筛选 + 订单弹窗
- 订单行改成同款 4 列卡：左上短状态（待确认 / 待交付 / 已完成），右上性格，右缘奖牌，价格在下。
- 标题下加筛选：`全部 / 待确定 / 待交付 / 已完成`，上方加搜索框。
- 卡片上不再放操作按钮：点卡片开弹窗，左侧蛋卡、右侧四行时间（下单 / 确认 / 交付 / 完成），底部是 `已交付 / 确认收货 / 撤单`。

### 5. 「去集市筛选」入口
- 需求详情、母本缺口卡、种公缺口弹窗都加了入口，跳转时带条件（蛋名 / 性格 / 体型 / 声音），一次性写入集市筛选。
- 链路：`StudCollection → Coverage → StudMatrix → GapFillDialog`；`Dashboard → GapFillDialog`；`MotherView → GapFillDialog`。

### 6. 预览 mock（仅 dev）
- `src/dev/mockGroup` 补 `/api/market/listings`、`/api/market/orders`、`/api/points`、`/api/points/ledger`，并造 100 条挂单 / 100 条订单用于列表验证。


### 6. 需求详情：内联编辑（新增）
- 「调整需求」不再是按钮：弹窗标题就是「调整需求」，左侧蛋卡、右侧直接展开编辑表单，不再弹第二个悬浮窗。
- 条件改版：体型 / 声音改**奖牌图标按钮**（去掉了「不限」）；性格默认只显示八大，其余收进「更多性格」浮层（不挤压布局，带关闭）；绿窝移到「更多性格」右侧。
- 按钮一行：`撤回 / 取消 / 去集市筛选 / 保存调整`，最右是 `+N条需求`：按已选性格数批量新增需求（`publish-batch`），未选性格时置灰。
- 需求卡不再重复显示「已收 x/y」（只保留底部一处置）。

### 需求详情 前后对比
| 改前 | 改后 |
| --- | --- |
| ![](https://raw.githubusercontent.com/EavonChan/roco-toolbox/pr/market-stock-polish-1208/docs/pr/market-stock-polish-1208/before-demand.png) | ![](https://raw.githubusercontent.com/EavonChan/roco-toolbox/pr/market-stock-polish-1208/docs/pr/market-stock-polish-1208/after-demand.png) |

## 前后对比

### 蛋仓
| 改前 | 改后 |
| --- | --- |
| ![](./docs/pr/market-stock-polish-1208/before-stock.png) | ![](./docs/pr/market-stock-polish-1208/after-stock.png) |

### 货架
| 改前 | 改后 |
| --- | --- |
| ![](./docs/pr/market-stock-polish-1208/before-shelf.png) | ![](./docs/pr/market-stock-polish-1208/after-shelf.png) |

### 订单
| 改前 | 改后 |
| --- | --- |
| ![](./docs/pr/market-stock-polish-1208/before-orders.png) | ![](./docs/pr/market-stock-polish-1208/after-orders.png) |

### 弹窗
| 改价 | 订单 |
| --- | --- |
| ![](./docs/pr/market-stock-polish-1208/price-sheet2.png) | ![](./docs/pr/market-stock-polish-1208/order-dialog.png) |

> 截图说明：改前图取自 `origin/test` 源码 + `?mock`；改后图取自本分支源码 + `?mock`。两者都是 425×871 设备像素。

## 验证

```
tsc -p tsconfig.app.json --noEmit        → 无输出
vitest run src/ui/plan src/ui/market      → 28 files / 266 passed
```

## 拆分（5 个 commit）

1. `feat(home)` 家园配窝卡可点开母本 / 配窝卡片悬浮窗
2. `feat(egg-store)` 蛋仓蛋卡与组卡统一，补搜索框与状态角标
3. `feat(market)` 集市筛选浮层、未收集筛选、货架/订单卡片化与弹窗
4. `feat(plan)` 需求详情与缺口卡接入「去集市筛选」并带条件
5. `chore(dev)` 预览模式补齐市场接口与 100 条假数据
6. `feat(plan)` 需求详情内联编辑、奖牌式条件、+N 条需求批量新增

## 没做什么

- 没有改动服务端 `functions/`；市场接口仍以现有契约为准。
- 种公缺口弹窗只传了名字与性格：单格没有体型/声音奖牌数据源。
- 横向（landscape）布局没有专门回归，仅在 425×871 纵向验证。
