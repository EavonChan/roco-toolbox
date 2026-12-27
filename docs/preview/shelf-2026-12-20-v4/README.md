# 货架与备货仓库 v4 · 蛋详情弹窗纠正实测 README

> 任务 T-20261220-10 第三轮；工作树 `D:\roco-build\wt-shelf-density-1220`；分支 `design/shelf-density-2026-12-20`（v3 基线 `df3330263949db8498cacbf1a39df40ffe3697e2`）。
> 状态：**评审中 · 仅原型 · 只改 `docs/`**；未改 `src/`、未打包、未部署、未上传；v1/v2/v3 文件、截图、方案、README、链接全部原样保留。
>
> 用户 20:4x 纠正原话：**「不是单独一个页面，是弹窗」**。
> 本轮唯一核心：把 v3 在售卡点击后的「蛋详情」从整页视图改为**居中 modal 弹窗（role=dialog / aria-modal=true）**；其余 v3 内容、密度、在售标签/放心买、全选上架、只读两按钮规则全部保持。
>
> v4 原型：[shelf-warehouse-2026-12-20-v4.html](../../prototypes/shelf-warehouse-2026-12-20-v4.html)（370,940 bytes，SHA-256 `b4ffa1d24c57d5030dcf9dce0b6e78130c98612bb1fed55ae7b5086c5231693e`）
> v4 方案：[货架与备货仓库-2026-12-20-v4-弹窗修订.md](../../方案/货架与备货仓库-2026-12-20-v4-弹窗修订.md) · v4 对照图：[v3-vs-v4-390.png](./v3-vs-v4-390.png)（852×1100，v3 整页 vs v4 弹窗）

## 1. 怎么看 / 复跑

直接用浏览器打开 v4 HTML（`file://` 自包含：CSS/JS/绿窝图/6 张奖牌全部内嵌 data URI，0 外部请求、0 坏图）。宽屏左下演示面板 `≤560px` 隐藏；`?state=` 仍 13 个：

` shelf | warehouse | price | list-sheet | batch | batch-sheet | empty-shelf | empty-warehouse | search | search-selected | search-batch | detail | detail-manual `

- `?state=detail` / `detail-manual` 现在直接呈现**弹窗态**（s1 系统标注 / s2 手动标注）；`detail` 弹窗下底层 8 张在售卡仍在 DOM 并被遮罩压暗。
- 桌面演示面板共 13 个按钮，标题改为「演示状态 · v4 弹窗蛋详情 · 仅评审」。
- 验证（只读原型；使用测试工作树已安装的 `D:/roco-build/wt-int1218/node_modules/@playwright/test`）：

```text
node docs/preview/shelf-2026-12-20-v4/verify-v4.cjs
```

## 2. 本轮核心：蛋详情弹窗实测（Chromium 153.0.8010.12，DPR1，`file://`）

打开方式：在售卡整卡（正文 `.measure`、蛋图 `.egg-wrap`、特征行 `.traits` 等非按钮区域）点击 → 弹窗。卡内 `改价`/`下架` 仍直接执行原动作、不误开弹窗；备货行点击仍只勾选。

### 2.1 对话框几何（`DIALOG` 真实输出）

| 项目 | 390×844 | 375×812 |
| --- | --- | --- |
| `[role=dialog][aria-modal=true]` | 存在，即 `[data-ann="egg-detail"]` | 同 |
| `aria-labelledby` | `detail-title` →「蛋详情」 | 同 |
| 面板位置与尺寸 | **358×416.5**，x **[16..374]**，y **[213.7..630.3]** | **343×416.5**，x **[16..359]**，y **[197.7..614.3]** |
| 左右留白 / 是否顶满 | 16px / 16px；不顶满（上下各 213.7px） | 16px / 16px；不顶满（上下各 197.7px） |
| CSS | `width:100%; max-width:358px; max-height:85dvh; border-radius:18px; background:#fff; overflow:hidden` | 同规则，可用宽度 343 |
| 计算后的 `max-height` | `85dvh` = **717.4px**；实际 416.5 ≤ 717.4+2 | `85dvh` = **690.2px**；实际 416.5 ≤ 690.2+2 |
| 阴影/边框 | `0 24px 60px rgba(15,23,42,.35)`、1px 浅边、白底 `rgb(255,255,255)` | 同 |
| 打开后焦点 | `document.activeElement` 的 `data-ann = egg-detail`（dialog 获焦） | 同 |
| 关闭 X | 右上 **44×44px**，文字 `×`，`aria-label="关闭"`（390 x[325..369] y[218.2..262.2]；375 x[310..354] y[202.2..246.2]） | 同 |
| 头部 | `.dt-bar` 356×52（390） / 341×52（375）；标题「蛋详情」+「已标注，信息只读」+ X；**无返回箭头/整页头** | 同 |

