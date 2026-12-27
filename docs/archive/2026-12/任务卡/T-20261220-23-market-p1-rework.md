---
id: T-20261220-23
title: 集市 P1 返工：筛选复用精灵背包 + 比较卡去重去蛋重 + 详情奖牌同行 + 亲本头像真图
type: S
state: done
priority: P1
owner: lead
executor: market-p1-impl（同可见会话续做；session-a6aecea5-40df-43e8-9bda-707999493db5）
worktree: D:\roco-build\wt-market-p1-rework-1221
branch: feat/market-p1-rework-2026-12-21
spec: docs/方案/集市-买方体验-2026-12-20.md
prototype: docs/prototypes/market-buyer-2026-12-20.html
acceptance: docs/验收/集市P1返工-筛选复用与细节-验收用例-2026-12-21.md
gate: [ui, code]
approval: "用户 2026-12-21 08:27：筛选复用精灵背包的，不要又单独做一套；奖牌和文字重复描述了，蛋重也不用在外面展示；奖牌跟在性格后面就行；精灵头像没显示"
created: 2026-12-21
updated: 2026-12-21
next_check: 2026-12-21
---

# T-20261220-23 · 集市 P1 返工（用户 08:27 四条）

## 目标
按用户 2026-12-21 08:27 对 test 站集市 P1 的 4 条反馈返工：① 筛选复用精灵背包那套共享筛选组件（不再单独自造一套）；② 比较卡上奖牌不重复文字、去掉蛋重外显；③ 蛋详情奖牌跟在性格后面同一行、不另起一行；④ 亲本卡显示真实精灵头像（现在只是首字占位 div「布」）。按验收 `docs/验收/集市P1返工-筛选复用与细节-验收用例-2026-12-21.md`。

## 非目标
不做其它反馈/其它页面；不改 `src/index.css`、`PetCard*/PetList*/MyPets*/SimulatedBackpack*`（T-22 并行中）、`functions/`、验收；不重做原型/不加新功能；不部署/发测试/不重打 PC。

## 白名单
- `src/ui/market/**`（`MarketBuyerP1.tsx/.css`、`MarketP1.page.test.tsx`、`__preview__/marketP1*`、`marketBuyerModel.ts`、`marketP1Fixture.ts` 如必要）
- `tools/proto-diff.mjs`（仅 market-buyer 锚点规则）
- `docs/preview/diff/market-p1-*`、`docs/preview/market-p1-rework-2026-12-21/**`
- 回执 `docs/汇报/回执-集市P1返工-2026-12-21.md`
- 不改 `src/index.css`、`Pet*`、`MyPets*`、`SimulatedBackpack*`、`functions/`、验收、`docs/项目记忆/现状.md`、任务卡状态。

## 已定决策
- 用户 08:27 四条是对 T-18 P1 的返工，T-18 状态保持 done 历史；本卡另立；复用 `market-p1-impl` 会话，新建 worktree `wt-market-p1-rework-1221` / 分支 `feat/market-p1-rework-2026-12-21`（基线 `origin/test@94c48c22`）。
- 精灵背包筛选现状参考 `src/ui/MyPets.tsx`（`FilterPanel`/`FilterAccordion`/`FilterOptionRow`/`NatureFilterPanel`/`HeightRangeControl` 等）；集市特有维度（放心买/绿窝/≤可用积分）可保留为附加项，但不能重写已有筛选控件；不要改坏 MyPets。
- 比较卡奖牌：用户嫌「奖牌和文字重复描述」→ 只留奖牌图标，不再写奖牌文字名；蛋重不在外层卡展示（详情保留）。详情奖牌与性格同一行。亲本头像用 `PetAvatar`（`src/ui/PetAvatar.tsx`，props gameId/name/size）或 `petAvatarUrl`（`src/domain/petAvatar.ts`）；`EggParentInfo` 有 `gameId`（`src/shared/eggMatching.ts:22`）。
- 先红后绿；更新 `MarketP1.page.test.tsx` 受影响断言但不删弱 P0 守卫；截图/几何 390×844、375×812；如锚点文案变化同步 `tools/proto-diff.mjs` 的 market-buyer 规则（仅追加/更新该组）。

## 验收
- AC-MP1R-01..06 / R1..R5（见验收文件）。
- 命令：`npx tsc -b`；相关 `npx vitest run`（market 全目录、MarketP0Guard、ShelfV4、MarketEggCard、MarketPage、MarketP1）；`node tools/lint-copy.mjs`；UI/code gate；回执 strict。

