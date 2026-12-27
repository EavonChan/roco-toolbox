---
id: T-20261223-01
title: 换蛋集市升级夜间批：M1+M2 核心 + 0积分免费赠送 + 交付信息/申诉/卖家信任
type: L
state: done
priority: P0
owner: lead
executor: market-night-1223（独立可见实现会话 session-7c6c607c-e9f9-46d5-bc28-b56cbe9c8f27；用户以唯一有额度的 opencode-go/deepseek-v4.1-flash 重启后完成并 push b1b4f425）
worktree: D:\roco-build\wt-market-night-1223
branch: feat/market-upgrade-night-2026-12-23
spec: docs/方案/换蛋集市升级方案-对标多多-2026-12-23.md
prototype: null（用户 2026-12-23 00:53 明确「这个方案派个夜间任务给他彻底跑完」；按已确认方案直接实现 UI，复用现有货架/买方 P1/设置组件与版式；不再等逐页原型确认，不重画既有已确认界面）
acceptance: docs/验收/换蛋集市升级-验收用例-2026-12-23.md
gate: [code, ui]
approval: "用户 2026-12-23 00:53：「这个方案派个夜间任务给他彻底跑完，你先看下朋友最新的PR，我打算做完这一期就推广工具箱了」；用户 2026-12-23 00:41 已选「加0积分免费赠送」，交付辅助指示复用现有悬浮窗/抓包持续采集"
created: 2026-12-23
updated: 2026-12-23（02:1x lead 复核 state=review）
next_check: 2026-12-23
---

# T-20261223-01 · 换蛋集市升级夜间批

## 一句话
用户要在推广工具箱前补齐换蛋集市短板，已批准整套方案并派夜间任务；**在独立分支把 M1 + M2 核心做完、测试透、留回执**，不是只写方案/原型，也不只做半批就停。

## 开工必读（按顺序）
1. `AGENTS.md`、`docs/项目记忆/开工包.md`（只取当前约束）、本任务卡。
2. 方案：`docs/方案/换蛋集市升级方案-对标多多-2026-12-23.md`（尤其 §2 真短板、§4.1–§4.4、§4.5、§5、§6、§7、§9）。
3. 验收：`docs/验收/换蛋集市升级-验收用例-2026-12-23.md`（实现方不得修改验收文件/断言）。
4. 决策：`docs/项目记忆/决策.md` 2026-12-23 条目；`docs/待决策.md` Q-20261223-01/02（已 closed）。
5. 现有基线：`src/ui/market/*`、`src/ui/plan/EggMatchingHub.tsx`、`src/ui/plan/EggDemandCard.tsx`、`functions/_lib/market/{store,http,tick,events}.ts`、`functions/schema.sql` 的 market 区块；不要重做货架 v4/买方 P1/放心买/积分账本。

## 工作区与边界
- 只用 `D:\roco-build\wt-market-night-1223`、分支 `feat/market-upgrade-night-2026-12-23`（从 `origin/test@1b624092` 开）；不要动 lead 工作区、其他 worktree、T-20261222-03/04 分支文件。
- 可以改 `src/`、`functions/`、对应测试；可以新增 migration 和本地测试；可以写 `docs/汇报/回执-换蛋集市升级夜间批-2026-12-23.md` 与 D0 报告；**不得改方案/验收/任务卡状态**。
- **不部署、不发版、不打包 APK、不碰生产 D1 / 线上配置 / 密钥 / QQ 机器人**；不改 `android-shell/` 原生代码；不动 `docs/采择记录.md`/PR。
- 不新增依赖；不收现金/不做充值提现/会员广告；不改既有 72h/48h 语义、积分账本既有付费单行为、旧 API 兼容。
- 遇到需要用户拍板的产品口径：按方案默认值做并在回执「未决」记一行；不要停下来等待（D0 真机样本除外，见下）。

## 夜间完成范围（按优先级顺序推进；全部要代码 + 测试 + 回执）