### 2.2 半透明遮罩与底层仍在（不是单独页面）

- `.detail-mask data-ann="egg-detail-mask"` 位于手机框内 `position:absolute; inset:0; z-index:30`，全屏 390×844 / 375×812；里面 `<button type="button" class="detail-backdrop" data-ann="detail-backdrop" aria-label="关闭弹层">` 也是全屏按钮，`background-color = rgba(15, 23, 42, 0.42)`（alpha 0.42）。实测 `backdrop` 与 `mask` 的 rect 均铺满视口，面板居中压在上面。
- 打开前在页面给 `[data-ann="onsale-list"]` 打标记并记住节点引用；打开后仍 **`same node = true`**、`data-keep="yes"`、`onsale-list` 有宽高 **370×558 @x10 y227**（390）/ **355×558 @x10 y227**（375），**8 张在售卡仍在 DOM 且都在视口内有尺寸（8/8）**；页面 `.page` rect 前后一致（top 92、宽=vk、高 752/720）。`openDetail`/`closeDetail` 只重渲染 floating/detail/overlay，不调用 `renderAll`/`renderPage`，所以页面 chrome（「小布助手」、看板/家园/收集/换蛋/我的、计划收集/集市/蛋仓/货架/订单、子页签、提示条）全部仍在原位，只是被遮罩压暗；无路由切换、无单独页面。
- 关闭路径：**X** `detail-close`、**点遮罩** `detail-backdrop`（面板外）、**Esc**；三者都清除 `egg-detail`/mask，`onsale-list` 仍是同一节点（标记保留），8 卡仍在。实测后回到原在售列表。
- 滚动位置：在 11 条在售状态下页面可滚（`scrollH 983 / clientH 752|720`），滚到 `scrollTop=80` 后开弹窗→ `scrollTop=80`、同一列表（11 卡）；按 Esc 关闭 → `scrollTop=80`、同一列表、`data-scroll-keep=yes`、11 卡仍在。`renderPage()` 若被改价保存等动作触发，在 `S.detailId` 存在时恢复 `scrollTop`。
- **无 `.detail-page`、无 `data-ann="detail-back"`、无 `dt-back` 返回箭头**；v4 HTML 中「查看详情」/`price-view-detail`/`.view-detail` 均 0 次。

### 2.3 弹窗内部结构（正文仍与 v3 只读信息一致）

- 顶栏 52px：`h2#detail-title`「蛋详情」（15px/700）+ 只读胶囊「已标注，信息只读」+ 右侧 X（44×44，aria-label 关闭）。
- 正文滚动区 `.dt-scroll[data-ann="detail-scroll"]`：`flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain`；390/375 正文可视高 300px（内容约 300px，正常无滚动条）；**压力测试**临时 `max-height:240px` → 正文可视 123px、内容高 300px、可滚 177px（滚动到 `scrollTop=177`）、底栏仍在面板内；恢复后 `max-height` 仍为 85dvh、scrollTop 回 0。两视口同样结果（`DIALOG-SCROLL`）。
- 正文内容：
  - 第一卡 `.dt-hero`：左小卡（52×58 CSS 蛋图，绿窝图标）蛋名 13px + `性格 · 体型`；右三格 `身高 0.430 m` / `体重 18.800 kg` / `声音 [图标] 婉转声`（11px/700，实测无裁切）；元信息 `获取时间 2026-12-19 21:08`、`标注来源 系统标注/手动标注`（system 同行蓝色 `放心买`）、`售价 45 分`；system 蛋下方浅蓝说明 `放心买：系统全程追踪记录，性格资质不会出错。`（用户口径原话，不是保证/承诺）。
  - 第二卡「亲本信息」：两张只读样例卡（母/公、名字、性格 chip、奖牌图标/特征、高重）；s1 母布是石/公火豆丁；s2 母火豆丁/公布是石。
  - **无** `选择亲本 / 更换亲本 / 标注此蛋 / 保存标注 / 批量标注同类蛋 / 编辑` 文案；无 input/textarea/select/contenteditable（`editables=0`）；无查看详情文案/假入口；`clipped=[]`、坏图 0、`docW=390/375`。
