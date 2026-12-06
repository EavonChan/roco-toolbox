# 测试站注入的标注脚本来源（S22，2026-12-06）

注入到测试站的内容 = **S10 的脚本原文** + 一层注入胶水；构建期由
`tools/annotator/vite-plugin.mjs` 组装成 `virtual:roco-annotator`。

| 文件 | 来源 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| `annotator.js` | `docs/preview/mobile-annotator.js` @ `feat/market-1206` `93e379a`（S10 最终版） | 36,447 B | `41BDD2D86A6F66254FF3CF3FC3556FD66F009D913BC269BE4550349617F0AE20` |
| `mobile-annotator.css` | `docs/preview/mobile-annotator.css` @ 同一提交 | 9,427 B | `102C3E4C7FD9D2466D308909998ABBCA44F4FF059BD95B61D1F0937D43D4BA1B` |
| `host-bridge.js` | 本会话新增（注入胶水，不属于 S10 交互） | — | 构建时随 bundle 生成 |

S10 最终版新增（2026-12-06 深夜）：左滑红块删除（`.ma-swipe-del` / `#dc2626`）、
复位真正还原（`applyAllMoves` / `resetMove`）、按钮文案「清空挪动并复位」。
注入侧没有跟着改任何交互。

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
只给「被标注过的那几个元素」加一个 `data-ann` 属性。

### 给 S10 的接口

| API | 用途 |
| --- | --- |
| `selectorOf(el)` | 稳定 CSS 路径（最近的 `data-ann`/`data-testid` 祖先 + 子级 `nth-of-type`） |
| `anchor(el[, selector])` | 保存时调用：补唯一 `data-ann` 并持久化，返回 `{ selector, ann }` |
| `rehydrate()` | 刷新/重渲染后按记录把 `data-ann` 补回去 |
| `anchors()` | 当前本机记录（`{ page, selector, ann, at }`） |

## S10 更新后怎么换

1. 用新文件整份覆盖 `tools/annotator/annotator.js`（以及需要时的 `mobile-annotator.css`），
   **不要在注入侧改它的交互**；
2. 重新构建：`VITE_ANNOTATOR=1 npm run build`，插件 banner 与
   `dist/annotator.js` 会自动带上新哈希；
3. `node --test tools/test/annotator-injection.test.mjs` 与
   `node --test tools/test/annotator-mobile.test.mjs` 复跑一遍；
4. 若 S10 的最终版自带横竖屏控件，删掉 `host-bridge.js` 里第 3 段即可。