### A. 基础/数据/API（先做，给 UI 稳定契约）
1. **Schema/migration（additive，重复执行安全/有本地迁移测试）**：
   - `market_listings`：`note`（纯文本 ≤80，默认空）、`kind`（`points`/`free` 默认 `points`；约束 `points ⇒ price 1..999`、`free ⇒ price=0`；免费/付费类型不可通过改价互转）。
   - `market_orders`：`buyer_role`（必填非空，≤30）、`buyer_contact`（≤60）、`buyer_note`（≤100）、`listing_note`（下单时快照）、price 允许 0（现 `CHECK(price>0)` 必须迁移；可重建表或独立免费单表，方案要自洽并通过旧数据/约束测试）。
   - 新表：`market_ratings`（order_id PK，buyer_account_id、seller_account_id、rating good/neutral/bad、note≤60、created_at）、`market_seller_stats`（account_id PK，completed_count、rated_count、good_count、neutral_count、bad_count、cancelled_count、free_given_count、updated_at；或等价反规范化表，必须可验证与订单聚合一致）、`market_disputes`（order_id UNIQUE，opened_by、reason、statement≤200、status open/resolved_refund/resolved_release、created_at、resolved_at、resolver、resolution_note）、`market_price_stats`（按物种/近 30 天聚合，含 sample_count、min、max、median 或等价）、`market_seller_status`（account_id PK，available、expires_at、schedule_text、updated_at）、以及快捷交付备注/订单时间线需要的轻量存储（如 `market_order_notes`）。
   - 同步更新 `functions/schema.sql`；新增迁移文件命名如 `functions/migrations/2026-12-23-market-upgrade.sql`，不写/不改生产数据。
2. **服务端规则（`functions/_lib/market/*`）**：
   - 挂单 `POST /api/market/listings` 接受 `kind/note/price`（旧客户端只传 price 仍按 points 1..999）；`PATCH /api/market/listings/:id` 支持改 note/price（不能改 kind；free 不可改价、points 不可改 0）；列表/详情返回 `kind/note` 与卖家可信摘要（见下）；上架资格保持 `listingBlockedReason`。
   - 下单 `POST /api/market/orders` 接受 `buyerRole/buyerContact/buyerNote`；校验长度/必填；写订单快照（含当时 listing note）；只向买卖双方/管理员返回联系说明，公开 listing 响应绝不返回。
   - **0 积分免费赠送**：`kind='free'` 订单 `price=0`，下单/发货/确认/取消/72h 超时/48h 自动确认全链路都不写积分流水、不改 available/settling；仍复用原状态与幂等、单 active 挂单唯一锁。免费单限制：单账号最多 3 条 active 免费挂单、最多 2 笔进行中免费订单、不能领自己的免费单；超限返回明确错误码/文案。免费单不可评价、不计付费成交/好评率/历史成交价，完成时 `free_given_count +1`。
   - **评价**：仅 completed 且 `price>0` 的买家可评一次；重复/非买家/未完成/免费单拒绝；同一 D1 batch 写评价并更新 `market_seller_stats`（匿名展示，公开接口不露买家账号）。
   - **卖家信用/状态/价格参考公开读取**：列表/详情/卖家卡带 `sellerStats`（completedCount、ratedCount、goodCount/badCount、goodRate 或“暂无评价”、freeGivenCount）；卖家公开名片接口（如 `GET /api/market/sellers/:id`）；卖家设置可交付状态（如 `POST /api/market/seller/status` 自报、`expires_at` 2h 过期、可设常在时段文本）；价格参考接口或随 listing 返回近 30 天 completed 付费单聚合（样本少按方案显示，不露买卖双方）。读接口避免全表 JSON 聚合，运行测试覆盖。
   - **申诉/争议**：`POST /api/market/orders/:id/dispute`（仅该单买家，`shipped` 且无 open dispute；reason/statement 校验）；open dispute 期间 `tick` 跳过 48h 自动确认；买卖双方不能 confirm/cancel；小阿布新增 `market.dispute.opened`、`market.dispute.resolved` 事件（稳定 eventId）。管理员裁定走受保护服务函数/接口（建议 env `MARKET_ADMIN_TOKEN` 或复用现有 admin 模式；无 token 时 fail closed 403；**不得把管理员裁定暴露给普通登录用户**）：`resolved_refund` 用原取消退款路径（订单 cancelled、挂单回 active、如果非免费单退回积分；免费单只改状态/履约记录），`resolved_release` 用原确认结算路径（completed、挂单 sold、非免费单放款并更新付费成交统计）；两种都只成功一次、并发/重放不重复动钱，写审计 `resolver/resolution_note`。
   - **快捷交付备注**：卖家在订单上添加 ≤80 字备注（仅本单买卖双方可见，可多条或时间线）；触发通知事件不冒充 IM；免费单/付费单都适用。
   - **小阿布事件**：保留原五类；新增 dispute opened/resolved；按现有去重/绑定机制，不直接发 QQ，不碰生产。
3. **Domain 兼容**：`src/domain/market.ts` 保留旧纯函数测试兼容；新逻辑优先服务端权威，不在 UI 用本地账本算余额。

