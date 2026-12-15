# test → release 合并处置方案（2026-12-14）

> 作者：A2（lead）。用途：发正式站前必须先合 `test → release`，本文列出 **11 个冲突文件的逐个处置口径**（2026-12-15 22:4x 复核：`test` 领先 **574** / `release` 领先 **16**（12-16 01:0x 实测），冲突 11 个——比 12-14 多 `docs/发版与更新规范.md`（行尾冲突，处置：取 test 的 LF 版）），供用户点头后由实现会话执行、我复核。
> 数据来源：`git worktree add --detach origin/release` + `git merge --no-commit --no-ff origin/test` 实跑，`git diff --name-only --diff-filter=U` 得到 11 个文件（2026-12-16 复核；12-14 首测为 10 个，新增 `docs/发版与更新规范.md`）。

## 0. 分支现状（实测）

```
origin/test    领先 release = 574 提交
origin/release 领先 test   = 16 提交   ← 1.6.4/1.6.5/1.6.6 的 PC 打包、APK 链接、正式站构建校验
冲突文件 = 11 个（新增 `docs/发版与更新规范.md`；不含 android-shell）
```

## 1. 逐文件处置

| # | 文件 | release 侧 | test 侧 | 处置 | 理由 |
| --- | --- | --- | --- | --- | --- |
| 1 | `public/android/version.json` | 2 提交（正式版号 1.6.6） | 1 提交 | **取 release** | 正式站版本号只认 release 血统；test 上的版本号是内测口径 |
| 2 | `public/android/version-18.json` | 2 提交 | 1 提交 | **取 release** | 同上（18 号渠道同源） |
| 3 | `scripts/deploy-web.mjs` | 3 提交（正式站必须从 release 构建、APK 重定向、`--allow-behind-test`） | 6 提交（发版脚本后续改进） | **人工合并（并集）** | 两边都有不可丢的能力：release 的「正式站构建血缘校验」+ test 的后续改进。合并后必须 `node tools/check-gate.mjs deploy --branch main` 仍放行 |
| 4 | `src/ui/MotherView.tsx` | 2 提交 | 5 提交 | **取 test** | test 侧是 12 月连续迭代（含 12-09 横屏/视口修复）；release 侧那 2 个提交已在 test 里以别的形式存在 |
| 5 | `src/ui/plan/EggGroupCard.tsx` | 1 提交 | 8 提交 | **取 test** | 今天刚改的状态条宽度/圆角/绿窝都在 test；取 release 会把这些修回去 |
| 6 | `src/ui/plan/EggStockPanel.tsx` | 3 提交 | 4 提交 | **取 test** | test 侧已把旧面板下线（只留 `EggArt`/`EggMedals`），release 侧是旧版 |
| 7 | `src/ui/plan/EggStockPanel.test.tsx` | 3 提交 | 4 提交 | **取 test** | 跟随 6 |
| 8 | `src/ui/plan/EggStockView.test.tsx` | 1 提交 | 11 提交 | **取 test** | 测试随实现走，release 侧是旧断言 |
| 9 | `src/ui/plan/eggStockGroups.ts` | 1 提交 | 2 提交 | **取 test** | 蛋组聚合逻辑 test 更新 |
| 10 | `src/ui/useViewportWidth.test.tsx` | 1 提交 | 2 提交 | **取 test** | add/add 冲突；test 侧是补强后的版本 |

## 2. 合并后的必做验证（缺一不算发版）

1. `npx tsc -b` → 0；
2. 全量 `npx vitest run` → 记录文件数/条数（当前基线 **271 文件 / 2559 条**）；
3. `npx vitest run` 后**再跑一次** `node tools/check-gate.mjs deploy --branch main --receipt <回执>` → 必须 exit 0（依赖 RV-65 修好）；
4. `node scripts/deploy-web.mjs --branch main --approve-production` 构建 → 打印构建源必须是 **release 的祖先**；
5. 两站哈希回读：CF 正式站 `index-*.js` + 香港 `xbzs.fun/`（注意香港正式站是 `/`，不是 `/test/`）；
6. 发版回执过 `node tools/check-receipt.mjs`。

## 3. 这一版「不做什么」

- 不带批量流（还在做，未验收）；
- 不带 S31 服务端手动配对（未合入 test）；
- 不跑任何 D1 migration（实测正式库表已齐：`market_listings`/`market_orders`/`points_accounts`/`points_ledger` + 触发器 `points_signin_credit`，3 条挂单）；
- 不改 `latest.apk` / 版本号策略。

## 4. 风险与回滚

- 最大风险是 #3 `deploy-web.mjs` 人工合并出错 → 合并后**必须**先 `--branch test` 发一次内测验证脚本没坏，再发 main；
- 回滚：`git revert` 合并提交 + 用上一版 `index-*.js` 重新发；香港站用上一版 tar 覆盖（保留 tar 备份）。
