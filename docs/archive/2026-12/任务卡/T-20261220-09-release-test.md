---
id: T-20261220-09
title: 发测试站（Cloudflare test + 香港 xbzs.fun/test + 公网指南同步）
type: ops
state: done
priority: P1
owner: lead
executor: lead
worktree: D:\roco-build\wt-deploy-test-1220（构建源 06eec9f0）
branch: deploy/test-06eec9f0-20261220
spec: docs/发版与更新规范.md
prototype: null
acceptance: docs/汇报/回执-发测试站-2026-12-20.md
gate: [deploy]
approval: "用户 2026-12-20 16:46 原话「发测试，待拍板的是什么」：明确指令发测试站"
created: 2026-12-20
updated: 2026-12-20
next_check: 2026-12-20
---

# T-20261220-09 · 发测试站

## 目标
把 `origin/test@06eec9f0`（治理 v3 + 三路朋友 PR 重放 + #141 docs）按现行普通更新流程发布到 Cloudflare 测试站与香港 `xbzs.fun/test/`，并同步 #141 更新后的公网指南；不碰 `release`/正式站、不打包 APK/EXE、不改版本号/清单。

## 验收
- CF/HK 同 commit 两次构建，bundle 字节与 SHA-256 逐字节回读一致；
- 公网 `/proto/guide/` 与 `/proto/user-guide-2026-12-20/` 回读 200，16 个引用图片全部 200，HTML SHA-256 与本地一致；
- 回执 `回执-发测试站-2026-12-20.md` 过 `check-receipt --strict`。

## 结果
- 完成；CF bundle `index-CW5mGGju.js`（1,388,754 B，sha256 `c5edc457…`）、HK bundle `index-DZfXSFUc.js`（1,388,826 B，sha256 `2cf970f6…`）；指南 sha256 `fb81c3c0…`（110,910 B）。
- 详见回执与 `docs/采择记录.md`/`决策.md`。未发 `release`、未打包、未动清单；未做真机/像素/全量 e2e 验收。

## 停止条件
若构建源不是 `origin/test@06eec9f0`、bundle 校验不符、或指南有缺图 → 停并报告；不绕过 deploy-web 断言，不手敲 wrangler。

## 流程摩擦
无（Cloudflare/HK 构建与上传均 exit 0；回读一致）。
