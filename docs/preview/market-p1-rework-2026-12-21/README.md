# 集市 P1 返工 · 实现证据（2026-12-21，T-20261220-23）

> 分支 `feat/market-p1-rework-2026-12-21`（基线 `cdbfafac`）｜对应验收 `docs/验收/集市P1返工-筛选复用与细节-验收用例-2026-12-21.md` AC-MP1R-01..06 / R1..R5
> 用户 2026-12-21 08:27 对 test 站（`7f41d16d` 构建）集市 P1 的 4 条标注：筛选复用精灵背包那一套 / 比较卡奖牌和文字重复且蛋重不用展示 / 详情奖牌跟在性格后面不用另起一行 / 亲本精灵头像没显示。
> 本目录是返工后的**实现**实测；上一版（T-18）证据保留在 `docs/preview/market-p1-impl-shots/`，未改原型/未把原型 352 PASS 当实现验收。

## 1. 改了什么（before → after）

| 用户反馈 | before（T-18 `f0304dab`） | after（本返工） |
| --- | --- | --- |
| ① `market-filter-toggle`「筛选 ▾」：复用精灵背包，不单独做一套 | `MarketBuyerP1.tsx` 自造 `.mp1-panel*` / `.mp1-opt` 胶囊选项组（性格/体型/声音/放心买/绿窝/预算）+ 自造 chips 行；未使用背包筛选组件 | 复用共享 `FilterPanel`（折叠头/`重置（N）`/底部 `已选：…` 摘要，同 MyPets）+ `FilterAccordion`（性格 / 资质·价格两个瓦片）+ `NatureFilterPanel`（八大性格/全部性格/全选/清除，同 MyPets）+ `FilterOptionRow`（体型/声音图标行 + 不限，单选/多选/重置同 MyPets）；集市特有放心买/绿窝/≤可用积分保留为第二瓦片选项；`MarketBuyerP1.tsx/.css` 不再含 `mp1-panel`/`mp1-opt`/旧 chips |
| ② `compare-card`：奖牌和文字重复描述，蛋重也不用在外面展示 | 奖牌同时渲染图片 + 文字「大块头 婉转声」，下面还有「蛋重 17.10–18.80 kg」行 | 比较卡奖牌只留图标（`<img alt="大块头">` / `<img alt="婉转声">` 可读名留在 alt/title，无可见文字重复）；移除卡面蛋重行；保留物种/在售颗数/起价/区间/性格/放心买/绿窝/卖家；详情仍保留奖牌文字与体重（蛋重） |
| ③ `egg-info`：奖牌跟在性格后面同一行，不另起一行 | 性格/绿窝/放心买一行 `.mp1-hero-chips`，下面另起 `.mp1-hero-medals` 行「大块头 婉转声」 | `.mp1-hero-chips` 一个 flex 容器顺序：性格 → 奖牌（图标+名）→ 奖牌 → 绿窝 → 放心买；无 `.mp1-hero-medals`；缺项仍显示「未记录」 |
| ④ `parent-card-0`：精灵头像没显示（`div「布」`） | `<div className="mp1-pc-avatar">{(pet.name).slice(0,1)}</div>` 首字占位 | 共享 `PetAvatar`（`src/ui/PetAvatar.tsx`）按 `pet.gameId` 取官方 CDN 真图；母本 + 全部父本都显示；加载失败/缺 gameId 回退首字占位（`pet-avatar-fallback`），不崩 |

改动文件：`src/ui/market/MarketBuyerP1.tsx`、`MarketBuyerP1.css`、`marketBuyerModel.ts`（体型/声音选项扩为与背包同档位 4 项，声音筛选按原始档位 `row.egg.voice`）、`MarketP1.page.test.tsx`（18→19 条，更新 6 条并保持既有 P0 语义）、新增 `MarketP1ReworkGuard.test.ts`（4 条源码复用/反向守卫）、`__preview__/marketP1Preview.tsx`（补 `ui/kit/tokens.css` + `ui/theme/themes.css`，预览选中态与真实 App 同色板）、`__preview__/marketP1ReworkShots.mjs`（本证据脚本）、`tools/proto-diff.mjs`（仅更新 market-buyer `market-toolbar`/`active-chips` 两条锚点规则）。**未改** `src/index.css`、MyPets/共享组件本体、`PetCard*/PetList*/MyPets*/SimulatedBackpack*`、`functions/`、验收、旧有测试断言。

## 2. proto-diff（同原型对比，10 状态全部缺失 0）

命令（仓库根目录，先起 `npx vite --port 5173 --strictPort --host 127.0.0.1`；每个状态 `proto-entry.html` 只跳转原型 `?state=<状态>`）：

```text
node tools/proto-diff.mjs docs/preview/diff/market-p1-rework-browse/proto-entry.html "http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#browse" --out docs/preview/diff/market-p1-rework-browse
```

