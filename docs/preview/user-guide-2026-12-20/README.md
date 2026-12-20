# 小布助手 · 对外使用指南手册（2026-12-20 返工稿）

> 按用户 2026-12-20 08:41 的评审反馈返工：**核心没打透，返工重写内容，不是只改文案**。
> 本次只改 `docs/` 预览与回执；未改 `src/`、`functions/`、`scripts/`、`tools/`；未部署应用、未打包、未跑全量测试。

## 公网地址（2026-12-20 上传并回读）

- 主地址：https://xbzs.fun/proto/user-guide-2026-12-20/index.html
- 短路径同步：https://xbzs.fun/proto/guide/index.html
- 页面为单文件 `index.html` + 同目录 `assets/`；上传后 HTML 与所有引用图片均 HTTP 200。

## 这版怎么解决「核心没打透」

| 用户反馈 | 这版对应位置 |
| --- | --- |
| 用户不知道 APP 能解决哪些问题；先讲「解决什么问题、为什么值得换」 | 首屏定位改为「孵蛋全流程解决方案」；`#why` 用「没有这套流程时 → 用小布助手之后」5 组对照；同节给出与常见图鉴 / 计算器 / 单点小程序的差异表（只比能力组合，不贬低、不写唯一 / 第一）；列出适用人群场景 |
| 1）看板：方便看收集度、还缺哪些精灵 / 蛋组 / 种公 / 目标奖牌 | `#look` 看板 + 收集：进度、每个号独立算、目标奖牌组合、配窝建议按概率分级；母本缺口 / 种公矩阵 / 怎么补；4 张真实截图 |
| 2）为多账号量身定制的互相补蛋方案 | `#multi`：工具箱账号 vs 游戏角色的区别；看板多选 / 家园 / 收集 / 蛋仓 / 我的角色五种切号；`火花小号 → 示例玩家、水蓝小号` 实例；三条硬规则（本号直配 / 跨号传蛋 / 不能跨号拼父母、种公不跨号搬）；已确认现网没有「小组求助」，改为「加入计划 / 去集市筛选」 |
| 3）换蛋集市：多余的蛋换积分、积分买缺的蛋；把换蛋链路和效率提升说清 | `#exchange`：8 步链路卡（每步写「你做 / 它帮你 / 省掉」）+ 积分循环图 + 6 条提效明细 + 交易规则小抄；蛋仓 / 集市展开 / 货架 3 张真实截图。**未写未上线的货架重制**，只写正式站当前五入口 / 现有货架 |
| 4）战斗采集和地图采集，游戏外辅助 | `#capture`：战斗采集（赛季奇遇目标设置、命中提醒）、地图 / 跑图采集（地图 / 雷达 / 列表 / 稀有与目标 / 保留 10 分钟）、悬浮窗 / 悬浮球三张能力卡；3 张当前页面截图；明确只读取 / 整理 / 提醒，不修改游戏数据，不替代操作 |
| 5）QQ 群小阿布介绍全一点，并给出群 | `#bot`：主群 **1124313894**；绑定 / 多 UID、`rc生蛋了吗` 查蛋并同步蛋仓与配窝、`rc图鉴`、`rc配种`、群管理指令；订单提醒全时序；明确只提醒 / 同步、不判交易；CSS 聊天流程示意（**非 QQ 截图**）+ 真实订单页截图；群号 / 计费等来源与未实测项写清 |
| 图文并茂、不要大段说明文 | 全篇以短句、要点、对照表、链路卡、流程条、图卡为主；封面核心 5 点 + 下载 / 群号；顶部横向章节导航 +「我该看哪一章」入口；18 个 `img` 标签 / 16 个唯一真实界面截图文件（均有图注与示例数据声明） |
| 响应式、锚点、打印、可读性 | 375 / 390 / 768 / 1280 无横向溢出；顶部导航、章节目录、返回顶部、复制群号按钮；`@media print` A4（隐藏顶栏 / 按钮，展开链接地址，图卡分页保护） |

## 页面结构（锚点）

