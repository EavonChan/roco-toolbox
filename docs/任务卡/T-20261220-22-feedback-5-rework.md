---
id: T-20261220-22
title: 反馈#5 返工：看板配窝卡浏览时保留堆叠动效，拉到底无卡可拉才铺开
type: S
state: running
priority: P1
owner: lead
executor: feedback-tail（同可见会话续做；session-84f69fa7-e7ee-485c-8ef9-5822125c5f20）
worktree: D:\roco-build\wt-feedback-5-rework-1221
branch: feat/feedback-5-rework-2026-12-21
spec: docs/汇报/用户反馈-2026-12-20-优化清单.md
prototype: null
acceptance: docs/验收/反馈5返工-到底才铺开-验收用例-2026-12-21.md
gate: [ui, code]
approval: "用户 2026-12-21 08:15「这块没修好，现在一点进来就展开了，并不是我拉到底部，确实没有能拉的卡片时才铺开」"
created: 2026-12-21
updated: 2026-12-21
next_check: 2026-12-21
---

# T-20261220-22 · 反馈 #5 返工

## 目标
T-19 的 `stackCards.ts`「停滚 160ms 一律 settle 平铺」不符合用户原意：用户要在看板配窝建议列表**浏览过程中保留堆叠/焦点动效**；**只有真正拉到列表底部、后面确实没有更多可拉内容时才铺开**最后一张（原反馈「最后一张无法完全展开、被上一张盖住」依然要在到底时解决）；内容本来就滚不动时可以直接平铺。按 `docs/验收/反馈5返工-到底才铺开-验收用例-2026-12-21.md` 重做。

## 非目标
不做其它反馈/其它页面；不改 `index.css`、market、后端；不删动效/卡片/数据；不改验收/弱化旧断言；不部署/发测试/不重打 PC。

## 白名单
- `src/ui/primitives/stackCards.ts`、`stackCards.test.ts`
- 看板调用方/页面测试（如需 `src/ui/NestPlanCard.tsx`、`Dashboard.tsx` 及测试；先用 git/调用点确认根因）
- `e2e/feedback-tail.spec.ts`（或新增同域 e2e）、`docs/preview/feedback-5-rework-2026-12-21/**`
- 回执 `docs/汇报/回执-反馈5返工-2026-12-21.md`、`docs/采择记录.md` 仅追加（如需要）
- 不改 `src/index.css`、`src/ui/market/**`、`PetCard*/PetList*/MyPets*/SimulatedBackpack*`、验收。

## 已定决策
- 用户 08:15 已实看 test 站否掉 T-19 的「停滚即铺开」；T-19 原卡保持 done 历史记录，返工另立本卡。
- `stackCards.ts` 的 settle 条件必须由「停止滚动」改为「真正到底且没有更多可滚内容」；初入/中途停滚保持原堆叠动效；向上滚离底部重新接上；不可滚内容直接平铺（细节以验收为准）。
- 复用 `feedback-tail` 会话上下文；新建 worktree `wt-feedback-5-rework-1221` / 分支 `feat/feedback-5-rework-2026-12-21`（基线 origin/test 含本卡）；不与其它会话并行改同文件。

## 验收
- 逐条 AC-FB5R-01..06 / R1..R4（见验收文件）。
- 先红后绿（旧行为测试失败→新行为绿）；`npx tsc -b`；相关 `npx vitest run` + `e2e/feedback-tail`/新增 e2e（单浏览器）；`node tools/lint-copy.mjs`；回执 strict；只 push 分支。

## 下一步
- lead：推 docs → 建 worktree → 发消息给 feedback-tail 会话 → 复核合 test。
- 会话：fetch → 读卡/验收 → 复现 before（当前 test 的 390×844 多卡初进全平铺）→ 红→绿 → 截图/几何 → 回执 push → session_send lead。

## 停止条件
需要改 index.css/验收/后端/越白名单，或实现需大改版设计 → 停并回报 lead。

## 流程摩擦
- T-19 对「停滚即平铺」验收理解错，测试虽绿但用户实机不接受；教训：以用户动效语义为准，不能用「一段静默就全平」替代「到底才铺开」。
