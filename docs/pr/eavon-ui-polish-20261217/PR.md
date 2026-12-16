# UI 细节收口：看板配窝卡、收集排版、换蛋蛋仓与集市详情

目标分支：`test`（上游 `sasaki-ishiran/roco-toolbox:test`）

提交分支：`EavonChan/roco-toolbox:friend/eavon-ui-polish-20261217`

## 改了什么

按功能拆成 4 个代码提交 + 1 个文档提交，共 68 个文件（其中源码 / 测试 61 个，PR 说明与截图 7 个），约 +2980 -939 行：

1. `feat(dashboard/home)`（8 文件）
   - 看板 / 家园 / 收集 / 蛋仓统一账号入口样式与账号筛选状态；
   - 看板配窝卡：种公推荐、母本缺口列表复用主区居中容器，手机横屏展开右栏时单列展示一组，收起右栏后 2+2 两列展示，宽度不拉伸；
   - 收起右栏时在 `NestPlanCard` 增加 `cardsOnly` 模式，只展示配窝列表，账号页签 / 标题 / 切换控件全部收进右栏；
   - 配窝建议 / 精灵背包首屏按视口高度与列数先铺满一页，再显示「显示更多 +20 条」或触发空闲追加。
2. `feat(collection)`（15 文件）
   - 收集页顶部账号按钮复用看板账号胶囊，名字在上、`(已选/总数) + ⌄` 在下一行，边框 / 高度 / 圆角与右侧视图按钮一致；
   - 稀有奖牌 + 身高 / 性格 / 蛋组竖屏同一行，取消多余折行；性格 / 蛋组等筛选入口保持上游交互；
   - 收集标签栏与看板配窝建议页签移除滑块动画 / 滑块元素，回归独立按钮样式；
   - 精灵背包横屏卡片宽度对齐仿真背包，高度拉高 25%，手机横屏字号回收到原比例避免裁切；竖屏仍为四列竖屏卡。
3. `feat(exchange/market)`（9 文件）
   - 换蛋 · 蛋仓：账号按钮与搜索框同行，账号名 `(已选/总数)` 同行显示（竖屏同样式）；移除角色下拉；五个分区页签同一行；筛选列宽度与看板右栏一致；
   - 换蛋 · 集市 / 计划收集：统一顶部对齐、去掉蛋卡居中（从左侧起排），保留卡片尺寸与 +5px 间距；计划收集需求卡仅大横屏保留 1.5 倍放大；
   - 集市蛋详情与亲本弹窗：父母 / 亲本区域复用家园配窝卡并带个体三维；修复蛋详情父母行与旧测试断言。
4. `style(ui)`（29 文件）
   - 个人页左侧卡片贴合、右侧设置列表跨三行与左侧等高对齐；家园 / 换蛋 / 收集右侧标题栏宽度与看板统一（5.6rem）；
   - 家园配窝卡非矮横屏 1.5 倍放大与 2+2 / 3+3+竖排两只排布；home account card 宽度 70rem；
   - 全局样式与其余页面触区、字号、圆角、布局适配（含 Coverage / StudMatrix / Profile / ModalSurface / FilterAccordion 等）。

## 为什么

基于 2026-12-17 用户在设计 / 开发标注工具中对看板、家园、收集、换蛋、集市、我的页逐条提出的排版与交互口径，目标是把跨页重复的账号按钮、右侧标题栏、配窝卡展示和筛选排版统一，消除手机横屏被挤压、换行、裁切及无效滑块。

## 前后对比截图

> 说明：以下截图沿用仓库内已有基线对比图（12-15 / 12-08 采集），用于展示看板、收集母本与收集宽屏的前后差异；本轮 12-17 最新真机截图尚未重新采集，合入前建议在测试站复拍替换。

| 页面 | 改前 | 改后 |
| --- | --- | --- |
| 看板（390 竖屏，账号 / 进度卡） | ![dashboard before](dashboard-before-390.png) | ![dashboard after](dashboard-after-390.png) |
| 收集 · 母本（390 竖屏） | ![mother before](mother-before-390.png) | ![mother after](mother-after-390.png) |
| 收集 · 横屏（1180×820） | ![collection before](collection-before-1180.png) | ![collection after](collection-after-1180.png) |

## 验证

- `npx tsc -b --pretty false` → `TSC_EXIT=0`
- `vitest run` 相关回归：
  - `Dashboard` / `Home` / `HomePairCards` / `NestPlanCard` / `AccountFilterBar` → 通过
  - `MyPets` / `PetList` / `Collection` / `myPetsFilterStore` / `petGridColumns` → 通过
  - `MarketPage`（44 条）/ `MarketEggCard` / `EggStorePage` / `EggStockView` / `EggMatchingHub` → 通过
  - 最近一轮：`NestPlanCard` + `PetList` + `MyPets` + `Dashboard` 112 条通过；`AccountFilterBar` + `Collection` 9 条通过
- 说明：未跑全量 `npm run verify` / Playwright（按项目约定日常只跑相关测试）；未打包 APK / 未发版。

## 规模与拆分说明

- 用户要求「按功能拆分，单 PR 15 文件 / 1500 行上限，超出也无所谓」。
- 本分支按功能拆为 4 个代码提交；总改动约 68 文件 / +2980 -939 行，超过 15 文件与 1500 行软上限。若上游要求严格拆分，可拆为：
  1. dashboard/home 账号与配窝布局（8 文件）；
  2. collection 排版 / 筛选 / 账号按钮（15 文件）；
  3. exchange/market 蛋仓筛选与亲本卡（9 文件）；
  4. style(ui) 全局适配（29 文件，建议再按 Profile / Home / Primitives 拆小）。

## 备份与回滚

- 备份分支：`backup/pre-pr-20261217`（指向改动前 `0d0a38e11`）；
- 本地备份：`.dsh-tmp/pr-backup-20261217/tracked.patch`（723,366 字节，全部已跟踪改动 diff）与 `untracked/`（未跟踪文件副本）；
- 回滚：`git checkout backup/pre-pr-20261217` 或 `git reset --hard 0d0a38e11`（在备份确认后）。
