# 测试站注入的标注脚本来源（S22，2026-12-06）

注入到测试站的内容 = **S10 的脚本原文** + 一层注入胶水；构建期由
`tools/annotator/vite-plugin.mjs` 组装成 `virtual:roco-annotator`。

| 文件 | 来源 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| `annotator.js` | `docs/preview/mobile-annotator.js` @ `feat/market-1206` `6a3a806`（四合一版）+ **S22 页面上下文补丁（2026-12-09）** | 66,908 B | `37BFBE7395B1E7BB219C66034327E070468B5006D4F4D22C8E6C517C6B36A567` |
| `mobile-annotator.css` | `docs/preview/mobile-annotator.css` @ 同一提交 | 15,153 B | `250584A93F694BD4E27ED5D1C4A2523069AD3DB9F848DB25F3FC2E5F3FEB0DBE` |
| `host-bridge.js` | 本会话新增（注入胶水，不属于 S10 交互） | — | 构建时随 bundle 生成 |

> 2026-12-09 起 `docs/preview/mobile-annotator.js` 与 `tools/annotator/annotator.js` **同内容、同哈希**；
> 页面上下文补丁两边一起改，提交前用 `Get-FileHash` 对一下。

S10 这一版变化（2026-12-07 早上）：
- **单按钮悬浮**：常态只有 `#ma-main`，点开向上展开紧凑竖排（`#ma-fab-list`：标注 / 列表 N / 挪动 / 设置），
  再点收起；选中工具后自动收起；可长按拖动（`roco.ann.float.v1`）；
- **applyAllMoves 改按标注 id 反查**（`data-ma-moved-id`），不再靠 `selectorFor`，桥写 `data-ann` 不会复位；
- 多选 testid、抽屉「收起」不再连带收起悬浮窗（`ma-expanded` / `ma-open` 分开）；
- 弹窗 top-layer、设置页、默认不自动聚焦等能力保留。

## 胶水只做四件事（不改 S10 的标注交互）

1. **按需锚点**：注入后不给全页 `data-testid` 预打 `data-ann`；只有被标注的那个元素在保存时由 S10 调
   `window.__ROCO_ANN_BRIDGE__.anchor(el[, selector])` 补一个唯一 `data-ann`（值 = 选择器哈希 id），
   并记进本机 `roco.annot.anchors.v1`。刷新 / React 重渲染后 `rehydrate()` 按记录补回；旧版按
   `data-testid` 存下的标注只给那些被标注过的元素补一次，保证升级后旧列表还能定位。
2. 样式改绝对路径 `/mobile-annotator.css`：S10 按相对路径注入，SPA 子路由下会 404。
3. 真页面横竖屏：`requestFullscreen()` + `screen.orientation.lock('landscape'|'portrait')`，
   不支持时提示「请手动旋转手机」；按钮挂在 S10 抽屉标题栏里（`#ma-orient`）。
4. `window.__ANN_KEY` 用独立的 `roco.annot.test.v1`，不和原型页混。

不会做的事：不改 `document.body.innerHTML`、不替换页面 CSS、不改 class/style/文本；
只给「被标注过的那几个元素」加一个 `data-ann` 属性。

### 调用契约（S10 调用，`window.__ROCO_ANN_BRIDGE__`，version 1）

| API | 契约 |
| --- | --- |
| `selectorOf(el)` → `string` | 算这个元素的稳定 CSS 路径（最近的 `data-ann`/`data-testid` 祖先 + 子级 `tag` / `nth-of-type`），只读、不碰 DOM。 |
| `anchor(el, selector?)` → `{ selector, ann } \| null` | 保存时调用：把 `{ page, selector, ann }` 记进 `roco.annot.anchors.v1`（`ann` = 选择器哈希），并给该元素补唯一 `data-ann`；传了 `selector` 就用传入的。 |
| `rehydrate()` → `number` | 按本机记录把当前页元素的 `data-ann` 补回去，返回命中数；桥会在刷新 / DOM 变化 / 路由变化时自动调，S10 也可手动调。 |
| `anchors()` → `Array<{ page, selector, ann, at }>` | 读当前本机全部锚点记录，只读。 |

