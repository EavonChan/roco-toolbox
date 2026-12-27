# 小布助手 · 推广手册 v2（精简文字 · 聚焦长处）交付说明

> 任务卡：`docs/任务卡/T-20261220-15-guide-v2-trim.md`；验收：`docs/验收/用户指南手册v2精简-验收用例-2026-12-20.md`（未改）。
> 用户原话（2026-12-20 22:47）：「小布助手这一版的核心内容都介绍好了，就是文字还是太多了，以及介绍对比有点多了，我们推广的用户可能已经使用了其他软件，所以对别的软件还是比较了解的，我们在文章中应该着重介绍我们小布助手的长处，这里还需要优化下」。
> 状态：docs-only 本地交付，分支 `docs/guide-v2-trim-2026-12-20`，待 lead 复核/发布；**本会话未上传公网、未部署、未合并 test**。
> 旧稿 `docs/preview/user-guide-2026-12-20/` 保留不改，旧公网 `/proto/guide/` 与 `/proto/user-guide-2026-12-20/` 未动。规划中的新公网地址 `https://xbzs.fun/proto/user-guide-2026-12-20-v2/` 由 lead 复核后发布（当前尚未上线，勿当已发布）。

## 1. 一句话结论

新版 `index.html` 在 390×844 默认状态下 `body.innerText` 去空白 **7,275 字符**（旧版实测 **10,682**），**减少 3,407 字符 / 31.9%**，低于 7,500 门槛 225；`#why` 由 1,383 降到 443，改为 6 条正向长处（每条 41–46 字）；旧版 before/after 对照表、能力定位对比表与对比式标题全部删除；全部 11 个锚点、群号 1124313894、三端下载、18 张图、FAQ、示例数据声明、事实边界与打印/复制群号/FAQ 交互保留。四宽度实测无横向溢出、0 坏图、0 console error。

## 2. 交付物（均在 `docs/preview/user-guide-2026-12-20-v2/`）

| 文件 | 说明 |
| --- | --- |
| `index.html` | 新版推广手册（单文件 HTML + 同目录 `assets/`；92,368 B） |
| `assets/` | 从旧稿整目录拷贝（61 个文件，未改内容）；页面引用 16 个唯一文件 / 18 个 `img` 标签，沿用旧稿截图与 alt |
| `README.md` | 本说明：实测口径/数字、每节字数变化、删除清单、事实来源、验证与边界 |
| `verify.mjs` | 可复跑 Playwright 验证（内置本地静态服务器，顺序单浏览器；同时只读测量旧稿基线） |
| `verify-output.json` | 最近一次完整实测数据（含四宽度、`#why` 文本、分节字数、交互、打印） |
| `verify-summary.txt` | 最近一次验证的控制台摘要（PASS/FAIL 与关键数字） |
| `screenshots/` | 本次新版实测截图：`v2-390-top.png`、`v2-390-why.png`、`v2-390-exchange.png`、`v2-390-download.png`、`v2-390-full.png`、`v2-1280-top.png`；旧稿 `screenshots/` 未动 |
| 回执（仓库根下） | `docs/汇报/回执-推广手册精简-2026-12-20.md` |
| 设计资产台账 | `docs/设计资产/registry.json` 仅追加 `user-guide-2026-12-20-v2` 条目；旧条目未动 |

## 3. 实测口径与数字

### 3.1 口径

- 工具：本 worktree 的 `@playwright/test`（Chromium headless），单浏览器顺序跑四个视口：375×812 / 390×844 / 768×1024 / 1280×900，`locale: zh-CN`，默认页面状态（不点“展开全部问题”，3 条 `open` FAQ 计入）。
- 字数：`document.body.innerText`，再 `replace(/\s+/g, '')`，即**去空白字符数**（中文、英文、数字、标点都算 1 个字符；`display:none` / 折叠内容不会出现在 `innerText` 中）。旧版同法复测 = **10,682**（含空白 12,033），与 lead 给的基线一致。
- 分节：`main > section` 各节 `innerText` 去空白（hero 无 id 记作 `top`）；不含顶栏、页脚、跳转链接与返回顶部箭头。分节合计 7,270 与整页 7,275 差 5（`跳到正文` 4 + `↑` 1）。

### 3.2 总字数

