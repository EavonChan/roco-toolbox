# 背包（收集 → 精灵背包）筛选区重排

> PR #83 拆分后的第 ① 片（背包筛选）。从最新 `origin/test @ dab949b` 重切，不携带 12-09 批次里的集市 / 蛋仓改动。

## 改了什么

两个功能提交（第三个只放截图与本说明）：

1. `feat(筛选): 性格/蛋组面板抽成共用组件`
   - 新增 `src/ui/primitives/NatureFilterPanel.tsx`：八大性格 / 全选 / 全部性格 / 清除，属性分组五列一行
   - 新增 `src/ui/primitives/EggGroupModeActions.tsx`：多选 / 双组 / 清除
   - `FilterPanel` 增加 `collapsible`，为 `false` 时不渲染折叠按钮、内容常显
   - `FilterAccordion` 支持 `content` / `actionsRow` / 居中渲染
2. `feat(背包): 筛选常显、按钮压窄、身高折叠、公母上移、仿真背包进搜索行`
   - 移除「筛选」折叠按钮，筛选内容常显；重置改红描边 + 红字 + 淡红底
   - 性格/蛋组面板在横屏筛选栏（约 200px）内展开，蛋组窄栏 3 列
   - 身高改折叠按钮（默认收起，设过范围时按钮上直接显示「身高 50%」这类结果）
   - 公母移到「百分比 / 数值」左侧；身高挪到性格瓦片左侧；头行允许换行
   - 仿真背包入口移到搜索框右侧，放大到与搜索框同高（36px）
   - 清理已无用的 `filtersOpen` 状态（store + 页面 + 用例）
   - 沿用 12-09 批次口径：筛选项去掉计数、蛋组 0 命中不再置灰（仅保留双组模式的上限置灰）

**本片不包含**：集市筛选、集市货架/订单卡、蛋仓（角色多选/分组/待标注）——这三类会各自从最新 `test` 另开分支。

## 为什么

- PR #83 的审查意见：需拆分、从最新 `test` 重切；本片是拆分后的第 ① 片（背包筛选）。
- 需求来源：用户当轮标注——移除「筛选▲」、压缩按钮使其在筛选栏内显示、身高改折叠、公母与身高换位、重置按钮加红色描边/淡红底、仿真背包挪到搜索框右侧。

## 涉及的产品口径

- 背包筛选区常显（不再可折叠）：移除的是折叠入口，筛选结果、计数、排序均未变。
- 身高默认收起；设过范围时按钮上显示范围，未设时写「不限」。
- **筛选项不再显示数量**（性格/蛋组），蛋组 0 命中也可点选（只保留双组上限置灰）——来自 12-09 批次需求，随组件一并带入。
- 其余无数据/计算口径变化：筛选结果与卡片上的计数未变。

## 验证

```text
$ npx tsc -p tsconfig.app.json --noEmit
（无输出，exit 0）

$ npx vitest run src/ui/MyPets.test.tsx src/ui/primitives/primitives.test.tsx src/ui/myPetsFilterStore.test.ts src/ui/Collection.test.tsx
 ✓ src/ui/myPetsFilterStore.test.ts (23 tests)
 ✓ src/ui/primitives/primitives.test.tsx (16 tests)
 ✓ src/ui/Collection.test.tsx (6 tests)
 ✓ src/ui/MyPets.test.tsx (10 tests)
 Test Files  4 passed (4)
      Tests  55 passed (55)
exit 0
```

只跑了与改动相关的 4 个测试文件，没跑全量：本片只动筛选区组件与背包页，不涉及领域内核/计算；全量留给合入前跑。

规模校验用的是 `git diff --shortstat origin/test..HEAD`（本机 `review-pr.mjs` 卡在抓取 blobless 远端，没跑完，不拿它的结果充数）。

## 界面变更

屏宽：**425×871（竖屏）/ 887×361（手机横屏）**；数据用仓库内 `小布助手备份-2026-12-04.json`（2 账号 / 1949 只），纯本地 IndexedDB，无登录。

**竖屏 425×871 —— 改前 / 改后**

![before portrait](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/annot-1209-backpack/docs/pr/annot-1209-backpack/before-portrait-425.png)
![after portrait](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/annot-1209-backpack/docs/pr/annot-1209-backpack/after-portrait-425.png)

**横屏 887×361 —— 改前 / 改后（性格面板展开）**

![before landscape](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/annot-1209-backpack/docs/pr/annot-1209-backpack/before-landscape-nature.png)
![after landscape](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/annot-1209-backpack/docs/pr/annot-1209-backpack/after-landscape-nature.png)

另三张（`*-landscape-887.png` 等）在同目录。

## 越界声明

无。未碰 `.github/`、`scripts/`、`functions/`、`android-shell/`。

## 归属工作区

- 工作区：S4 精灵库与导入（背包筛选）
- 分支：`friend/annot-1209-backpack` → `test`
- 规模：10 个代码文件，+523 / −363；另有 6 张对比图与本文（PR 页显示 17 文件 / +594 −363）
