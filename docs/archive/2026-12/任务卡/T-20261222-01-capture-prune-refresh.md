---
id: T-20261222-01
title: 修复家园刷新/开始采集被 10 个采集原包上限卡死（中断/裁剪包不再永留）
type: S
state: done
priority: P0
owner: lead
executor: capture-prune-fix（独立可见实现会话 session-a279fab0-b085-4f20-877b-15ed0f086e13）
worktree: D:\roco-build\wt-capture-prune-1222
branch: fix/capture-prune-refresh-2026-12-22
spec: null
prototype: null
acceptance: docs/验收/家园刷新采集文件上限卡死-验收用例-2026-12-22.md
gate: [code]
approval: "用户 2026-12-22 22:00 截图+「明明没满，不能正常刷新了」"
created: 2026-12-22
updated: 2026-12-22
next_check: 2026-12-22
---

# T-20261222-01 · 采集文件上限卡死家园刷新（壳侧修复）

## 目标
用户 2026-12-22 22:00 报「明明没满，不能正常刷新了」并附家园页红色错误条：**「已有 10 个采集文件，自动清理后仍满（旧文件是中断或裁剪包，或只剩最新 3 个可删）；请到「本机采集」的文件列表里手动删除旧文件后再试」**。根因在壳侧 `CapturePrune` / `CaptureFiles.create()`：`.incomplete`/`.trimmed` 永不自动删 + 最新 3 个保护 → 10 个里可删不足时 `prune()` 为空，开始采集/刷新家园被永久卡死。修复清理策略（分层扩到旧的裁剪/中断包）、同步文案与测试，让满 10 个时始终能自动腾位并成功开始采集。

## 非目标
不把刷新/家园改成绕过采集；不删除「本机采集」手动列表/删除/导出能力；不改 `valid()`/trim/import 语义；不改手机存储逻辑；不打包 APK、不升 versionCode/版本/清单、不部署/发版；不做新界面。

## 白名单
- `android-shell/app/src/main/java/com/localdatatool/toolbox/capture/CapturePrune.java`、`CaptureFiles.java`（如确需 `CaptureController.java`/`CaptureStartGuard.java` 仅小改并说明）
- `android-shell/app/src/test/java/com/localdatatool/toolbox/capture/**`（`CapturePruneTest.java`、`CaptureFilesTest.java`、`CaptureStartGuardTest.java` 等）
- `src/ui/NativeCollectorPanel.tsx`、`NativeCollectorPanel.test.tsx`（仅上限说明文案/断言同步；必要时 `NativeCollectorPanel.completion.test.tsx`）
- `docs/汇报/回执-采集文件上限刷新卡死-2026-12-22.md`、`docs/preview/**` 新证据（可选）
- 不改验收、`docs/项目记忆/现状.md`、任务卡状态（lead 收口）；不改 `functions/`、其它页面/`index.css`/market/Pet*；不越界。

## 已定决策
- 用户反馈即明确 bug 授权；这是产品行为修正：从「`.incomplete`/`.trimmed` 永远不自动删、满了保留报错」改为「满 10 个时按顺序自动清理：最旧已导入 → 最旧普通包（保留最新 3 个）→ 最旧 `.trimmed` → 最旧 `.incomplete`，直到腾出 1 个位置；最新 3 个不自动删；未满不删」。
- 允许改写 `CapturePruneTest` / `CaptureFilesTest` 中断言旧策略的用例为断言新策略（先红后绿），不得删弱其它保护（valid/import/list/guard/手动删除）。
- 桌面 `desktop/capture/manager.cjs` 无 `.incomplete/.trimmed` 概念、已有最旧分层，不在本次白名单（如发现同类死路只报告不改）。
- Android 壳改动要生效需新 APK（壳发布），本轮只改代码+单测+推分支，不打包/发版；由 lead 复核合 test 后按用户指令处理 APK/发版。

## 验收
- 逐条 AC-CAP-01..06 / R1..R5：`docs/验收/家园刷新采集文件上限卡死-验收用例-2026-12-22.md`。
- 命令：`node tools/check-gate.mjs code --task "capture-prune-refresh" --strict`；Android `gradlew` 相关 JVM 单测；如改 web 文案：相关 `vitest run`、`npx tsc -b`、`node tools/lint-copy.mjs`；回执 `--strict`。

## 下一步
- 已派（2026-12-22 22:0x）：worktree `D:\roco-build\wt-capture-prune-1222`（分支 `fix/capture-prune-refresh-2026-12-22`，基线 `origin/test@e6c47f26`），独立可见实现会话 `session-a279fab0-b085-4f20-877b-15ed0f086e13`；code gate exit 0（基线干净）。
- 会话：读卡/验收 → 复现基线红 → 改策略/文案 → JVM 单测 + web 回归 → 回执/push 分支 → session_send lead。
- lead：复核 diff/测试/回执 → 合 test → 视用户指令再谈 APK/发版。

## 停止条件
需改验收、越白名单、需改 APK 打包/发版/清单、Android 工具链不可用需外部操作、或要改 `CaptureStartGuard`/`PcapWriter` 语义 → 停并回报 lead。

## 流程摩擦
`--task` 需用会话台账已登记代号 `capture-prune-fix`（用任务卡 slug `capture-prune-refresh` 会被 code gate 拒）；lead 复核已按 `capture-prune-fix` 通过。

## 结果（2026-12-22 22:3x lead 复核合入）
- 提交：实现 `960cc968`（分支 `fix/capture-prune-refresh-2026-12-22`）→ test merge `469ca21f`（再随 T-02 merge 后 test 头 `c061aecf`）；未打包 APK、未发版（壳侧改动需新 APK 才生效，等用户指令）。
- 复核：gate `--task "capture-prune-fix" --strict` exit 0；回执 `--strict` 通过；Web `NativeCollectorPanel*.test.tsx` 2 文件 26/26；`npx tsc -b` exit 0；Android JDK `D:\roco-build\tools\jdk21` `.\\gradlew.bat :app:testDebugUnitTest --tests "com.localdatatool.toolbox.capture.*"` BUILD SUCCESSFUL；测试 XML 12 文件 **103 tests / 0 failures / 0 errors**（CaptureFilesTest 23、CapturePruneTest 20、CaptureStartGuardTest 3）。
- 口径澄清：第①层最旧已导入干净包照旧最先删（含最新 3 个里的已导入包）；最新 3 个在第②③④层严格不删。已更新验收 AC-CAP-02 消除歧义。
- 改动：`CapturePrune.java` 四层清理（imported→普通→trimmed→incomplete，同时带 trimmed+incomplete 归 trimmed 层，删到 9 停）；`CaptureFiles.java` 文案去误导成因 + `delete()` 三类标记统一清理且失败抛错；`NativeCollectorPanel.tsx` 两处上限说明同步；对应 JUnit/Vitest 断言更新并新增。
