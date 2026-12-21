---
id: T-20261220-25
title: 发正式站（release 快进 + CF main 页面发布）+ 打 PC 最新便携包
type: M
state: done
priority: P0
owner: lead
executor: lead
worktree: D:\roco-build\wt-rel1221（release 构建）/ D:\roco-build\wt-lead-1220（docs 收口）
branch: release-merge-1221（快进后推 origin/release）
spec: docs/发版与更新规范.md
acceptance: docs/汇报/回执-正式站发版-2026-12-21.md
gate: [deploy]
approval: "用户 2026-12-21 12:42「发正式，打PC最新包」"
created: 2026-12-21
updated: 2026-12-21
next_check: 2026-12-21
---

# T-20261220-25 · 发正式站 + PC 最新便携包（12:42 轮）

## 目标
用户 2026-12-21 12:42「发正式，打PC最新包」：
1. **正式站（页面发布）**：`origin/release` 快进到 `origin/test@810fad7b`（`android-shell/` 无改动 → 页面发布，不动 APK/清单/versionCode/latest.apk）；在干净 release worktree 跑全量测试 → 生产参数构建 → `deploy-web.mjs --branch main --approve-production` 发布 CF 正式站；回读 CF 正式站 + 香港 `https://xbzs.fun/`。
2. **PC 最新包**：同 release commit 构建 `xiaobu-1.6.6-portable.exe`（版本 1.6.6，不 bump）；上传版本化文件名（不覆盖旧文件，保留回滚），切 `xiaobu-latest.exe` 软链指向新包；回读 `https://xbzs.fun/dl/pc/xiaobu-latest.exe` 字节/SHA-256 与本地一致。

## 非目标
不做壳发布（不改 `android-shell/`、不升 versionCode、不动 version.json/version-18.json/latest.apk/APK）；不改业务代码/验收；不关/评论 PR；不发测试站（测试站 T-24 已是同代码 `d0335469`+docs，release=test=810fad7b 不含额外代码）；不删旧 PC 包/旧部署。

## 已定决策
- 发版锁：`D:\roco-build\.release-lock.json` owner=`lead-1221-formal` channel=`main`；结束必须删除。
- `origin/release=2707bbd0` 是 `origin/test=810fad7b` 的祖先（`test..release=0`、`release..test=135`）；`android-shell/` diff 空 → 页面发布。fast-forward 后推 `origin/release`。
- 全量门（普通更新转正式前一次）：`tsc -b`、`lint-copy`、全量 Vitest、functions Vitest（2 fork 上限防 OOM）；构建：release worktree `npm run build`（生产参数，不设 `VITE_ANNOTATOR`/`VITE_API_BASE`）。matching-api 线上接口测试不在此本地门内（沿用 12-18 正式回执口径）。
- PC：同 release commit 执行 `npm run build`（已含）+ `node desktop/prepare-app.mjs` + electron-builder（`-c.electronDist=<本机同版本 electron cache zip>` 绕过 TLS 下载失败）；输出 `release/xiaobu-1.6.6-portable.exe`。上传为 `xiaobu-1.6.6-portable-20261221-formal.exe`（保留 T-20 的 `...-20261221.exe` 及 12-06 旧 `xiaobu-1.6.6-portable.exe`）；`xiaobu-latest.exe` → 新包。
- 回滚目标：正式站上一版部署 `ddc8fb7e`（bundle `index-vmXxolE-.js`，CF 正式站与 `xbzs.fun` 回读确认）；PC 上一版 `xiaobu-1.6.6-portable-20261221.exe`（T-20，sha256 `d122763b…`）。

## 验收
- 正式站：`origin/release == HEAD == 810fad7b`；部署成功记录 deployment ID；CF 正式站页面 200 引用新 bundle；bundle 200 `application/javascript`、字节/SHA-256 与本次 `dist` 一致；`xbzs.fun` 同 bundle/sha；不含 annotator / 不含「收集计划」/ 含 RocoServer；清单仍 1.6.4 (49)/1.6.4 (49)（未动）。
- PC：构建 exit 0；app.asar 内 `desktop/app-dist/assets/index-*.js` 与 `dist` 一致；公网 `xiaobu-latest.exe` 200、字节/SHA-256 与本地一致；旧包保留。
- 回执 `docs/汇报/回执-正式站发版-2026-12-21.md` 过 `check-receipt --strict` 且含 `## 交接`；deploy gate `--branch main` exit 0；锁已释放；docs 推 `origin/test` 与 `origin/release`。