| 项目 | 旧版 `user-guide-2026-12-20` | 新版 `user-guide-2026-12-20-v2` | 变化 |
| --- | ---: | ---: | ---: |
| 390×844 `body.innerText` 去空白 | **10,682** | **7,275** | **−3,407（−31.9%）** |
| 390×844 `body.innerText` 含空白 | 12,033 | 8,414 | −3,619 |
| 375×812 去空白 | —（本轮未测旧版） | **7,275**（与 390 一致） | — |
| `body` 计算字号 | 16px | 16px | 未缩字号 |
| 门槛 | — | ≤7,500 | 余量 **225** |

- 旧稿 `index.html` 本轮 SHA-256：`fb81c3c00b7f10215c6d31f4cd833e130b9dad1dcb99786c54c31571fd186ffe`（与基线一致；git 无改动）。
- 新版 `index.html` 本轮 SHA-256：`276d62f40c6512271648faff8807ff8eb79df15eb8359cfa2e41f1083cbdb78a`（与 registry 登记一致）。
- 注：门槛只看默认状态；若展开全部 FAQ，`innerText` 会包含全部答案而增大，不作为本 AC 口径。

### 3.3 每节字数变化（390×844，去空白；来源 `verify-output.json`）

| 区块（锚点） | 旧版 | 新版 | 变化 | 降幅 |
| --- | ---: | ---: | ---: | ---: |
| 封面（`#top`） | 451 | 351 | −100 | −22.2% |
| 小布助手的长处（`#why`） | 1,383 | 443 | −940 | −68.0% |
| 3 分钟上手（`#start`） | 1,274 | 932 | −342 | −26.8% |
| 看板 + 收集（`#look`） | 843 | 652 | −191 | −22.7% |
| 多号 / 多角色（`#multi`） | 950 | 745 | −205 | −21.6% |
| 换蛋全链路（`#exchange`） | 1,993 | 1,107 | −886 | −44.5% |
| 游戏外采集（`#capture`） | 801 | 615 | −186 | −23.2% |
| QQ 群小阿布（`#bot`） | 850 | 711 | −139 | −16.4% |
| 我的 / 账号 / 数据（`#my`） | 582 | 472 | −110 | −18.9% |
| 常见问题（`#faq`，默认 3 条展开） | 833 | 692 | −141 | −16.9% |
| 下载与反馈（`#download`） | 510 | 361 | −149 | −29.2% |
| 顶栏 + 页脚 | 207 | 189 | −18 | −8.7% |
| **整页 `body.innerText`** | **10,682** | **7,275** | **−3,407** | **−31.9%** |

### 3.4 `#why` 六条长处（逐条实测字数）

`#why` 现为正向标题「为什么用小布助手？／六个实在的长处」+ 6 张编号卡片，每条 = 一句结果（h3）+ 一句短说明（p）。`li.innerText` 去空白字数：

| # | 长处（h3） | 短说明（p） | 字数 |
| --- | --- | --- | ---: |
| 01 | 多号互通，跨号补蛋 | 每个号独立算进度，还标出「源号 → 目标号」和出蛋概率，照着传蛋就行。 | 42 |
| 02 | 目标奖牌 + 配窝建议 | 选好目标奖牌组合，看板直接列出该配谁、用哪对父母、出蛋概率多少。 | 41 |
| 03 | 换蛋全链路 | 蛋仓标注 → 货架定价 → 集市买卖 → 订单确认；多余的蛋换积分，再用积分买缺的蛋。 | 42 |
| 04 | 游戏外采集与提醒 | 战斗命中高亮，附近地图 / 雷达与悬浮窗提醒；只读数据，不改游戏、不代操作。 | 44 |
| 05 | QQ 群小阿布 | 加主群 1124313894 绑定 UID：群里查待收的蛋、同步配窝，订单自动 @ 提醒。 | 46 |
| 06 | 不登录也能用，登录后云同步 | 看板与收集本地优先；登录小布账号后多端云同步，还能逛全服集市。 | 44 |

- 覆盖检查（verify 脚本自动断言）：多号互通 + 跨号补蛋 + 源号 + 概率；目标奖牌 + 配窝建议 + 父母；蛋仓 + 货架 + 集市 + 订单 + 积分；游戏外采集与提醒 + 悬浮窗 + 只读；小阿布 + 1124313894 + 同步配窝；不登录 + 云同步 —— 全部 true。
- `#why` 内最高级/承诺词扫描（唯一、第一〔除“第一次用”〕、最好、最强、最快、顶级、最佳、绝对、百分百、稳赚）命中 **0**。
- `#why` 内有 6 个 quick-nav 入口指向 `#start/#look/#multi/#exchange/#capture/#bot`；标题只写「按问题找章节」，没有把其他软件/品类当参照。

