---
id: T-20270101-01
title: 手机悬浮窗 HUD + 附近雷达 & 赛季奇遇页二期实机精修
type: L
state: running
priority: P1
owner: lead
executor: lead
created: 2027-01-01
updated: 2027-01-01
next_check: 2027-01-01
acceptance: npx tsc -b && npx vitest run src/ui/Nearby.test.tsx src/ui/NearbyBattleCard.test.tsx src/ui/NearbyMap.test.ts src/ui/analyticsEvents.test.tsx src/nearby/useNearbyOverlayPush.test.tsx src/ui/BattleHudOrb.test.tsx src/ui/profile/sections/NearbyFilterSummary.test.tsx --minWorkers=1 --maxWorkers=1 && node tools/lint-copy.mjs
source: docs/验收/手机悬浮窗HUD与附近雷达二期-验收用例-2027-01-01.md
---

# T-20270101-01：手机悬浮窗 HUD + 附近雷达 & 赛季奇遇页二期实机精修

- **状态**：running（代码与单测完成，待内测包装机/两测试站回读）
- **基线**：`lead/test@8eb3a835`（与 `origin/test` 同步，分支 `lead/test`）
- **白名单**：`NearbyPanelController.java`、`NearbyOverlayModel.java`、`BattleOverlayController.java`、`BattleHudView.java`（新增共享 HUD 视图）、`useNearbyOverlayPush.ts`、`overlayMode.ts`、`unifiedTarget.ts`（新增统一目标判定）、`Nearby.tsx`、`NearbySettingsSheet.tsx`、`NearbyRadar.tsx`、`NearbyMap.tsx`、`NearbyBattleCard.tsx`、`NearbyAlertCard.tsx`、`BattleHudOrb.tsx`、`overlayPayload.ts`、`profile/sections/NearbyFilterSummary.tsx`、对应单测、验收单 `src/data/acceptanceChecklist.json`、本卡/验收/回执文档。
- **目标**：完成二期精修：悬浮球深色磨砂圆底+紧贴灯环；战斗区改为轻量顶栏 + 满宽矩形核心区（徽章带 + 3 列数据卡），保留负分贝与 S6 三守卫；主界面 Tab 联动悬浮窗且尊重双开；前端进页性能、两行焦点卡、统一提醒目标、内联性格筛选与文案收紧；编内测包直装手机，推 `lead/test:test`，部署并回读 CF 与香港测试站。
- **非目标**：不发布正式站（禁止 `--branch main`）；不改正式 APK/清单/默认站；不引入新 store（兼容 `nearbyTargetStore` / `battleTargetStore` 老配置）；不重做赛季奇遇主角卡版式或 15 套主题。
- **验收**：见 `docs/验收/手机悬浮窗HUD与附近雷达二期-验收用例-2027-01-01.md`（AC-01–AC-14 + AC-R1–R6）。
- **已定决策**：
  - 悬浮窗未双开（含旧版单项手动值）时跟随主界面模式；只有显式两项都开才是双开锁定。
  - 统一提醒目标 = 名单（gameId）+ 属性条件的合取：只设一组时命中该组即可，两组都设需同时满足；奇遇按 `rewardPetId` 识别名单，属性沿用 `battleTargetHit`。
  - 前端只改白名单文件与对应测试；未使用的旧 `battleFields` 纯函数保留供兼容单测，新 HUD 改用 `battleHeadline/battleBadges/battleBodyLines/battleVoiceValueText`。
- **下一步**：完成全量门禁与构建；内测 APK 用 adb `-s BI8LHU7LPNS4ZHLN install -r` 直装（当前环境 `adb devices` 为空，需设备重新连接）；随后 `git push origin lead/test:test`、CF 构建并 `deploy-web.mjs --branch test`、香港构建 tar + Workbench 上传解包 `chmod -R a+rX`、双站公网回读。
- **停止条件**：出现 `--branch main` 需要执行、正式站产物受影响、或用户设备始终不可用导致无法完成装机验证时，如实记录未完成项并停下。
