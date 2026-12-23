---
id: T-20261223-05
title: 换蛋集市后续：免费赠送服务端频控（防短时频繁上架/取消/领赠）
type: M
state: review
priority: P2
owner: lead
executor: market-free-guard（独立子代理，opencode-go/deepseek-v4.1-flash）
worktree: D:\roco-build\wt-market-free-guard-1223
branch: feat/market-free-guard-2026-12-23
spec: docs/方案/换蛋集市升级方案-对标多多-2026-12-23.md §4.2⓯ 防刷/防占单
prototype: null（纯服务端，无新增/改版界面）
acceptance: docs/验收/集市免费赠送频控-验收用例-2026-12-23.md
gate: [code]
approval: "用户 2026-12-23 23:25「你继续换蛋集市后续的完善吧」；仅开分支实现与测试，不合并/不部署/不迁移/不打包"
created: 2026-12-23
updated: 2026-12-23
next_check: 2026-12-23
---

# T-20261223-05 · 免费赠送服务端频控

## 目标（用户得到什么）

补齐已拍板的免费赠送防刷规则：在现有「同时 3 条 active 免费挂单 / 同时 2 笔进行中免费订单 / 不能领取自己的免费单」之上，增加**按账号的服务端频控**，防止同一账号短时间反复上架下架或频繁免费下单/取消占位；正常免费赠送、付费积分交易与既有所有上限保持原行为。纯后端，无可见改版；不新增表/迁移（复用现有 `rate_limits`）。

## 非目标 / 边界

- 不改 `schema.sql`/不新增 migration/不碰共享 D1/不部署/不打包/不改 APK/不改 UI/不新增依赖。
- 不改付费单价格（1–999）、免费单全链路零积分、评价/信用/成交统计口径；不改管理员裁定接口。
- 不做“换号/多账号团伙”识别或自动封禁（仅按账号频控 + 保留操作记录人工复核）；不实现卖家侧需求热度/游客只读，另评估。

## 已定规则（按方案“具体阈值实现前按成本定”，lead 定，可逆）

- 免费赠送只有操作用户自己的账号进入频控，**不因别人来领自己的免费单而消耗卖家/被领者额度**（防恶意刷别人额度）。
- **免费上架**（`createListing` 且 `kind='free'`，通过输入/基础校验后、实际 INSERT 前）：每账号自然小时最多 **6 次**、北京时间自然日最多 **20 次**（仅统计免费上架尝试；付费上架不计）。
- **免费领取下单**（`placeOrder` 且 listing.kind='free'，在原有 active/进行中上限等校验之后、实际 INSERT 前）：买家操作账号自然小时最多 **6 次**、北京时间自然日最多 **20 次**；卖家的进行中订单上限仍按原规则，不把买家操作记到卖家频控。
- 超限：MarketError 新 code `FREE_RATE_LIMITED`；HTTP 映射 **429**；message 采用 `免费赠送操作太频繁，请稍后再试（每小时最多 6 次，每天最多 20 次）`（若分别超限可用对应上限提示，但 code/status 一致）。不新建表：写 `rate_limits` 现有 bucket（`market:free-list:<accountId>:hour|day` / `market:free-order:<accountId>:hour|day`），用原子 UPSERT；窗口起点：自然小时取整点、日按北京时间 00:00 对齐（可用 `Date.now`/可注入 `now` 计算；参考 M3 `beijingDayBounds` 或本地 helper，不重复定义冲突）。
- 频控辅助表异常时按现有 `rateLimit` 语义失败开放（不因限流基础设施异常打死正常免费赠送）并有测试；同一账号并发成功次数不得突破上限（原子 UPSERT，不先读后写）。
- 既有更早/同时上限优先：已有 active 免费 3 条或进行中免费 2 笔时仍优先返回原 `FREE_LISTING_LIMIT`/`FREE_ORDER_LIMIT`（避免把正常“已满提示”变成频繁提示）；频控被拒时绝不能留下挂单/订单/积分冻结/事件/通知（全部在写订单/挂单前抛错）。
- 只改实现白名单：`functions/_lib/market/store.ts`、`functions/_lib/market/http.ts`（错误码/状态/文案）、新增/调整 `functions/_lib/market/*.test.ts`（新测试建议 `freeGuard.test.ts`）；如需共用 helper 可在白名单内新增 `functions/_lib/market/*.ts`。不改 schema/migrations/src。回执写 `docs/汇报/回执-集市免费赠送频控-2026-12-23.md`。实现分支从 `origin/test` 新建，不合并/不部署；可推送实现分支。

