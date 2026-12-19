# 小布助手 · 对外使用指南手册（2026-12-20 评审稿）

> 面向新用户与可分享推广的图文长页。**评审中；已上传到原型目录供预览与分享**：https://xbzs.fun/proto/user-guide-2026-12-20/index.html （2026-12-20 回读 200；正式短地址 `/guide/` 待 lead 确认）。页面可以直接用浏览器打开，也可打印 / 另存为 PDF。
> 本轮只改 `docs/`：未改 `src/`、`functions/`、`scripts/`、`tools/`；未部署应用、未打包、未跑全量。

## 文件

- `index.html`：完整长页（单文件，内联 CSS/JS；引用 `assets/` 图片；响应式 + 打印样式）。
- `assets/`：页面截图与空态素材。
- `capture/`：截图 / 验证脚本、运行日志与验证报告。
- `screenshots/`：手册页面自身在 375 / 390 / 1280 宽的首屏截图（用于审阅版式）。

## 页面结构（锚点）

| 区块 | 锚点 | 内容 |
| --- | --- | --- |
| 封面 | `#top` | 产品名（小布助手 / 小阿布 QQ 机器人）、一句话价值、安卓 / PC / 网页入口、资料日期 |
| 30 秒看懂 | `#what` | 六张能力卡：看板 / 家园 / 收集 / 换蛋 / 我的 / 小阿布 |
| 3 分钟开始 | `#start` | 拿数据（安卓 / PC / 网页）→ 登录同步 → 看结果 → 日常入口；网页/App 对照表；小阿布说明 |
| 功能地图 | `#features` | 五页签快捷目录 |
| 看板 | `#dashboard` | 进度、目标奖牌组合、账号切换、配窝建议与「怎么补」 |
| 家园 | `#home` | 配窝卡片、生蛋记录、接单上窝、采集时进家园的提示 |
| 收集 | `#collection` | 精灵背包 / 母本 / 种公 |
| 换蛋 | `#exchange` | 计划收集 / 集市 / 蛋仓 / 货架 / 订单；登录同步 |
| 我的 | `#my` | 身份卡、四入口、采集、附近、设置 |
| 常见问题 | `#faq` | 无数据、网页与 App 区别、迁移、清空、家园无记录、换蛋、采集失败、隐私、导出、重看引导、小阿布 |
| 下载与反馈 | `#download` | 安卓 APK / Windows 便携版 / 网页版 / GitHub Issues / 备用入口 |

页面带：吸顶导航、目录锚点、返回顶部、打印按钮；`@media print` 隐藏顶栏和按钮、展开链接地址、按 A4 排版。

## 截图来源（全部为正式站真实页面）

截图日期：**2026-12-20**；视口统一 **390×844**（手机）；抓取目标为正式站 `https://roco-toolbox.pages.dev/`（与 `https://xbzs.fun/` 同包）。没有使用测试站专属标注模式或测试站专属行。

- `assets/prod-dashboard-390.png`：看板页。示例数据来自 `src/domain/__fixtures__/backup-sample.json` 经正式站分享路径注入。
- `assets/prod-home-390.png`：家园页。在 `backup-sample.json` 的 `meta.home` 附加仓库 `Home.test.tsx` 同款家园快照样例（2 个精灵、2 个小窝、1 对配对）。
- `assets/prod-pets-390.png`、`assets/prod-collection-390.png`：收集页「精灵背包 / 母本」。
- `assets/prod-exchange-logged-390.png`：换蛋页五个入口。正式站页面 + Playwright 路由 mock 的登录态与示例蛋仓数据（`g1`），不涉及真实账号与真实交易；页面文案与正式站一致。
- `assets/prod-my-390.png`、`assets/prod-my-settings-390.png`：我的页上半 / 下半。
- `assets/empty-my-390.png`：空态我的页（复用 `docs/preview/tutorial-2026-12-20/390-空态-我的.png`，同一正式站代码）。
- `assets/prod-exchange-390.png` 为未登录的空态换蛋截图，仅留作对照，不在页面中使用；`assets/prod-home-birth-390.png`、`assets/prod-collection-studs-390.png` 为采集过程留档，亦未在页面中使用。

**示例数据声明**：页面里的账号名、精灵、蛋和积分都是示例 / 本地 mock，不是真实用户数据；截图只用于展示正式站 UI 结构与真实文案。

## 已核验链接（2026-12-20，GET 回读均为 200）

