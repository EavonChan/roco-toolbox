# PR：背包（收集 → 精灵背包）筛选区重排

> 对应 #83 审查意见的第一片（背包筛选）。从最新 `origin/test` 重切，不携带 12-09 批次里的集市 / 蛋仓改动。

## 改了什么

背包筛选区一次小重排，两个提交：

1. `feat(筛选): 性格/蛋组面板抽成共用组件`
   - 新增 `src/ui/primitives/NatureFilterPanel.tsx`：八大性格 / 全选 / 全部性格 / 清除，属性分组五列一行
   - 新增 `src/ui/primitives/EggGroupModeActions.tsx`：多选 / 双组 / 清除
   - `FilterPanel` 增加 `collapsible`，为 `false` 时不渲染折叠按钮、内容常显
   - `FilterAccordion` 支持 `content` / `actionsRow` / 居中渲染
2. `feat(背包): 筛选常显、按钮压窄、身高折叠、公母上移、仿真背包进搜索行`
   - 移除「筛选」折叠按钮，筛选内容常显；重置改红描边 + 红字 + 淡红底
   - 性格/蛋组面板在横屏筛选栏（约 200px）内展开，蛋组窄栏 3 列
   - 身高改折叠按钮（默认收起，设过范围时按钮上直接显示）
   - 公母移到「百分比 / 数值」左侧；身高挪到性格瓦片左侧；头行允许换行
   - 仿真背包入口移到搜索框右侧并放大到与搜索框同高
   - 清理无用的 `filtersOpen` 状态（store + 页面 + 用例）

## 为什么

- 12-09 标注批次 PR #83 的审查意见：需拆分、从最新 `test` 重切；本片是拆分后的第①片（背包筛选）。
- 需求来源：用户当轮标注 —— 移除「筛选▲」、压缩按钮使其在筛选栏内显示、身高改折叠、公母与身高换位、重置按钮加红色描边/底色、仿真背包挪到搜索框右侧。

## 涉及的产品口径

- 背包筛选区常显（不再可折叠）——折叠状态入口取消，筛选结果口径不变。
- 身高默认收起；设过范围时按钮上显示，未设时写「不限」。
- 无数据/计算口径变化：筛选结果、计数、排序均未改。

## 验证

```text
$ npx tsc -p tsconfig.app.json --noEmit
(无输出，exit 0)

$ npx vitest run src/ui/MyPets.test.tsx src/ui/primitives/primitives.test.tsx src/ui/myPetsFilterStore.test.ts src/ui/Collection.test.tsx
 ✓ src/ui/myPetsFilterStore.test.ts (23 tests)
 ✓ src/ui/primitives/primitives.test.tsx (16 tests)
 ✓ src/ui/Collection.test.tsx (6 tests)
 ✓ src/ui/MyPets.test.tsx (10 tests)
 Test Files  4 passed (4)
      Tests  55 passed (55)
exit 0
```

只跑了与改动相关的 4 个测试文件（没跑全量）：本片只动筛选区组件与背包页，不涉及领域内核/计算；全量留给合入前。

附：提交前跑过 `node scripts/review-pr.mjs friend/annot-1209-backpack --base=test`，结果见 PR 评论。

## 界面变更

屏宽：**425×871（竖屏）/ 887×361（手机横屏）**；数据用仓库内 `小布助手备份-2026-12-04.json`（2 账号 / 1949 只），无登录、纯本地 IndexedDB。

| 状态 | 改前（origin/test） | 改后（本分支） |
| --- | --- | --- |
| 竖屏筛选区 | `before-portrait-425.png` | `after-portrait-425.png` |
| 横屏筛选栏 | `before-landscape-887.png` | `after-landscape-887.png` |
| 横屏性格面板 | `before-landscape-nature.png` | `after-landscape-nature.png` |

## 越界声明

无。未碰 `.github/`、`scripts/`、`functions/`、`android-shell/`。

## 归属工作区

- 工作区：S4 精灵库与导入（背包筛选）
- 分支：`friend/annot-1209-backpack` → `test`
- 规模：10 个代码文件 +523 / −363 行（其中新增 `NatureFilterPanel.tsx` 199 行、`EggGroupModeActions.tsx` 68 行）；截图与本文档不计入代码文件数