- 底部动作栏 `.dt-actions[data-ann="detail-actions"]`：**仅 `改价`、`下架` 两个按钮**（各 flex:1，高 **44px**，绿实心 / 浅灰，圆角 10px）；390 footer 356×63 x[17..373] y[566.3..629.3]；375 341×63 x[17..358] y[550.3..613.3]；`footerInside=true`，不跑出面板（面板 y[213.7..630.3] / y[197.7..614.3]）。
- `allBtns=["×","改价","下架"]`（整层仅这 3 个按钮：X + 两个动作）；`actionBtns=["改价","下架"]`。

### 2.4 弹窗内动作实测

- **改价**：点弹窗底部 `detail-edit` → 现有改价浮层（z40）覆盖弹窗：标题 `改价 · 布是石`、副标题 `正在售卖 45 分`、输入预填 `45` 并聚焦；浮层保留在弹窗之上、原弹窗仍在 DOM（`egg-detail`=1）。浮层内 `price-view-detail`=0、`.view-detail`=0、无「查看详情」。
  - 填 **48** 确认 → toast `已改价为 48 分`，浮层关闭，**弹窗保持打开**且 `detail-price` 变 `48 分`，背后 `onsale-price-s1` 同步 `48 分`；再点 X 关闭弹窗回在售，s1 卡价仍 48。取消/Esc 不改价（浮层关闭回到弹窗，沿用 v2 校验）。截图用 50 演示 `390-detail-after-price.png`（显示 50 分/toast 已改价为 50 分）。
- **下架**：点 `detail-delist` → 沿用 v2 即时下架（无二次确认、保留上次定价），弹窗关闭并回货架备货子页；验证用例 s3 → 在售 **7** / 备货 **9**、`warehouse-row-s3` 在，`上次定价 30 分`，s3 在售卡消失；toast `已下架，可在备货仓库重新上架`。截图 `390-detail-after-delist.png` 从 s1 详情下架：首行 s1、上次定价 45 分。
- **X / 点遮罩 / Esc**：都只关弹窗回到原在售列表；关闭后底部浮层 `price-sheet`=0。Esc 在浮层打开时优先关浮层（不越过弹窗）。

## 3. v3 已验收内容保持（v4 回归实测）

### 3.1 首屏密度（与 v3 相同）

| 视口 | 在售初始 | 备货初始 | 结果 |
| --- | --- | --- | --- |
| 390×844 | 8/8 完整可见、卡高 135px、首卡 top 227 / 末卡 bottom 785 | 8/8 完整可见、行高 59–62px、首行 top 233 / 末行 bottom 745、全选上架 x[10..74] < 搜索 x[78..253] < 筛选 x[257..380] | `docW=390==vw`，无横向溢出、无坏图、无关键裁切、无重复锚点 |
| 375×812 | 8/8 完整可见、卡高 135px、首卡 top 227 / 末卡 bottom 785 | 8/8 完整可见、行高 59–62px、首行 top 233 / 末行 bottom 745、全选上架 x[10..74] < 搜索 x[78..238] < 筛选 x[242..365] | `docW=375==vw`，无横向溢出、无坏图、无关键裁切、无重复锚点 |