### B. 前端/UI（实现方案 §4.1–§4.4 的用户路径，复用既有组件）
4. **需求→集市匹配入口（U-01）**：`EggMatchingHub` 计划收集 open 需求卡显示「集市有 N 只符合 / 暂时没有符合的在售」；用已有 listings 快照 + 现有需求字段/规则匹配（物种/性格/体型/声音/绿窝；自己的上架/ordered/sold/cancelled 不计；字段缺失不误报）；点击进入集市自动应用对应筛选，可清除恢复全部；S0 无需求/无匹配正常。
5. **挂单交付说明**：货架 v4 上架/重新上架弹层支持可选 note≤80；批量上架沿用同一 note；在售卡详情/买家蛋详情展示；订单快照展示；不填不显示空话。
6. **下单交付信息卡**：`MarketBuyerP1` 购买确认弹层加入收蛋角色（必填≤30，可从本账号已有角色/快照选，S0 可手填）、联系说明（选填≤60）、给卖家留言（选填≤100）；本机记住上次；超长/空角色原位报错且不发起扣分下单。
7. **订单时间线/下一步**：买家/卖家订单卡统一 clear copy，明示 72h 未发货自动退、48h 自动确认、确认后积分给卖家；保留 settling 买家可直接确认的能力；展示完成/取消时间和买家收蛋信息。
8. **0 积分免费赠送 UI**：货架 v4 上架弹层可显式选「积分出售」/「免费赠送」；备货/在售卡与买方卡/详情/按钮显示「免费送 / 免费领取」；免费领取走同一确认弹层（填交付信息但不显示扣分）；在售/我的订单正常状态；不出现“0 分”被当成付费/积分不足；限制报错展示清楚。
9. **买家/卖家信任**：在售卡/蛋详情适度展示卖家成交/好评摘要（无评价显示「新卖家 · 暂无评价」，不显 0% 假数据；不改坏现有比较卡密度）；卖家名片（弹层或轻页，复用现有组件）；评价入口在已完成付费订单（好/一般/差+短评）；卖家「现在可交付」开关/常在时段（设置区/货架顶部均可，自报、2h 过期、不写成系统在线）；近期成交参考价展示在上架填价弹层与买家详情（样本少按方案；无数据不显示假图）。
10. **订单/争议/工作台**：我的订单顶部待办分组（待我送出/等买家确认/申诉）；每单显示买家收蛋角色/联系/留言与卖家快捷备注按钮（一键复制+记录）；买家在 shipped 期间可发起申诉填写原因/陈述，订单显示「争议中」；管理员裁定入口不做公开前端页面（服务端/受保护即可）；小阿布事件文案/数据结构对齐。
11. **不做的 UI**：游客只读（D-02）本轮不做；M3 到货提醒/预算不做；打赏/会员广告不做；缺口一键分流/一键发布看板集成可留 TODO，不阻塞本轮；不要新增底部大 tab、不要重画买方 P1 视觉体系。

### C. D0 静态核对（只做不阻塞的研究，动 Android 代码/打包明确不做）
12. 阅读 `android-shell` 现有 `CaptureVpnService`、`NativeDecodeHost`、`BattleOverlayController`、`src/pcap-decoder/tools/pcap-json-app/src/core.js` 与现有样本 pcap（仓库内可找到的 pcap；不要动 `D:\QQBot` 或用户文件）确认是否已有可解析赠蛋/离仓事件；写 `docs/汇报/D0-赠蛋离仓-静态核对-2026-12-23.md`：已有能力、缺什么、下一步真机测试方案。**没有真实样本就如实写「待用户真机测试号样本」，不得写代码/声称 D1/D2 完成**。

## 测试与验收命令
- 开工先安装依赖（pnpm/npm 按仓库 lockfile；不新增依赖）。每完成一子批跑相关 Vitest；最终至少：
  - `npx tsc -b`（或仓库约定的 `node node_modules/typescript/bin/tsc -b`）exit 0
  - 相关前端 Vitest（新增/受影响的 market、plan/EggMatchingHub、domain market 等）全绿
  - `npx vitest run --config vitest.functions.config.ts`（market 相关及全量 functions 如可行）全绿
  - `node tools/lint-copy.mjs` 新增文案 0 违规
  - 如可跑页面级/构建：`npm run build` exit 0；Playwright 若环境不可用，在回执写明确实原因与替代证据
- 验收文档 `docs/验收/换蛋集市升级-验收用例-2026-12-23.md` 的 AC-01–AC-19 必须逐条有对应测试或证据；AC-20 只记录边界（D1/D2 未做）。不修改验收断言来变绿。

