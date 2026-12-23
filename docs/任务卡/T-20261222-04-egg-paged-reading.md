---
id: T-20261222-04
title: 蛋仓/换蛋二期：meta + 分批/分页读取蛋、轻量写响应与客户端聚合（推广前扩展性）
type: L
state: done
priority: P1
owner: lead
executor: egg-pages-impl（独立可见实现会话 session-9f9010b7-316e-4641-9018-46eb329d218c；opencode-go/deepseek-v4.1-flash @ max；2026-12-23 02:1x delivered/accepted）
worktree: D:\roco-build\wt-egg-pages-1222
branch: feat/egg-paged-reading-2026-12-22
depends_on: T-20261222-03（已完成 lead 复核并合入 test@4cb79a8d；2026-12-23 02:1x 解除阻塞并派发）
spec: docs/汇报/故障-正式服换蛋CPU超限-2026-12-22.md
prototype: null
acceptance: docs/验收/蛋仓分页分批读取二期-验收用例-2026-12-22.md
gate: [code]
approval: "用户 2026-12-22 22:4x 问「后续产品推广…另外能分批去读吗？」→ lead 提出推广前二期分页/分批读取 → 用户 22:4x「可以做二期」"
created: 2026-12-22
updated: 2026-12-23
next_check: 2026-12-23
---

# T-20261222-04 · 蛋仓分页/分批读取与轻量写响应（二期）

## 目标
在 T-20261222-03 首轮免费 CPU 优化（稀疏读可见集 + stock-sync/backfill 轻写）之上，把蛋仓/换蛋彻底改成可随推广扩展的结构：
1. 读不再「一次请求返回整份可见蛋列表」：拆成 **轻量 meta 请求 + 分页蛋请求**（cursor/limit，页大小有硬上限）；
2. 客户端按页聚合（优先保持对现有页面组件的 `EggMatchingResponse` 形状兼容），轮询/刷新不再每 20 秒重拉全部蛋；
3. POST 写响应不再回传整组/整份蛋状态，改为轻量 meta + 变更补丁（新增/更新/删除的蛋 id 与数据），客户端合并；
4. 单次请求 Worker 纯 JS CPU 与「全组蛋总数」脱钩：2507 蛋甚至 10,000+ 蛋的组，meta/单页/库存写都稳定落在 Workers Free 10ms 内（目标 ≤7ms），推广不再靠压缩全体库存。

## 非目标
- 不购买付费套餐、不改部署平台（保持 Cloudflare Pages Functions + 免费 Workers 限额）；
- 不改 D1 表结构/schema/migration（现有 `egg_matching_group_eggs(group_id, account_id, egg_id, ord, data_json)` 与主键/索引足够 keyset/ord 分页；确需加索引先停并回报）；
- 不改业务规则：可见性（本人蛋 + 其他成员 listed&available）、需求/接单/成交/标注/挂单/库存规则、串窝/父母/绿窝推断、市场/货架/集市、API 错误语义（409 code/version、SYNC_BUSY 等）均不变；
- 不做 UI 改版/新控件/布局变更（加载态可沿用现有机制或最小骨架，具体先在设计里说明）；不打包/不发版（只推分支，部署另需指令）；
- 不碰 T-01/T-02/T-03 的未合入改动文件（等 T-03 合入后在其基线上做）。

## 依赖与基线
- 先等 lead 复核并合入 T-20261222-03（`hotfix/egg-cpu-free-tier-2026-12-22`）到 `origin/test`；本卡从最新 `origin/test` 建 worktree/branch（不要从旧基线重复实现 T-03 的稀疏读/轻写）。
- 用户已授权二期；实现只推分支，上线需用户当轮明确授权（若 T-03 还在验证中，本卡可先做代码/测试，不部署）。

## 已定决策 / 设计口径
- **读取拆两层**：
  - meta：`GET /api/collection-groups/:id/egg-matching`（建议用 `mode=meta` 或 `page=...` 参数保持旧默认兼容；具体由实现提出并写回执）返回 `version` + `state` 的轻量字段（不含/空 `eggs`，附 `eggPage`/总数字段供客户端判断），CPU 与组内蛋数无关。
  - 蛋分页：独立 `GET .../egg-matching/eggs?cursor=&limit=`（或等价 query），SQL `LIMIT` + keyset（`ord > ?` 等稳定排序，按 `ord,account_id,egg_id`），返回某版本/一致快照的一页蛋与 nextCursor；`limit` 默认约 100、硬上限 ≤200（拒绝非法/过大值）；仅返回当前 viewer 可见集（本人全部 + 他人 listed&available）。
  - 分页期间若版本变化，必须避免把不同版本混合成看似一致的状态：返回快照版本/失效游标，由客户端按现有 409/重试逻辑重拉或合并，写回执说明。
