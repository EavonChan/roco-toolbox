# 反馈 #5 返工（T-20261220-22）复现与验证证据 · 2026-12-21

用户 2026-12-21 08:15 对 T-19 修复的反馈原话：
「这块没修好，现在一点进来就展开了，并不是我拉到底部，确实没有能拉的卡片时才铺开」。

正确口径：看板配窝建议列表**浏览过程中保留堆叠 / 焦点动效**（初进、中途停滚都不铺开）；
只有真正拉到页面最底部、后面没有更多可滚内容时，才铺开最后一张（不交叠、完整展开）；
向上离开底部重新接上动效；页面本来就滚不动 / 只有 1 张卡时直接平铺。
旧 T-19 的「每次 update 重计时 160ms，停滚即 settle 全部平铺」被本次返工移除。

## 怎么复跑

```text
# 1) 构建 + 起 preview（本目录脚本默认 4181）
npx vite build
npx vite preview --port 4181 --strictPort

# 2) 量测（PowerShell 环境变量）
$env:TAB='low'; $env:FIXTURE='docs/preview/feedback-5-rework-2026-12-21/fixture-many-pairings.json'
node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs after-many 390 844
node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs after-many 394 790
node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs after-many 375 812
node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs after-many 390 1700   # 页面滚不动
Remove-Item Env:TAB; $env:FIXTURE='src/domain/__fixtures__/backup-breed-pair.json'
node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs after-single 390 844
node docs/preview/feedback-5-rework-2026-12-21/measure-rework.mjs after-single 375 812

# 3) 页面级回归（自带 build + preview，专用端口 4198，避开别的工作区 4173）
npx playwright test --config docs/preview/feedback-5-rework-2026-12-21/playwright.config.ts --workers=1 --reporter=list
```

`measure-rework.mjs` 的 before 数据是在基线源码（`git show HEAD:src/ui/primitives/stackCards.ts`）重新
`vite build` 后用同一脚本采的；after 数据是修复后构建采的（两者同名脚本、同 fixture、同视口）。

- `fixture-many-pairings.json`：从 `src/domain/__fixtures__/backup-breed-pair.json` 派生（1 只公 + 7 只不同性格母本
  + 5 只公）。看板「种公推荐 → 低概率」页有 4 张 `breed-suggestion`；`TAB=low` 切到该页。
- 每次量测的顺序：`top0`（初进 scrollY=0）→ `top0After1s`（停 1s）→ `mid`（`maxScroll-200`）→
  `midAfter1s`（停 1s）→ `bottom`（`scrollTo(maxScroll)`）→ `bottomSettled`（再等 0.6s）→
  `afterUp`（向上离开底部 200px）→ `afterUp1s`（停 1s）→ `bottomAgain`（再次到底）。
- 截图：`rework-<label>-<width>x<height>-<阶段>.png`，如 `rework-before-many-390x844-top0-1s.png`、
  `rework-after-many-390x844-mid-1s.png`、`rework-after-many-390x844-bottom.png`。

## #5 before（基线 94c48c22，T-19「停滚即平铺」）：问题复现

390×844，多卡低概率页 4 张（`measure-rework-before-many-390x844.json`）：

| 阶段 | scrollY/maxScroll | roles | 卡 rect 高度 |
|---|---|---|---|
| top0（初进 80ms） | 0/852 | stack,below,below,below | 104,104,104,104 |
| **top0After1s（初进只停 1s）** | **0/852** | **below,below,below,below** | **124,124,124,124（全平铺）** |
| mid（中途 80ms） | 612/852 | stack,below,below,below | 134,131.5,100.7,100.7 |
| **midAfter1s（中途停 1s）** | **612/852** | **below×4** | **124×4（全平铺）** |
| bottomSettled | 852/852 | below×4 | 124×4 |
| **afterUp1s（向上离开底部停 1s）** | **652/852** | **below×4** | **124×4（又平铺）** |

- 即：只要停 1s（初进也会），就 `role=below` 全部平铺、scale 清空——「一点进来就展开了」。
- 394×790（`before-many-394x790.json`）：top0After1s / midAfter1s / afterUp1s 同样 below×4、124×4；
  top0 80ms 时 103.9×4 → top0After1s 124×4。
- 375×812（`before-many-375x812.json`）：同上（top0After1s / midAfter1s / afterUp1s 均 below×4、124×4）。

## #5 after（本次返工）：浏览保留动效，只有真正到底才铺平

390×844，多卡低概率页 4 张（`measure-rework-after-many-390x844.json`）：