### 写 DOM 的前提（`STAMP_ANCHORS = true`）

S10 `6a3a806` 起 `applyAllMoves()` 按 `data-ma-moved-id`（标注 id）反查挪动记录，不再依赖
`selectorFor`，所以桥写 `data-ann` 安全（实测：拖动松手 → 触发 applyAllMoves → `transform` 仍是
`translate(26px, 18px)`）。如果哪天 S10 回退这段逻辑，把 `host-bridge.js` 里 `STAMP_ANCHORS` 改回
`false` 即可。

已知时序：S10 的 init 在 React 渲染前跑，刷新页面后「位移」要等下一次 applyAllMoves（例如 resize /
旋转）才会补回；「按选择器定位」不受影响（实测命中）。

## 页面上下文补丁（S22，2026-12-09）

导出 JSON 新增字段，全部与 `sel` / `label` / `note` / `dx` / `dy` **平级**，老字段一个不少：

| 字段 | 内容 | 兜底 |
| --- | --- | --- |
| `nav` | `{ tab, view, modal }`：一级 tab（看板/家园/收集/换蛋/我的）、二级视图（计划收集/集市/蛋仓/货架/订单）、弹窗标题 | 读不到就是 `''` / `null`，不猜 |
| `url` | `location.href` 全量 | 永远有 |
| `path` | `pathname + search + hash` | 永远有 |
| `scrollY` | 保存时的滚动位置（整数） | `0` |
| `text` | 元素 `textContent` 前 40 字 | `''` |
| `rect` | `getBoundingClientRect()` → `{x,y,w,h}`（视口坐标） | `null` |

识别顺序（代码在 `readTab/readView/readModal`）：

1. `tab`：`nav[data-tour="tab-nav"] [aria-current="page"]` → 任意 `[aria-current]` →
   `[role="tab"][aria-selected="true"]`；都没有就是空。
2. `view`：`egg-store-tab-stock`（蛋仓）→ `shelf-filter`（货架）→ `order-filter`（订单）→
   `market-tab-*`（集市/我的货架/我的订单）→ `#egg-hub-nav [aria-pressed="true"]`（计划收集/集市）→
   已知视图名的 `aria-pressed` 兜底。
3. `modal`：可见的 `[role="dialog"]`（排除标注器自己的 `#ma-dialog`）→ `aria-labelledby` 指向的标题 →
   `aria-label` → 窗内第一个标题 → `'弹窗'`。
4. 三者都读不到时 `nav = {tab:'',view:'',modal:null}`，导出面板显示「当前页面：未知页面」，
   老字段照常导出（实测：去掉顶栏 `aria-current` 后 nav 为空、`sel/label/note` 不变）。

导出面板顶部固定一行「当前页面：换蛋 · 蛋仓」（有弹窗时追加「· 弹窗：我的积分」），复制出来的文本第一行也是它。

## S10 更新后怎么换

1. 用新文件整份覆盖 `docs/preview/mobile-annotator.js`，把「页面上下文补丁」那段重新贴回去
   （`visibleEl/cleanText/stripBadge/readTab/readView/readModal/pageContext/pageLabel/elementText/elementRect/applyContext`，
   以及 `compose` / `composeMulti` / `makeMoveEntry` / `openExport` 里的调用），再整份复制到
   `tools/annotator/annotator.js`；两边必须同哈希；
2. **不要在注入侧改它的交互**；
3. 重新构建：`VITE_ANNOTATOR=1 npm run build`，插件 banner 与
   `dist/annotator.js` 会自动带上新哈希；
4. `node --test tools/test/annotator-injection.test.mjs` 与
   `node --test tools/test/annotator-mobile.test.mjs` 复跑一遍；
5. 若 S10 的最终版自带横竖屏控件，删掉 `host-bridge.js` 里第 3 段即可。
