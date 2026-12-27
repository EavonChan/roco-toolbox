---
id: T-20261220-17
title: 朋友历史 PR 漏项审计 + 横屏精灵背包错位修复 + 盒位行列显示
type: M
state: done
priority: P1
owner: lead
executor: friend-pr-backfill（独立可见审计/实现会话 session-8ddb72d2-06be-4e2d-bb6d-54efe78a6d8a）
worktree: D:\roco-build\wt-friend-backfill-1221
branch: feat/friend-pr-backfill-2026-12-21
spec: docs/汇报/PR梳理-2026-12-20.md
prototype: null
acceptance: docs/验收/朋友PR漏项补合-验收用例-2026-12-21.md
gate: [ui, code]
approval: "用户 2026-12-21 02:27 后「朋友说他修复的横屏精灵背包数据显示异常，都挤到一起了，还有盒子01-5这个改为盒子几行几列的优化我没合，检查一下最近的PR…正向优化…应该积极合入，而不是看见可能有冲突，就拒绝」"
created: 2026-12-21
updated: 2026-12-21
next_check: 2026-12-21
---

# T-20261220-17 · 朋友历史 PR 漏项审计与补合

## 目标
按用户 2026-12-21 指示，系统性复查朋友/协作历史 PR（至少 12-15 后的开放/关闭 PR，含 #103/#104/#114/#136/#137/#140/#125/#127/#128/#129/#121/#139/#126/#130），查清哪些正向优化被漏掉；必须先复现并修复用户点名的「横屏精灵背包数据显示异常、都挤到一起了」与「盒子01-5→盒子几行几列」两项；其他确认正向、低风险、可独立重放的漏项最小重放补合并带测试。产出审计报告、修复分支与回执。

## 非目标
不整支 merge 旧分支覆盖现行口径；不回退已确认的字号/布局/测试；不改后端/数据/接口；不擅自评论/关闭 PR；不部署/发版/打包；不改验收文件/弱化断言。

## 白名单
- 实现：`src/ui/PetCard.tsx`、`PetCardLayout.tsx`、`PetCard.test.tsx`、`PetList.tsx`、`PetList.test.tsx`、`MyPets.tsx`、`MyPets.test.tsx`、`SimulatedBackpack.tsx`、`simBackpackLayout.ts`、`src/ui/petCardNarrowGeometry.test.ts`、`src/index.css`、`src/ui/SimulatedBackpack.test.tsx`、`simBackpackLayout.test.ts`、`src/domain/coverageDetail.ts`（仅盒位 helper 需统一时）、经复核确认为低风险漏项的同域文件与对应测试（越域先回报 lead）
- 报告：`docs/汇报/PR漏项审计-2026-12-21.md`、`docs/汇报/回执-朋友PR漏项补合-2026-12-21.md`、`docs/采择记录.md`（仅追加）

## 已定决策
- 用户对两项点名修复已明确授权；积极补合正向、低风险、可独立重放的历史漏项，不以旧基线冲突为由拒绝（朋友 PR 是建议不是旧补丁—AGENTS §6）。
- 审计必须基于 **PR head diff vs 当前 origin/test**（提交/文件行号），不能只抄旧摘要；已有等效实现的写清证据；不确定/高风险只列建议。
- 先复现横屏背包错位（887×361 / 844×390，fixture）再修；盒位 6列×5行换算先红后绿。
- Git/GitHub 凭据：可用 `git credential fill` 取 GCM token 调只读 GitHub API；token 不打印、不落盘、不写报告。不要修改 PR 状态/评论。

## 验收
- 逐条 AC：`docs/验收/朋友PR漏项补合-验收用例-2026-12-21.md`（AC-FP-01..06 + R1..R5）。
- 命令：`npx tsc -b`；相关 `npx vitest run`；`node tools/lint-copy.mjs`；回执 `node tools/check-receipt.mjs --strict` 过；只 push 分支 `feat/friend-pr-backfill-2026-12-21`。

## 下一步
- 已派（2026-12-21 02:27 后）：worktree `D:\roco-build\wt-friend-backfill-1221`（分支 `feat/friend-pr-backfill-2026-12-21`，基线 `origin/test@bd7e998d`），独立可见审计/实现会话 `session-8ddb72d2-06be-4e2d-bb6d-54efe78a6d8a`；UI gate existing 模式 exit 0、code gate exit 0。
- 会话：读用户原话/验收/历史 PR 台账 → GitHub 只读 API + 本地 `git` 对比审计 → 复现两项问题（before）→ 红→绿修复 → 相关测试/tsc/lint → 审计报告/回执 → push 分支 → session_send lead。
- lead：复核 diff/证据/审计报告，合入 test；按审计清单再决定是否第二批补合；**全部优化提交后才打 PC 最新包**。