| 阶段 | scrollY/maxScroll | roles | scale（matrix 对角值） | 卡 rect 高度 | 相邻交叠 |
|---|---|---|---|---|---|
| top0（初进 80ms） | 0/852 | stack,below,below,below | 0.852,0.720,0.720,0.720 | 105.6,89.3,89.3,89.3 | 无 |
| **top0After1s** | **0/852** | **stack,below,below,below** | **0.720×4（active 仍在）** | 89.3×4（非平铺） | 无 |
| **midAfter1s** | **612/852** | **stack,below,below,below** | **1.120,1.090,0.720,0.720** | 138.9,135.2,89.3,89.3（放大动效仍在） | 8.9 / 5.2 px |
| **bottomSettled（拉到底）** | **852/852** | **below×4** | **none×4** | **124×4** | **无** |
| **afterUp1s（向上离开底部）** | **652/852** | **stack,below,below,below** | **1.120,1.090,0.720,0.720** | 138.9,135.2,89.3,89.3 | 8.9 / 5.2 px（动效接上） |
| bottomAgain（再到底） | 852/852 | below×4 | none×4（过渡后） | ≈124×4（124.1,124.1,123.8,123.9） | 无 |

- 394×790（`after-many-394x790.json`）：top0After1s = stack+0.72×4（89.3×4）；
  midAfter1s = stack+1.12/1.09/0.72/0.72（138.9,135.2,89.3,89.3）；bottomSettled = below×4、124×4、无交叠；
  afterUp1s = stack 恢复 1.12/1.09；bottomAgain below×4、≈124×4。
- 375×812（`after-many-375x812.json`）：同上；bottomSettled = below×4、124×4、无交叠；底部最后卡完整在视口内。
- 滚不动（390×1700 高视口，多卡全部可见；`after-many-390x1700.json`）：maxScroll=0，直接 below×4、124×4、scale none。
- 单卡（`after-single-390x844.json` / `after-single-375x812.json` / `after-single-tall-390x1300.json`）：
  各阶段全部 below、height 124、scale none、无交叠（没有可堆叠对象，不要求用户滚动）。
- `measure-rework-after-many-390x844.json` 里 `bottom` 时刻刚好是过渡开始（height ≈124.1/124.1/123.8/123.9），
  `bottomSettled` 过渡结束为 124×4；e2e 用 poll 等过渡完成再断言。

## 根因与修法

- 根因（T-19 引入）：`stackCards.ts` 每次 `update()` 都 `armIdle()`，`FOCUS_SETTLE_MS=160` 后无条件 `settle()`
  把全部卡写成 `role=below`、清 top/scale。所以初进 / 中途停滚 / 向上离开底部只要停 160ms 就全平铺。
- 返工（`src/ui/primitives/stackCards.ts:216-281`）：
  - 删除 `FOCUS_SETTLE_MS` / `idleTimer` / `armIdle()`，不再按时间无条件铺开；
  - 新增 `isAtScrollEnd()`（容差 `SCROLL_END_TOLERANCE=2`）：`root===window` 时读
    `document.scrollingElement` 的 `scrollHeight` + `window.scrollY/innerHeight`；传了元素 `root` 时读该容器的
    `scrollTop/clientHeight/scrollHeight`；`scrollHeight <= clientHeight + 2` 也算到底；
    jsdom 无布局（`scrollHeight<=0`）时返回 false，让既有焦点动效单测保持原语义；
  - `update()` 焦点分支开头：`if (cards.length <= 1 || isAtScrollEnd()) { settle(); return; }`；
    否则继续原堆叠/放大逻辑（不再受停滚时间影响）；`settle()` 仍清 `appliedSignature`，
    所以向上离开底部 `update()` 会重新写入堆叠/放大状态（动效重新接上）；
  - `destroy()` 不再清定时器（已无定时器）。
- 其它调用方：全仓 `useStackingCards` / `stackCards(` 仅 `src/ui/NestPlanCard.tsx:28,1899,1904` 两处
  （种公列表与母本列表，竖屏 focus 模式）；新条件做在原语内，无需改任何调用方。横屏 `enabled:false` 不挂载，不受影响。
- `prefers-reduced-motion`：`reduce` 时 `update()` 直接 return（原逻辑）；既有「减少动态」单测保持通过。

## 红 → 绿

- 单测红：`red-tests-before-fix.txt`（基线 `stackCards.ts` + 新测试，16 条中 6 failed）：
  初进停 1s（旧实现 160ms 即 settle）、中途停滚、滚不动直接平铺、单卡直接平铺、贴底卡 0.72 保持、元素 root 判定。
- 页面级红：`red-e2e-before-fix.log`（基线 `stackCards.ts` 构建，跑 390×844 多卡用例）：
  `expect(received).toMatchObject(expected)`，`- "active": 1, "stack": 1` / `+ "active": 0, "stack": 0`（停 1s 后已全平铺）。
- 绿：`e2e-feedback-tail.log`（修复后，6 passed）。