## 交付/回执（完成或中止都要落盘）
- 在分支上按批次提交（建议 backend/schema、frontend UI、tests/evidence 分开），push `origin feat/market-upgrade-night-2026-12-23`（拿不到凭据就 commit 并在回执写明）。
- 写 `docs/汇报/回执-换蛋集市升级夜间批-2026-12-23.md`，过 `node tools/check-receipt.mjs`（含 `## 交接` 9 字段）；写清：做了什么、AC 映射、实际测试输出、没做什么/遗留、风险、下一步、未决、证据路径。回执 task_id 写 T-20261223-01。
- 不要改任务卡 `state`（lead 维护）；完成后用会话回复/消息通知 lead 3 条结论。

## 停止条件（仅这些情况停下）
- 必须部署/打包/改生产数据/删除覆盖现有数据；
- 必须破坏现有已确认口径或改验收断言；
- D0 需要用户真机样本（把其余项做完后，单列 D0 为待用户输入即可，不要卡住其他实现）；
- 依赖/环境损坏且无法在本机解决。

## 夜间实现交付（2026-12-23 01:57，market-night-1223）
- 分支 `feat/market-upgrade-night-2026-12-23`，HEAD `b1b4f425`，5 commits：`17860ed9` schema/服务端、`6d38998f` 共享模型/订单UI/D0、`493a686b` 买家/卖家/需求匹配UI、`97518c8e` 匹配入口页面测试、`b1b4f425` 回执；工作区干净、已 push。
- 回执 `docs/汇报/回执-换蛋集市升级夜间批-2026-12-23.md` 过 `check-receipt --strict`；D0 报告 `docs/汇报/D0-赠蛋离仓-静态核对-2026-12-23.md` 明确现有代码/样本无赠蛋离仓接收方事件，待用户真机 full 样本才评估 D1/D2。

## lead 独立复核（2026-12-23 02:0x）
- 独立复核树 `D:\roco-build\wt-market-night-review-1223`，分支 `review/market-night-2026-12-23`（从最新 test `bd7d0f08` 重放夜间 5 提交，得 `43b4ec70`）：源码仅 `src/ui/market/MarketBuyerP1.css` 1 处与朋友材质链响应式块冲突，人工合并保留**两边**（朋友 ≥640px 响应式块 + 夜间新增免费/信任/交付/名片样式），其余源码无冲突；未改验收/断言。
- 独立复跑（最新 test + 朋友链 + T-03 + 夜间批合并树）：`tsc -b` exit 0；functions **20 files / 177 tests passed**（含 T-03 新增 1 文件10例 + 夜间 upgrade 24 例等）；market/需求相关前端 **26 files / 247 passed**；全量前端 `--minWorkers=1 --maxWorkers=2` **326 files / 3283 tests passed / 2 skipped**；`lint-copy` 新增 0；`VITE_ANNOTATOR=1 npm run build` exit 0。
- 代码审阅要点：migration `2026-12-23-market-upgrade.sql` 为重建 `market_orders`/`market_listings` + 7 新表 + 回填统计，SQLite 不支持重复直接 exec，必须经 `applyMarketUpgrade` 守卫且首次需备份；`tests/upgrade.test.ts` 覆盖旧库升级与重复守卫；**未对任何远程 D1 执行迁移**。新服务端 `MARKET_ADMIN_TOKEN` 未配置时管理员争议裁定 403 fail-closed（待部署时配置）。D0 只读报告、D1/D2 未实现（D1 需真机样本+新 APK 授权），M3 需求提醒/缺口分流/批量定价辅助等未做。未发现阻塞合入的代码缺陷；**按用户「夜间任务可以明天再合」，本夜不合并 test、不部署**，留待晨间/用户清醒后合并。
- 结论：**review 通过（待明早合并/发 test）**；已在 `docs/待决策.md` 登记 D0 真机样本（Q-20261223-04）与共享 D1 迁移授权（Q-20261223-05）。
- **合入与测试站（2026-12-23 08:3x，用户 Q-05/Q-06 授权后）**：夜间批 5 提交已随联合集成 `integration/night-m3-pages-2026-12-23@84074046` 合并入 test `4f633e95`（docs 冲突取最新 test，源码一致）；共享 D1 已先备份（`D:\roco-build\d1-backups\roco-toolbox-db-pre-20261223.sql.gz` + time-travel bookmark）再执行 `2026-12-23-market-upgrade.sql`（exit 0，旧 5 挂单/2 订单保留、市场表 11 张）；CF test deployment `a2f7d0a4`（bundle `index-DZabOEkP.js` 1,520,020 B）/ HK `/test/` `ok-4f633e95`（bundle `index-C24sIbWX.js` 1,520,092 B）回读 bytes/hash 一致、health 200；回执 `docs/汇报/回执-发测试站-2026-12-23c.md`。M1/M2 与 0 积分免费赠送已发测试站；D0 静态报告完成，**D1/D2 仍待用户 Q-04 真机样本**；未发正式站、不打包。