## 下一步
全量测试（运行中）→ 生产构建 → 写回执 → dry-run → gate → 正式部署 → 回读 → PC 构建/上传/切链/回读 → 回填回执/任务卡/现状/决策 → docs 推送两分支 → 删锁。

## 停止条件
全量测试失败、gate 失败、回读不一致 → 停并回报；不绕过闸门。回滚按规范（正式站回滚部署 + PC 软链切回旧包）。

## 流程摩擦
electron-builder 直接下载 Electron 本机曾 TLS 断开（T-20 实测），本次使用本机同版本 electron cache zip（`-c.electronDist=<zip>`），未改构建配置。

## 结果（2026-12-21 12:5x，lead 执行）
- `origin/release`：`2707bbd0` → **`810fad7b`**（`--ff-only origin/test`，无冲突；`origin/test == origin/release == HEAD`）；`android-shell/` diff 空 → 页面发布，未改 APK/清单/版本号（清单回读 1.6.4 (49) 未变）。
- 全量测试（wt-rel1221 干净 worktree）：`tsc -b` 0；`lint-copy` 存量 8/新增 0；全量 Vitest **305 passed | 2 skipped（307 文件），2984 passed | 2 skipped（2986 条）**，213.15s；functions **18 文件 143 passed**；日志 `%TEMP%\formal-release-tests-2026-12-21.log`。
- 生产构建（无 VITE_ANNOTATOR/VITE_API_BASE）：bundle `index-ClYDkwEH.js` 1,412,868 B / sha256 `73d7f4485d88d167720a4e31e61bc1556cf588dc3ecbe0ab5aa4ba0d2130a36e` / md5 `7f370f1261d805c8642483dddc4cdef5`；CSS `index-8n-0OKqV.css` 208,807 B；dry-run 通过（含 RocoServer、不含收集计划、无标注工具、两份清单 1.6.4/49）。
- 正式部署：deploy gate exit 0；`node scripts/deploy-web.mjs --branch main --approve-production` exit 0 → deployment **`84cfecf0`** → 预览 `https://84cfecf0.roco-toolbox.pages.dev`；CF 正式站 `https://roco-toolbox.pages.dev/` 与 `https://xbzs.fun/` 回读均 200 引用 `assets/index-ClYDkwEH.js`，bundle 200 `application/javascript`、1,412,868 B、SHA-256 与本地一致；`/api/health` 200。
- PC 最新包：同 release worktree `node desktop/prepare-app.mjs` + `npx electron-builder --win --publish never -c.electronDist=<cache zip>` → `release/xiaobu-1.6.6-portable.exe` **119,721,267 B / sha256 `4e092308fc6fb7306054554a5d352c5354081d6bd1e97184b5e82b2e71582411` / md5 `48eda649df4ae654e132b8322292012c`**；app.asar 内 `index-ClYDkwEH.js` 与 dist 同哈希、含 T-23 返工标记、无旧标记、无签名跳过；上传 `/var/www/xbzs/dl/pc/xiaobu-1.6.6-portable-20261221-formal.exe`，`xiaobu-latest.exe` 软链切至该文件（读回同名、server sha256 同本地）；公网 GET `https://xbzs.fun/dl/pc/xiaobu-latest.exe` 200 / 119,721,267 B / SHA-256 `4e092308…` 与本地一致；版本化 URL HEAD 200 同 Content-Length；旧 `xiaobu-1.6.6-portable-20261221.exe`（sha `d122763b…`）与 12-06 旧 1.6.6（sha `838cd172…`）保留。
- 回滚目标：网页上一版部署 `ddc8fb7e`（bundle `index-vmXxolE-.js`，部署前 CF 正式站/`xbzs.fun` 回读确认）；PC `xiaobu-latest.exe` 切回 `xiaobu-1.6.6-portable-20261221.exe`（sha `d122763b…`）。
- 回执 `docs/汇报/回执-正式站发版-2026-12-21.md`；`docs` 收口推 `origin/test` 与 `origin/release`；发布锁已删除。未发测试站（T-24 已是同代码 `d0335469`）；未删旧包/旧部署。
