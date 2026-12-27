---
id: T-20261222-03
title: 正式服 P0：免费 Workers 10ms CPU 内优化 egg-matching 读取与 stock-sync/backfill 写入
type: M
state: done
priority: P0
owner: lead
executor: egg-cpu-opt（独立可见实现会话 session-c14e6cc5-b467-4697-bea2-d82538c2d115）
worktree: D:\roco-build\wt-egg-cpu-1222
branch: hotfix/egg-cpu-free-tier-2026-12-22
spec: docs/汇报/故障-正式服换蛋CPU超限-2026-12-22.md
prototype: null
acceptance: docs/验收/正式服换蛋CPU优化-验收用例-2026-12-22.md
gate: [code]
approval: "用户 2026-12-22 22:2x 报正式服故障；22:3x 面对升级选项回复「不付费该怎么优化呢，是什么导致了CPU限额呢？」= 不升级付费，走免费计划内优化"
created: 2026-12-22
updated: 2026-12-23
next_check: 2026-12-23
---

# T-20261222-03 · 正式服换蛋/蛋仓 503：免费 10ms CPU 限额下优化

## 背景与根因（已实测，见故障报告）
- 用户：「正式服一直在报错蛋仓同步失败，换蛋服务暂不可用」。
- Cloudflare Workers Free：每次 invocation **10ms CPU**（不是 wall time）；D1 读写等待不算 Worker CPU；超限被平台直接终止 → 503，客户端显示「换蛋服务暂不可用」→「蛋仓同步失败：…」。
- 生产 tail 正式部署 `84cfecf0`（源 810fad7b）：18 次调用 12 次 `exceededCpu` 503；`GET /api/collection-groups/:id/egg-matching` 11 次（cpu=10/15，wall 235–312ms）、`POST /api/egg-bot/tick` 1 次（cpu=19）；`GET .../version` 正常 200（cpu=4–6ms）。
- 数据不是损坏/缺表：`egg_matching_group_eggs` 等齐全；主群 `19445fa2-4f94-4c3f-894f-d0b34f3893a2` 2507 蛋（data_json 合计 1,466,544 B，最大单蛋 1146 B），全库 2968 蛋，meta 最大 273,153 B；单账号最多 691 蛋，listed available 共 64。
- 前次正式 9839127 与现 810fad7b 的 `functions/` diff 为空：不是 T-25 回归；是数据增长让热点超过 10ms。
- 当前热点代码：`functions/_lib/eggMatching.ts` 的 `readState`（`loadGroupState` 贪心读整个 group 全部蛋行 + 每行 JSON.parse）→ `visibleState` 过滤 2507 → JSON.stringify 整份响应；`stock-sync` 经 `writeStockSyncMerge` → `applyEggAction` 对整份 state 做 **structuredClone(2507 蛋)** → `planGroupStateSave` 对全部 2510 蛋逐颗 JSON.stringify 做 diff/ord；`egg-bot/tick` 另属巡查链路，不在本卡首轮范围。

## 目标（首轮，恢复用户可见正式站）
在不改 API 契约/数据格式、不改数据库 schema（优先零 migration）/不付费的前提下，把正式站：
1. `GET /api/collection-groups/:id/egg-matching`
2. `POST /api/collection-groups/:id/egg-matching` 的 `stock-sync` / `stock-backfill`
的 Worker JS CPU 从 >10ms 降到 **稳定 <10ms（目标留余量 ≤7ms）**，响应与副作用与现行为等价。先恢复蛋仓同步/标注/换蛋读取与库存写入。
（`/api/egg-bot/tick` 及巡查写库是另一条重链路；若首轮优化后有余力并确认同根因可顺手优化，否则回执列出热点供另立 T-04，不阻塞本卡验收。）

