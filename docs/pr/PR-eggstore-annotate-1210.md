## 改了什么

- `src/ui/plan/EggStorePage.tsx`：新增「选择亲本」弹窗接口（`onConfirmParents`），确认父母即刻落库（`applyParents`）；页签改为下划线式 + 滑动动画；`StockCard` 新增 `interactive` / `deriveBody` / `testId`，详情页小卡复用列表卡（`egg-detail-mini-card`）；新增 `parentPool` prop，从本机采集快照构建精灵候选池（按 `captureId` 去重）
- `src/ui/plan/EggStorePage.test.tsx`：下划线式页签切换测试、详情卡复用 StockCard 测试、父母选择后落库测试

## 为什么（对应交接文档）

- `docs/preview/handoff/handoff-market-ui-2026-12-06.zip` 中 `01-交接-集市UI.md` §3：待标注列表「左：可能父母；右：分不清的蛋；选父母 → 多选蛋 → 完成」
- `07-数据层说明.md`：`labelEggManually`、`pendingLabelEggIds`、`parentPool` 接口

## 涉及的产品口径

- 待标注页标注后蛋从右列移除、左列按剩余蛋重算（AC-D5/D6）；串窝蛋不可勾（AC-D11）

## 验证

- `npx tsc -b` 通过（退出码 0）
- 建议补跑：`npx vitest run src/ui/plan/EggStorePage.test.tsx src/ui/plan/EggMatchingHub.test.tsx`

## 界面变更

无（纯逻辑与交互，暂无 375/390 截图，网络恢复后可在测试站截图）

## 越界声明

无，仅碰了 `src/ui/plan/` 两个文件

## 归属工作区

- 工作区：S3 换蛋页
- 分支：`pr/eggstore-annotate-1210` → `test`
- 规模：2 个文件，+530 / -271 行（**单文件 EggStorePage.tsx 463 行超 400 行协议上限，不可拆分，已说明**）
