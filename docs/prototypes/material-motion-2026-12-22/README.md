# 材质与动效对照稿 · 2026-12-22

> 状态：**评审中（仅原型）**。用户 2026-12-22「都按你说的做」确认方向，随后修订：毛玻璃/液态玻璃按参考配方实现、**移除亚克力和哑光纸感**、**材质改为按表面类别可选加入（不再只限精灵卡片），精灵卡片默认不加入**。本目录只交付可交互原型与自检证据，业务代码未按新口径返工。
> 主文件：`../material-motion-2026-12-22.html`（自包含单文件，无外部 CSS/JS/图片请求，可 `file://` 直接打开）。
> 方案：`../../方案/材质与动效-方案-2026-12-22.md`；验收用例：`../../验收/材质与动效-验收用例-2026-12-22.md`；任务卡：`../../任务卡/T-20261222-01-material-motion.md`。

## 怎么看

1. 打开 `material-motion-2026-12-22.html`。
2. 右侧（手机宽屏时在上方）控制台：
   - **材质**：无 / 毛玻璃 / 液态玻璃；
   - **材质加入范围**（19 类表面，可逐类加入/移出；默认 **18/19 已加入**，只有「精灵卡片」不加入）：点任一 chip 切换该类是否吃当前材质。移出后回到纯色原样——卡片/列表行/弹窗/顶部栏/底部导航/搜索框/下拉框/输入框/浮窗/标签变纯色，按钮回到原本的实心绿色，文字按钮保持透明描边，轻提示回到深色实心；加入后使用当前材质。「我的」页「精灵卡片材质」一行与「精灵卡片」chip 同步；
   - **动效**：完整 / 轻柔 / 关闭；
   - **底色**：浅色 / 深色（验证材质与主题正交）；
   - **按压对照**：替代 / 现状（现状 = 旧的全站 `scale(.93)+opacity .85`）；
   - **模拟系统「减少动态效果」**：勾选后完整档自动降为轻柔，关闭档保持关闭；
   - 底部快捷按钮：居中弹窗 / 刷新骨架 / 换一批 / 浮窗（让家园看板左下的浮窗重新出现）。
3. 手机内可操作：
   - 按住配窝卡 / 蛋仓行 / 厚底按钮 / 文字按钮，看分级按压；
   - 点「看配窝详情」看高度展开/收起；点「换一批」看堆叠卡切换；
   - 切底部四个页签，看前进 / 返回方向转场（±12px）与首屏错峰；
   - 点右下角「+」或「居中弹窗」看弹窗入场/退场；确认发布看成功勾线；
   - 点「刷新」看骨架流光（关闭档为静态骨架 + 加载中）；
   - 收集页：切「全部 / 精灵 / 蛋」看分段滑块与筛选；在搜索框输入「绒」等关键词实时过滤；点排序下拉框展开菜单，可选默认排序 / 按名称 / 精灵在前，Esc 或点空白处收起；
   - 家园看板左下角的浮窗（暖阳绒蛋 · 孵化中）随页签切换显隐，点 × 收起，控制台「浮窗」可恢复；它也是材质加入范围的「浮窗」一类；
   - 「我的」页四行设置可直接循环切换材质/动效/底色、加入/移除精灵卡片材质。

## 设计口径速览