字号仍为名 13.5px / 价 21px、在售标记无 pill/`onsale-status-*`；在售标签 15 个（11 绿窝/自产 + 4 放心买）全部不换行不裁切；`s1/s4/s6` 放心买在下一行右端、`s7`（无绿窝/自产）首行右端、manual 无；备货 w1/w3/w5/w6 同行显示放心买、manual 无。坐标细节同 v3 README（本轮未改模板 CSS/DOM 于这些区域，v4 中这些截图字节与 v3 对应截图相同）。

### 3.2 搜索 / 筛选 → 全选上架闭环（回归保持）

- 搜 `小不点` → 命中 3/8 `w2/w5/w6`，按钮可用；原本手动勾 `w1` → 点「全选上架」→ `S.selected` 被替换为 `{w2,w5,w6}`，一步开 `批量上架 3 颗`（摘要 `火豆丁、可立鸡、可爱猿`、输入空）；取消保留搜索词 + 3 行勾选 + `已选 3 颗`；清空搜索仅 w2/w5/w6 勾（未命中未勾）。
- 再全选统一 **45** 确认 → toast `已上架 3 颗，售价 45 分`、在售 **11** / 备货 **5**；切回备货仅剩 `w1/w3/w4/w7/w8`，历史价 55/42/60 分，搜索/筛选/选择已清空，批量栏消失。
- 筛选 `绿窝` → 命中 4 颗 `w1/w4/w6/w7` → 全选上架 → `批量上架 4 颗` → 统一 **66** 确认 → 在售 **12** / 备货 **4**，剩 `w2/w3/w5/w8`。
- 搜索无命中 `zzz`、空备货 → 按钮 `disabled`、文字完整；初始 enabled。手动多选/批量 2 颗/单颗等 v2/v3 全路径仍通过。
- `?state=` 13 态均自包含（30 requests 全 file://，external=0）、无 console/page error、无坏图/重复 data-ann/横向溢出。三张搜索状态与空态、改价校验、取消/Esc 等全部继承。

## 4. 验证结果

复跑（只读原型；`verify-v4.cjs` 两视口各 179 条断言）：

```text
$ node docs/preview/shelf-2026-12-20-v4/verify-v4.cjs
METRIC 390x844 state=shelf docW=390 innerW=390 pageScrollW=390 pageClientW=390 ann=93 dup=[] badImgs=0 cards=8 visibleCards=8 cardH=135 cardTop=227 lastCardBottom=785 viewportH=844 headingClips=[]
DIALOG 390x844 role=dialog/true labelledby=detail-title->蛋详情 panel=358x416.5 at [16,213.7]..[374,630.3] widthStyle=358px maxH=717.4px bg=rgb(255, 255, 255) radius=18px close=44x44 aria='关闭' | backdrop=rgba(15, 23, 42, 0.42) 390x844 | list same=true keep=yes cardsVisible=8/8 | active=egg-detail
DIALOG-SCROLL 390x844 tempMaxH=240px inner clientH=123 scrollH=300 scrolledTo=177 footerInside=true
SCROLL-RESTORE 390x844 page scrollH=983 clientH=752 initialTop=80 openTop=80 closedTop=80 open=true/false sameList=true/true cards=11 keep=yes
DIALOG 375x812 role=dialog/true labelledby=detail-title->蛋详情 panel=343x416.5 at [16,197.7]..[359,614.3] widthStyle=343px maxH=690.2px bg=rgb(255, 255, 255) radius=18px close=44x44 aria='关闭' | backdrop=rgba(15, 23, 42, 0.42) 375x812 | list same=true keep=yes cardsVisible=8/8 | active=egg-detail
DIALOG-SCROLL 375x812 tempMaxH=240px inner clientH=123 scrollH=300 scrolledTo=177 footerInside=true
SCROLL-RESTORE 375x812 page scrollH=983 clientH=720 initialTop=80 openTop=80 closedTop=80 open=true/false sameList=true/true cards=11 keep=yes
RESULT total=358 pass=358 fail=0
```