### 3.5 段落长度 / 可读性

- `#why / #start / #exchange` 内所有 `p / li / figcaption / td / .plat-warn / .callout / .mini-tag / .lead` 等文本块：**超过 100 字 = 0**；最长 77 字（`#start` 电脑版 3 个卡点），其次 75 字（网页版边界），`#exchange` 最长正文 59 字（货架上架链卡）。`#why` 单卡 ≤46 字。
- 全篇以短句、要点、卡片、表格为主；`#why`/`#exchange` 的说明全部改成一句一行，`#start` 只保留避坑/边界的短句；图注一条标题 + 一句短说明 +「示例数据」。未缩小正文字号（body 16px 与旧版相同），未用 `overflow:hidden` 藏正文。

## 4. 删除 / 改写清单（v2 对比旧稿）

### 4.1 `#why`：从「对比 + 痛点」改为「正向长处」

| 旧稿内容 | 处理 |
| --- | --- |
| 标题「如果你已经用过图鉴或孵蛋小程序，为什么还需要小布助手？」+ 引导段（小程序、互动地图、Excel 等） | **删除**；改为「为什么用小布助手？／六个实在的长处」+ 一句「从缺口、配窝到换蛋、提醒，一套数据把孵蛋全流程接起来。」 |
| `.ba`「没有这套流程时 / 用小布助手之后」5 行 before/after 对照表（含手填、来回对表、刷群等） | **删除**（含对应 CSS `.ba*`） |
| `.diff`「能力定位对比」3 段文字 + `.compare` 5 行「常见图鉴 / 孵蛋小程序 / 互动地图」表（数据来源 / 多号管理 / 换蛋方式 / 游戏外辅助 / 最适合） | **删除**（含对应 CSS `.diff*`、`.compare*`） |
| `.persona-grid` 三类人群卡（「不想靠人脑记 212 条进化链」「不用再切 Excel」「告别几百人群里刷屏接龙和双边干等」等） | **删除**（含对应 CSS `.persona*`） |
| quick-nav 标题「按你最想解决的问题，直接跳到对应章节」与带对比口吻的卡片副题 | 精简为「按问题找章节」+ 中性短副题；6 个入口保留 |
| 旧 `#why` 内任何其他软件/品类对照 | 新版 `#why` 全文命中禁用词 **0**（见 4.4） |

### 4.2 全篇「少对比」改写

| 位置 | 旧稿说法（举例） | 新版 |
| --- | --- | --- |
| 封面 `hero-desc` | 「市面上图鉴、孵蛋预测和互动地图各有擅长；小布助手直接读取…」 | 改为正向自述：「读取你的精灵仓库、蛋仓与家园，自动算出每个号缺哪些母本 / 种公…」 |
| 顶栏导航 | 「为什么值得换」 | 「小布长处」 |
| `#exchange` 引导 | 「告别群里刷屏等接龙…」 | 「集市全服、不分组、纯积分交易；多余的蛋挂出变积分，缺的蛋用积分下单。」 |
| `#exchange` 8 张链卡的「省掉」行 | 每卡「你做 / 它帮你 / 省掉」三行（如“省掉刷屏、扯皮、盯群”） | 每卡只留一句「怎么做 / 得到什么」，删掉 8 条「省掉」 |
| `#exchange` 积分循环说明 | 「为什么比群里换蛋快得多：不用苦等刚好有人互换…」 | 「下单积分先冻结为『结算中』，买家确认收货后才结算给卖家；撤单或超时自动退回。」 |
| `#exchange`「提效细节一览」6 卡 | 少试错 / 少翻仓 / 少白忙 / 少刷屏 / 少催单 / 少对账 | **整块删除**（内容与链卡、规则小抄重复，属冗余；腾出的字数用于保住规则与 FAQ） |
| `#multi` 引导 | 「多号玩家最头疼的不是没精灵，而是数据散、记不住、传错蛋…」 | 「每个角色独立算进度，再把『哪个号能补哪个号』标出来。」 |
| `#capture` 两张卡「用途」 | 「刷奇遇不用手工估算…」「少跑冤枉路」 | 删除两处用途 mini-tag，只留功能与边界；「两条采集怎么配合」压成一句 |
| `#bot` | 「旧版群内接单/催办指令已退场…」等背景解释 | 精简为「只提醒、不代操作：不自动发货、不扣分结算；交易统一在 App 集市。」 |

