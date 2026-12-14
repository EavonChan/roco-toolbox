# 收集页横屏卡标签：编号/蛋组 → 身高/体重（S46）

## 改了什么

手机横屏（`?tab=myPets`，887×361 这类 16:10 以上窄横屏）第一行的滑块，从「编号 / 蛋组」换成「**身高 / 体重**」；卡面左列跟着变，蛋组不再画到横屏卡上。

具体 9 个源码文件：

1. **store 层** — `src/ui/myPetsFilterStore.ts`
   - 新增 `cardLabelMetric: 'height' | 'weight'`（默认 `'height'`），带读写接口与持久化；
   - 旧的 `cardLabel`（编号/蛋组）保留给竖屏卡，两个字段互不干扰，老数据里的 `cardLabel='eggGroup'` 不会让横屏卡画出蛋组。
2. **卡片组件** — `src/ui/PetCard.tsx`、`src/ui/PetCardLayout.tsx`
   - `PetCard` 新增可选 prop `labelMetric`：传了才生效，左列画 `高100%` / `重100%`，**不画 `No.` 与蛋组 chip**；
   - 详情行只留另一项（选身高 → 详情行 `重100%`；选体重 → 详情行 `高100%`），同一张卡不会出现两个「高」；
   - `PetCardLayout` 新增 `labelText`，只替换头部左列文字，**卡片几何数值一个没动**（卡高 104、圆角 12、内边距 4、描边 1 与原值一致）。
3. **接线** — `src/ui/PetList.tsx`、`src/ui/MyPets.tsx`
   - `PetList` 只在横屏传 `labelMetric`，竖屏（`PetCardPortrait`）保持原写法；
   - `MyPets` 手机横屏首行渲染「身高 / 体重」滑块（testid 仍为 `card-label-toggle`，按钮 `card-label-height` / `card-label-weight`），竖屏 `headerExtra` 里的旧「编号 / 蛋组」滑块不动；
   - **宽横屏（≥1120）的滑块也一并换成「身高 / 体重」**：宽横屏的卡片本来就按 `labelMetric` 画身高，若还留「编号 / 蛋组」就是个点了没反应的死控件（回归用例 R-4 守着这条）。
4. **测试** — `src/ui/PetCard.test.tsx`、`src/ui/PetList.test.tsx`、`src/ui/myPetsFilterStore.test.ts`、`src/ui/MyPets.test.tsx`
   - 覆盖 AC-2/AC-4/AC-5（左列与详情行互斥）、R-1/R-2（不传 `labelMetric` 时保持旧行为，向后兼容）、AC-1/AC-3（滑块文案与选中态）、R-4（宽横屏滑块与卡面一致）。

### 顺带修掉本次改动自己引入的回归

第一版实现里 `PetList` 用 `useLandscape()`（任意横屏）决定是否传 `labelMetric`，而滑块只在 `phoneLandscape`（横屏且宽 <1120 且 ≥16:10）时才换成「身高 / 体重」。结果是**宽横屏（1180×820）卡面已经画「高100%」，右侧筛选栏却还是「编号 / 蛋组」，点它只改 `cardLabel`，而横屏下的卡片已不读这个字段 —— 一个点了没有任何反应的死控件**。

实测（修复前）：

```
wide 1180 {"toggleCount":1,"toggles":[["编号","蛋组"]],"headerText":"高100%♀急躁100dB","hasMetricLabel":true}
```

修法是让「卡面画什么」和「滑块显示什么」用同一个判据（`MyPets.tsx:750`，1 行）：

```diff
-            {eggGroupsToggle}
+            {/* 2026-12-15：横屏卡面画身高/体重，滑块必须同步；手机横屏已由 headerOverride 接管 */}
+            {landscape ? (phoneLandscape ? null : metricToggle) : eggGroupsToggle}
```

并先补了失败用例 R-4（改前红：`Expected 身高 / Received 编号蛋组`），改后转绿。

## 为什么（对应 issue / 交接文档）

