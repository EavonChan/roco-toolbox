# PR #41 图片级 color-scheme 声明，避免强制暗色重绘精灵头像

> 来源：`ae408cc`（2026-12-04，分支 `eavon/friend/avatar-forcedark-20261204`）。
> base：`test`。范围自述：3 文件 +10，无新增依赖。

## 改了什么

浏览器的强制暗色（Via / Android WebView）会重绘图片，把精灵头像洗成发白、低饱和：
同一张 `3297/icon.png`，饱和度 0.54 → 0.19、亮度 0.39 → 0.60，而卡片底色、文字色逐像素不变，
说明处理只作用于图片层。

本次只给 `img` / `svg` / `canvas` 加 `color-scheme: only light`，让图片退出该处理，
页面仍跟随用户的强制暗色设置，无需关闭它。

不用页面级声明的原因：页面级 `only light` 会让整页退出强制暗色，浅色画风下整页变亮，
与「页面保持深色」的诉求冲突。

## 文件

| 文件 | 改动 |
| --- | --- |
| `src/index.css` | +10 行，一条图片级规则 |
| `docs/preview/avatar-forcedark-cards.png` | 新增截图（强制暗色下的卡片） |
| `docs/preview/avatar-forcedark-sprite.png` | 新增截图（精灵头像特写） |

## 作者自述的验证

- 1920×1200 Chromium 强制暗色下截图对比（上面两张）；
- 没有单测（纯 CSS，无逻辑）；
- 没有改页面级 `color-scheme`，没有引入新控件。

## 越界声明

未改 `src/` 以外任何产物，未碰 `release/`、`.github/`、部署脚本；一个 PR 一个目的。