| 状态 | 锚点 | 可比 | **缺失** | 跳过（原因） | 报告 |
| --- | --- | --- | --- | --- | --- |
| browse | 12 | 10 | **0** | 2（确认的物种替换说明） | `docs/preview/diff/market-p1-rework-browse/report.md` |
| empty-market | 6 | 3 | **0** | 3（原型空态隐藏锚点） | `docs/preview/diff/market-p1-rework-empty-market/report.md` |
| detail | 21 | 19 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-rework-detail/report.md` |
| confirm | 19 | 17 | **0** | 2 | `docs/preview/diff/market-p1-rework-confirm/report.md` |
| success | 17 | 15 | **0** | 2 | `docs/preview/diff/market-p1-rework-success/report.md` |
| insufficient | 21 | 19 | **0** | 2 | `docs/preview/diff/market-p1-rework-insufficient/report.md` |
| own | 20 | 18 | **0** | 2 | `docs/preview/diff/market-p1-rework-own/report.md` |
| ordered | 20 | 18 | **0** | 2 | `docs/preview/diff/market-p1-rework-ordered/report.md` |
| filter-empty | 6 | 6 | **0** | 0 | `docs/preview/diff/market-p1-rework-filter-empty/report.md` |
| collapsed | 12 | 2 | **0** | 10（收起后隐藏） | `docs/preview/diff/market-p1-rework-collapsed/report.md` |

规则同步（仅 market-buyer 组）：
- `market-toolbar`：testid `market-toolbar`（搜索 + 排序），文字规则 `/排序/`（旧的 toolbar 内「筛选 ▾」按钮已由共享 `FilterPanel` 头部接管）。
- `active-chips`：不再有旧自造 chips 行；映射到共享 `FilterPanel` 的 `market-filter-panel` + `market-filter-toggle`，文字 `/筛选/`。各状态已选摘要/重置计数由页面级测试与浏览器实测覆盖。

## 3. 截图与浏览器几何实测（单浏览器顺序；`src/ui/market/__preview__/marketP1ReworkShots.mjs`）

原始数字：本目录 `measure.txt`。两视口 390×844 / 375×812 各 4 组截图：`*-browse.png`（比较卡）、`*-filter-open.png`（共享筛选面板）、`*-filter-nature.png`（性格手风琴全部性格 + 选中保守）、`*-detail.png`（详情奖牌同行 + 亲本真头像）。

- **无横向溢出**：browse / filter-open / filter-selected / detail 四态 390 均 `scrollWidth=390=clientWidth`，375 均 `375=375`。
- **browse 比较卡**（390 / 375）：2 列网格 `179px 179px` / `171.5px 171.5px`，7 张卡；首卡 `179×156.2` / `171.5×156.2`（旧版约 173.9 高，去掉蛋重行后更紧凑）；首卡文本无「蛋重 / 大块头 / 婉转声」；奖牌图标实测 `compare-card-medal-body img` `src=/ui/medals/1001.png alt=大块头 loaded=true`、`compare-card-medal-voice img` `src=/ui/medals/1026.png alt=婉转声 loaded=true`（仅 14px 图标）。
- **共享筛选**（两视口）：点 `market-filter-toggle` 后 `FilterPanel` class `rounded-xl bg-white px-2 pb-2 pt-0.5 shadow-sm`（MyPets 同款 dense）；`market-filter-toggle` `aria-expanded=true` 文案 `筛选▲` → 选中后 `筛选（1）▲`；`market-filter-reset` `重置` → `重置（1）`；筛选行 `filter-row-body` / `filter-row-voice` 各 4 个奖牌图标 + `不限`；瓦片 `filter-tile-nature`、`filter-tile-extra`。展开 `filter-tile-nature` 后出现 `filter-nature-group-物攻` 等 6 组 + 其他，点 `nature-show-all-toggle` 后 `filter-opt-nature-nature:保守` 可选；点保守后 `已选：保守`、卡片只剩 `喵喵`、摘要 `共 1 种 · 2 只在售 · 79–88 分`、`保守` 为绿色选中态（预览已加载真实主题色板）。
- **详情奖牌同行**（390 / 375）：`egg-info` 无 `.mp1-hero-medals`；`.mp1-hero-chips` 一个容器 (390: x81 w286 h16.5，375: x81 w271 h16.5；`scrollWidth<=clientWidth` 无溢出) 含 5 个子项：
  - `egg-info-nature` 固执 top 361.2 / 329.2
  - `egg-info-medal-body` `[img /ui/medals/1001.png] 大块头` top 361.5 / 329.5
  - `egg-info-medal-voice` `[img /ui/medals/1026.png] 婉转声` top 361.5 / 329.5
  - `egg-info-green` 绿窝 top 361.2 / 329.2
  - `egg-info-system` 放心买 top 361.2 / 329.2
  五个子项同一行（top 差 ≤0.3px），顺序为性格 → 大块头 → 婉转声 → 绿窝 → 放心买。
- **亲本真头像**（390 / 375）：3 张 `pairing-pet-card`（母本 1 + 父本 2）每张都有 `[data-testid="pet-avatar"]` `<img>`（`alt=""`、`naturalWidth=256`、`loaded=true`、32×32，`inCard=true`），`oldAvatarDivs=0`、`avatarFallbacks=0`：
  - 母本 布是石 → `https://game.gtimg.cn/images/rocom/rocodata/jingling/3103/icon.png`
  - 父本 1 火豆丁 → `.../jingling/3754/icon.png`
  - 父本 2 可立鸡 → `.../jingling/3086/icon.png`
  - 卡片宽 168.5px（390）/ 161px（375），卡高 92px 保持不变；`sheet-body` scrollHeight = clientHeight = 491（一屏无滚动）。
- 加载失败/缺 gameId 回退由 `MarketP1.page.test.tsx` 的「亲本头像：加载失败回退首字占位；缺 gameId 安全降级不崩；其余亲本仍真图」覆盖。

## 4. 复跑

```text
npx tsc -b
npx vitest run src/ui/market src/ui/plan/EggMatchingHub.test.tsx src/ui/plan/EggMatchingHub.canonical.test.tsx src/ui/plan/EggMatchingHub.stockBack.test.tsx --pool=forks --poolOptions.forks.minForks=1 --poolOptions.forks.maxForks=2
npx vitest run src/ui/MyPets.test.tsx --pool=forks --poolOptions.forks.minForks=1 --poolOptions.forks.maxForks=2
node tools/lint-copy.mjs
node src/ui/market/__preview__/marketP1ReworkShots.mjs
```