| 区块 | 锚点 | 内容 |
| --- | --- | --- |
| 封面 | `#top` | 定位、一句话价值、5 个核心价值 pill、安卓 / 电脑 / 网页下载、QQ 主群 1124313894、资料日期、看板配窝建议手机图 |
| 为什么值得换 | `#why` | 30 秒看懂、5 组「没有它时 → 用小布助手之后」、差异对比表、我该看哪一章 |
| 3 分钟上手 | `#start` | 4 步（拿数据 → 看板选目标组合 → 怎么补 → 换蛋 / 同步 / 加群）；安卓 / 电脑 / 网页选择卡；提示必须选目标奖牌组合 |
| 看板 + 收集 | `#look` | 看板进度 / 目标档 / 配窝建议；收集的精灵背包 / 母本 / 种公；怎么补三规则；4 张截图（看板配窝、母本缺口弹窗、母本列表、种公矩阵） |
| 多号 / 多角色 | `#multi` | 工具箱账号与游戏角色；5 种切号方式表；跨号补蛋截图实例；3 条硬规则；3 张截图（家园切号、我的角色 chips、蛋仓角色下拉、家园配对） |
| 换蛋全链路 | `#exchange` | 8 步链路卡、积分循环图、6 条提效点、8 条规则小抄；3 张截图（蛋仓、集市展开、货架） |
| 游戏外采集辅助 | `#capture` | 战斗采集、地图 / 跑图、悬浮窗 / 悬浮球 3 张能力卡；与主线联动 & 边界；3 张截图（我的附近卡、附近地图、战斗卡） |
| QQ 群小阿布 | `#bot` | 主群 1124313894；命令清单；提醒时序；群聊流程示意 + 真实订单页截图；边界与来源说明 |
| 我的 / 账号 / 数据 | `#my` | 我的页结构、登录 / 同步 / 导出 / 清空 / 隐私；2 张截图（我的账号页、设置） |
| 常见问题 | `#faq` | 12 条：空数据、看板建议为空、多号互填、五块区别、上架资格、积分与超时、换蛋登录、家园生蛋、小阿布、数据隐私、采集失败、悬浮窗 |
| 下载与反馈 | `#download` | 安卓 APK / Windows / 网页版下载、QQ 主群、GitHub Issues / 仓库 / 备用入口 |

## 截图清单与来源

所有应用截图均为 390×844 手机视口，2026-12-20 抓取。正式站页面为 `https://roco-toolbox.pages.dev/`（与 `https://xbzs.fun/` 同包）。没有用测试站专属标注模式或测试站专属行；页面图片无标注。

| 资产（页面引用） | 页面 / 场景 | 来源与数据 |
| --- | --- | --- |
| `assets/dashboard-pairs-390.png` | 看板配窝建议：80% 胆小 火花，`火花小号 → 示例玩家、水蓝小号` | 正式站 + 3 个示例账号 fixture（`backup-sample.json`、`backup-breed-pair.json` 克隆改色为水蓝蓝），`capture-v2-main.mjs` |
| `assets/dashboard-top-390.png` | 看板顶部进度 / 目标组合（留档，页面用于封面以外时可替换） | 同上 |
| `assets/mother-gap-dialog-390.png` | 母本缺口「怎么补」：本号直配空、跨号传蛋 100% 胆小 水蓝小号 → 示例玩家、加入计划、去集市筛选 | 正式站 + 同一组 fixture；只筛主号，`capture-v2-main.mjs` |
| `assets/mother-list-390.png` | 母本列表：未收集 211 · 其他号可补 1 | 同上 |
| `assets/studs-matrix-390.png` | 种公覆盖矩阵 | 同上 |
| `assets/home-accounts-390.png` | 家园下拉切号：火花小号 / 示例玩家 / 水蓝小号 | 正式站 + 3 个示例账号及构造的 Home 快照 |
| `assets/home-pair-390.png` | 家园实际配对卡片 | 正式站 + 同组示例账号（火花 / 火神） |
| `assets/my-accounts-390.png` | 我的页身份卡 / 角色 chips / 四入口 | 正式站 + 3 个示例账号，本机未登录模式（示例数据） |
| `assets/my-settings-390.png` | 我的页设置尾部 | 正式站 + 3 个示例账号 |
| `assets/eggstock-390.png` | 换蛋 → 蛋仓：全部 / 自产 / 特殊 / 待标注、工具行 | 正式站页面 + Playwright 路由 mock 登录态、示例蛋仓 / 集市 / 订单数据（`capture-v2-exchange.mjs`） |
| `assets/eggstock-roles-390.png` | 蛋仓角色下拉：甲的大号（3）/ 甲的小号（1） | 同上 |
| `assets/exchange-hub-390.png` | 换蛋五入口（计划收集 / 集市 / 蛋仓 / 货架 / 订单） | 同上（页面未直接引用，留档） |
| `assets/market-grid-390.png` | 集市聚合卡（×N 在售） | 同上（页面未直接引用，留档） |
| `assets/market-egg-dialog-390.png` | 集市「火花」物种弹窗：88 积分（我）/ 160 积分（阿丁） | 同上 |
| `assets/shelf-390.png` | 我的货架：在售 / 未上架、88 积分在售、已有人下单提示 | 同上 |
| `assets/orders-390.png` | 我的订单：待确认 / 待交付；买家 / 卖家提示 | 同上（页面用于小阿布章节「提醒落地」） |
| `assets/my-nearby-390.png` | 我的 → 附近精灵卡：6 只、稀有 4、目标 2；战斗 / 跑图、完整列表 | 本地开发页 `http://127.0.0.1:5311`（与正式站同 release 源码；正式站页面不能注入演示快照），通过动态 import 往 `nearbyStore` 注入 `NearbySnapshot`（6 只示例精灵、坐标、遭遇），`capture-v2-nearby.mjs` |
| `assets/nearby-map-390.png` | 附近页：强提醒、附近 6 只 / 稀有 4、地图 · 卡洛西亚大陆、筛选 全部 / 稀有 / 目标 | 同上（local dev 注入示例快照） |
| `assets/nearby-battle-390.png` | 战斗采集卡：赛季奇遇 · 喵喵、守卫龙棋士、命中目标、战斗目标编辑器 | 同上（local dev 注入示例遭遇） |

