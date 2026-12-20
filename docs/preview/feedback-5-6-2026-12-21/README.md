# 反馈 #5 / #6 复现与验证证据（T-20261220-19，2026-12-21）

本目录是 `docs/preview/**` 新证据；量测脚本可复跑（真实 Chromium，Playwright）。

## 怎么复跑

```text
# 1) 构建 + 起 preview（任一空闲端口，默认 4180）
npx vite build
npx vite preview --port 4180 --strictPort

# 2) #5 几何量测（先跑 before 的那几条时要用修复前源码构建）
node docs/preview/feedback-5-6-2026-12-21/measure-breed.mjs after-low 390 844   # 多卡：需 FIXTURE/TAB 环境变量
node docs/preview/feedback-5-6-2026-12-21/measure-breed.mjs after-single 390 844
node docs/preview/feedback-5-6-2026-12-21/measure-home.mjs after 600

# 3) 页面级回归（自带 build + preview，端口 4197，避免占用别的工作区的 4173）
npx playwright test --config docs/preview/feedback-5-6-2026-12-21/playwright.config.ts --workers=1 --reporter=list
```

`measure-breed.mjs` 的两个环境变量（PowerShell）：

```text
$env:FIXTURE='docs/preview/feedback-5-6-2026-12-21/fixture-many-pairings.json'; $env:TAB='low'
```

- `fixture-many-pairings.json`：`backup-breed-pair.json` 派生（1 只公 + 7 只不同性格母本 + 5 只公），
  看板「种公推荐 → 低概率」页有 4 张 `breed-suggestion`，用来复现多卡场景。
- `fixture-home.json`：`backup-sample.json` 派生，`meta.captureHome` 带 2 对配对、1 枚蛋（本机 10:00Z）。
- `make-fixture.mjs` / `make-home-fixture.mjs` 是这俩 fixture 的生成器。

## #5 看板配窝建议最后一张卡（数据在 `measure-breed-*.json`）

根因：`src/ui/primitives/stackCards.ts` 焦点模式给「中间放大区」写 scale（1.12/1.09/1.06/1.03），
装不下时还按 `focusMinScale` 缩到 0.72；缩放原点是上边（`transform-origin: 50% 0`），
所以放大的卡会向下盖住下一张，缩小的卡一直展不开。2026-12-20 `863960de` 把 `bandScaleByIndex`
写进 `i >= activeIndex` 的卡之后才出现（之前下方卡一律 `writeScale(el, '')`）。

390×844，多卡（低概率页 4 张）滚到列表底部稳定态：

| 状态 | 各卡 scale | 各卡 rect 高度（offsetHeight=124） | 相邻卡交叠 |
|---|---|---|---|
| before（`measure-breed-before-low-390x844.json` bottom） | 1.12 / 1.09 / 1.06 / 1.03 | 138.9 / 135.2 / 131.4 / 127.7 | 8.9 / 5.2 / 1.4 px |
| before 刚切到该页（afterEnter，scrollY=462） | 1.12 / 0.72 / 0.72 / 0.72 | 138.9 / 89.3 / 89.3 / 89.3 | 8.9 px（0↔1） |
| after 稳定态（`measure-breed-after-low-390x844.json` bottom） | none×4 | 124 / 124 / 124 / 124 | 无 |
| after 滚动中 40ms（listTopMid） | 1.12 / 1.09 / 1.06 / 1.03 | 130.9 / 129.2 / 127.4 / 125.7 | 动效仍在 |

- 375×812 after：4 张全 124、无交叠（`measure-breed-after-low-375x812.json`）。
- 单卡（`backup-breed-pair.json`）：before 刚进入就是 89.3（scale 0.72），after 进入落定 = 124（`measure-breed-after-single-390x844.json`）；
  滚动中新出现 1.12 缩放（动效保留），停止后回到 124。
- 截图：`breed-before-low-390x844.png`（before，overlap）/ `breed-after-low-390x844.png`（after，平铺）等。
- 红：`red-tests-before-fix.txt`（修复前新增的 2 条 stackCards 测试失败：期望 role=below 实际 stack；期望 scale 清空实际 0.7200）。

## #6 家园重复刷新加载（`measure-home-before.json` / `measure-home-after.json`）

已登录（localStorage 有 `roco.deviceToken`/`roco.accountId`）、有本机家园快照；`/api/home-pairs` 延迟 600ms 返回
比本机新的远程家园（20:00 rc 上报、1 对配对、没有蛋）；本机是 18:00、2 对、1 枚蛋。

| | 4 次进入家园（首次 + 切走再回 3 次）的请求总数 | 再进入首帧内容 | 600ms 后内容 |
|---|---|---|---|
| before | 4（每次进入 1 次） | 本机：18:00 / 2 对 / 有 1 枚蛋 | 被远程覆盖：20:00 rc 上报 / 1 对 / 没有蛋 |
| after | 1（只在首次进入拉） | 已是 20:00 rc 上报 / 1 对 / 没有蛋 | 不变，无二次刷新 |

- 根因：`src/ui/useRemoteHomePairs.ts` 每次 hook 挂载（每次点进家园）都 `getRemoteHomePairs()` + `setHomes`，返回后
  `mergeRemoteHomePairs` 生成新 snapshots → 页面按远程数据重绘（采集时间 / 配对数 / 蛋数全部变）；`visibilitychange`
  每次可见也重拉。
- 修复：同账号远程家园配窝进程内缓存（TTL 30s），TTL 内进入家园同步命中缓存不再请求；
  过期先展示缓存再后台拉一次；账号切换 / 退出（删号）清缓存并重新拉；手动「刷新家园」成功后
  `refreshRemoteHomePairs()` 强制重拉；请求失败保留旧缓存。
- 红：`red-tests-before-fix.txt`（新增 `useRemoteHomePairs.test.tsx` 7 条在修复前全红——旧实现没有缓存与导出）。