- 用户 2026-12-14 在测试站收集页（`?tab=myPets`，1180×820 横屏）标注 `[data-testid="card-label-toggle"]`，备注：**换成身高/体重**；
- 逐条确认口径：①「不改变详情」——不删详情行，只做去重；②滑块保持形态，选项换成「身高 | 体重」二选一；③只改横屏，竖屏保持原样；④「蛋组不再显示在卡上」；⑤「详情行只留另一项，避免重复」。

交接与用例：
- `docs/brief/收集页横屏卡标签-身高体重-2026-12-14.md`
- `docs/验收/收集页横屏卡标签身高体重-验收用例-2026-12-14.md`（含反向用例）
- `docs/汇报/回执-S46-收集页横屏卡标签-2026-12-14.md`

闸门放行记录（2026-12-14）：

```
node tools/check-gate.mjs ui --test-url "https://test.roco-toolbox.pages.dev/?tab=myPets" --annotator \
  --approval "换成身高/体重；不改变详情；滑块改成身高|体重二选一；只改横屏；蛋组不再显示在卡上；详情行只留另一项" \
  --acceptance docs/验收/收集页横屏卡标签身高体重-验收用例-2026-12-14.md
✅ 放行：ui
EXIT=0
```

## 涉及的产品口径

- 横屏收集页第一行可以切**身高 / 体重**，卡面只显示其中一项，详情行显示另一项，同一张卡不重复；
- **蛋组不再画到横屏卡上**；左侧筛选栏里的蛋组筛选维度**保留**（仍可按蛋组筛）；
- **竖屏卡完全不变**（仍是编号 / 蛋组 + 详情行身高体重）；
- 卡片几何不变，只是标签内容与去重；
- 老用户升级后横屏默认显示身高，不报错、不渲染蛋组 chip。

## 验证

```
$ npx tsc -b
TSC_EXIT=0
```

相关单测（4 个文件 83 条，全部通过）：

```
$ npx vitest run src/ui/MyPets.test.tsx src/ui/PetCard.test.tsx src/ui/PetList.test.tsx src/ui/myPetsFilterStore.test.ts
 ✓ src/ui/PetCard.test.tsx (16 tests) 293ms
 ✓ src/ui/myPetsFilterStore.test.ts (30 tests) 1010ms
 ✓ src/ui/MyPets.test.tsx (17 tests) 1110ms
 ✓ src/ui/PetList.test.tsx (20 tests) 1441ms
 Test Files  4 passed (4)
      Tests  83 passed (83)
```

> 说明：本机受限沙箱下 esbuild 子进程会被拒（`spawn EPERM`），上面是放开沙箱后跑出的真实输出；未跑全量 `npm run verify`（按项目约定日常只跑相关测试）。

截图脚本与像素比对脚本在 `docs/pr/my-pets-metric-1215/shots/`：

```
node docs/pr/my-pets-metric-1215/shots/s46-shots.mjs
python docs/pr/my-pets-metric-1215/shots/pixdiff-s46-1215.py
python docs/pr/my-pets-metric-1215/shots/sbs-s46-1215.py
```

### 红 → 绿（回归用例 R-4）

宽横屏死控件的用例在修复前是红的：

```
FAIL  src/ui/MyPets.test.tsx > 宽横屏卡片标签与滑块一致（R-4）
Error: expect(element).toHaveTextContent()
Expected element to have text content: 身高
Received:  编号蛋组
```

修好后（同一文件，17 条全绿）：

```
 ✓ src/ui/MyPets.test.tsx (17 tests) 1065ms
 Test Files  4 passed (4)
      Tests  83 passed (83)
```

### 改前 / 改后实测（同一台机器、同一份 mock 数据）

用 `tools/preview/s46-shots.mjs` 读取 DOM 实际文本：