- 截图内示例数据来自仓库 fixture / 本地 mock（含模拟登录态与模拟集市订单），**不是真实用户数据、不是真实交易**。
- 旧版遗留的 `prod-*`、`v2-*`、`empty-*` 等文件保留在原目录作档案；页面只引用上表语义文件名。`v2-*` 是本次抓取的原始命名，`capture-v2-*` 日志可对应。
- 正式站当前页面底部时间为 `2026-12-19 22:50 · 正式`（截图时读取）；指南只写「正式站当前版本」，未写死版本号。

## 事实来源与核对（新增 / 重写部分）

所有产品事实按仓库文档 + 当前 `origin/release` 代码 + 2026-12-20 正式站实测核对；不把推断写成事实。

- 价值 / 多号：
  - 跨号补蛋：`src/domain/gapFill.ts:152-153`（本号直配 = 本号方案；跨号传蛋 = 别的号方案，配好后传蛋，种公不跨号搬）；`src/domain/studCoverage.ts:230`（种公是成体、不能跨号搬）；`src/domain/motherNest.ts:555`（本号有直配也保留跨号线，2026-12-05 口径）。
  - 现网没有小组求助：`src/ui/GapFillDialog.tsx:167-169` 注释（2026-12-08 S35 删除「小组求助 / 小组求蛋」卡）；当前右上卡按钮：`src/ui/GapFillDialog.tsx:184-205`（加入计划 / 去集市筛选）；`src/ui/MotherView.tsx:803`（未收集 X · 其他号可补 Y）。
  - 看板账号多选与目标槽位：`src/ui/Dashboard.tsx:128-129`、`:481-565`；`src/ui/TargetGradeSelector.tsx:50-66`（四个组合）；`src/ui/Dashboard.tsx:570`（未选目标时提示没有槽位）。
  - 角色 / 账号：`src/ui/profile/sections/IdentityPanels.tsx:342-519`（我的角色：UID、备注、删除、手动添加）；`src/ui/plan/EggStockView.tsx:160-202`（蛋仓角色单选、带蛋数）；`docs/汇报/回执-S30-换蛋蛋仓角色切换-2026-12-18.md`、`回执-正式站-换蛋蛋仓角色切换修复-2026-12-19.md`（按账号记忆、切 me 重置、进出保留）；`src/ui/Home.tsx`（家园切号）。