## 下一步
- lead：推 docs → 建 worktree → 消息 `market-p1-impl` 会话 → 复核合 test。
- 会话：fetch → 读卡/验收 → 先看 MyPets 筛选组件 → 红→绿 4 条 → 截图/几何 → 回执 push → session_send lead。

## 停止条件
需要改 `src/index.css`/MyPets 本体/验收/后端/越白名单，或复用方案会破坏精灵背包 → 停并回报 lead。

## 流程摩擦
- T-18 自造了一套 `mp1-panel`/`mp1-opt` 筛选，没有复用精灵背包筛选组件；比较卡奖牌图标+文字重复、蛋重外显、详情奖牌另起一行、亲本头像用首字占位而非真图——用户实看后逐条指出，需返工。

## 结果（lead 复核并合 test，2026-12-21 09:2x）
- 分支 `feat/market-p1-rework-2026-12-21@a0e8653a`（代码/测试/证据 `8c1b71f8` + 回执/README `a0e8653a`；基线 `cdbfafac`）；改动均在白名单：`src/ui/market/MarketBuyerP1.tsx/.css`、`MarketP1.page.test.tsx`、新 `MarketP1ReworkGuard.test.ts`、`marketBuyerModel.ts`、`__preview__/marketP1Preview.tsx`、`__preview__/marketP1ReworkShots.mjs`、`tools/proto-diff.mjs`（仅 market-buyer 2 条锚点）、`docs/preview/diff/market-p1-rework-*`、`docs/preview/market-p1-rework-2026-12-21/**`、回执；未改 `src/index.css`/`MyPets`/共享组件/`functions/`/验收。
- lead 复核：`check-receipt --strict` 通过；`lint-copy` 存量 8/新增 0；lead 复跑 `MarketP1.page.test.tsx`(19) + `MarketP1ReworkGuard.test.ts`(4) + `MarketPage.test.tsx`(50) + `MarketP0Guard.test.ts`(2) + `ShelfV4.page.test.tsx`(7) + `MarketEggCard.test.tsx`(8) + `MyPets.test.tsx`(19) → **7 文件 109/109 通过**；抽看 `390-browse.png`/`390-detail.png`/`390-filter-open.png` 确认。实现会话报告相关 18 文件 169 条全过、tsc 0、先红 10 failed/12 passed、proto-diff 10 状态缺失 0（127 可比/27 跳过）、截图 390/375 各 browse/filter-open/filter-nature/detail。
- ① 筛选复用：`MarketBuyerP1.tsx` 改用 `FilterPanel` + `FilterAccordion` + `NatureFilterPanel` + `FilterOptionRow`（同 `MyPets` 的共享组件）；展开/收起、性格多选、体型/声音、不限、已选摘要、重置计数与精灵背包一致；放心买/绿窝/≤可用积分保留为 FilterAccordion 第二瓦片；已删自造 `mp1-panel`/`mp1-opt`；未改共享组件/MyPets/index.css（MyPets 19/19）。
- ② 比较卡：奖牌只留 14px 图标（`img alt` 保留可读名，卡面无奖牌文字名重复）；移除 `.mp1-cc-weight`/蛋重行；其余在售/起价区间/性格/放心买/绿窝/卖家保留；详情仍保留奖牌文字与体重。
- ③ 详情：删除 `.mp1-hero-medals`；`.mp1-hero-chips` 同 flex 顺序 性格→体型奖牌→声音奖牌→绿窝→放心买；390/375 五项 top 差 ≤0.3px、无溢出；缺项仍「未记录」。
- ④ 亲本头像：`ParentSlot` 改 `PetAvatar gameId={pet.gameId} size={32}`；390/375 实测 3 张亲本卡（母本 3103、父本 3754/3086）均加载官方 CDN `…/jingling/<id>/icon.png` naturalWidth=256；加载失败回退 `pet-avatar-fallback` 首字、缺 gameId 安全降级。
- 合入：merge commit **`b00cf05f`** 已 push `origin/test`（父 `ee314629` + `a0e8653a`）。
- 未做/边界：排序/搜索仍为 P1 原控件（本次只按用户标注复用筛选）；预览夹具补了 `ui/kit/tokens.css`+`ui/theme/themes.css` 导入（仅预览文件）；截图为本地预览夹具非测试站实拍；未部署/未发测试站/未重打 PC。T-23 done。