## 非目标
不购买/不切付费套餐；不改客户端 `src/ui`/`src/api` 行为（除非先回报 lead，优先服务端保持契约）；不改其它 action 的语义（publish/accept/place/allocate/receive/remind/gift…仍走原路径原测试）；不改 `eggMatching.test.ts` 等既有正确性断言来放水；不删减/伪造蛋数据、不隐藏数据；不做 D1 migration/schema 改动（若确需加索引先停并回报）；不部署/发版/打包；不碰 T-20261222-01/02 的 android-shell 或 eggStoreView 白名单。

## 白名单
- `functions/_lib/eggMatching.ts`
- `functions/_lib/eggGroupState.ts`（可加稀疏读取/按账号读/轻量写 helper；保持现有 loadGroupState/saveGroupState 全量语义不坏）
- `functions/_lib/eggReminders.ts`、`functions/_lib/eggPatrolStore.ts`（仅读路径小优化，如必要；改动最小）
- `functions/_lib/collectionGroups.ts`（仅当路由需传入 viewer 参数/选择轻量读函数；尽量不改路由契约）
- `src/shared/eggWorkflow.ts`（仅当需要抽出纯函数供 stock-sync/backfill 子集应用复用，且 `applyEggAction` 对外行为/测试逐字保持；不得改变规则）
- 测试：`functions/_lib/eggMatching.test.ts`、`eggGroupState.test.ts`、`collectionGroupsStore.eggState.test.ts`、`functions/_lib/eggReminders.test.ts`、`functions/_lib/eggPatrolStock.test.ts`（如受影响）、`src/shared/eggWorkflow*.test.ts`；可新增 `functions/_lib/*.test.ts`（性能/等价测试）
- 回执 `docs/汇报/回执-正式服换蛋CPU优化-2026-12-22.md`；可选 `tools/bench-egg-sync-cpu.mjs`（只读基准，不部署）
- 不改验收、任务卡状态、现状/决策/待决策；不改 `src/ui/NativeCollectorPanel*`、`eggStoreView*`、`functions/migrations`、`wrangler.toml`、`package.json`

## 已定决策
- 用户不付费 → 只走免费计划内优化；不得以「升级就好」为由跳过；也不得把问题留到以后。
- 首轮范围 = egg-matching 读（GET）+ 库存写（stock-sync/stock-backfill）；tick 另议但需在回执给热点清单。
- 不牺牲正确性：stock-sync 的保留/覆盖规则（manual 标注保护、status/kind/provenance/listed/autoListEligible/missingFromCapture/complete/home 双侧水印、同实例去重、autoListStock 等）必须与整份 applyEggAction 等价；用「旧实现 vs 新实现」随机/全量等价测试证明，并保留原测试。
- API 返回体与可见性不变：`visibleState` 仍只给本人蛋 + 其他成员 listed&available 的蛋、本人相关 demands/trades/lines/legacyHistory/gifts/chances/orders/watermarks、patrol/reminders 同结构；不得多给未公开蛋/他人私有字段。
- 先红后绿/先测后改；基线 origin/test@7b87a9fe（含故障文档）；只 push 分支 `hotfix/egg-cpu-free-tier-2026-12-22`，不合并/不部署；lead 复核后在用户授权发版时再上线，并由 lead 用 test/正式 tail `cpuTime` 验证。

