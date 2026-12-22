# 材质与动效对照稿 · 2026-12-22

> 状态：**评审中（仅原型）**。用户 2026-12-22「都按你说的做」确认方向；本目录只交付可交互原型与自检证据，业务代码未改。
> 主文件：`../material-motion-2026-12-22.html`（自包含单文件，无外部 CSS/JS/图片请求，可 `file://` 直接打开）。
> 方案：`../../方案/材质与动效-方案-2026-12-22.md`；验收用例：`../../验收/材质与动效-验收用例-2026-12-22.md`；任务卡：`../../任务卡/T-20261222-01-material-motion.md`。

## 怎么看

1. 打开 `material-motion-2026-12-22.html`。
2. 右侧（手机宽屏时在上方）控制台：
   - **材质**：无 / 高斯模糊 / 液态玻璃 / 亚克力 / 哑光纸感；
   - **动效**：完整 / 轻柔 / 关闭；
   - **底色**：浅色 / 深色（验证材质与主题正交）；
   - **按压对照**：替代 / 现状（现状 = 旧的全站 `scale(.93)+opacity .85`）；
   - **模拟系统「减少动态效果」**：勾选后完整档自动降为轻柔，关闭档保持关闭。
3. 手机内可操作：
   - 按住配窝卡 / 蛋仓行 / 厚底按钮 / 文字按钮，看分级按压；
   - 点「看配窝详情」看高度展开/收起；点「换一批」看堆叠卡切换；
   - 切底部四个页签，看前进 / 返回方向转场（±12px）与首屏错峰；
   - 点右下角「+」或「居中弹窗」看弹窗入场/退场；确认发布看成功勾线；
   - 点「刷新」看骨架流光（关闭档为静态骨架 + 加载中）；
   - 收集页切「全部 / 精灵 / 蛋」，看分段滑块与筛选；
   - 「我的」页三行设置可直接循环切换材质/动效/底色。

## 设计口径速览

- **材质只管表面质感**，不改色板/字号/圆角/布局；主题继续管颜色/字体/圆角。`.sc-glass` 将来仅 `data-material="glass"` 生效。
- **5 材质**：`none` 不透明纯色发丝描边；`blur` 半透明 + 16px 模糊；`glass` 斜向高光 + 14px 模糊提亮 + 指针/按压高光点；`acrylic` 20px 模糊 + 细噪点 + 顶部内高光；`matte` 无模糊暖白渐变 + 纸纹噪点。
- **3 动效档**：`full`（默认，全部动效）；`soft`（去错峰/位移/弹性，时长约 ×0.8，只留淡入与必要状态过渡）；`off`（全部瞬时；按压仍即时变暗、选中仍变色、加载显示静态骨架 + 「加载中…」）。
- **按压分级**：普通卡 `scale(.97)`+变暗；文字按钮只变色；厚底按钮下沉 2px + 底影缩短；玻璃卡 `scale(.98)`+高光变亮。
- **弹窗一律居中**：入场淡入 + `translateY(8px) scale(.96)→none` 200ms ease-out；退场 140ms 淡出 + 缩回 .98；遮罩淡入 165ms；blur/glass/acrylic 下遮罩叠 `blur(4px)`。现有 6 处 `placement="sheet"` 实现时一并改居中/全屏。

## 自检（可复跑）

```bash
node docs/prototypes/material-motion-2026-12-22/verify.mjs
```

- 2026-12-22 实测：**49/49 PASS**，0 console/page error；`verify-output.json` 为完整结果。
- 覆盖要点：
  - 5 材质切换与 `backdrop-filter` 实值（`none`/`blur(16px)`/`blur(14px)+saturate(1.8)+brightness(1.04)`/`blur(20px)`/`none`）、深色玻璃；
  - 3 动效档 token（110/90/1ms、200/160/1ms）、系统 `prefers-reduced-motion` 降轻柔；
  - 展开高度 0 → 72 → 0、堆叠卡三组循环、页签 ±12px 方向转场、分段滑块位移与筛选（蛋 2 张 / 精灵 2 张）；
  - 弹窗中心与手机中心误差 <1.5px、入场结束 transform=none、成功勾线 `draw-check` 完成、Esc 关闭、蛋仓行打开居中详情；
  - 按压：替代玻璃 `matrix(0.98)`+遮罩 1；现状 `matrix(0.93)`+opacity .85；关闭档 `transform=none`+遮罩 1；
  - 关闭档切页 0 次 WAAPI 调用、分段 0.001s 即时、静态骨架 `animation:none` + 「加载中…」；
  - 完整档骨架 `shimmer`、首屏错峰 24/48ms、轻柔仅淡入无位移无错峰；
  - 320 / 375 / 390 三宽无横向溢出、无按钮越界。
- 运行依赖：Playwright（脚本优先用 worktree 的 `node_modules`，否则回退 `D:/Code/roco-toolbox-clone/package.json`；可用 `PLAYWRIGHT_PKG` 指定）。

## 截图证据（`screenshots/`）

- `desktop-1280-glass-full.png`：桌面评审台整体（手机 + 控制台）。
- `material-none-390.png` / `material-blur-390.png` / `material-glass-390.png` / `material-acrylic-390.png` / `material-matte-390.png`：5 材质 390×844。
- `material-glass-dark-390.png`：深色玻璃。
- `modal-publish-glass-390.png` / `modal-success-glass-390.png`：居中弹窗与成功勾线。
- `board-expanded-glass-390.png`：配窝详情展开。
- `collect-egg-glass-390.png`：收集页分段筛选。
- `press-new-glass-390.png` / `press-legacy-glass-390.png`：按压替代 vs 现状（按下瞬间截图）。
- `skeleton-off-glass-390.png` / `skeleton-full-glass-390.png`：静态骨架 vs 流光骨架。
- `mobile-320-full.png` / `mobile-375-full.png` / `mobile-390-full.png`：移动端整页。
- `mobile-390-modal.png`：移动端 390 弹窗。

## 边界

- 未改 `src/`、`scripts/`、`tools/`、`functions/`；未打包、未发版、未改版本/清单/APK。
- 未上传公网：本会话无 `xbzs.fun` 服务器凭据；计划地址 `https://xbzs.fun/proto/material-motion-2026-12-22.html` 上传并回读 200 后再发给用户。
- 数据为演示样例（蛋名/匹配度/亲本/统计数字），不代表真实业务数据。
- 原型已登记 `docs/设计资产/registry.json`（评审中 / 仅原型）；台账 `--check` 存在与本轮无关的历史存量错误（根目录历史 HTML 缺失、旧指纹漂移等），本轮只保证新增条目与新增文件无错。