## 验收与交付

- 严格按 `docs/验收/集市免费赠送频控-验收用例-2026-12-23.md` AC-FG-01..08 先写失败用例→实现到绿；不改弱既有断言。运行相关 functions 测试、`functions` 全套、`tsc -b`、`lint-copy` 新增 0；真实命令输出写入回执过 `check-receipt --strict`（含 `## 交接` 9 字段）。
- 不写产品 UI；交付/回执只报告真实结果与未做（未合并/未部署/未迁移）。

## lead 独立复核（2026-12-23 23:49–23:51；尚未合 test/发测试站）

- 实现分支 `feat/market-free-guard-2026-12-23@98b86291`（实现 `69c01fb2` + 回执；远端正核 ls-remote 同 SHA）；diff 仅 `functions/_lib/market/{freeGuard.ts,freeGuard.test.ts,store.ts,http.ts}` + 回执，未改 schema/migrations/src/UI/验收/方案/任务卡。
- lead 自跑：定向 `freeGuard.test.ts` **1 file / 13 passed**；functions 全套 **24 files / 221 passed**、exit 0；`npx tsc -b` exit 0；`lint-copy` 存量 8/新增 0；`check-receipt --strict` 通过（6 证据块、交接 9 字段）；无禁用路径改动。
- 阈值/语义核对：小时 6、北京时间自然日 20；仅免费上架与免费领取（买家操作账号）触发；付费完全不经免费桶；频控检查在原输入/active/进行中上限之后、INSERT 之前；复用 `rate_limits` 原子 UPSERT，失败开放；新 code `FREE_RATE_LIMITED` → HTTP 429，现有错误封装 `ok:false/code/error`（客户端读 error）。测试中并发因 active 上限只成功 3，频控实际放行 6、第 7 限流，未超发且无副作用。
- 已知取舍（非阻塞，已写回执）：按尝试计数（并发通过频控但输给 active 条件守卫的请求仍耗一次计数）；频控表故障期间失败开放会暂时不设防，恢复后原计数生效；仅按账号，不识别换号团伙/不自动封禁。
- 未做：**未合并 test、未部署测试站、未迁移 D1、未打包**；等待用户/下一次交付指令后再合入/发 test。状态 `review`。

## 已定决策（含被否方案）

- 采用现有 `rate_limits` 固定自然小时/北京自然日窗口 + 原子 UPSERT；不新建频控表/不加索引（现有表已存在，不改 schema）。
- 未采用“每次上架/取消都扣次数且没有上限豁免/把被领取也记卖家”的方案：会误伤被多人领取的卖家或把正常确认错误显示成频繁。未采用付费操作共享桶（付费必须完全不变）。
- 阈值 6 次/自然小时、20 次/北京自然日/账号；按成本取保守值，超限可后续由用户调整常量。

## 下一步

实现方按 AC 完成分支与 strict 回执→lead 复核（可独立复核/抽样）→报告用户后再决定是否合 test/发测试站；不自动部署/不打包。

## 停止条件

需改 schema/migration、需新增 UI/改前端、需改付费规则/既有断言、需真实密钥/部署，或频控无法在不影响付费的前提下实现：停下写回执/回报，不硬绕。

## 状态流水（仅 lead）

- 2026-12-23 23:5x：intake→running（用户授权“继续换蛋集市后续完善”；按方案 §4.2⓯ 防刷补频控）。
- 2026-12-23 23:51：running→review（实现/回执回传并 lead 独立复跑通过；待合 test/发测试站）。
