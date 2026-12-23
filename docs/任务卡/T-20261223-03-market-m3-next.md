---
id: T-20261223-03
title: 换蛋集市 M3 下一环节：需求到货/降价小阿布提醒（含预算）+ 缺口一键分流 + 批量定价参考
type: L
state: done
priority: P1
owner: lead
executor: market-m3-night（独立可见实现会话 session-25a54fa9-7569-4d54-9770-128a497da316；opencode-go/deepseek-v4.1-flash @ max；2026-12-23 02:1x delivered/accepted）
worktree: D:\roco-build\wt-market-m3-1223
branch: feat/market-m3-2026-12-23
spec: docs/方案/换蛋集市升级方案-对标多多-2026-12-23.md
prototype: null（用户 2026-12-23 01:14 授权夜间任务完成后自动开启下一环节；沿用现有市场/看板组件，不重画已确认界面，不新增底部大 tab）
acceptance: docs/验收/换蛋集市M3-下一环节-验收用例-2026-12-23.md
gate: [code]
approval: "用户 2026-12-23 01:14：「在夜间任务跑完后，开启换蛋集市计划内的下一环节的任务，除非有阻塞性的需要我决策的内容，不然你把这些内容都跑完」；D1/D2 真机协议仍属用户输入阻塞项，不属本卡"
created: 2026-12-23
updated: 2026-12-23
next_check: 2026-12-23
---

# T-20261223-03 · 换蛋集市 M3 下一环节（夜间续跑）

## 基调与基线
- 夜间批 T-20261223-01 已交付并 review 通过（`review/market-night-2026-12-23@43b4ec70`，含朋友材质链 + T-03 + 夜间 M1/M2）；按用户「夜间任务可以明天再合」，lead 明早统一合并/发 test。本卡从该 review 分支叠做，**只提交分支，不合并 test、不部署、不碰 D1/生产/APK**。
- 工作区 `D:\roco-build\wt-market-m3-1223`（从 `review/market-night-2026-12-23` 建）；先 `npm ci`。
- 必读：`AGENTS.md`、本卡、验收、方案 `docs/方案/换蛋集市升级方案-对标多多-2026-12-23.md`（§4.1 ③、§4.2 ⑧、§5 M3、§6/§7）、夜间回执 `docs/汇报/回执-换蛋集市升级夜间批-2026-12-23.md`、D0 报告 `docs/汇报/D0-赠蛋离仓-静态核对-2026-12-23.md`、现有 `src/ui/market/marketDemandMatch.ts`、`src/ui/plan/EggMatchingHub.tsx`、`ShelfV4.tsx`、`functions/_lib/market/{store,http,tick,events}.ts` 及 `src/shared/collectionGroups.ts`/`eggMatching.ts`（需求模型）。
- **不做什么**：D1/D2（真机样本/APK 未授权）、打赏/会员广告、游客只读（等 T-20261222-04 分页/CPU 观察；D-02 另议）、不新建微信/QQ 即时聊天、不直接向 QQ 发消息（只写现有事件表/桥接，由小阿布消费）、不改已确认的买方 P1/货架 v4 版式、不部署、不改生产 D1/共享库、不改 schema 已有 night 表的重建（仅允许 additive 新表/索引/列；需要改已有表约束时停下回报）。