全页 grep 旧对比词（`图鉴|小程序|互动地图|竞品|其他软件|市面上|对比|告别|刷屏|接龙|干等|靠人脑|Excel|没有这套流程|用小布助手之后|能力定位|为什么还需要`）：**只命中 1 处**——`#bot` 的命令名 `rc图鉴 <精灵名>`（功能名，不是对比）；`#why` 为 0。

### 4.3 其他精简（保留信息，删重复/客套）

- 8 张换蛋链卡：去掉「省掉」字段与每卡小标题冒号后的重复说明，标题压成 2–7 字，正文每卡 25–59 字；8 步与全部关键事实（待标注、1~999、校验条件、搜索排序筛选、交付/确认、提醒时序）保留。
- `#exchange` 交易规则小抄 8 条全部保留，仅压短措辞（48h / 72h、100 初始分 / 签到 +50、2 分/次等数字未改）。
- `#start` 三端卡片与 4 步保留，避坑（SmartScreen、5~8 秒、Npcap + WinPcap 兼容模式、关闭其他 VPN、网页版不能采集）全部保留；文案由约 1,274 压到 932。
- `#bot` 5 条指令、绑定/查蛋同步/订单提醒时序/只提醒不代操作/计费参考口径保留；聊天示意卡压短（仍是 CSS 示意、非 QQ 截图）。
- `#my` 身份卡/四入口/采集 & 附近卡/设置区 + 4 条同步备份提醒保留并压短。
- `#faq` **14 条全部保留**（默认展开 3 条：Npcap/SmartScreen、网页版为空、采集安全）；答案压短、个别问题标题缩短；其余答案仍可点击展开 / 打印。
- `#download` 三端卡片、主群号 + 复制、GitHub Issues / 仓库 / xbzs.fun 备用入口保留；删除卡片里重复的纯文本直链小字（按钮本身即链接）。
- 17 个 `figcaption .cap-note` 从「界面示意 · 示例数据」压成「示例数据」；全局页脚仍写「配图均为示例数据演示，不涉及任何真实玩家账号或交易」。
- 顶栏品牌、返回顶部、打印按钮、复制脚本、FAQ 全展开/收起脚本、`<style>` 的响应式与 `@media print` 保留；删除不再使用的 `.ba / .diff / .compare / .persona / .chain-dl / .eff-*` CSS。

### 4.4 `#why` 反向断言（脚本自动）

- 禁用词列表：`没有这套流程时、用小布助手之后、常见图鉴、孵蛋小程序、互动地图、能力定位对比、图鉴、小程序、竞品、其他软件、市面上、对比、为什么还需要、以前 ·、用小布助手 ·` → **命中 []**。
- `#why .ba / .diff / .compare / .persona-grid / table.compare` 数量 **0**。
- 全页未出现 `货架重制 / 买方体验 / 比较卡 / 三段式 / P1 重设计 / 新货架` 等未上线原型词 → **0**；不把新货架/集市 P1 原型写成正式站功能。

## 5. 核心保留与事实来源

### 5.1 保留清单（verify 自动断言）

- 锚点：`#top #why #start #look #multi #exchange #capture #bot #my #faq #download` 全部存在；页内锚点 0 死链；无重复 id；6 个 quick-nav 入口存在。
- 群号 **1124313894**：封面、`#bot`、FAQ、`#download` 均出现；2 个复制按钮 `data-copy="1124313894"`；点击后剪贴板实测为 `1124313894`，标签变「已复制 ✓」并恢复「点击复制」。
- 下载链接：安卓 `https://xbzs.fun/dl/android/roco-toolbox-latest.apk`、电脑 `https://xbzs.fun/dl/pc/xiaobu-latest.exe`、网页 `https://roco-toolbox.pages.dev/`、Npcap、GitHub 仓库 / Issues、备用 `https://xbzs.fun/` 均在页面 `<a href>` 中。
- 图片：**18 个 `img` 标签 / 16 个唯一文件**，全部 `src="assets/…"` 同目录相对路径、全部有 alt、全部加载成功（0 坏图）；`assets/` 由旧稿原样拷贝，未重拍/未改图。
- 示例数据声明：17 个图注 `.cap-note` 全为「示例数据」；页脚全局声明保留；`#bot` 聊天卡注明「流程示意（非 QQ 截图）」。
- 事实边界：只读/不改游戏数据/不代操作；网页版不能采集/导入/悬浮窗；未登录可查 212 条进化链，登录后同步/换蛋集市；安卓/电脑才有悬浮；小阿布只提醒/同步不判交易。全部在页面正文保留。
- FAQ 14 条、打印样式（A4、顶栏/按钮/返回顶部/quick-nav/FAQ 工具栏隐藏、全部 FAQ 答案 block、外链 URL 展开）、复制群号、FAQ 全部展开/收起（14 开 → 0 开，标签同步）均通过实测。