- 换蛋全链路 / 积分：
  - 五入口与「计划收集只列自己需求」：`src/ui/plan/EggMatchingHub.tsx:258-271`、`:381-414`、`:470-472`；`src/ui/plan/EggMatchingHub.tsx:761`（计划只影响自己；集市能买到的蛋不必再发需求）。
  - 全服集市、不分组：`src/ui/market/MarketPage.tsx:1361`（全服 · 不分组 · 只做上架与购买）；`src/ui/plan/EggMatchingHub.tsx:90-95`。
  - 上架资格 / 跳过原因：`src/ui/plan/EggStorePage.tsx:571-576`（仅普通蛋 + 非串窝 + 双奖牌 + 已标注；跳过原因分项）；`docs/方案/积分制买蛋与集市-2026-12-05.md`（价格 1~999、挂出/上架、改价/下架、下单冻结、撤单、确认）；`docs/方案/集市-交易流程-2026-12-06.md`。
  - 蛋仓子页签 / 工具：`src/ui/plan/EggStorePage.tsx:355-362`、`:711-789`；标注写回：`docs/汇报/回执-S32-标注写回与统一状态-2026-12-19.md`（单颗完整父母 / 高重 / 分贝 / 绿窝；批量只写性格 / 体型 / 声音；本地 overlay + API 写回）；`src/ui/plan/EggStockView.sync.test.tsx:57`。
  - 集市搜索 / 排序 / 聚合：`src/ui/market/MarketPage.tsx:137-145`、`:232-236`；`docs/汇报/回执-S30-集市搜索-2026-12-13.md`（×N 聚合卡、`EggGroupCard`）。
  - 订单状态 / 动作：`src/ui/market/MarketPage.tsx:793`（筛选项）、`:832-839`、`:1613`、`:1630-1645`；`src/api/market.ts`；`docs/汇报/回执-S30-集市接服务端-2026-12-08.md`（`/api/market/*`、`/api/points/*`）。
  - 积分规则：`functions/_lib/market/store.ts:214`（首次访问账户 100 分 + initial 流水）；`src/domain/market.ts:71-73`（`SIGN_IN_POINTS=50`、`SIGN_IN_POINTS` 每日一次、`BOT_FEATURE_COST=2`）；`docs/汇报/回执-S29-集市定时任务-2026-12-08.md:54-63`（0/8/16/24h 提醒、发货后 48h 自动确认、下单后 72h 未交付退款）。
  - **已知现网文案不一致（未改代码）**：`src/ui/market/MarketPage.tsx:1613` 购买弹层提示写「卖家 48 小时内未交付会自动退回」，但服务端定时任务 `functions/_lib/market/tick.ts:27-28` 为 `AUTO_CONFIRM_HOURS=48`（发货后）/ `REFUND_HOURS=72`（下单后未交付）；手册按服务端规则写 72h / 48h，并在 FAQ 与小抄注明「页面提示若不同以订单页实际为准」。建议 lead/实现后续统一文案。
- 游戏外采集：
  - 战斗目标与命中：`src/collector/battleTargetStore.ts:8-...`（性格 / 性别 / 声音 / 体型多选，`any` / `all`；命中变色）；`src/ui/NearbyBattleCard.tsx`（赛季奇遇、命中目标、目标编辑器）；`src/ui/BattleHudOrb.tsx`（系统级悬浮球变色 / 详情）；`src/collector/overlayPanels.ts`（战斗 / 跑图悬浮窗块）。
  - 附近 / 地图 / 雷达：`src/ui/Nearby.tsx:265`、`:395-401`、`:559-575`、`:811-823`、`:870-915`、`:948`（默认地图、可切雷达 115m / 列表；全部 / 稀有 / 目标；高价值保留 10 分钟；地图仅部分场景如 10003）；`public/maps/maps.json`（10003 卡洛西亚大陆）；`src/nearby/nearbyFilterStore.ts`；`src/collector/nearbyStore.ts`。
  - 采集不自动入库：`src/ui/Nearby.tsx:756`、`:476`（附近页开始采集只刷新地图 / 列表；入库用「我的 → 单次采集」）；`src/ui/profile/sections/CollectNearbySection.tsx`（我的卡：单次 / 持续 / 附近 / 战斗 / 跑图）。
  - 说明：附近 / 战斗三张截图由 `capture-v2-nearby.mjs` 在本地 Vite dev 页注入 `NearbySnapshot` 得到；正式站页面同源码，但正式站无法从外部注入该内存 store，因此这三张标注「本地开发页（正式站同源码）」。未用测试站或伪造 UI。
