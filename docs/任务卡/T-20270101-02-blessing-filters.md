---
id: T-20270101-02
title: 精灵赐福：性格 / 特长筛选改为背包同款内联多选面板
type: M
state: running
priority: P1
owner: lead
executor: lead
created: 2027-01-01
updated: 2027-01-01
next_check: 2027-01-01
acceptance: npx tsc -b && npx vitest run src/ui/blessing/BlessingPane.test.tsx src/ui/blessing/BlessingFacetFilters.test.tsx src/domain/blessing.test.ts src/ui/primitives/primitives.test.tsx --minWorkers=1 --maxWorkers=1 && node tools/lint-copy.mjs
source: docs/验收/精灵赐福-性格特长内联筛选-验收用例-2027-01-01.md
---

# T-20270101-02：精灵赐福 · 性格 / 特长内联多选筛选

- **状态**：running（lead 直接实现；基线已含另一 agent 最新提交）
- **基线**：`lead/test@a243ca17`（= `origin/test`；已先 fetch，不覆盖另一 agent 的提交）
- **白名单**：`src/ui/blessing/BlessingPane.tsx`、`src/ui/blessing/BlessingPublishSheet.tsx`、新增 `src/ui/blessing/BlessingFacetFilters.tsx`（含单测）、`src/ui/FilterAccordion.tsx`、`src/ui/primitives/NatureFilterPanel.tsx`、`src/domain/blessing.ts`（含单测）、`src/ui/blessing/BlessingPane.test.tsx`、`src/data/acceptanceChecklist.json`、本卡 / 验收 / 回执 / `D:\roco-build\_release-manifest.json`。
- **目标**：主清单与「发布可赐福精灵」弹层都不再用原生 `<select>`；性格与特长各一块瓦片，点击就在下方展开背包同款面板（不弹窗）；性格复用 `NatureFilterPanel`；特长固定完整目录 10 个并按 5 列/行试排（放不下改 4 列/行），无特长与发布弹层的仅看带特长保留；多选，组内 OR、组间 AND，结果即时更新。
- **非目标**：不改发布资格规则、接口、后端、D1、祝福消耗、下载图片；不改背包页面自己的 defaults；不发布正式站（不碰 `--branch main`）。
- **已定决策**：
  - 用户 15:39 确认：特长 10 个都显示，先按每行 5 个排两行；若 375/390 宽显示不下则退到每行 4 个。
  - 实测 390/375（及 360）均能放下 5 列：10 个具名特长两整行，无文字截断、无横向滚动；**采用 5 列**，4 列仅保留为 `specialityColumns` 兜底（单测覆盖）。
  - 用户确认：按背包做法做多选（`NatureFilterPanel` 与 `FilterAccordion` 原有多选语义），不再用单选 state。
  - 完整目录不依赖当前数据出现值；当前快照里发现的目录外特长值追加在末尾，不丢筛选。
- **下一步**：先补验收/任务卡 → 更新白名单实现 → 跑相关单测 + 浏览器宽度实测（375/390 是否 5 列放得下）→ 更新验收单、版本与回执 → 仅发 test。
- **停止条件**：另一个 agent 在同文件上进行中的写入冲突；用户要求改用单选/隐藏某些特长；任何操作需要正式站时立即停下。