全量输出 **39,637 bytes、384 行、358 PASS / 0 FAIL**。`verify-v4.cjs` 83,436 bytes，每视口 179 条；保留 v3 的 332 条覆盖并按弹窗改写详情断言，净增 26 条（dialog role/aria、居中宽度留白、max-height/白底圆角、遮罩 alpha、关闭 X 44px、同节点列表/8 卡可见、焦点、底部在面板内、内部滚动压力、X/遮罩/Esc、滚动位置恢复、改价后弹窗同步等）。

覆盖摘要：初始两页密度/无溢出/无坏图/无重复；在售 pill、标签坐标、放心买位置、s7 分支、manual 无；备货工具条坐标/占位 fits/disabled、行内放心买、行高；搜索无命中禁用、搜索全选/取消保留/45→11/5、筛选全选/66→12/4、手动批量/单颗；改价校验/取消/快捷价/下架→备货预填→重新上架；弹窗 geometry/style/accessibility/内容只读/无编辑/两按钮/滚动/动作/滚动恢复；13 态自包含无外链外部请求（requests=30 external=0）无 console/page error。

## 5. 截图清单（本目录 **39 张 PNG**，都实测尺寸）

截图由临时脚本 `.dsh-tmp/screenshots-v4.cjs` 生成（不提交）；逐文件尺寸/字节见 `screenshots-manifest.json` 与 `SHA256SUMS.txt`。39 = 核心回归 16 + 搜索全选 10 + 蛋详情（v4 弹窗）10 + 追加 390 2 + 对照 1。

### 5.1 核心回归 16（375 / 390 × 8 态；与 v3 相同）

| 状态 | 390×844 | 375×812 |
| --- | --- | --- |
| 在售初始（无在售 pill、右上绿窝/自产、system 放心买下一行/首行） | `390-shelf.png` | `375-shelf.png` |
| 备货初始（全选上架 64×36、system 行放心买、8/8） | `390-warehouse.png` | `375-warehouse.png` |
| 改价浮层（无查看详情） | `390-price.png` | `375-price.png` |
| 单颗上架浮层 | `390-list-sheet.png` | `375-list-sheet.png` |
| 手动多选 + 底部批量栏 | `390-batch.png` | `375-batch.png` |
| 批量上架浮层 | `390-batch-sheet.png` | `375-batch-sheet.png` |
| 在售空态 | `390-empty-shelf.png` | `375-empty-shelf.png` |
| 备货空态（全选上架 disabled） | `390-empty-warehouse.png` | `375-empty-warehouse.png` |

### 5.2 搜索全选闭环 10（两视口 × 5，与 v3 相同）

`390-search.png` / `375-search.png`（搜索小不点，命中 3/8 未选）· `390-search-selected.png` / `375-search-selected.png`（取消浮层后保留 3 行勾 + 已选 3 颗）· `390-search-batch.png` / `375-search-batch.png`（批量上架 3 颗浮层、输入空）· `390-search-no-match.png` / `375-search-no-match.png`（zzz 无命中、全选上架灰置）· `390-after-search-batch.png` / `375-after-search-batch.png`（45 确认后在售 11 / 备货 5 + toast）。

### 5.3 蛋详情弹窗 10（两视口 × 5，本轮更新）

| 状态 | 390×844 / bytes | 375×812 / bytes | 看什么 |
| --- | --- | --- | --- |
| 系统蛋详情弹窗（`?state=detail`） | `390-detail-system.png` 77,199 | `375-detail-system.png` 76,518 | 居中白底圆角 dialog + 半透明遮罩（0.42）压暗底层在售/导航仍可见；标题蛋详情/只读胶囊/右上 X；小卡+规格/声音/获取时间/来源系统标注+放心买+说明/亲本 2 卡；底栏仅改价、下架 |
| 手动蛋详情弹窗（`?state=detail-manual`） | `390-detail-manual.png` 75,776 | `375-detail-manual.png` 77,413 | 来源 手动标注，无放心买标签/说明；底层仍 8 卡 |
| 弹窗内点改价 → 现有改价浮层 | `390-detail-price-sheet.png` 64,391 | `375-detail-price-sheet.png` 58,290 | 改价 · 布是石 浮层叠在弹窗上；预填 45、无查看详情；弹窗与页面在下方压暗 |
| 改价 50 保存回弹窗 | `390-detail-after-price.png` 79,138 | `375-detail-after-price.png` 78,109 | 弹窗内售价变 50 分、底层 s1 卡同步 50 分；toast 已改价为 50 分（面板外底部，不遮按钮） |
| 弹窗内下架后回货架备货 | `390-detail-after-delist.png` 97,087 | `375-detail-after-delist.png` 93,263 | 弹窗关闭，回备货子页 9 行 / 在售 7；首行 s1 上次定价 45 分；toast 已下架 |