- 小阿布：
  - 群号 1124313894：`docs/汇报/群聊要点-2026-12-05.md:3`、`docs/方案/积分制买蛋与集市-2026-12-05.md:9`、`docs/分析-机器人代码审计与改色权限-2026-11-22.md`（主群日志 1969 条）；页面注明群号 / 规则以群公告为准。
  - 指令：`docs/机器人能力全景-2026-11-17.md:54-55`（`rc绑定uid`、`rc我的uid`）、`:68`（`rc图鉴`）、`:70`（`rc配种`）、`:77`（`rc生蛋了吗`）、`:95-96`（`rc换蛋接入` / `rc换蛋停用` 仅群管理员）；`docs/方案/小阿布-集市改造-2026-12-06.md:8-26`（机器人只做通知 / 同步、不参与交易判定；旧换蛋指令退场；绑定只由超管配置、App 无入口）。
  - 同步配窝：`docs/汇报/回执-S31-rc更新家园配窝-2026-12-19.md:9`（`rc生蛋了吗` ingest 的有效配窝写入 `scene_json`，Home 按 `capturedAt` 合并）；`docs/项目记忆/现状.md:575-582`。
  - 提醒：`docs/方案/小阿布-集市改造-2026-12-06.md:10-18`（下单 @卖家；发货后 0/8/16/24h @买家；48h 未确认兜底；72h 未发货取消退款通知双方）；`docs/汇报/回执-S29-集市定时任务-2026-12-08.md:54-63`。
  - 计费：`docs/方案/积分制买蛋与集市-2026-12-05.md:169`、`src/domain/market.ts:72-73`（群内小阿布功能 -2 / 次，仓库口径）；未在群内实测，页面写「按群内规则，部分功能按次消耗积分，仓库口径 2 分/次，以群内提示为准」。
  - 未实测项：本次没有 QQ 登录态，未在群内发送 `rc` 指令 / 截聊天图；`rc换蛋接入` / `rc换蛋停用` 是否仍启用、群接入方式、管理指令规则、计费、机器人当前在线回复以群内实际为准。页面已注明「流程示意，非 QQ 截图」「来自仓库文档，具体以群内回复为准」。

## 已核验链接（2026-12-20 GET 回读 200）

| 用途 | URL | 状态 |
| --- | --- | --- |
| 安卓 APK | https://xbzs.fun/dl/android/roco-toolbox-latest.apk | 200 |
| 电脑版（Windows） | https://xbzs.fun/dl/pc/xiaobu-latest.exe | 200 |
| 网页版正式站 | https://roco-toolbox.pages.dev/ | 200 |
| 备用网页入口 | https://xbzs.fun/ | 200 |
| 项目仓库 | https://github.com/sasaki-ishiran/roco-toolbox | 200 |
| 问题反馈 | https://github.com/sasaki-ishiran/roco-toolbox/issues | 200 |

（`https://roco-toolbox-downloads.pages.dev/` 之前实测 404，未写入页面。）

## 验证结果

```powershell
# 本地静态服务器（在 docs\preview\user-guide-2026-12-20 目录）
python -m http.server 8787 --bind 127.0.0.1

# 页面验证（375 / 390 / 768 / 1280，滚动触发懒加载，检查溢出 / 图片 / 锚点 / 打印）
node docs\preview\user-guide-2026-12-20\capture\verify-final.mjs
```

`capture/verify-final-report.json`（2026-12-20 01:28 UTC 最近一次对公网 `https://xbzs.fun/proto/guide/index.html` 运行，`verify-public-v2.log`）：

- 375 / 390 / 768 / 1280：横向溢出 0、`body` 溢出 0；18 张 `img` 全部加载成功，0 破图；锚点 0 缺失；打印媒体顶栏 / 返回顶部均隐藏。
- 6 个外链 GET 全部 200。
- 页面标题、章节目录、返回顶部、打印按钮、复制群号按钮均在；CSS 无横向溢出。
- 设计资产：`node scripts/design-assets.mjs --check` 仍 exit 1（基线未登记 HTML 约 130 项，与本次无关）；本条目 `user-guide-2026-12-20` 在输出中 0 错误；因整体校验失败，未用 `--write` 更新生成索引（README 已记）。

上传公网后另外验证（`2026-12-20`）：
- `https://xbzs.fun/proto/user-guide-2026-12-20/index.html`、`https://xbzs.fun/proto/guide/index.html` HTTP 200；页面含新版标题 / 主群号；16 个唯一引用图片（18 个 img 标签）均 HTTP 200。
- 对公网 `https://xbzs.fun/proto/guide/index.html` 跑 `verify-final.mjs`：375 / 390 / 768 / 1280 无横向溢出；18 张图片加载；锚点 0 缺失；6 个外链 200；打印媒体隐藏顶栏 / 返回顶部。

