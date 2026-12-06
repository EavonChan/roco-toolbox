# 测试站注入的标注脚本来源（S22，2026-12-06）

注入到测试站的内容 = **S10 的脚本原文** + 一层注入胶水；构建期由
`tools/annotator/vite-plugin.mjs` 组装成 `virtual:roco-annotator`。

| 文件 | 来源 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| `annotator.js` | `docs/preview/mobile-annotator.js` @ `feat/market-1206` `3dd7c71`（设置页/多选/悬浮窗版） | 58,146 B | `A1F3F1D3D1786E663BBF2ACEB90AB6EBAF07DEEC9D66AB87D7C2475FD5131A3C` |
| `mobile-annotator.css` | `docs/preview/mobile-annotator.css` @ 同一提交 | 15,651 B | `10133C2BC2EEA5F0F2EE1F8B4A755FB3E5F277832612512864CC6D899C8AF1E2` |
| `host-bridge.js` | 本会话新增（注入胶水，不属于 S10 交互） | — | 构建时随 bundle 生成 |

S10 这一版新增（2026-12-07 凌晨）：
- 设置页（`#ma-settings`，storage key `roco.annot.settings.v1`）：精细选择 / 自动聚焦（默认关）/
  多选模式 / 挪动模式 / 行内提示；
- 多选（`multiSelect`）：点多个元素加入选择集，统一写一条批注；
- 悬浮按钮可拖动、可收起（`#ma-handle` / `#ma-dot`，`roco.ann.float.v1`）；
- 弹窗 top-layer：抽屉打开时把 `#ma-root` 放进 `<dialog id="ma-dialog">` 并 `showModal()`，
  压在应用内浮层之上；关闭时移回 body；
- 自动聚焦默认关：点元素后不会自动弹输入法（`settings.autoFocus=false`）；
- 保存 / 挪动 / 多选保存时会调用 `window.__ROCO_ANN_BRIDGE__.anchor(el, sel)`，初始化时调用
  `rehydrate()`（见下）。注入侧没有改它的交互。

## 胶水只做四件事（不改 S10 的标注交互）

1. **按需锚点，不预改写 DOM**：注入后不给全页 `data-testid` 预打 `data-ann`；
   只有被标注的那个元素在保存时由 S10 调 `window.__ROCO_ANN_BRIDGE__.anchor(el[, selector])`
   补一个唯一 `data-ann`（值 = 选择器哈希 id），并记进本机 `roco.annot.anchors.v1`。
   刷新 / React 重渲染后 `rehydrate()` 按记录补回；旧版按 `data-testid` 存下的标注只给
   那些被标注过的元素补一次，保证升级后旧列表还能定位。
2. 样式改绝对路径 `/mobile-annotator.css`：S10 按相对路径注入，SPA 子路由下会 404。
3. 真页面横竖屏：`requestFullscreen()` + `screen.orientation.lock('landscape'|'portrait')`，
   不支持时提示「请手动旋转手机」；按钮挂在 S10 抽屉标题栏里（`#ma-orient`）。
4. `window.__ANN_KEY` 用独立的 `roco.annot.test.v1`，不和原型页混。

不会做的事：不改 `document.body.innerHTML`、不替换页面 CSS、不改 class/style/文本；
**当前也不写 `data-ann`**（见下面「为什么暂不写 DOM」），只记录选择器 → 锚点。

### 调用契约（S10 调用，`window.__ROCO_ANN_BRIDGE__`，version 1）

| API | 契约 |
| --- | --- |
| `selectorOf(el)` → `string` | 算这个元素的稳定 CSS 路径（最近的 `data-ann`/`data-testid` 祖先 + 子级 `tag` / `nth-of-type`），只读、不碰 DOM。 |
| `anchor(el, selector?)` → `{ selector, ann } \| null` | 保存时调用：把 `{ page, selector, ann }` 记进 `roco.annot.anchors.v1`（`ann` = 选择器哈希），`ann` 稳定可复算；传了 `selector` 就用传入的。当前**只记录、不写 DOM**。 |
| `rehydrate()` → `number` | 按本机记录核对当前页还能用选择器定位到多少条，返回命中数；桥会在刷新 / DOM 变化 / 路由变化时自动调，S10 也可手动调。当前不写 DOM。 |
| `anchors()` → `Array<{ page, selector, ann, at }>` | 读当前本机全部锚点记录，只读。 |

### 为什么暂不写 DOM（`STAMP_ANCHORS = false`）

S10（`3dd7c71`）的 `applyAllMoves()` 会遍历 `[data-ann]` 元素，用 `selectorFor(el)` 反查挪动记录；
桥一给元素写 `data-ann`，`selectorFor` 就从保存时的 `[data-testid="…"] > span` 变成 `[data-ann="…"]`，
两边对不上，S10 会把刚落下的位移复位成 0（实测：拖动后 `transform` 变回空字符串，但 storage 里
`moves.p.dx=14`）。所以桥先只记录、不写属性；S10 修好 `applyAllMoves` 的按 id 匹配（或改用
`resolveSel` 比对）后，把 `host-bridge.js` 里 `STAMP_ANCHORS` 改成 `true` 即可，其余不用动。

## S10 更新后怎么换

1. 用新文件整份覆盖 `tools/annotator/annotator.js`（以及需要时的 `mobile-annotator.css`），
   **不要在注入侧改它的交互**；
2. 重新构建：`VITE_ANNOTATOR=1 npm run build`，插件 banner 与
   `dist/annotator.js` 会自动带上新哈希；
3. `node --test tools/test/annotator-injection.test.mjs` 与
   `node --test tools/test/annotator-mobile.test.mjs` 复跑一遍；
4. 若 S10 的最终版自带横竖屏控件，删掉 `host-bridge.js` 里第 3 段即可。