### 5.4 追加 390×844 2 张 + v3→v4 对照 1 张

- `390-after-search-batch-warehouse.png`、`390-filter-batch.png`：与 v3 同场景——搜索全选上架后回备货（剩 5 行 w1/w3/w4/w7/w8）；仅筛选 `绿窝` 命中 4 → 全选上架 `批量上架 4 颗` 浮层。证明弹窗改动未影响搜索/筛选全选。
- `v3-vs-v4-390.png`（**852×1100**，158,166 bytes）：同一 s1 系统蛋详情的左右对照：左 v3 整页（占满 top20..bottom；无遮罩/底层被替换），右 v4 居中弹窗（358×416.5、遮罩 0.42、底层 8 卡仍在、max-height 85dvh、内部滚动、仅两动作）；下方/旁边说明文字以实测为准。

已人工查看关键图：`390-detail-system.png`、`375-detail-system.png`、`390-detail-manual.png`、`390-detail-price-sheet.png`、`390-detail-after-price.png`、`375-detail-after-price.png`、`390-detail-after-delist.png`、`v3-vs-v4-390.png`；弹窗无裁切/溢出/错位，底层页面/导航/滚动条视觉正常被压暗。

## 6. 自定 / 未定 / 回退

- **自定**（详见方案修订 §6）：遮罩 `rgba(15,23,42,.42)`（与 ModalSurface scrim 语义一致）用全屏 button；面板 `width:100%;max-width:358px` + 16px 边距、圆角 18px、`max-height:85dvh`、内容自适应高（416.5px 不强制拉满）；正文内部滚动；弹窗内改价保存保留弹窗刷新价格、下架关闭回备货；打开聚焦 dialog（简单焦点处理、无 focus-trap、关闭不强行还焦点）；点击面板正文不关闭。
- **未定**：O-v4-1 `85dvh` 在真实 App 安全区/键盘适配；O-v4-2 关闭后是否还焦点给触发卡 / focus-trap；v3 遗留 O-v3-1~7 全部仍有效（放心买文案法务确认、扩展其他页面、详情下架二次确认、清空搜索筛选策略、备货说明、真实亲本时间数据、v2 遗留密度/价格/资源项）。本轮未静默改变这些口径。
- **回退**：v1/v2/v3 文件、截图、方案、README、链接原样；v4 是新增 `-v4`。如不采用 v4，撤下 v4 新增目录/原型/方案/回执与 registry v4 条目即可回到 v3 `df333026`；无需回滚 src/数据（从未改）。未打包、未部署、未上传；lead 发布建议新路径 `/proto/shelf-2026-12-20-v4/index.html`，不覆盖旧版。

## 7. 文件指纹（写入后实测，SHA256SUMS 全量）

- `docs/prototypes/shelf-warehouse-2026-12-20-v4.html`：370,940 bytes，SHA-256 `b4ffa1d24c57d5030dcf9dce0b6e78130c98612bb1fed55ae7b5086c5231693e`。
- 本目录：39 PNG + `README.md` + `verify-v4.cjs` + `verify-v4-output.txt` + `screenshots-manifest.json` + `SHA256SUMS.txt`（均以文件实际算）。
- 台账：`docs/设计资产/registry.json` 仅末尾追加 `shelf-warehouse-2026-12-20-v4`；v1/v2/v3 条目不动（v4 条目 sha 即上）。