## 复跑截图

```powershell
# 1) 正式站：看板 / 母本 / 怎么补 / 家园 / 我的 / 种公（需要 node_modules 里 playwright）
node docs\preview\user-guide-2026-12-20\capture\capture-v2-main.mjs

# 2) 正式站页面 + Playwright mock API：蛋仓 / 集市 / 货架 / 订单（示例登录态与数据）
node docs\preview\user-guide-2026-12-20\capture\capture-v2-exchange.mjs

# 3) 附近 / 战斗（本地 Vite dev 注入 NearbySnapshot，需要先起 Vite 5311）
node node_modules\vite\bin\vite.js --port 5311 --strictPort --host 127.0.0.1
node docs\preview\user-guide-2026-12-20\capture\capture-v2-nearby.mjs
```

- 三个脚本输出到 `assets/`（`SHOT_OUT` 可改），生成 `v2-*` 原始文件；页面引用的是语义化副本（`dashboard-pairs-390.png` 等）。
- 数据均为仓库 fixture / 构造的示例角色 / 本地 mock；不涉及真实账号、真实交易。
- 本次验证在 `D:\roco-build\wt-guide-manual` 使用共享 `D:\roco-build\wt-estock\node_modules` 的 junction（未入库、被忽略）。

## 未验证 / 待确认（留给 lead / 用户）

1. QQ 群内实际指令与回复、群管理接入方式（`rc换蛋接入` / `rc换蛋停用` 是否仍启用）、小阿布计费、是否仍在线：未在群内实测；手册写了常用指令与边界，并统一注明「以群内实际提示为准」。
2. 交易超时：服务端 72h 未交付退款 / 发货后 48h 自动确认，与购买弹层文案 48h 不一致；手册按服务端并加「以订单页实际为准」提示，建议实现方统一 `MarketPage.tsx:1613` 文案。
3. 附近 / 战斗截图来自本地 dev 注入，不是正式站直接抓取（正式站不能注入该 store）；已在图注和 README 标明。正式站页面文案 / 布局与截图同源码（release 8aad930 无 src 变更）。
4. 没有生成 PDF（保留打印样式）；没有 QQ 群二维码（仓库无公开二维码，未伪造；页面只给群号 + 复制按钮）。
5. 未写「货架重制」等未上线内容；只按正式站当前「计划收集 / 集市 / 蛋仓 / 货架 / 订单」与现有货架写。
6. 页面中的「新账号初始积分 100 分 / 每日签到 +50 / 小阿布 2 分每次」来自当前代码与仓库口径；未在真实新账号与 QQ 群内逐个实测。
7. 公网短路径 `/proto/guide/` 是原型目录同步副本；若后续配置 `https://xbzs.fun/guide/` 正式反代 / 目录，请由 lead 决定并重新回读。

## 版本记录

- 2026-12-20（玩家体验与转化优化）：基于真实《洛克王国：世界》玩家视角竞品调研与按指南下载实测（Windows `xiaobu-latest.exe` + `roco-toolbox.pages.dev` 正式站 + `xbzs.fun/proto/guide/` 响应式走查），优化 `index.html`：首屏钩子与三端选型前置、新增 Windows SmartScreen/Npcap 直链与兼容模式/冷启动等待/版本差兜底提示、安卓 VPN 冲突与安全合规承诺、网页版边界与游客母本体验说明；清理内审话术并统一「小布账号」命名；修复 851px 顶栏重叠、`#download` 按钮对齐与 URL 断词、第 05 章订单图偏小，并将 14 条 FAQ 升级为可折叠 `<details>` 手风琴。详尽评测与产品改进建议见 `docs/汇报/玩家真实体验与指南优化报告-2026-12-20.md`。
- 2026-12-20 09:xx：按用户 08:41 评审反馈重写内容与版式：价值先行、多号互填、换蛋全链路 + 积分循环 + 提效、战斗 / 地图采集、小阿布与主群、对比表；新增 3 账号 / 集市 / 订单 / 附近数据截图；更新公网两个路径。
- 2026-12-20 02:5x：首版评审稿（封面 + 页签功能平铺），已合入 release，作为历史保留。
