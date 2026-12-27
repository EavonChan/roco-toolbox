---
id: T-20261223-04
title: 安卓手机点采集 0% 后自动终止 / VPN 拉不起来排查
type: M
state: cancelled
priority: P1
owner: lead
executor: 未派（用户 2026-12-23 21:46 重装官方 1.6.4 后恢复；未取得日志，根因未证）
worktree: 待定
branch: 待定
spec: 无（先定位根因）
prototype: null
acceptance: 待根因确认后补（真机复测：点采集→系统 VPN 授权→进入游戏采到数据；不得只在浏览器 mock）
gate: [code]
approval: "用户 2026-12-23 21:2x 报障（原文见下）；未授权打包 APK/发版，不修改业务代码前先确认"
created: 2026-12-23
updated: 2026-12-23
next_check: 2026-12-23
---

# T-20261223-04 · 安卓手机点采集 0% 后自动终止 / VPN 拉不起来排查

> 状态：`blocked`（缺真机型号/系统版本/APP 版本/系统弹窗与日志）；仅做只读代码定位，未改任何安卓/网页业务代码、未打包、未发版。

## 用户报障原话（2026-12-23 21:2x）

「另外我的安卓手机一点采集就失败，什么情况啊？一点采集加载0%，然后过一会就自动终止看上去不能正常拉起打开我的vpn然后静默失败了」

## 目标（用户能得到什么）

查清安卓小布助手点「开始采集/刷新家园」卡 0%、随后终止、VPN 没拉起的原因并修复到真机可正常授权采集；若为用户手机系统/VPN 冲突，给可操作解法并验证。**当前只完成初步只读定位，不算已定位/已修。**

## 非目标 / 边界

- 不猜根因改代码；未获明确打包授权前不打包 APK、不改版本/清单/发版；不删除用户采集原包。
- 这是独立故障线，不改测试站材质/集市功能验收；与 Q-20261223-04 真机 full 样本是两回事。

## 已核事实（实测/代码，来源分开）

- **代码（静态阅读，未真机复现）**：
  - `android-shell/app/src/main/java/com/localdatatool/toolbox/capture/CaptureController.java:64-95`：`startCapture` 先校验游戏已安装并清理旧原包；`CaptureState.begin` 置 `phase=starting`；Android 13+ 无通知权限先 `requestPermissions(POST_NOTIFICATIONS)`，完成回调再 `askVpn()`。
  - `CaptureController.java:97-105`：`VpnService.prepare(activity)` 返回 null 才自动 launch，否则 `startActivityForResult(permission, VPN_REQUEST)` 等系统 VPN 授权弹窗；`activityResult` L114-119 仅在 RESULT_OK 时 `launch()`，否则回 idle「已取消系统 VPN 授权」。
  - `permissionsResult` L121-124 不检查通知权限 grant 结果，回调后直接 `askVpn()`（目前只记录为代码观察，未证明与本次有关）。
  - `CaptureVpnService.java:124-160`：`onStartCommand` 先 `startForeground`（Android 34+ SPECIAL_USE），建立本地 VPN；抛错会 `STATE.update("failed", ...)` 并 `stopSelf()`；`builder.establish()` 返回 null 会报「未获得系统 VPN 授权，请重新开始」；`onRevoke` 会报「系统 VPN 已被关闭或被其他应用替换，请重新采集」。
  - `CaptureVpnService` 没有“starting 后自动超时停止”的定时器；网页 `src/ui/homeRefresh.ts:20-21` 短采集有 `HOME_REFRESH_TIMEOUT_MS=180000`，到时会提示等太久并停采集。用户说“过一会自动终止”需确认是卡在 `starting` 无 VPN 弹窗、被系统终止、还是页面超时/自动流程，不能凭此猜定。
  - 当前正式 APK 清单仍 `1.6.4 (49)`；T-20261222-01 的安卓原包清理修复（`469ca21f` 合入 test 的 `CaptureFiles/CapturePrune`）**未重新打包进 APK**；旧版文件满 10 个一般报「已有 10 个采集文件…」而非 VPN 拉起失败，二者是否相关未证。
- **待用户提供（先不派实现猜修）**：
  1. 手机品牌/型号 + Android 版本（如 鸿蒙/澎湃/Android 14/15）；小布助手安装版本（设置/关于显示 1.6.4？），是正式包还是内测包。
  2. 复现录屏/截图：点采集后先弹的是「通知权限」还是系统「VPN 连接请求」？还是两个都没弹？
  3. 手机当前是否开着其他 VPN / 游戏加速器 / 代理 / 始终开启 VPN？关掉后彻底划掉小布助手重试是否不同。
  4. 失败后有没有红色报错文字/通知栏「小布助手·本机采集」？原文是什么；是每次必现还是偶发；刚刚是否更新过应用/网页。
  5. 如方便，用 USB 连电脑开 USB 调试后告诉我们，可从 logcat 抓 `RocoPerf`、`CaptureController`、`CaptureVpnService`、`VpnService`、`ForegroundService` 相关；未拿到前不宣称根因。

## 暂列可能方向（推断，未证实，不是结论）

1. 系统 VPN 授权 / 通知权限弹窗没出现或被拒/被其他 VPN/加速器占用（`VpnService.prepare`/establish 分支）。
2. Android 13+ 通知权限、Android 14+ 前台服务 specialUse、OEM 后台限制导致前台服务/VPN 建立失败或随后被回收；具体错误本应进 STATE message，需确认 UI 是否展示。
3. 用户设备/当前页面卡在 starting 后由页面超时/自动停止收尾，表现为 0% 后终止；需对照录屏/日志。
4. T-01 原包清理未打包只影响文件满 10 个的报错，暂不列为主因。

## 验收与修复（拿到信息后再派）

- 先定位阶段：录屏/弹窗/日志 + 真机或可复现环境；如确认代码 bug，另派独立实现会话按先红后绿修，验收至少覆盖真机点采集→系统 VPN 授权→采集数据增长→停止保存；若为环境/VPN 冲突，给玩家可执行步骤并说明。
- 需要打包 APK 时必须用户另行明确授权；本卡不自动触发打包/发版。

## 下一步

1. 等用户回复手机/系统/APP 版本、弹窗录屏、其他 VPN 状态；可邀约 USB 调试抓 logcat。
2. 拿到后由 lead 指定只读诊断/实现会话；不先改代码不先打包。

## 停止条件

- 无设备/日志证据时不认定根因、不改安卓代码、不宣称已修复；未获授权不打包/发版。

## 状态流水（仅 lead）

- 2026-12-23 21:2x：intake → blocked（用户报障，缺设备信息/日志；完成初步静态读码）。
- 2026-12-23 21:46–23:25：用户索要并重装官方包 `1.6.4/49`；23:25 用户回复「现在好了」。**状态 cancelled（用户重装后恢复，非我方代码修复/未定位根因）**；未改 Android 业务代码、未重新打包 APK、未抓 logcat；如再复发重开并取日志，不宣称已查明或已修。
