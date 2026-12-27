# 审阅 · 2026-12-05（REVIEW-v2 定期复审）

> 触发：定时任务「代码审查复审」（每日 21:30，独立会话）。
> 基线：上一份审阅 `docs/汇报/审阅-2026-12-04.md` 第三轮（`9a459a1`，12-04 23:56）。
> 范围：`origin/test@a9dea09` 自基线以来的 67 个提交（146 文件 +8361/−1063），含 1.6.4/49 正式发版与 14:25 网页热更。
> 结论：**不通过（1 条 P1，流程/证据）**——代码面未发现阻断缺陷；但 1.6.4 正式站包含未经 `proto-diff` 验收的画风/看板改版，且提测报告与任务看板仍写「没进这一版/未合」，与用户拍板时看到的内容不一致。

## 1. 范围与基线

| 项 | 值 |
| --- | --- |
| HEAD | `a9dea09`（= `origin/test`；落后 0 / 领先 0） |
| 基线 | `9a459a1`（12-04 第三轮审阅） |
| 提交 / 文件 | 67 个提交；146 文件 +8361/−1063；其中 27 个提交触及 `src/` |
| 功能链 | 画风 15 档（#52–#55）、看板右栏（#56–#58）、母本链（#60–#62）、收集竖屏卡（#48–#51）、S7 蛋仓时间、S8 原包软上限、ee2c308 热更 |
| 待审分支 | S7/S8 已于 `2fb0efb` 合入；其余 `eavon/split/*` 是已摘取的 PR 快照，无新的待审实现分支（本地 `diag/claim-account-20261205` 仅诊断文档） |
| 发版 | 正式站 1.6.4/49（10:20，`release=3599cff`）→ 14:25 热更（`index-ioN7Y4kU.js`） |

`origin/release..origin/test` 只差 `docs/项目记忆/现状.md` 与两份 `public/android/version*.json`，**无代码分叉**（`git diff --stat origin/release..origin/test`）。

## 2. 复跑证据（本轮自己跑的，不引用发版记录）

| 命令 | 结果 |
| --- | --- |
| `npx tsc -b` | exit 0 |
| `npx vitest run <23 个相关文件>` | 23 files / **334 passed**（画风 store、看板、母本/打包、收集、S7、S8、热更） |
| `node tools/lint-copy.mjs` | 存量 9 条，**新增 0**，exit 0 |
| `node tools/mutation-spotcheck.mjs` ×3 | **3/3 变红**（详见 §3.4） |
| 暗色档对比度（自建临时探针） | editorial / doorline / limeclub 各 13 个文本节点：最低 7.71 / 7.83 / **3.91**，<3 为 0，3~4.5 为 1（limeclub 的 ♀ 9px 图标） |

> 说明：仓库自带的 `tools/preview/card-contrast-impl.mjs` 跑不出结果（见 RV-3），上面是对比度自建探针的结果，未提交。

## 3. 逐项结论

### 3.1 标准轴

| 检查 | 结果 |
| --- | --- |
| 改验收文件 | ✅ 无 `*.ac.test.tsx` / `e2e/*-layout.spec.ts` 改动；`e2aa2c4` 只**新增** AV2 真机验收单，未改既有用例 |
| 文案 lint | ✅ 新增 0 |
| 格式风暴 / 夹带 | ✅ 改动集中在特性文件；截图/工具/文档各自成提交 |
| 老数据兼容 | ✅ 画风缺省 `native`、坏 `localStorage` 回默认；S7 `obtainedAt` 可选且只补空；S8 软上限保留“游戏没装就一个不动”；`complete` 收紧只会少删不会多删 |

### 3.2 规格轴

| 项 | 结论 | 证据 / 缺口 |
| --- | --- | --- |
| S7 蛋仓获得时间 | ✅ 通过 | 上轮 R2 已过；本轮复跑 `eggInventory` / `eggObtainedAt` / `eggWorkflow` / `eggStockModel` 全绿；`obtainedAtOf` 变异变红 |
| S8 原包软上限 | ✅ 通过 | 12-04 已 R2；本轮 `nativeCollector` + 两个采集面板 全绿 |
| 收集竖屏卡 | 🟡 有条件 | 组件/开关/列数测试绿；**无 proto-diff** |
| 母本链（打包/奖牌/100%/跨号绿） | 🟡 有条件 | 11 条打包单测 + 33 条 `MotherView`；打包算法变异变红；**无 proto-diff**（`tools/proto-diff.mjs` 已有母本锚点规则，但没有本期 report） |
| 画风 15 档 | 🟡 有条件 | 15 个 `[data-theme]` 块齐全，默认 `native`，8 条 store 测试；3 个暗色档对比度合格；**无 proto-diff、原型未入仓** |
| 看板右栏 | ❌ 不通过（证据） | 方案 §2–§4 的账号行/面板切换/收起展开在代码与测试里都有；但**无 proto-diff、无用户确认记录**，且提测报告说它没进这一版（RV-1） |
| 1.6.4 发版 / 热更 | ✅ 通过 | `release=3599cff`，`release..test` 只剩文档+清单；热更 `complete` 修复在 `eggStockModel.ts:155` 的门控上成立 |