### 5.2 六条长处的事实来源（全部沿用旧稿，未新增事实/数字）

| 长处 | 旧稿来源（文件 / 行号来自旧 README） |
| --- | --- |
| 01 多号互通，跨号补蛋（源号 → 目标号、出蛋概率） | `src/domain/gapFill.ts:152-153`（本号直配 / 跨号传蛋，配好后传蛋，种公不跨号搬）；`src/domain/studCoverage.ts:230`（种公成体不能跨号搬）；`src/domain/motherNest.ts:555`；`src/ui/MotherView.tsx:803`（未收集 X · 其他号可补 Y）；`src/ui/GapFillDialog.tsx:167-169,184-205`（旧小组求助已删；加入计划 / 去集市筛选）。旧 README 第 75–79 行。 |
| 02 目标奖牌 + 配窝建议 | `src/ui/Dashboard.tsx:128-129,481-565`（账号多选、目标槽位）、`:570`（未选目标无槽位）；`src/ui/TargetGradeSelector.tsx:50-66`（四种组合）；「父母、盒位、目标性格、出蛋概率、高概率优先/低概率折叠」沿用旧手册 `#look` 原文（该文已在旧稿按正式站实测核对）。旧 README 第 77–78 行。 |
| 03 换蛋全链路（蛋仓 → 货架 → 集市 → 订单 / 积分） | `src/ui/plan/EggMatchingHub.tsx:258-271,381-414,470-472`（五入口 / 计划只影响自己）；`src/ui/plan/EggStorePage.tsx:355-362,571-576,711-789`（蛋仓子页签、上架资格）；`src/ui/market/MarketPage.tsx:1361,137-145,232-236`（全服集市、搜索排序聚合）；`functions/_lib/market/store.ts:214`、`src/domain/market.ts:71-73`（初始 100 / 签到 +50）；`docs/方案/积分制买蛋与集市-2026-12-05.md`、`docs/方案/集市-交易流程-2026-12-06.md`、`docs/汇报/回执-S29-集市定时任务-2026-12-08.md:54-63`（48h/72h）。旧 README 第 80–88 行。 |
| 04 游戏外采集与提醒（战斗命中、附近地图/雷达、悬浮窗） | `src/collector/battleTargetStore.ts:8-...`（多选目标、any/all）；`src/ui/NearbyBattleCard.tsx`、`src/ui/BattleHudOrb.tsx`（命中变色）；`src/collector/overlayPanels.ts`（悬浮窗）；`src/ui/Nearby.tsx:265,395-401,559-575,811-823,870-915,948`（地图/115m 雷达/列表/保留 10 分钟）；`src/nearby/nearbyFilterStore.ts`、`src/collector/nearbyStore.ts`；只读不改见旧稿 `#start` 信任条与 `#capture`。旧 README 第 89–93 行。 |
| 05 QQ 群小阿布（群号 1124313894、查蛋、同步配窝、订单 @） | `docs/汇报/群聊要点-2026-12-05.md:3`（主群号）；`docs/机器人能力全景-2026-11-17.md:54-55,68,70,77,95-96`（绑定 UID、查图鉴、配种、生蛋了吗、群管理员指令）；`docs/方案/小阿布-集市改造-2026-12-06.md:8-26`（只做通知 / 同步、不参与交易判定；0/8/16/24h 提醒）；`docs/汇报/回执-S31-rc更新家园配窝-2026-12-19.md:9`（`rc生蛋了吗` 同步有效配窝）。旧 README 第 94–100 行。 |
| 06 不登录也能用，登录后云同步 | 旧手册 `#start` 信任条「不登录也能在单机完整使用看板与收集；登录后才会把快照与换蛋订单同步至云端」与 `#my`「不登录也能用；登录后解锁云同步与全服集市」原文；旧稿由正式站实测 + 2026-12-20 返工核对，本次未新增承诺或数字。 |

