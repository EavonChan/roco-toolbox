# 集市买方体验 P1 · 实现证据（2026-12-21）

> 任务 T-20261220-18 ｜ 分支 `feat/market-p1-impl-2026-12-21` ｜ 实现提交 `d1a48b99`（+ 本证据/回执后续提交）
> 原型：`docs/prototypes/market-buyer-2026-12-20.html`（387,108 B，SHA-256 `dfbcfd4f…`）｜ 方案：`docs/方案/集市-买方体验-2026-12-20.md`
> 注意：**原型 352 PASS 不是实现验收**；下面是本实现对真实 `MarketBuyerP1` 的实测。

## 1. 预览夹具是什么

- `src/ui/market/__preview__/marketP1Preview.html` / `.tsx`：本地 proto-diff / 截图夹具，**只渲染真实 `MarketBuyerP1`**（真实 App 换蛋 → 集市就是它），数据用 `src/ui/market/marketP1Fixture.ts` 的 18 条挂单夹具，经真实 `serverMarketData` / `mergeServerEggs` 投影；外壳只做与 App 相同的顶栏 / 主导航 / 换蛋五项导航（轻量视觉壳），不进生产路由。
- 夹具口径对齐原型：7 种 18 条（16 可买 active + 1 自己的上架 b3 + 1 已被下单 b2），起始可用 100 分；状态走 URL hash（`#browse` / `#detail` / `#confirm` / `#success` / `#insufficient` / `#own` / `#ordered` / `#filter-empty` / `#empty-market` / `#collapsed` / `#after-buy`）。
- 物种替换（如实记录）：原型演示数据里的「小不点 / 毛毛虫」不在当前图鉴（无 gameId / 蛋图），夹具用同结构真实物种「圣剑侍从 / 可爱猿」替换；7 种、18 条、价格区间 43–118 分、各卡性格/奖牌/蛋重/信任摘要数字与原型一致，其中「布是石 / 火豆丁 / 可立鸡 / 喵喵 / 水蓝蓝」与原型同名。proto-diff 对这两个被替换物种的卡锚点标为「跳过」并写明原因（见报告）。
- 本地预览页用 CSS 隐藏了 dev 标注工具悬浮层（`#ma-root`），真实 App 标注仍由 `VITE_ANNOTATOR` 控制；不影响被测组件。
- 整份 App 接线 / 真实 actions（`createMarketOrder` / `signInMarketPoints` → `refreshServerMarket` → 回读）由 `src/ui/market/MarketP1.page.test.tsx` 覆盖，不依赖这个预览夹具。

## 2. proto-diff（原型 vs 实现锚点）

命令形态（仓库根目录，先起 `npx vite --port 5173 --strictPort --host 127.0.0.1`；每个状态先有 `proto-entry.html` 只做跳转到原型 `?state=<状态>`）：

```text
node tools/proto-diff.mjs docs/preview/diff/market-p1-<state>/proto-entry.html "http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#<state>" --out docs/preview/diff/market-p1-<state>
```

| 状态 | 原型锚点 | 可比 | **缺失** | 跳过（原因） | 证据目录 |
| --- | --- | --- | --- | --- | --- |
| browse（S1 默认） | 12 | 10 | **0** | 2（compare-card-小不点 / 毛毛虫：夹具物种替换） | `docs/preview/diff/market-p1-browse/` |
| empty-market（S0 真空） | 6 | 3 | **0** | 3（原型隐藏的浏览区锚点） | `docs/preview/diff/market-p1-empty-market/` |
| detail（布是石三段式） | 21 | 19 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-detail/` |
| confirm（同弹层确认） | 19 | 17 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-confirm/` |
| success（同弹层成功） | 17 | 15 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-success/` |
| insufficient（火豆丁 118 分） | 21 | 19 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-insufficient/` |
| own（自己的上架 b3） | 20 | 18 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-own/` |
| ordered（已被下单 b2） | 20 | 18 | **0** | 2（物种替换） | `docs/preview/diff/market-p1-ordered/` |
| filter-empty（搜索 zzz） | 6 | 6 | **0** | 0 | `docs/preview/diff/market-p1-filter-empty/` |
| collapsed（默认展开→收起） | 12 | 2 | **0** | 10（原型收起时隐藏） | `docs/preview/diff/market-p1-collapsed/` |

合计 **127 个可比锚点命中 / 0 缺失 / 27 个跳过**（10 个状态；每个目录含 `report.md`、`side-by-side.html`、`proto-390.png`、`impl-390.png`）。
`tools/proto-diff.mjs` 只追加了 market P1 的 `ANCHOR_RULES`（`wallet` / `result-summary` / `market-toolbar` / `active-chips` / `compare-grid` / 各状态结构锚点 / 动态 parent-card 与 5 个同名物种 compare-card）与 2 条 `SKIPPED_ANCHORS` 说明；既有规则未改。

## 3. 390×844 / 375×812 截图与几何实测

脚本：`src/ui/market/__preview__/marketP1Shots.mjs`（单浏览器顺序；每个状态 `page.reload()` 后才读 hash，避免 hash-only 导航不重挂载）。原始数字：本目录 `measure.txt`。

- 两视口 × 10 态 = **20 张**：`390-browse.png`、`375-browse.png`、`390-collapsed.png`、`375-collapsed.png`、`390-detail.png`、`375-detail.png`、`390-confirm.png`、`375-confirm.png`、`390-success.png`、`375-success.png`、`390-insufficient.png`、`375-insufficient.png`、`390-own.png`、`375-own.png`、`390-ordered.png`、`375-ordered.png`、`390-filter-empty.png`、`375-filter-empty.png`、`390-empty-market.png`、`375-empty-market.png`。
- 另 2 张真实点击流程截图：`390-success-after-click.png`、`390-after-buy.png`。
- 10 态两视口 `document.documentElement.scrollWidth === clientWidth`（390/390、375/375）→ **无横向溢出**。
- 打开弹层的状态 `[role="dialog"]` 计数都是 **1**；`data-mode` 依次 detail / confirm / success。
- 弹层正文一屏（390×844 与 375×812 相同）：detail **511 / 511**、confirm **360 / 360**、success **373 / 373**、insufficient **511 / 511**、own **399 / 399**、ordered **373 / 373**（scrollHeight / clientHeight，无滚动）。
- 390×844 真实点击流程：比较卡布是石 → detail（1 dialog / 3 张亲本卡）→ `购买 · 45 分` → confirm（仍 1 dialog）→ `确认购买 · 45 分` → success（仍 1 dialog）；成功屏文案含「已冻结 45 分，等待卖家发货」「可用余额 55 分」「结算中（冻结） 45 分」「卖家需在 12-23 21:50 前发货」「发货后 · 48 小时」「继续逛集市」；关闭后顶部 `可用 55 分 · 结算中 45 分`，布是石比较卡变 `55 分起 / 统一价 55 分`，重开默认选中 55 分、`购买 · 55 分`、`可用 55 分 · 买后 0 分`。
- 375×812 真实点击流程（积分不足）：`积分不足，还差 18 分 可用 100 分 · 售价 118 分 · 签到可得 50 分 去签到 +50 分` → 点击签到后 `购买 · 118 分`、`可用 150 分 · 买后 32 分`、顶部 `可用 150 分 · 结算中 0 分`。

## 4. 复跑列表

```text
node tools/proto-diff.mjs docs/preview/diff/market-p1-browse/proto-entry.html "http://127.0.0.1:5173/src/ui/market/__preview__/marketP1Preview.html#browse" --out docs/preview/diff/market-p1-browse
node src/ui/market/__preview__/marketP1Shots.mjs
```