### 3.3 热更 ee2c308（生产代码）

- `homeEggAdapter.ts:196`：`complete = 非增量 && unresolvedCount === 0`；消费方 `eggStockModel.ts:155` 用 `part.complete` 才做「家蛋消失 → 待认领」，所以收紧后确实能挡住「一次漏解析把在窝蛋批量标待认领」。
- `CapturePanels.tsx:163`：角色名先取 `ctx.accountName`，快照顺序只作兜底；与 12-05 用户反馈的现象（显示成别的号）一致。
- 缺口：角色名这半没有测试（见 RV-4）。

### 3.4 测试有效性（变异抽检，3/3 杀死）

| 变异点 | 测试 | 结果 |
| --- | --- | --- |
| `complete` 去掉 `unresolvedCount === 0` | `homeEggAdapter.test.ts` | 1 failed / 7 passed → 杀死 |
| 大组切行 `Math.min(cap, left)` → `cap - 1` | `motherEggGroupPacking.test.ts` | 失败 → 杀死 |
| `obtainedAtOf` 去掉 `Date.parse` 校验 | `eggObtainedAt.test.ts` | 失败 → 杀死 |

## 4. 打回清单

```
RV-1 [P1-流程/证据] 期望：发版内容与提测文档一致；UI 改版按 AGENTS 过 proto-diff（缺失锚点=0，S0/S1 各一次）
  实际：提测报告仍写「画风链 #52–#55、看板链 #56–#58 … 没进这一版」，但 0b0b375（09:19）已合入 test、
        3422b05 起测试站含之、7f08205（10:25）正式站 1.6.4/49 已发；仓库无画风原型、
        docs/preview/diff 最新 report.md 停在 2026-11-29 → 发版闸门第 4 项无证据
  证据：docs/汇报/提测-1.6.4-2026-12-05.md:36；docs/任务看板.md:12；
        git show --stat 0b0b375；Get-ChildItem docs/preview/diff -Recurse report.md（最新 11-29）
  归属：流程（发版执行/文档）——不要求回滚（用户已对画风说「接受现状」），要求补证据并更正文档
```

## 5. 待修（P2，已写入 `docs/待修.md`）

| 编号 | 问题 | 定位 |
| --- | --- | --- |
| RV-2 | 横屏列数只在断点切换时重算：`window.innerWidth` 在渲染期直读，`useLandscape` 只在 orientation 变化时重渲染；桌面窗口在 844–999 / 1000–1119 区间改宽不更新列数 | `src/ui/MotherView.tsx:214-215`、`src/ui/useWideLandscape.ts:32-46` |
| RV-3 | `card-contrast-impl.mjs` 不可用：`addInitScript` 在 about:blank 读 `localStorage` 抛 `SecurityError`，输出 `total=0` | `tools/preview/card-contrast-impl.mjs:98-104` |
| RV-4 | 热更「角色名取当前账号」无测试；`CapturePanels` 没有测试文件 | `src/ui/profile/sections/CapturePanels.tsx:160-163` |

## 6. 漏审自评

- 本期 146 个文件只按功能链抽审，没有逐行看 `themes.css`（927 行）与 `index.css`（673 行）的每个色值；对比度只抽了 3 个暗色档，9 个亮色档没测 —— 可能漏掉亮色档的灰字问题。
- 没有重跑全量 2364 条 + functions（按「日常只跑相关」），R3 的全量证据引用的是发版记录里的 `npm run verify`，本轮未复跑。
- `proto-diff` 没跑成（无原型），这本身是 RV-1；没有替代成并排图，只补了对比度与页面级单测。
- 热更的角色名只读码，没在模拟器/真机看实际显示。

## 7. 本轮没做的事

- 没改 `src/`、没改验收文件与用例；只写本文件与 `docs/待修.md`；
- 没打包、没发版、没 push；只本地提交文档；
- 没删任何既有产物（只清理了复现 RV-3 时由该脚本生成的 6 张未跟踪空截图）。

## 8. 追补（2026-12-05 21:50，复核 b3f4a51 的处置）