- **材质只管表面质感**，不改色板/字号/圆角/布局；主题继续管颜色/字体/圆角。`.sc-glass` 将来仅 `data-material="glass"` 生效。
- **3 材质**（2026-12-22 用户修订后；亚克力、哑光纸感已移除）：`none` 不透明纯色发丝描边；`blur` **毛玻璃** = 用户配方 `background: linear-gradient(#fff2, transparent)` + `border: 1px solid rgba(255,255,255,.1)` + `box-shadow: 0 25px 25px rgba(0,0,0,.25)`，另叠 `backdrop-filter: blur(16px)`；`glass` **液态玻璃** = 参照 [lucasromerodb/liquid-glass-effect-macos](https://github.com/lucasromerodb/liquid-glass-effect-macos) 的 SVG 折射：每个 `.surface` 内注入 `.lg-refract` 折射层（`backdrop-filter: blur(3px)` + `filter: url(#glass-distortion)`，feTurbulence fractalNoise `baseFrequency 0.01 0.01` / `numOctaves 1` / `seed 5` → feGaussianBlur `stdDeviation 3` → feDisplacementMap `scale 150` R/G 通道）+ 25% 白 tint + `0 6px 6px rgba(0,0,0,.2), 0 0 20px rgba(0,0,0,.1)` 柔影 + 内外 inset 高光（浅色；深色 tint/高光减淡）。
- **材质加入范围（按表面类别可选）**：19 类——精灵卡片、蛋卡片、配窝主卡、配窝卡、列表行、资料卡、设置列表、说明卡、顶部栏、底部导航、分段控件、弹窗、搜索框、下拉框、输入框、按钮、悬浮按钮、浮窗、标签徽章。默认仅「精灵卡片」不加入，其余 18 类加入。原型用 `data-mat="<类别>"` 标注每类表面，JS 按 `state.scope` 给元素写 `data-mat-on="on"|"off"`：`off` 时 `.surface[data-mat-on="off"]` 回到 `--off-bg` 纯色 + 发丝描边 + 轻影、`backdrop-filter:none`、隐藏 `.lg-refract`；按钮/悬浮按钮回实心绿色渐变，文字按钮回透明描边，标签/状态徽章回浅绿底，轻提示回深色实心白字。`on` 时吃当前材质（输入框为玻璃底色但不注入折射层，避免位移滤镜影响光标与文字）。深色下 `off` 为 `#1c232b`。
- **液态玻璃实现要点**：折射层是 `.surface` 的负 z-index 子元素（`.surface{isolation:isolate}`），位于表面底色之上、文字内容之下；`glass` 档下 `.surface` 自身不再设 `backdrop-filter`（避免形成 backdrop root 让子层采不到页面背景）。参考仓库里未被最终滤镜输出引用的 `feComponentTransfer` / `feSpecularLighting` / `feComposite` 分支在原型中省略，只保留实际参与输出的链路。
- **3 动效档**：`full`（默认，全部动效）；`soft`（去错峰/位移/弹性，时长约 ×0.8，只留淡入与必要状态过渡）；`off`（全部瞬时；按压仍即时变暗、选中仍变色、加载显示静态骨架 + 「加载中…」）。
- **按压分级**：普通卡 `scale(.97)`+变暗；文字按钮只变色；厚底按钮下沉 2px + 底影缩短；玻璃卡 `scale(.98)`+高光变亮。
- **弹窗一律居中**：入场淡入 + `translateY(8px) scale(.96)→none` 200ms ease-out；退场 140ms 淡出 + 缩回 .98；遮罩淡入 165ms；blur/glass 下遮罩叠 `blur(4px)`。现有 6 处 `placement="sheet"` 实现时一并改居中/全屏。

## 自检（可复跑）

```bash
node docs/prototypes/material-motion-2026-12-22/verify.mjs
```

- 2026-12-22 实测（按表面类别可选加入修订后，连续两次）：**83/83 PASS**，0 console/page error；`verify-output.json` 为完整结果。
- 覆盖要点：
  - 3 材质切换与滤镜实值（`none`/`blur(16px)`/glass 折射层 `blur(3px) | url("#glass-distortion")`）、深色玻璃；
  - 材质 chip 仅 `none,blur,glass`；样式表中无 `data-material="acrylic|matte"` 规则；
  - 材质加入范围：默认 19 类中仅精灵卡片 `off`（标签 18/19、精灵卡片 chip 未按下、「我的」行「不加入」）；精灵卡 `rgb(255,255,255)` / 无渐变 / 无 blur / 折射层 `display:none`，蛋卡对照组仍为玻璃 `rgba(255,255,255,0.25)` + 折射层 `block`；切到「我的」点设置行可加入/移除并与 chip 同步；
  - 逐类扫 19 类表面：`on` 时 `data-mat-on="on"`、`backdrop-filter` 含 `blur(3px)`、折射层 `block`；切 `off` 后 `data-mat-on="off"`、`backdrop-filter:none`、折射层隐藏；再切回 `on` 恢复；全程输入框永不注入折射层；
  - 移出后的原样对照：弹窗白底、主按钮绿色渐变、文字按钮透明、输入框纯白无滤镜、悬浮按钮绿色渐变、顶部栏/底部导航/搜索框/下拉框/浮窗纯白无滤镜、标签回浅绿底、轻提示深色实心且白字；恢复后这些表面回到玻璃底色 + `blur(3px)`；
  - 收集页搜索框：输入「绒」→ 2 张（绒绒 / 蜜桃绒蛋），叠加分段「蛋」→ 1 张，输入不存在关键词 → 0 张，清空 → 4 张；排序下拉框：点开 3 个选项、Esc 收起、选「按名称」/「精灵在前」/「默认排序」卡片顺序与按钮文案正确、点外部收起；
  - 浮窗：家园看板可见（玻璃表面 + 折射层）、切到家园页隐藏、控制台「浮窗」恢复、点 × 收起并提示「浮窗已收起」；
  - 毛玻璃用户配方逐项断言：`linear-gradient(rgba(255,255,255,.133), transparent)`、1px `rgba(255,255,255,.1)` 描边、`rgba(0,0,0,.25) 0 25px 25px` 柔影、`blur(16px)`；
  - 液态玻璃结构断言：开启材质的 `.surface` 均有 `.lg-refract` 折射层、移出材质的无折射层；`#glass-distortion` 含 feTurbulence + feDisplacementMap；25% 白 tint + inset 高光；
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
- `scope-panel-1280.png`：控制台「材质加入范围」全貌（19 类 chip、18/19 已加入、提示文案）。
- `material-none-390.png` / `material-blur-390.png` / `material-glass-390.png`：3 材质 390×844（原亚克力/哑光截图已随材质移除删除）。
- `collect-pet-material-off-glass-390.png` / `collect-pet-material-on-glass-390.png`：收集页·液态玻璃下精灵卡片默认不加入（纯白，蛋卡仍玻璃）vs 加入（四张卡均玻璃）。
- `collect-search-dropdown-glass-390.png`：收集页玻璃搜索框 + 下拉排序展开。
- `board-floatwin-glass-390.png`：家园看板玻璃浮窗（左下）。
- `modal-controls-off-glass-390.png`：液态玻璃下把弹窗/按钮/输入框/标签等移出材质后的实心原样。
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
- 业务代码现状：`src` 仍是早先合入的旧实现（5 材质含亚克力/哑光、精灵卡默认吃材质），尚未按修订②③返工为「3 材质 + 按表面类别可选加入」。
- 未上传公网：本会话无 `xbzs.fun` 服务器凭据；计划地址 `https://xbzs.fun/proto/material-motion-2026-12-22.html` 上传并回读 200 后再发给用户。
- 数据为演示样例（蛋名/匹配度/亲本/统计数字），不代表真实业务数据。
- 原型已登记 `docs/设计资产/registry.json`（评审中 / 仅原型）；台账 `--check` 存在与本轮无关的历史存量错误（根目录历史 HTML 缺失、旧指纹漂移等），本轮只保证新增条目与新增文件无错。