## 建议方向（实现可选更优方案，但须满足验收）
1. **GET 轻读**：不要把整组 2507 颗蛋读进 Worker。meta 单独读（`includeEggs:false` 思路）；蛋行用 SQL 只取可见集（SQLite 侧用 `json_extract(data_json,'$.status')`/`$.listed` 等过滤，D1 服务端开销不计 Worker CPU）或等价的「raw data_json」路径；避免对每颗蛋 parse 后再 stringify；`visibleState` 只处理可见集；reminders 查表结果建 Map 避免 O(trades×rows)。
2. **库存写轻路径**：stock-sync/stock-backfill 不加载/不 structuredClone 全组蛋、不逐颗 stringify 全部 2507 蛋。用 meta（无蛋）+ 仅 `account_id=actor`（且该 key 的）现有蛋行执行与 `applyEggAction` 完全相同的子集规则；只对变更/新增/删除的蛋行生成 upsert/delete；meta 更新仍然 `WHERE version=?` CAS + `mutation_id` 围栏、保留现有重试/409 SYNC_BUSY/空操作不 +version 语义；`stock-backfill` 只改指定账号+key 的 obtainedAt。抽出的纯逻辑须与原 applyEggAction 两边跑等价测试。
3. **读响应装配**：eggs 可用已解析的可见对象/或 raw JSON 拼接控制 stringify 成本；meta 过滤沿用 `visibleState` 规则且不改变字段；确保 JSON 字段顺序/undefined 语义与旧响应等价（测试比较 parsed deep equal）。
4. **兜底**：若完成上述后 GET 在 691 蛋账号仍可能接近 10ms，继续找热点（如两次 state parse、reminders、冗余 JSON.parse/stringify）；如实回执数据。实在需拆接口再停并回报 lead，不擅自改客户端。

## 验收
- 逐条 `docs/验收/正式服换蛋CPU优化-验收用例-2026-12-22.md`（AC-CPU-01..07 / R1..R4）。
- 先红后绿：新增生产规模夹具测试/基准在基线上显示旧路径「会读取/克隆全组 2507 蛋」或超预算，修后通过；既有 `functions` 测试（至少 eggMatching/eggGroupState/collectionGroupsStore.eggState/eggReminders/相关）全绿；如有改 `src/shared/eggWorkflow.ts`：相关 `src/shared` 测试 + `npx tsc -b`；`node tools/lint-copy.mjs` 新增 0；`node tools/check-gate.mjs code --task "egg-cpu-opt" --strict`。
- 回执 `docs/汇报/回执-正式服换蛋CPU优化-2026-12-22.md` 过 `--strict`，含 `## 交接`、改前/改后热点证据（命令+输出，含本地微基准与调用/数据规模证明；不谎称线上 CPU 已测——线上由 lead 发版后 tail 验证）、未做/风险/回滚。

## 下一步
- 已派（2026-12-22 22:3x）：worktree `D:\roco-build\wt-egg-cpu-1222`（基线 `origin/test@0b4799ac`），独立可见实现会话 `session-c14e6cc5-b467-4697-bea2-d82538c2d115`；code gate exit 0。
- 会话：读卡/验收/故障报告 → 写等价/规模基准红 → 实现轻读/轻写 → 全相关测试/基准 → 回执/push 分支 → 消息 lead。
- lead：复核 diff/测试/等价性 →（等用户明确授权发版）合 release 构建部署正式并 tail 验证 CPU/回读；未授权前只交付分支。

## 停止条件
必须改 DB schema/migration、必须改客户端契约/UI、需付费、需删除/覆盖线上数据、发现是平台账号策略问题无法用代码解决、或改动超出白名单 → 停并回报 lead。

## 流程摩擦
实现回填见 `docs/汇报/回执-正式服换蛋CPU优化-2026-12-22.md`（基线内存 SQLite 对照、D1/JS 粗拆分、原 stock 路由未 await 修复）。lead 复核：见下。

## lead 复核与测试站（2026-12-23 01:5x）
- 实现分支 `hotfix/egg-cpu-free-tier-2026-12-22@7431b450` 已重放到当时最新 `origin/test@7c53810c` 得 `4e254c52`（源码无冲突，仅 docs 追加）；独立复核改动在 `eggGroupState.ts`/`eggMatching.ts`/`eggReminders.ts`/`eggPatrolStore.ts`/`eggWorkflow.ts`，对外契约保持，legacy/异常回退旧全量路径。
- lead 独立复跑（集成树 `wt-egg-cpu-merge-1223`）：`tsc -b` exit 0；`functions` 全套 19 files / 153 passed；`src/shared/egg*.test.ts` 12 files / 179 passed；全量前端 `--minWorkers=1 --maxWorkers=2` 320 files / 3226 tests passed / 2 skipped；`lint-copy` 新增 0；`git diff --check` 通过；`check-receipt --strict` 通过。
- 已按用户 2026-12-23 01:14「连同之前我发现 bug 一起发到 test」授权把本修复合入 test 并发布测试站（仅 test；不碰正式站/生产/APK）。**正式站尚未发布、CPU 未线上验证**；需用户清醒后明确授权正式发版，再用 tail 验证 `cpuTime/outcome` 与 503。
- 未做：`/api/egg-bot/tick`/巡查写链路仍为全量，回执列热点，另立 T-04；未改 DB schema/客户端契约。