- **客户端聚合**：优先在 `src/api/eggMatching.ts` / `useEggMatching` 内用有界并发（如最多 2–3 页并行）拉完所有页并拼回现有 `EggMatchingResponse`（`version` + `state`），让绝大多数页面组件零改或最小改；若选改为按需加载的 partial 模型，必须逐个适配所有读消费方并证明功能不回归。
- **轮询/刷新**：`useEggMatching` 当前每 20 秒全量 GET（多个 hooks 也在轮询）→ 改为轻量 meta 检查 version（变化才拉页）；`usePlanBadge`、`useProfileTodos`、`useClaimedDemands`、`HomeDemandPlacements` 等直接调用 `getEggMatching` 的消费方全部走新接口/轻量 meta，不再自己拉全量蛋；避免多个 hook 同时重复拉同一组所有页（共享缓存/单飞可在 API 层做）。
- **写响应轻量化**：`POST egg-matching` 成功响应不再回传全部可见蛋（尤其 stock-sync 691 颗自有蛋）；返回 `{version, state(meta/不含eggs 或等价轻量), eggChanges?}`，具体补丁格式由实现定义，客户端 hook 将变更合并进本地聚合态，组件对外仍看到完整 `EggMatchingResponse`。需覆盖当前依赖 mutate 响应的全部路径（stock-sync、stock-backfill、label、publish/batch、accept/place/allocate/receive/remind、gift 等、409 自动重试与 `adoptHint`）；无变更/幂等空操作语义保持不 +version。旧客户端兼容策略在回执写明（新前端所有路径不得再调用旧全量 GET；旧接口可暂留作兼容并标注废弃，或返回明确升级提示，由 lead 认可）。
- **本地缓存**：`useEggMatching` 的 localStorage 缓存（如保留）需按新分页/版本处理，不得缓存/回放半份或旧版本混合的蛋；缓存超限兜底。
- **性能目标**：2507 蛋真实规模 + 10,000 蛋压测夹具下，meta、任一分页（limit=100）、stock-sync/backfill 单请求 Worker 侧 JS 工作量有界且本地基准显著低于 10ms 预算（目标 ≤7ms；线上由 lead 发版后 tail 实测）。

## 白名单
- 服务端：`functions/_lib/eggMatching.ts`、`eggGroupState.ts`、`collectionGroups.ts`（路由/查询参数）、`eggReminders.ts`、`eggPatrolStore.ts`（如需）、`functions/_lib/*` 相关测试；尽量不改 `util.ts`/其它路由；**不改 `functions/migrations`/`schema.sql`**
- 客户端：`src/api/eggMatching.ts` + `src/api/eggMatching.test.ts`、`src/ui/plan/useEggMatching.ts` + `.test.tsx`；`src/ui/plan/usePlanBadge.ts`、`src/ui/profile/useProfileTodos.ts`、`src/ui/useClaimedDemands.ts`、`src/ui/HomeDemandPlacements.tsx`（消费方适配）；`src/ui/plan/EggStockView.tsx`、`src/ui/plan/EggMatchingHub.tsx` 仅必要时最小改；`src/ui/plan/useManualPairs.ts`、`eggStoreView.ts` 若被响应形状影响可最小改并说明；相关 UI 测试（EggStockView/EggMatchingHub*.test、usePlanBadge/useProfileTodos/useClaimedDemands/HomeDemandPlacements 等现有测试）；可新增 pure helper/测试
- 设计/回执：`docs/方案/蛋仓分页分批读取-二期-2026-12-22.md`（先写阶段方案/接口契约再实现）、`docs/汇报/回执-蛋仓分页分批读取二期-2026-12-22.md`；不改验收/任务卡状态/现状/决策/待决策
- 可加本地规模基准 `tools/bench-egg-paged.mjs`。不改 `src/index.css`、其它页面、市场/货架/安卓壳/desktop、`package.json` 依赖（除必需先回报）

## 验收
- 逐条 `docs/验收/蛋仓分页分批读取二期-验收用例-2026-12-22.md`（AC-PAGE-01..07 / R1..R4）。
- 先方案/接口契约 + 先红后绿；`functions` 测试全绿 + `src/api/eggMatching.test.ts`、`useEggMatching.test.tsx`、相关消费方/页面测试全绿；`npx tsc -b` 0；`node tools/lint-copy.mjs` 新增 0；`node tools/check-gate.mjs code --task "egg-pages-impl" --strict`（以实际台账代号为准）。
- 回执 `--strict` 通过，含规模/基准、旧→新契约、滚动发布/旧客户端处理、回滚；只推分支，不部署/发版。