- 其他数字/规则全部沿用旧稿原值：母本 212 条进化链、价格 1~999 整数、初始 100 分 / 每日签到 +50 分、小阿布参考 2 分/次、发货后 48h 自动确认 / 下单后 72h 未交付退款、附近高价值保留 10 分钟、雷达 115m、提醒 0/8/16/24h、安装包 3.3 MB / 114 MB、解压 5~8 秒。未新增收益数字、排名或承诺。
- 旧 README 的「未验证 / 待确认」仍适用（QQ 群内实际指令/计费未实测；服务端 72h 与购买弹层 48h 文案不一致；附近/战斗 3 张截图为本地 dev 注入示例快照、正式站同源码；无 PDF/二维码）。

### 5.3 截图（沿用旧稿，未重拍）

- 16 个唯一引用文件：`dashboard-pairs-390`（封面 + `#look`）、`mother-gap-dialog-390`、`mother-list-390`、`studs-matrix-390`；`home-accounts-390`、`my-accounts-390`（`#multi` + `#my`）、`eggstock-roles-390`、`home-pair-390`；`eggstock-390`、`market-egg-dialog-390`、`shelf-390`；`my-nearby-390`、`nearby-map-390`、`nearby-battle-390`；`orders-390`；`my-settings-390`（均为 `assets/…-390.png`）。
- 来源、拍摄方式与「示例数据」声明逐图见旧 README 「截图清单与来源」；本次仅整目录拷贝 `assets/` 并保留 alt，图注文字压短（每图仍标「示例数据」）。
- 本轮新增的是**页面渲染截图** `screenshots/v2-*.png`（由 `verify.mjs` 在本地静态页生成），不是产品界面截图。

## 6. 验证命令与输出

```powershell
node docs/preview/user-guide-2026-12-20-v2/verify.mjs
```

关键输出行（与 `verify-summary.txt` 一致，exit 0，2026-12-20T14:57:35.540Z；完整见 `verify-summary.txt` / `verify-output.json`）：

```text
baseline user-guide-2026-12-20 390x844 body.innerText 去空白: 10682 (raw 12033)
new      user-guide-2026-12-20-v2 390x844 body.innerText 去空白: 7275 (raw 8414); 375x812: 7275; 目标 <= 7500; 降幅 31.9%
PASS AC-G3-01
PASS AC-G3-02
PASS AC-G3-03
PASS AC-G3-04
PASS AC-G3-05
PASS AC-G3-06
PASS AC-G3-07
PASS AC-G3-R1
PASS AC-G3-R2
PASS AC-G3-R3
PASS AC-G3-R4
PASS AC-G3-R5
viewport 375: overflowX=0 bodyOverflowX=0 imgs=18 broken=0 anchorsBad=0 consoleErrors=0 pageErrors=0 badResponses=0 failedRequests=0 nonLocal=0
viewport 390: overflowX=0 bodyOverflowX=0 imgs=18 broken=0 anchorsBad=0 consoleErrors=0 pageErrors=0 badResponses=0 failedRequests=0 nonLocal=0
viewport 768: overflowX=0 bodyOverflowX=0 imgs=18 broken=0 anchorsBad=0 consoleErrors=0 pageErrors=0 badResponses=0 failedRequests=0 nonLocal=0
viewport 1280: overflowX=0 bodyOverflowX=0 imgs=18 broken=0 anchorsBad=0 consoleErrors=0 pageErrors=0 badResponses=0 failedRequests=0 nonLocal=0
why banned hits: []; why old blocks: 0
strength items (6): 42, 41, 42, 44, 46, 44
coverage: {"multi":true,"target":true,"exchangeChain":true,"capture":true,"bot":true,"localFirstSync":true}
long blocks >100 in #why/#start/#exchange: 0; max=77
superlative hits: []; prototype hits: []
interactions: {"topnav":{"hash":"#exchange","targetTop":8816},"toTop":{"hash":"#top","scrollY":3},"quickNav":{"hash":"#capture","targetTop":10243},"copy":{"clipboard":"1124313894","labelAfterClick":"已复制 ✓"},"faqExpand":{"open":14,"label":"全部收起"},"faqCollapse":{"open":0,"label":"展开全部问题"},"copyLabelRestored":"点击复制"}
print: topbar=none toTop=none printBtn=none faqAnswers=["block"] httpAfter=" (https://xbzs.fun/dl/android/roco-toolbox-latest.apk)"
sha256 old=fb81c3c00b7f10215c6d31f4cd833e130b9dad1dcb99786c54c31571fd186ffe
sha256 new=276d62f40c6512271648faff8807ff8eb79df15eb8359cfa2e41f1083cbdb78a
RESULT: PASS (all checks)
```

