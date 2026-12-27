---
id: T-20261222-02
title: 修复待标注：满重/零重蛋不能标注合法父母 + 标注不覆盖极端体型标签
type: S
state: done
priority: P1
owner: lead
executor: extreme-body-label-fix（独立可见实现会话 session-0c6db9ae-d046-42b2-8f15-300f9430cf6f）
worktree: D:\roco-build\wt-pending-extreme-1222
branch: fix/pending-extreme-body-2026-12-22
spec: docs/方案/生蛋记录-取蛋时间-待标注候选-v4-2026-12-06.md
prototype: null
acceptance: docs/验收/待标注满重蛋父母配对-验收用例-2026-12-22.md
gate: [code]
approval: "用户 2026-12-22 22:1x「待标注这里有规则漏洞，我孵出来的满重蛋，不能标注父母，明明孵蛋规则里写了，父母只要都是大块头达标就有概率能孵出满重」"
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-02 · 待标注满重/零重蛋父母配对规则漏洞

## 目标
用户 2026-12-22 22:1x 报：待标注里自己孵出的「满重蛋」不能标注父母；孵蛋规则写明父母都是大块头达标就有概率孵出满重。根因：`src/ui/plan/eggStoreView.ts:307-321 pairCanProduce()` 把父母推断体型（双大块头→`大块头`）与蛋体型（满重蛋 `body='满体重'`）直接比较 → false，导致待标注候选配对/手动配对/亲本选择/完成校验全部过滤；且 `labelInputOfPair()` 写回时用 `pair.body` 覆盖蛋的 `满体重/零体重`。修复：体型比较前把极端档归一到父母档（满体重→大块头、零体重→小不点）；标注写回时保留蛋自身已知体型（尤其极端档）；同步测试/回执。

## 非目标
不改孵蛋概率/奖牌阈值（98% / 2%）；不删除体型不匹配校验；不改 `demandCriteria`/需求/可交易/覆盖度等其它口径；不改 `functions/`、接口、数据结构；不做 UI 改版；不部署/发版/打包；不碰 T-20261222-01 的 android-shell/capture 文件。

## 白名单
- `src/ui/plan/eggStoreView.ts`（`pairCanProduce` 归一；`labelInputOfPair` 保留蛋已知/极端体型；可加局部纯 helper）
- `src/ui/plan/eggStoreView.test.ts`、`src/ui/plan/EggStorePage.test.tsx`、`EggStockView.test.tsx`、`EggParentPicker.history.test.tsx`（如需）、必要时其它同域 plan 测试文件（先说明）；`src/ui/plan/EggParentPicker.tsx` 仅当确有过滤需同步时最小改（预期经 `pairCanProduce` 自动生效，无需改）
- 如抽公共 helper：`src/shared/eggLabeling.ts` 或 `src/domain/demandCriteria.ts` 导出可，但须保持原语义/原测试，优先不动；不得改其它页面/index.css/functions/验收/任务卡/现状
- 回执 `docs/汇报/回执-待标注满重蛋父母配对-2026-12-22.md`、`docs/preview/**` 可选证据

## 已定决策
- 口径（已由用户指出且 `demandCriteria.ts:78-92` 明载）：待标注配对里极端体型按父母档匹配，满体重↔大块头、零体重↔小不点；不要求父母本身满分，也不能把大小不点错配当作合法。
- 标注后必须保留蛋本身的「满体重/零体重」体型标签（不能被 `大块头/小不点` 覆盖）；蛋体型未知时才由配对推断写入。
- 先红后绿；不删弱既有断言；只推分支，不合并/不发版；lead 复核后合 test（壳 APK 与本单无关，本单是 web/前端逻辑，合 test 后仍需按用户指令发测试/正式）。

## 验收
- 逐条 AC-EXT-01..06 / R1..R4：`docs/验收/待标注满重蛋父母配对-验收用例-2026-12-22.md`。
- 命令：`node tools/check-gate.mjs code --task "pending-extreme-body" --strict`；相关 `npx vitest run`（见验收）；`npx tsc -b`；`node tools/lint-copy.mjs`；回执 `--strict`。

## 下一步
- 已派（2026-12-22 22:1x）：worktree `D:\roco-build\wt-pending-extreme-1222`（分支 `fix/pending-extreme-body-2026-12-22`，基线 `origin/test@0e3d26b7`），独立可见实现会话 `session-0c6db9ae-d046-42b2-8f15-300f9430cf6f`；code gate exit 0。
- 会话：读卡/验收 → 基线红测试 → 改 `eggStoreView.ts` → 相关 Vitest/tsc/lint → 回执/push 分支 → session_send lead。
- lead：复核 diff/测试/回执 → 合 test →（按用户指令）发测试/正式。

## 停止条件
需改验收/后端/接口/越白名单、或发现是更上层的标注数据有问题 → 停并回报 lead。

## 流程摩擦
`--task` 需用会话台账已登记代号 `extreme-body-label-fix`（任务卡 slug `pending-extreme-body` 会被 code gate 拒）；lead 复核已按 `extreme-body-label-fix` 通过。

## 结果（2026-12-22 22:3x lead 复核合入）
- 提交：实现 `79001903` + 回执/日志 `91664f5e`（分支 `fix/pending-extreme-body-2026-12-22`）→ test merge `c061aecf`；未打包/未发版，等用户指令。
- 复核：gate `--task "extreme-body-label-fix" --strict` exit 0；回执 `--strict` 通过；必跑 4 文件 **160/160**（eggStoreView 34、EggStorePage 96、EggStockView 23、EggParentPicker.history 7）；相关 6 文件 **104/104**（EggMatchingHub*.test 3 文件 + eggLabeling/eggMatching/demandCriteria）；无冲突。
- 改动：`eggStoreView.ts` 新增局部 `parentGradeBodyOf`（满体重→大块头、零体重→小不点）用于 `pairCanProduce` 两侧体型比较；`labelInputOfPair` 优先保留蛋自身已知体型（含极端档），仅未知/空回退配对推断；反向小不点配满重蛋仍不匹配；`EggParentPicker` 经 `pairCanProduce` 自动生效未改；测试补满重/零重对称全链路、标注后保留极端档、parents 写入。
- 未做：未改 `demandCriteria.ts`/其它口径、未改 `functions/`/UI 布局、未发测试/正式（待用户指令）。