## 下一步
- 等 T-20261222-03 完成复核合入 test → lead 评估基线/接口现状 → 建 worktree `D:\roco-build\wt-egg-pages-1222`（分支 `feat/egg-paged-reading-2026-12-22`）→ 登记台账 → 启动独立可见实现会话。
- 会话：读卡/验收故障报告 → 写方案契约 → 红测试（分页/聚合/轮询/写补丁/兼容/规模）→ 实现 → 测试/基准 → 回执/push → 消息 lead。
- lead 复核 → 合 test → 按用户指令发测试/正式验证 CPU。

## 停止条件
需要改 D1 schema/migration、需要付费、需要改 UI 布局/新交互（须原型确认）、触及白名单外其它业务域、或发现现有客户端架构无法在不改变用户体验下聚合分页（先回报并给替代方案）→ 停并回报 lead。

## 流程摩擦
待回填

## lead 独立复核（2026-12-23 03:1x）
- 实现交付 `feat/egg-paged-reading-2026-12-22@174c1045`（clean、已 push；基线 `41e11c8f`，22 文件 +3808/-222）；回执 `docs/汇报/回执-蛋仓分页分批读取二期-2026-12-22.md` 过 `check-receipt --strict`（含 9 字段交接）。
- lead 在最新 test 上重放到 `review/egg-pages-2026-12-23@8248facd`（无冲突，含夜间/M3 未合基线差异仅 docs）独立复跑：`npm ci` exit 0；`tsc -b` exit 0；functions **20 files / 167 tests passed**；相关前端 9 文件 **110 passed**；全量前端 `--minWorkers=1 --maxWorkers=2` **321 passed / 3249 tests passed / 2 skipped**；`lint-copy` 存量 8 新增 0；`VITE_ANNOTATOR=1 npm run build` exit 0。
- 审阅要点：服务端 `?view=meta` / `/egg-matching/eggs` keyset+版本校验/旧结构回退/`?view=patch` 轻量补丁；旧默认 GET/POST 保留；客户端聚合/单飞/漂移重试/版本连续合并/新 localStorage 格式，消费方 `usePlanBadge`/`useClaimedDemands`/`useProfileTodos` 适配；未改 schema/migration/验收/UI 布局。**残余风险**：`stock-sync-patch-bulk691`/`resync691` 本地近似 JS 17.5/42.1ms 超 7ms（输入规模相关，回执已披露；非新增全组读），发测试/正式后需 tail 观察，若线上超限再另立优化；线上 CPU 未测。
- 代码复审通过；**未合 test、未部署**（按卡只推分支）。与已复核 M3 分支在 `functions/_lib/eggMatching.ts`、`src/api/eggMatching.ts` 有同文件改动，需集成解决（不自行拼代码；已让 T-04 会话在 `wt-integration-night-1223` 做联合分支，lead 复核后再由用户在晨间决定合并/测试发布）。
- **联合集成复核（03:29）**：T-04 原会话在 `D:\roco-build\wt-integration-night-1223` 完成 `integration/night-m3-pages-2026-12-23@84074046`（基于 M3/夜间 review `e12e50b4`，cherry-pick T-04 为 `3e11c4c6` + 集成回归测试 `4ac66935` + 集成回执 docs；已 push）。冲突仅 `functions/_lib/eggMatching.ts`（保留 M3 落库后 `syncDemandWatches` + T-04 `patchMode` 轻量响应/旧全量响应）、`src/api/eggMatching.ts`（保留 M3 budget/notify 校验 + T-04 `validEgg`）、`src/api/eggMatching.test.ts`（保留双方 imports/断言并适配新分页 mock）；`docs/会话台账.md` 保留双方行。集成回执 `docs/汇报/回执-夜间批M3与分页二期集成-2026-12-23.md` 过 check-receipt --strict。lead 独立复跑 `npm ci` 0、`tsc -b` 0、functions **23 files / 208 tests passed**、全量前端 `--minWorkers=1 --maxWorkers=2` **334 files / 3343 tests passed / 2 skipped**、`lint-copy` 新增 0、`VITE_ANNOTATOR=1 npm run build` 0；新增 `?view=patch` 下 M3 订阅同步回归测试通过。**仍未合 test/未部署/未迁移任何 D1；691 整组重同步本地 ≈42ms 残余风险原样保留，待用户授权发 test 后 tail 实测。**
- **合入与测试站（08:3x，用户 Q-06 明确接受 691 残余先 tail 观察）**：随联合集成分支合并 test `4f633e95` 并发测试站（CF `a2f7d0a4` / HK `ok-4f633e95`，bundle/hash/health 已回读，`回执-发测试站-2026-12-23c.md`）；**未发正式站**。已知残余仍在：691 整组重同步本地 ≈42ms（超 7ms）、691 新蛋首次 ≈17ms，常规 meta/page/常规写 ≤7ms；发 test 后需 tail `?view=meta`、`/eggs`、`?view=patch` 观察，超限再另派增量协议优化；不宣称线上已达标。