其他相关检查：

```powershell
node tools/lint-copy.mjs
# 实测：扫描 src/ui（124 个 tsx），存量 8 条、新增 0 条，exit 0。docs 静态 HTML 不在 lint-copy 扫描范围。
node scripts/design-assets.mjs --check
# 实测输出见下方「设计资产校验」；user-guide-2026-12-20-v2 0 错误，整体 exit 可能因基线未登记 HTML 非 0（旧稿 README 第 130 行已记录基线）。
node tools/check-receipt.mjs docs/汇报/回执-推广手册精简-2026-12-20.md --strict
# 实测：exit 0（见回执）。
git diff --name-only
# 只应有 docs/preview/user-guide-2026-12-20-v2/**、docs/汇报/回执-推广手册精简-2026-12-20.md、docs/设计资产/registry.json
```

**设计资产校验**：`node scripts/design-assets.mjs --check` 实测 exit 1，错误全部来自基线旧条目 / 旧原型（未登记 84 项、扫描范围路径不存在、证据路径无效、内容指纹变化、缺少证据等），输出中**没有 `user-guide-2026-12-20-v2` 相关错误**；新条目已追加登记且 SHA 与 `index.html` 一致。未运行 `--write`（会改生成索引，不在白名单）。

## 7. 复跑方式

```powershell
# 工作区根目录：D:\roco-build\wt-guide-v2-trim-1220
# 依赖已在本 worktree 的 node_modules（@playwright/test）；无需起外部服务，verify.mjs 自带 127.0.0.1 临时静态服务器。
node docs/preview/user-guide-2026-12-20-v2/verify.mjs
```

- 脚本会写回本目录 `verify-output.json`、`verify-summary.txt` 与 `screenshots/v2-*.png`；只读旧稿目录用于基线。
- 单浏览器顺序测试，未跑全量单测 / tsc / 构建；未写 `src/scripts/tools/functions`。

## 8. 未验证 / 待 lead

1. **未发布**：未上传公网、未部署；`https://xbzs.fun/proto/user-guide-2026-12-20-v2/` 目前不存在，待 lead 复核后发布并让 `/proto/guide/` 指向新版（旧路径保留）。
2. 旧稿的未验证项沿用（QQ 群内实际指令/计费未在本轮重新实测；服务端 72h 与购买弹层 48h 文案不一致；附近/战斗截图来自本地 dev 注入示例快照；无 PDF、无 QQ 群二维码）。
3. 为了让总字数降到 7,275，删掉了重复的 `#exchange`「提效细节一览」6 卡与 8 条链卡「省掉」行；这些不是章节锚点，也不影响规则小抄 / 链路步骤 / 截图。若 lead 想保留其中某条，可在 225 字余量内补回（需同步更新验证数字与 registry SHA）。
4. 本轮仅改 `docs/` 新目录、回执与 registry 追加条目；未改任务卡状态（lead 维护）、未改验收文件、未改旧稿、未改 `src/scripts/tools/functions`。
5. `design-assets --check` 基线是否仍有其它未登记 HTML（旧 README 第 130 行记录约 130 项）见实测；`--write` 会改生成索引（不在白名单），未执行。

## 9. 版本记录

- 2026-12-20 22:5x（T-20261220-15，v2 精简版）：按用户 22:47 反馈，从旧稿 `user-guide-2026-12-20` 另建 `user-guide-2026-12-20-v2`；文字 10,682 → 7,275（−31.9%）；`#why` 重写为 6 条长处、删除全部对比表与对比式标题；新增可复跑 verify 脚本 / 输出 / 截图、README、回执、registry 追加条目。旧稿与旧公网链接保留，未发布新版。