## 本轮必须做完（代码+测试+回执）
### A. 需求到货/降价小阿布提醒（含预算）
1. 需求模型（`EggDemand`/分享同步/UI 编辑器）增加可选 `budgetPoints`（0–999 整数，0=只接受免费赠送，可空）与 `notifyEnabled`（默认 false；已有需求缺省不影响旧数据/旧客户端）。只有本人 open 需求可开启；UI 在需求编辑器提供预算/到货提醒开关与说明。
2. 服务端订阅/匹配（新表如 `market_demand_watches` 或等价，additive；不得全表扫描）：当**新挂单上架**或**价格下调/改价到预算内**时，匹配符合以下全部条件的 open 且 notifyEnabled 需求：物种一致、性格/体型/声音/绿窝条件按现有需求匹配口径、价格≤预算（若有；0 只匹配 free）；排除该需求人自己的挂单、非 active/非可买、已售/下架。缺字段不得误报。
3. 命中后写一条提醒事件/记录，给需求人（通过现有小阿布事件表/桥接或站内向导；不要直接调 QQ API），带需求物种、挂单摘要与价格，**不暴露卖家/买家隐私以外信息**（只用公开挂单信息）；同一需求对同一挂单同一价格档只提醒一次（eventId 稳定去重）；每日每账号提醒上限（默认 ≤20，可常量配置）；需求编辑/撤回/关闭通知/成交后不再提醒；预算/通知关闭立即停。挂单被买走/下架/改价超出预算不影响已经生成的站内提醒，但未发送的应重查有效性或按现有 outbox 语义说明。
4. 处理性能：listing 创建/改价路径里只按物种/索引查相关 watches（限额/分批），不扫全部用户需求/全表 JSON；事件生成失败不得阻断挂单主流程（可 best-effort 或同事务失败可回滚，需在回执说明）；新迁移可重复执行守卫测试；现有免费/付费交易/账本/评价/争议行为不回归。
### B. 缺口一键分流（看板/需求→集市）
5. 在我们的缺口/配窝卡片与计划收集入口中，提供「去集市看这只」/「发布想收」两个出口（复用现有导航/Button；不新增底部 tab）：点击「去集市看这只」切到换蛋→集市并带物种/蛋名条件（可清除恢复全部；无在售显示现有空态，不伪造结果，不自动购买）；「发布想收」打开现有需求编辑器，预填物种（其他条件留空或当前配窝结论可带入），不改用户已有需求；从无缺口空态不显示。
6. 与已有需求匹配入口协调：不去掉夜间已做的 open 需求卡匹配摘要；不改变「自己配不了才建议买」的产品逻辑（有可配方案不强制导购）；多号场景下分清当前角色/账号，跳转保持现有账号作用域。
### C. 批量/定价辅助（M3 ⑭ 可落地部分）
7. 在货架 v4 批量上架弹层/批量定价处展示同种「近期成交参考」（复用夜间 `market_price_stats`/接口：近30天 completed 付费单；样本<3 显示「近期成交少，仅供参考」；无数据「暂无成交」；同时展示当前在售最低价/区间（若已有接口/数据可推导））——参考信息只帮助卖家填价，不自动改价/不预填覆盖用户输入（除非用户点使用参考价，需明确可撤销）；不泄露买家/其他卖家身份。
8. 免费/付费批量上架保持现有不混选口径；若本轮有余力可让参考价同时显示在单颗上架弹层（夜间已有则复用不重做）；补 UI/模型测试覆盖无数据/低样本/有数据。
### D. 文档与回执
9. 写 `docs/汇报/回执-换蛋集市M3-下一环节-2026-12-23.md`，过 `node tools/check-receipt.mjs --strict`（含 `## 交接` 9 字段），逐条映射验收 AC-M3-01..AC-M3-08，列真实命令/测试输出、未做/默认决策/风险/下一步。不改任务卡状态/验收/方案。

## 验收命令
- `npx tsc -b` exit 0
- 新增/受影响的 functions 测试（相关单文件 + `vitest run --config vitest.functions.config.ts` 全量需全绿，注意用 `--minWorkers=1 --maxWorkers=2` 或等价稳定并发）
- 受影响前端/页面级 Vitest 全绿；全量前端如可行用 `--minWorkers=1 --maxWorkers=2` 跑一次；`node tools/lint-copy.mjs` 新增 0；`VITE_ANNOTATOR=1 npm run build` exit 0
- 不修改验收断言行；不部署/不打包/不碰生产/不改共享 D1。

## 停止条件
必须部署/打包/改生产 D1/删除数据/改验收断言/需要用户拍板（如 D1 真机协议、商业规则）→ 停并写清；其余按方案默认做，不因小问题停。

