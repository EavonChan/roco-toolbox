## 改了什么

- `src/ui/plan/EggStockView.tsx`：新增 `parentPool` 候选池（从本机采集快照取精灵，按 `captureId` 去重，传给 `EggStorePage`）
- `src/ui/plan/EggParentPicker.tsx`（**新**）：选择亲本弹窗组件——母本限定同物种（`gameId === egg.eggGameId`），种公只列与所选母本有共同蛋组的精灵，换母本自动清空不匹配的种公，使用 `PairingPetCard` 家园精灵卡
- `src/ui/primitives/SegmentedTabs.tsx`（**新**）：分段页签组件（容器等分列，滑块宽度 = 一格，按 `activeId` 下标平移）
- `src/ui/primitives/useSlidingHighlight.ts`（**新**）：滑动高亮钩子，量选中元素 `offsetLeft/offsetWidth`，数值变了才 `setState` 避免死循环
- `src/ui/NestPlanCard.tsx`：退回原外观，移除滑块动画与 `ResizeObserver` 宽度量测，账号格只靠 `transition-colors` 过渡
- `src/ui/NestPlanCard.test.tsx`：同步测试更新

## 为什么

2026-12-10 用户确认口径——选择亲本弹窗只做「从已采集的精灵里挑一对父母」；NestPlanCard 绿色胶囊账号格退回原外观

## 涉及的产品口径

无

## 验证

- `npx tsc -b` 通过（退出码 0）

## 界面变更

新增选择亲本弹窗；NestPlanCard 账号格外观退回

## 越界声明

无

## 归属工作区

- 工作区：S3 换蛋页
- 分支：`pr/egg-components-1210` → `test`
- 规模：6 个文件（含 3 个新文件），+382 / -34 行（符合 ≤8 文件 / ≤400 行）
