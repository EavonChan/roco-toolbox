---
id: T-20261220-14
title: 集市买方体验 P1 重设计原型（比较卡 + 三段式详情 + 完整购买确认）
type: M
state: review
priority: P1
owner: lead
executor: market-buyer-design（独立可见设计会话 session-dc34f48b-db80-491f-9069-870d979392cf）
worktree: D:\roco-build\wt-market-buyer-design-1220
branch: design/market-buyer-2026-12-20
spec: docs/汇报/集市-买蛋用户体验走查-2026-12-20.md
prototype: docs/prototypes/market-buyer-2026-12-20.html（待产出）
acceptance: docs/preview/market-buyer-2026-12-20/README.md（待产出）
gate: [ui]
approval: "用户 2026-12-20 21:5x 选择 Q-05 选项A：先P0止血 + 出P1重设计原型（购物车暂隐藏占位）"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-14 · 集市买方体验 P1 重设计原型

## 目标
按评审 B-02/B-03/B-04/B-07/B-10/B-11/B-12 出可交互 HTML 原型（390×844 / 375×812），让集市变成买家的比较/决策体验：①逛：2 列「买蛋比较卡」，必显价格/价格区间、在售数、关键资质（性格/奖牌/蛋重摘要）、放心买/绿窝/卖家数（可做）；②看一只：蛋详情弹窗按「蛋信息 → 亲本直接平铺完整卡 → 底部动作（购买为主，不出现假加入购物车）」三段，取消逐元素错位与每点一次多一层；③购买确认信息完整（蛋摘要、价格、买后余额、卖家、正确交付规则 72h 未交付退 / 48h 自动确认）；④筛选/空结果/不可买原因买家口吻；可选游客只读/购物车只作为标注「待拍板」的变体，不放进默认主流程。

## 非目标
不改 `src/`、`scripts/`、`tools/`、`functions/`（只改 docs）；不实现真购物车/游客接口/后端；不覆盖 shelf v4 或旧原型/旧链接；不等同用户已确认实现（原型出来仍要用户确认才派实现）。

## 白名单
- `docs/prototypes/market-buyer-2026-12-20.html`（新建自包含或按现行设计规范）
- `docs/preview/market-buyer-2026-12-20/**`（375/390 截图、README、验证脚本/输出）
- `docs/方案/集市-买方体验-2026-12-20.md`
- `docs/汇报/回执-集市买方原型-2026-12-20.md`
- `docs/设计资产/registry.json`（只追加本轮新条目；不动既有）
- 不改其它已存在 docs 内容（除 registry 追加）；不改验收文件。

## 已定决策
- 用户 21:5x 选 A：先 P0 止血（T-13 另派实现）→ 出 P1 重设计原型；购物车暂隐藏占位、真做另议。
- 评审事实基础：`docs/汇报/集市-买蛋用户体验走查-2026-12-20.md`；用户 21:2x 的 8 条标注反馈（1–4、8 属集市）。不凭猜测改口径；有歧义在回执/消息里提给 lead。
- 先读设计资产规范（`docs/设计资产/README.md`、`原型与外壳规范.md`、`registry.json`）；沿用 shelf v4 的交付规格（375/390 两宽、真实截图、README、可交互，不覆盖旧稿）；新版本号或独立文件。
- 原型是评审稿，不是已确认实现；交付必须公网可点（由 lead 发布 `https://xbzs.fun/proto/market-buyer-2026-12-20/index.html`，设计会话先不做公网上传）。

## 验收（原型层）
- 375×812、390×844 两种视口：比较卡、详情弹窗（三段式）、亲本完整平铺、购买确认、筛选无结果/真空、积分不足原因可见、无假购物车；无横向溢出/坏图/关键裁切；截图 + README 实测数字；交互验证（点击可开/可关、筛选/排序/确认状态）。
- 方案文档含「这一版不做什么」、假设/待拍板（游客只读、购物车、卖家口碑、订单状态）+ 与评审条目映射。
- README/回执 + `## 交接`；回执过 `node tools/check-receipt.mjs --strict`；registry 新条目按现行设计规范追加；设计资产 `--check` 若有存量失败如实记录不自造通过。
- 只 push 分支 `design/market-buyer-2026-12-20`；不合并 test；不部署；完成后 session_send 给 lead（branch/HEAD、原型路径、README、3 条结论）。

## 下一步
- 已派（2026-12-20 21:5x）：worktree `D:\roco-build\wt-market-buyer-design-1220`（分支 `design/market-buyer-2026-12-20`，基线 `origin/test@84042589`），独立可见设计会话 `session-dc34f48b-db80-491f-9069-870d979392cf`。
- 设计会话：读评审+现有集市代码/截图/shelf v4 资产规范 → 新原型 + 截图 + README/方案/回执 → push 分支 → 消息 lead；lead 审后发布公网并交用户审。

## 停止条件
需要改 src/越白名单/口径不清 → 停并回报 lead；不覆盖旧稿、不擅自发布。

## 流程摩擦
- 设计会话按 brief 未自行上传公网；lead 复核后发布到新路径 `/proto/market-buyer-2026-12-20/`，不覆盖旧稿。首次用工作区检出 HTML（CRLF，388,404 B）上传后与设计记录的 SHA-256 不符，随即用 git 原始 blob（LF，387,108 B）重传并回读哈希一致（`dfbcfd4f…`）。

## 结果（lead 复核并发布公网，2026-12-20 22:0x）
- 设计分支 `design/market-buyer-2026-12-20@829e432b`（基线 `84042589`，只 docs 44 文件 +3585；已合 test merge `7222222c`）；回执 `node tools/check-receipt.mjs --strict` 通过；只追加 `registry.json` 的 `market-buyer-2026-12-20` 条目，存量 design-assets 失败 138→137、新增 0（未跑 --write，超设计白名单）。
- 原型复核：`docs/prototypes/market-buyer-2026-12-20.html` 387,108 bytes、SHA-256 `dfbcfd4fef3c47978c94c4f4475b8179b58d914c6fcc1ec7a2b584a85e76c897`；`verify-output.txt` **352 PASS / 0 FAIL**（390×844 与 375×812 各 176）；0 外链/0 console error；抽看 390-browse/detail/confirm 截图与实测摘要；2 列比较卡、三段式底部弹层（蛋信息/母本+全部父本平铺/底部购买）、确认与成功同弹层不叠层、积分不足可见还差+签到、空结果/真空分离、默认无假购物车/查看亲本/旧 48h 文案。
- **公网已发布并回读**：https://xbzs.fun/proto/market-buyer-2026-12-20/index.html → **200 / 387,108 B / SHA-256 `dfbcfd4f…` 同设计记录**；截图 `390-browse.png`、`390-detail.png`、`390-confirm.png`、`old-vs-new-390.png` 与 `README.md` 均 200。旧 v1–v4/旧链接未覆盖。
- 状态 = **review**（原型等用户审）；未改 `src/`、未派实现、不部署应用。方案待拍板 D-01 真购物车 / D-02 游客只读 / D-03 卖家口碑 / D-04 订单状态，H-01/H-02 统计口径与底部弹层形态/放心买文案待确认；Q-20261220-06 open。
- lead 未独立重跑 `verify.cjs`（采用交付的 verify-output.json 与 verify-summary.json，并抽看关键截图/文件哈希）；用户确认前不进入实现。