## lead 独立复核（2026-12-23 03:1x）
- 实现交付 `feat/market-m3-2026-12-23@e12e50b4`（代码 `fead844f` + 回执 docs；clean、已 push；基于夜间 review `008ab406`）；回执 `docs/汇报/回执-换蛋集市M3-下一环节-2026-12-23.md` 过 `check-receipt --strict`（9 字段交接）；验收映射 AC-M3-01..08 均有测试/证据。
- lead 独立在原分支（不改代码）重装依赖复跑：`tsc -b` exit 0；functions **22 files / 193 tests passed**；M3 相关前端 10 文件 **121 passed**；全量前端 `--minWorkers=1 --maxWorkers=2` **333 passed / 3320 tests passed / 2 skipped**；`lint-copy` 存量 8 新增 0；`VITE_ANNOTATOR=1 npm run build` exit 0。
- 审阅要点：新迁移 `2026-12-23-market-m3.sql` 纯 additive 两表+索引；`demandWatch.ts` 仅 `?` 绑定 SQL/索引+LIMIT 200/稳定 eventId/日上限20/北京日/best-effort 不阻断；`notifyDemandWatchesForListing` 只在新上架和严格降价调用；站内提醒仅本人、摘要不含卖家账号；事件写入现有通知 outbox 并带重查有效性；旧需求缺字段兼容；未改验收/方案/夜间已有表；测试含反向断言（预算/自己的挂单/停用/关闭/超限/去重/隐私）。**待外部集成**：QQ/小阿布仓库对 `market.demand.match` 新 kind 的消费不在本仓库；`docs/会话台账.md` 仅登记 1 行。
- 代码复核通过；**未合 test、未部署、未迁移共享 D1**（等 Q-20261223-05 授权与晨间集成）。与 T-04 分页二期同改 `functions/_lib/eggMatching.ts`/`src/api/eggMatching.ts`，已发联合集成分支任务；集成通过前不直接合并任一重叠源文件。
- **联合集成复核（03:29）**：与 T-04 合入 `integration/night-m3-pages-2026-12-23@84074046`（T-04 原会话执行冲突合并，代码 `3e11c4c6` + 集成回归测试 `4ac66935`）；M3 语义保留：服务端写库成功先 `syncDemandWatches` 再走新版/旧版响应；客户端 `validState` 保留 budgetPoints/notifyEnabled 校验同时采用 T-04 `validEgg`；M3 API 测试适配新 meta/page 契约且断言保持；台账保留 `market-m3` 与 `egg-pages-impl` 两行。lead 独立复核通过（tsc 0、functions 23/208、全量前端 334/3343、lint 新增 0、build 0）；集成回执 `docs/汇报/回执-夜间批M3与分页二期集成-2026-12-23.md` strict 通过。**仍未合 test/未部署/未执行 `2026-12-23-market-upgrade.sql` 或 `2026-12-23-market-m3.sql`/未打包**；M3 站内提醒已测，但外部 QQ 机器人侧消费新 event kind 未验证；待用户授权后再按 runbook 执行。
- **合入与测试站（08:3x，用户 Q-05/Q-06 授权选 A）**：共享 D1 已先备份并执行夜间升级 + `2026-12-23-market-m3.sql`（exit 0，新增 `market_demand_watches`/`market_demand_alerts` 均存在，市场表 11 张，旧行保留）；随 test `4f633e95` 发布 CF test `a2f7d0a4`（bundle `index-DZabOEkP.js`）/HK `ok-4f633e95`（bundle `index-C24sIbWX.js`），两站回读 bytes/hash 一致、health 200（`回执-发测试站-2026-12-23c.md`）。M3 站内提醒/缺口分流/定价参考代码已在 test；外部 QQ 小阿布消费 `market.demand.match` 新 kind 未验证（站内提醒不依赖外部机器人）；**不把 M3 发正式站**。任务完成，线上提醒观察继续。