## 正式站发布（2026-12-23 08:4x，用户 Q-03 授权）
- 用户 08:26 对 Q-03 明确答复「发，我昨晚上不是授权你了吗？…」→ 仅将 T-03 合入正式线：`origin/release` `1349a93b` → `6f40c1da072aa1bd4a4feb6a969cd622d4c4f09c`（`release-20261223-t03` cherry-pick `7431b450`；不含夜间批/M3/T-04/朋友链/T-01/T-02）。
- release worktree 全量验证：tsc 0、functions 19/153、全量前端 305/2984 /2 skipped、lint 新增 0；生产构建（无 annotator）`dist/assets/index-B39SsRPd.js` 1,412,868 B sha256 `09b4bb522db13cc988e909c0e79ef671df9c4cc6fc9bb4e93d1dc13033f6f7f0`；gate `--branch main --expect-commit 6f40c1da... --receipt ...` 与 dry-run 通过；CF production deployment `a068f986-eecd-4a02-93ad-925bf6813a54`。CF `https://roco-toolbox.pages.dev/` + HK `https://xbzs.fun/` 回读同引用 `index-B39SsRPd.js`、bytes/hash 与本地一致、health 200；`/android/version.json`/`version-18.json` 仍 1.6.4(49) 未动；未打包 APK/PC、未改清单/下载站；回执 `docs/汇报/回执-正式站发版-2026-12-23-T03.md`。
- **线上验证状态**：发布后对 deployment `a068f986-eecd-4a02-93ad-925bf6813a54` 进行只读 tail，已捕获 bot `POST /api/egg-bot/tick`（cpuTime 14–23ms，outcome ok，200）、`/api/egg-bot/claim`（2–9ms ok）及 `/api/health`/401 探针（1–4ms ok），**截至 08:47 尚无真实 `GET /api/egg-matching` 或 stock-sync 请求样本；不预先宣称 CPU/503 已恢复**，任务卡保持 `state=review`，待 tail/用户实测补齐；若后续出现 exceededCpu/503，按回执回滚目标 `84cfecf0`（`index-ClYDkwEH.js`）处理并回报。
- **tail 真实样本（08:50–08:53 第二轮）**：正式站 55 次 invocation 全部 HTTP 200、outcome=ok，无 exceededCpu/503；其中真实用户 `GET /api/collection-groups/<id>/egg-matching` ×5 均 200/ok，cpuTime **27/28/16/22/17 ms**（高于 <10ms 目标/本地≤7ms；但不再被 CPU 超限截断，已恢复可用）；tick×2 cpu16/12ms ok、claim×1 cpu3 ok；detail/version/demands/tasks/manual-pairs/market listings/orders/points/ledger/event 等 44 次均 200/ok。首轮 14 次 + 第二轮 55 次 = 正式 69 次全 ok；test tail 3 次全 ok。回执 `docs/汇报/回执-正式站发版-2026-12-23-T03.md`。**结论：503 现象本轮未见、读取可用；CPU <10ms 目标未达，T-03 卡保持 review，不宣称根治**；后续优化方向：上线 test 已验证的 T-04 分页/轻量写（需另行授权正式发布）或继续优化读路径；tick 仍为全量热点。

> 2026-12-27 经用户确认归档收口（对应代码均已合入测试/正式分支）。
