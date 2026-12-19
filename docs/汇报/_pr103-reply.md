已摘入并上线测试站（`b6cd1d5`）。产品代码 3 个提交、6 个文件照搬（`git diff pr103` 为空，与 `a1e7afb` 逐字节一致）。

**补了 6 条旧断言**（PR 里没带测试改动，全量在最新 test 上会红）：

- `MotherView.test.tsx` 5 条：固定 `grid-cols-4` / `repeat(4,...)` → 新设计 `repeat(auto-fill, minmax(44px, 1fr))`（AC-04 改名「自适应列，容量仍 4」，保留 `data-chain-capacity=4`）；
- `NestPlanCard.test.tsx` 1 条：长名字号 `text-[9px]` → `text-[10px]`（短名仍 11）。

变异验证：长名 10→9 → 1 红；自适应列改回 `repeat(4,...)` → 5 红。全量 272 文件 / 2588 条绿，`tsc 0`。CF `index-H7zBFvaZ.js` / 香港 `index-BqOjKYLD.js`。按规矩不关 PR，你自己处理即可。