- 范围：`ea4fa41..b3f4a51`，7 文件 +88/−8（代码 4、测试 2、文档 2）。
- **RV-2 已修**：新增 `useViewportWidth()`（监听 `resize`），`MotherView.tsx:214` 改用它；`useViewportWidth.test.tsx` 2 条（初始 390 / resize 后 844 跟随）。复跑 `tsc -b` 0、`useViewportWidth` + `CapturePanels.roleName` + `MotherView` **3 文件 38 条绿**。
- **RV-4 已修**：抽出 `captureRoleName(ctx)` + 3 条测试（当前账号优先 / 快照兜底 / 本机角色兜底），规则与用户反馈一致。
- **RV-1 口径已更正**：提测报告 §4 已写明「已合入并随 1.6.4 上线、依据是 15 档总览截图 + 用户接受现状、没有 report.md」，任务看板已改「已合入并上线」。两处遗留：
  1. proto-diff 证据仍缺，等用户对审批卡拍板（P1 保留）；
  2. 更正后的提测报告在「已合入 ⟨TAB⟩est（⟨NUL⟩b0b375」处含 1 个 TAB + 1 个 NUL，提交号显示成「 b0b375」，git 把整份文件判为 binary（`git diff` 只显示 `Binary files differ`）→ 后续审阅读不到 diff，新增 **RV-5（P2）**。
- **RV-3 未修**，仍在待修（工具类，不影响产品）。
- 结论：RV-2 / RV-4 关闭；RV-1 部分关闭；新增 RV-5。

## 9. 追补二（2026-12-05 22:05，复核 e6ebfd7 / 6656762）

- **RV-5 关闭**：用 `git cat-file blob` 直接校验 origin/test 的 blob，提测报告 **NUL=0 / TAB=0**（2661 字节），第 38 行已恢复成 `已合入 \`test\`（\`0b0b375\` 之后）`。本次 `git diff` 仍显示 `Bin` 是因为**父版本**含 NUL；从这次提交起后续 diff 可读。
- **RV-1 由 P1 降为 P2（不关闭）**：
  - `docs/preview/diff/theme-15-2026-12-05/report.md` 已留档，明确写「本版无画风原型，proto-diff 不适用」+ 3 条已知缺口（未真机逐档、只抽 3 个暗色档对比度、theme-shots 不可用），并给出替代证据来源（`test@3422b05` / `index-GQShf2YA.js`，09:29 实拍）。
  - 三张图与 `D:\roco-build\archive\2026-12-05\theme-shots-test` 同名同大小（总览 801172 / 光门夜演 156457 / 原生 134902 字节），可追溯。
  - 保留 P2 的理由：严格 proto-diff 仍未做（原型未入库、无 `data-ann`），当前只是「用户对视觉接受现状」的替代验收；**下一版第一个 UI 改动前**必须先把画风原型入库并补锚点、跑一次缺失=0，否则同类问题会重演。
  - 另有一处字面不一致：提测 §4 现写「没有 `docs/preview/diff` 形式的本期 report.md」，而该路径下已有实拍验收记录；建议改成「没有 proto-diff 形式的报告」。
- **本轮最终：通过（有条件）**——P1 清零；余 2 条 P2 流程债：RV-1（原型入库 + 严格 proto-diff，下一版 UI 前）、RV-3（对比度脚本不可用）。

## 10. 追补三（2026-12-05 22:15，复核 db885f3 / 4eca773 / 248b4ce）

- **提测 §4 字面冲突已改**：现为「没有 proto-diff 形式的报告（替代证据见 `docs/preview/diff/theme-15-2026-12-05/report.md`）」；blob 2713 字节、**NUL=0 / TAB=0**，`git diff` 可读。RV-5 维持关闭。
- **RV-3 的 SecurityError 已修**：`addInitScript` 内 `localStorage` 写入加了 try/catch（about:blank 是 opaque origin），修复方向正确；但修后仍 `total=0`（找不到卡片），已按「选择器/演示数据问题」记入待修，P2 保留。
- 新提醒（P3 级，不入待修）：修后的脚本用默认 `TAG=before` 跑会在 `docs/preview/` 留下 6 张未跟踪的 `可读性-before-*.png`；如需长期用，建议默认输出到临时目录或加入忽略，否则每次跑都脏工作区。
- 范围交接：`origin/test` 已到 `248b4ce`（比 LEAD 说的 `db885f3` 多一条决策文档）；下一轮复审从 **`248b4ce` 之后**算范围。
- 结论不变：**通过（有条件）**，P1 清零；余 RV-1（P2，原型入库）+ RV-3（P2，total=0 待查）。

## 11. 追补四（2026-12-05 22:05，复核 29f27bd）

- **P3（脚本脏工作区）关闭**：`card-contrast-impl.mjs` 默认输出改为 `os.tmpdir()/roco-contrast`，可用 `OUT_DIR=<目录>` 显式留证据；复核后 `git status` 未跟踪文件 = 0。原 6 张 `可读性-before-*.png` 已移到 `D:\roco-build\archive\2026-12-05\contrast-strays\`（6 个 png 均在，未删）。
- RV-3 维持 P2（`total=0` 是选择器/演示数据问题，与输出目录无关）。
- 范围交接：`origin/test` = **`29f27bd`**；下一轮复审从这条之后算（`248b4ce` 之后还有本轮的 `b1ffa4f` 与 `29f27bd`）。
- 本轮最终口径不变：**通过（有条件）**，P1 清零；余 RV-1 / RV-3 两条 P2。