| 用途 | URL | 状态 |
| --- | --- | --- |
| 安卓 APK | https://xbzs.fun/dl/android/roco-toolbox-latest.apk | 200 |
| 电脑版（Windows 便携版） | https://xbzs.fun/dl/pc/xiaobu-latest.exe | 200 |
| 网页版正式站 | https://roco-toolbox.pages.dev/ | 200 |
| 备用网页入口 | https://xbzs.fun/ | 200 |
| 项目仓库 | https://github.com/sasaki-ishiran/roco-toolbox | 200 |
| 问题反馈 | https://github.com/sasaki-ishiran/roco-toolbox/issues | 200 |

下载站根地址 `https://roco-toolbox-downloads.pages.dev/` 实测 404，未写入页面。

## 未验证 / 待确认

1. **正式短地址**：手册已上传到 `https://xbzs.fun/proto/user-guide-2026-12-20/index.html` 并回读 200；拟用的 `https://xbzs.fun/guide/` 尚未配置，留给 lead 决定是否复制/反代。
2. **QQ 群二维码 / 群号**：仓库里没有可用于公开分发的群二维码或群号；页面留了「获取安装包的 QQ 群反馈」文字，没有放二维码图片。需要时由部署方在尾页 `#download` 补一张真实二维码。
3. **PDF**：未生成 PDF；已写打印样式（A4、隐藏导航、链接展开地址）。浏览器打开后点右上角「打印 / 存为 PDF」即可。
4. **小阿布指令**：页面只写常用指令示例（`rc绑定uid <UID>`、`rc生蛋了吗`）并注明以群内实际提示为准；未在 QQ 群里实测，需按实际机器人版本确认。
5. **“货架重制”等未上线功能**：没有写入；页面按正式站当前功能（计划收集 / 集市 / 蛋仓 / 货架 / 订单）描述。未写入任何待上线改版。
6. **版本号**：页面只写资料日期与「正式站当前版本」，未写死版本号，避免手册与发版错位；如需写死可补「1.6.4 / 49」。

## 验证命令与结果

```powershell
# 本地静态预览
cd docs\preview\user-guide-2026-12-20
python -m http.server 8787 --bind 127.0.0.1

# 布局 / 图片 / 锚点 / 链接检查
node capture\verify-final.mjs
```

`capture/verify-final-report.json` 结果（本地与公网版本均跑过；最近一次 `MANUAL_URL=https://xbzs.fun/proto/user-guide-2026-12-20/index.html`，日志 `capture/verify-public.log`）：

- 375×812、390×844、768×1024、1280×900 四档：**横向溢出 0**；9 张图片全部加载；锚点 0 缺失；打印媒体下顶栏/返回顶部隐藏。
- 页面内 6 个外链 GET 回读全部 200。
- 页面高度：375 宽 17271px / 390 宽 16798px / 768 宽 11414px / 1280 宽 8797px（约 10–20 屏，长页）。

## 复跑截图（可选）

```powershell
# 需先有 node_modules；本地 dev 在 5311 或直接对正式站
node docs\preview\user-guide-2026-12-20\capture\capture-main-prod.mjs
node docs\preview\user-guide-2026-12-20\capture\capture-exchange.mjs
```

- `capture-main-prod.mjs` / `capture-exchange.mjs` 支持环境变量 `BASE_URL`、`SHOT_PREFIX`、`LOG_SUFFIX`（默认本地 dev、无前缀）；本次正式站截图使用 `BASE_URL=https://roco-toolbox.pages.dev`、`SHOT_PREFIX=prod-`、`LOG_SUFFIX=prod`。
- 本次为在 `D:\roco-build\wt-guide-manual` 用共享 `D:\roco-build\wt-estock\node_modules` 的 junction 临时运行；`node_modules` 未入库。

## 设计资产登记

- 已登记 `docs/设计资产/registry.json` 条目 `user-guide-2026-12-20`（状态：评审中；发布范围：仅原型；指纹为 `index.html` 的 SHA-256）。
- `node scripts/design-assets.mjs --check` 当前仍 exit 1：基线已有大量未登记 HTML（约 130 项，与本次页面无关），本条目在检查输出中 0 错误。因整体校验未通过，脚本未能执行 `--write` 更新 `docs/设计资产/README.md` 等索引；需 lead 后续统一处理基线或由本轮之后补齐。

## 版本记录

- 2026-12-20：首版评审稿（对外手册方向，由用户 2026-12-20 02:2x 确认的「图文使用指南手册」要求产出）。待用户审阅后迭代。