## 停止条件
需改验收、越白名单、要改后端/数据、口径不清、整支旧 PR 覆盖现行 → 停并回报 lead；不猜着做完。

## 流程摩擦
- 首轮 lead 自己尝试本地复现横屏背包被打断；改派独立可见会话后由其完成复现/定位/修复。审计报告指出此前「只重放 #120 窄卡块、却保留现行字号/删 footer 26px」造成半重放回归——后续重放动效/布局类 PR 必须成套保留或成套重算，不能只摘 CSS 片段。

## 结果（lead 复核并合 test，2026-12-21 02:5x）
- 分支 `feat/friend-pr-backfill-2026-12-21@9c8f01b8`（代码 `4a20e11c` + 报告 `9c8f01b8`；基线 `bd7e998d`）；改动 11 文件均在白名单：`src/index.css`、`PetCard.tsx/.test.tsx`、`PetList.tsx/.test.tsx`、`simBackpackLayout.ts/.test.ts`、`petCardNarrowGeometry.test.ts`、`PR漏项审计-2026-12-21.md`、`回执-朋友PR漏项补合-2026-12-21.md`、`采择记录.md`；无 `functions/`/验收改动。
- lead 复核：`check-receipt --strict` 通过（证据块 9、交接齐全）；`lint-copy` 存量 8/新增 0；`src/index.css` diff 无 font-size 改动（不缩字号/不隐藏数据）；lead 复跑 `simBackpackLayout/PetCard/PetList/petCardNarrowGeometry/MyPets/SimulatedBackpack` → **6 文件 124/124 通过**（实现会话报告 12 文件 158/158、e2e/pet-card-landscape 3/3、tsc 0、ui/code gate 0；先红后绿 20 failed→87 passed）。
- 修复内容：横屏精灵背包错位根因 = #120 窄卡块被 `d87869f5` 半重放后 `64624911` 删掉配套 footer/字号回收 → 16px footer 装 20px 两行底注、名字槽压详情槽、4:3 宽横屏 1180×820 退回基础几何相叠；本批按 ≥10px 重算窄卡几何（h3 39/12、details 51/12、footer 20、左右借 1px）、横屏几何放宽到全 landscape、非 16:10 宽横屏单独卡高 96；887×361、844×390、1180×820 的 name/sizes/account/box 均不重叠/不裁切，1280×800、390×844 仅盒位文案变化；不缩字号不隐藏字段。
- 盒位：`simBackpackLayout.ts` 新增 `boxSlotRowColumn/formatPetBoxLine`（6 列×5 行，1-based）：`盒子01-5` → **`盒子01·1行5列`**；`PetCard.tsx`/`PetList.tsx` 共用；slotOrder 缺失/非法/越界只显示盒名；盒外精灵不换算；新增 17 条断言；全仓同格式仅两处，其它「第 N 位」未动。
- 审计结论：141 个 PR 全量只读 API + 本地逐 PR diff 核对；`#103–#141` 中仅 #141 GitHub merged=true，其余为关闭后摘取/重放；#103/#104/#114/#115–#120/#122/#123/#125（含 #126 测试）/#127/#128/#129/#136/#137/#138/#140 已有等效；#121/#124/#139/#105–#113 等属口径冲突/回退不取；**#131–#135（离线自持/Android 壳，+3443/−283）待批**；除本批两项外未发现其它白名单内正向低风险可独立重放漏项。「横屏挤」来自 #120 半重放（已合回归），「盒子行列」不在任何 PR/分支、只有用户口头需求。详见 `docs/汇报/PR漏项审计-2026-12-21.md`。
- 合入：merge commit **`a9d837b9`** 已 push `origin/test`（父 `f477c9fd` + `9c8f01b8`）。
- 未做/边界：未评论/关闭/重开任何 PR；未改后端/数据；未部署/发版/打包；未跑全量 e2e。下一批待批：#131–#135 离线自持/Android 壳；#120 RFIX2 长账号名 overflow visible 真机验证；#120 缩字号/#136 6–8px 与 RV-103 冲突不建议。T-17 done。
