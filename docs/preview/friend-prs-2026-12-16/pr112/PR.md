# 标注工具：全宽度统一悬浮标注、底部抽屉，悬浮按钮 44px

## 改了什么

2 个代码文件（`docs/preview/mobile-annotator.css` 是 `tools/annotator/mobile-annotator.css` 的同步副本，属证据）：

1. `tools/annotator/annotator.js`
   - 取消「桌面（>600px）不介入」的分支：所有宽度都用悬浮按钮 + 底部抽屉，避免与页面原有顶栏 / 右侧列表两套标注工具同时出现；
   - 删除 `MAX_W = 600`、`mobileViewport()` 改为恒 `true`、删除随窗口变化的 `sync()` 与 resize 监听；
   - 删除 `@media (min-width:601px){#ma-fabs,…{display:none}}` 规则。
2. `tools/annotator/mobile-annotator.css`
   - 悬浮主按钮 36×36 → 44×44，底色 `#059669` → `#047857`；展开态 40px → 44px；
   - 悬浮面板展开宽度 104px → 132px；主按钮文字默认隐藏、展开时显示（`#ma-main-label`）；
   - 展开列表 max-height 176px → 208px；
   - 新增 `#ma-root [style*="absolute"]` 的 `box-sizing / max-width / overflow-wrap` 兜底（绝对定位弹层不超出视口）。
3. `docs/preview/mobile-annotator.css` — 与 `tools/` 同步的副本（`hash` 相同，`05b8f048b`）。

## 为什么

- 旧版在桌面宽屏（>600px）**不注入悬浮标注工具**（`mobileViewport()` 为 false、CSS 有 `@media (min-width:601px){#ma-fabs,…{display:none}}`、`sync()` 随窗口宽度切换），宽屏下只能靠页面自带标注入口；用户 2026-12-14 要求所有宽度统一用这套悬浮标注工具（S32 回执口径：`mobileViewport` 恒 true、删宽屏 CSS 隐藏 / `sync` / `init` 退出）；
- 证据：`docs/会话台账.md` 2026-12-14 S32 行；本次实测宽屏 1180×820 before 无 `#ma-root`、after 有。

## 涉及的产品口径

- **所有宽度**（含桌面）统一使用悬浮标注工具，宽屏不再显示页面自带标注入口；
- 悬浮按钮触区 44×44，底色加深；弹层宽度略宽、可滚动高度略高；
- 只影响测试站构建（`VITE_ANNOTATOR=1`），生产包不注入。

## 前置依赖

- 无。基于 `origin/test`，不依赖 #103 / #104，也不依赖其它 PR。

## 验证

在 `origin/test` 基线 + 本 PR 2 个代码文件上（独立 worktree）：

```text
$ node node_modules/typescript/bin/tsc -b
EXIT=0
```

（标注工具是独立注入脚本，不在 tsc 覆盖面内；无专属单测。）

## 界面变更

标注工具悬浮按钮 / 抽屉的 390×844、1180×820 截图见：
- `docs/pr/annotator-one-tool-1215/annotator-before-1180.png` / `annotator-after-1180.png`\n- `docs/pr/annotator-one-tool-1215/annotator-before-390.png` / `annotator-after-390.png`

## 越界声明

- 2 个代码文件（`tools/annotator/annotator.js` + `tools/annotator/mobile-annotator.css`）/ +31 / −47；同步副本 `docs/preview/mobile-annotator.css` 属证据（+28 / −23），不计入代码额度；
- 未改 `.github/`、未改发版脚本、未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/annotator-one-tool-1215` → `test`
- 规模：2 个代码文件，+31 / −47 行（另有同步 CSS 证据）
- 基线：`origin/test` @ `06ca35dee`