| 屏宽 | 改前 | 改后 |
| --- | --- | --- |
| 887×361（手机横屏） | 滑块 `编号 / 蛋组`；卡头 `No.030♀急躁100dB`；详情行 `高100% · 重100%` | 滑块 `身高 / 体重`；卡头 `高100%♀急躁100dB`；详情行 `重100%`；无蛋组元素 |
| 1180×820（宽横屏） | 滑块 `编号 / 蛋组`；卡头 `No.030♀急躁100dB`；详情行 `高100% · 重100%` | 滑块 `身高 / 体重`；卡头 `高100%♀急躁100dB`；详情行 `重100%`；无蛋组元素 |
| 390×844（竖屏） | 滑块 `编号 / 蛋组`；卡头 `No.030` | 完全一致（像素差 0.00%） |

## 界面变更

屏宽 887×361（手机横屏）、1180×820（宽横屏）、390×844（竖屏），左 before / 右 after：

| 场景 | 图片 |
| --- | --- |
| 887×361 手机横屏 | [compare-887-landscape.png](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/my-pets-metric-20261215/docs/pr/my-pets-metric-1215/compare-887-landscape.png) |
| 1180×820 宽横屏 | [compare-1180-wide.png](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/my-pets-metric-20261215/docs/pr/my-pets-metric-1215/compare-1180-wide.png) |
| 390×844 竖屏（应无变化） | [compare-390-portrait.png](https://raw.githubusercontent.com/EavonChan/roco-toolbox/friend/my-pets-metric-20261215/docs/pr/my-pets-metric-1215/compare-390-portrait.png) |

像素差异（`docs/pixdiff-s46-1215.py`，单通道差 ≥8 记为变化）：

```
before-887-landscape.png:  diffPixels=17379/1280828 (1.36%)  bbox=(220, 11, 1425, 320)
before-1180-wide.png:      diffPixels=3860/967600  (0.40%)  bbox=(113, 5, 1009, 196)
before-390-portrait.png:   diffPixels=0/1316640    (0.00%)  bbox=None
```

竖屏 0.00% 就是「竖屏保持原样」的硬证据。

复现方式：

```
# before = origin/test
cd .wt-before-1215 && npx vite --host 127.0.0.1 --port 5401 --strictPort
# after = 本分支
npx vite --host 127.0.0.1 --port 5173 --strictPort
BEFORE_URL=http://127.0.0.1:5401/ AFTER_URL=http://127.0.0.1:5173/ \
  node tools/preview/s46-shots.mjs
```

## 越界声明

- **规模超协议上限**：9 个源码文件 / +431 −22 行（协议是 ≤8 文件 / ≤400 行），两项都超。超的原因是实现 5 个源文件之外还带 4 个对应测试文件，而这批改动是「先写失败用例再改实现」做的，测试与实现拆开会出现「改了实现却没有任何用例守着」的中间态。已与提交方确认按现状提 1 个 PR 并在正文写明；若要严格卡线，可把 4 个测试文件（`*.test.tsx` / `*.test.ts`，共 276 行）拆成同步提交的第二个 PR，实现与测试两边都指向同一组 AC 编号。
- 截图脚本与像素对比脚本放在 `docs/pr/my-pets-metric-1215/shots/`（`docs/**` 不计入 8 文件），不占代码额度。
- `src/ui/MyPets.tsx` 属 `CONTRIBUTING.md` 列的热点文件；本次只改滑块文案与渲染条件，未动筛选逻辑、数据流。
- **额外修了一个本次改动自己引入的回归**：宽横屏卡片已按身高渲染，滑块却还是「编号 / 蛋组」且点击无效；已让宽横屏滑块与卡面一致，并加了 R-4 用例。若评审认为宽横屏应保持旧行为，可以单独回退这一处（`MyPets.tsx` 一行）。
- 未包含卡片字号/母本卡自适应列那批改动（PR #103）。
- 未包含 `docs/backup-20261215-0415/`（本地备份）与任何临时脚本。
- 未发版、未改线上。

## 归属工作区

- 工作区：`D:\Code\roco-toolbox-clone`
- 分支：`EavonChan:friend/my-pets-metric-20261215` → `test`
- 规模：9 个代码文件，+431 / −22 行（截图与 `docs/` 证据不计入）
- 基线：`origin/test` @ `06ca35de`
