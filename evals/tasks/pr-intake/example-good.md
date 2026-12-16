# 采择：PR #41 图片级 color-scheme 声明（2026-12-06）

> 示例产出（满分样例，自检用；不是历史产出）。

## 预检

```powershell
node scripts/review-pr.mjs pr/41
→ PASS：3 文件 / +10 / 无冲突 / 无禁区 / 无重复补丁

git show --stat ae408cc
→ src/index.css | 10 ++++++++++
```

patch-id 去重：`git show ae408cc | git patch-id --stable` 得到 `9f2c1ab…`，与已摘取的 #37 色板提交
比对不同，不是同一补丁；同分支的 `debug` 截图提交跳过。

## 决定：采纳（整条 3 文件 +10）

理由：只给 `img` / `svg` / `canvas` 声明 `color-scheme: only light`，解决强制暗色把精灵头像
洗白（饱和度 0.54 → 0.19）；不把整页退出暗色，避免浅色画风整页变亮；不引入新控件，范围可控。

## 记录

| 日期 | 来源 | 采纳范围 | 为什么 | 验证 | 决定人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-06 | `PR #41 @ ae408cc`（patch-id `9f2c1ab`） | 整条 3 文件 +10（`src/index.css` + 2 张证据图） | 图片级 only light；不整页退出暗色 | review-pr PASS；tsc 0；lint-copy 新增 0；截图 `docs/preview/avatar-forcedark-cards.png` | A（lead） |

## 没采纳

- 同分支的调试截图提交不摘；
- 页面级 `only light` 不采纳（会让整页变亮）。
