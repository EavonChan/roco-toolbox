import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/** S10 维护的手机标注脚本（原文，不要在注入侧改它；升级时整份替换） */
const SRC = resolve(here, 'annotator.js');
/** 注入胶水：data-testid → data-ann、CSS 绝对路径、真页面横竖屏 */
const BRIDGE = resolve(here, 'host-bridge.js');
/** S10 脚本配套样式，构建时一起拷进 dist 根目录 */
const CSS = resolve(here, 'mobile-annotator.css');

/** 组装注入内容：胶水 + S10 原文（Banner 里带源文件哈希，便于核对版本）。 */
function annotatorBundle() {
  const s10 = readFileSync(SRC);
  const hash = createHash('sha256').update(s10).digest('hex').toUpperCase();
  return [
    `/*! roco-annotator bundle · VITE_ANNOTATOR=1 · S10 mobile-annotator.js sha256=${hash} */`,
    readFileSync(BRIDGE, 'utf8'),
    '',
    s10.toString('utf8'),
    '',
  ].join('\n');
}

const INSTALL_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>标注工具 · 安装到任意页面</title>
<style>
  :root{color-scheme:dark}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1319;color:#e8edf5;
    font:14px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .card{width:min(720px,92vw);background:#151a21;border:1px solid #ffffff1f;border-radius:14px;padding:26px 28px;
    box-shadow:0 20px 60px #0008}
  h1{margin:0 0 6px;font-size:19px}
  p{margin:8px 0;color:#a9b6c6}
  ol{margin:14px 0 18px;padding-left:20px;color:#c9d6e6}
  li{margin:6px 0}
  button{background:#1f7a52;color:#fff;border:0;border-radius:9px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer}
  button:hover{background:#26905f}
  .ok{color:#43c98b;margin-left:10px}
  code{background:#0b0f14;border:1px solid #ffffff1a;border-radius:5px;padding:1px 5px;color:#9ad0ff}
  .keys{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin-top:10px;font-size:13px;color:#a9b6c6}
  .keys b{color:#e8edf5;font-weight:600}
</style></head><body><div class="card">
  <h1>标注工具 · 安装到任意页面</h1>
  <p>开发态（<code>npm run dev</code>）会自动加载，不用装。线上 / 测试站按下面三步。</p>
  <ol>
    <li>点下面按钮复制脚本</li>
    <li>在目标页面（如 <code>https://test.roco-toolbox.pages.dev</code>）按 <code>F12</code> 打开控制台</li>
    <li>粘贴并回车（如提示 <code>allow pasting</code>，先输入 allow pasting 回车）</li>
  </ol>
  <button id="copy">复制标注脚本</button><span class="ok" id="tip"></span>
  <div class="keys">
    <b>手机</b><span>右下角「标注 / 列表 N / 挪动」；批注和列表都是底部抽屉</span>
    <b>挪动</b><span>按住 data-ann 元素拖动，2px 吸附，dx/dy 可从列表重置</span>
    <b>复制</b><span>只复制「文本 + JSON」，成功显示「已复制 ✓」（不再下载文件）</span>
    <b>横屏</b><span>列表里的「横屏」按钮；不支持时手动旋转手机</span>
    <b>R</b><span>桌面：进入 / 退出标注模式</span>
    <b>按住空格</b><span>桌面：临时操作页面，松开回到标注</span>
    <b>T</b><span>桌面：打开标注列表</span>
    <b>Ctrl+Shift+E</b><span>桌面：复制「文本 + JSON」</span>
  </div>
</div>
<script>
document.getElementById('copy').addEventListener('click', async () => {
  try {
    const code = await (await fetch('/__annotator.js', { cache: 'no-store' })).text();
    await navigator.clipboard.writeText(code);
    document.getElementById('tip').textContent = '已复制（' + Math.round(code.length / 1024) + ' KB）';
  } catch (e) {
    document.getElementById('tip').textContent = '复制失败：' + e.message;
  }
});
</script></body></html>`;

/**
 * 构建期注入标注工具（S22，2026-12-06）。
 *
 * 开关是环境变量 `VITE_ANNOTATOR=1`：
 *   - 打开：把 `tools/annotator/annotator.js`（S10 原文）+ `host-bridge.js` 作为虚拟模块
 *     `virtual:roco-annotator` 交给 `src/main.tsx` 动态 import，产物里多一个独立 chunk；
 *   - 关闭：同一个虚拟模块只导出 `active = false`，正式构建产物里**不含**标注工具代码。
 *
 * 为什么用虚拟模块而不是直接 `import('../tools/annotator/annotator.js')`：
 * rollup 对动态 import 会无条件切 chunk，哪怕它在 `import.meta.env.X === '1'` 的死分支里，
 * 关闭开关时也仍会把 annotator.js 打进 dist。这里由插件决定 load 的内容，
 * 关闭时返回空模块，才能保证 `npm run build` 的产物里查不到标注工具。
 */
export function annotatorBuildPlugin() {
  const VIRTUAL_ID = 'virtual:roco-annotator';
  const RESOLVED_ID = '\0' + VIRTUAL_ID;
  let outDir = '';
  return {
    name: 'roco-annotator-build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    resolveId(source) {
      return source === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      if (process.env.VITE_ANNOTATOR !== '1') return 'export const active = false;\n';
      return `${annotatorBundle()}\nexport const active = true;\n`;
    },
    /**
     * 测试站还要能直接访问 /annotator.js（书签注入）与 /mobile-annotator.css：
     *   - 打开开关：把组装好的 bundle 与 S10 的样式写进 dist 根目录；
     *   - 关闭开关：删掉 public/annotator.js 这份历史副本 + 可能残留的样式，
     *     保证正式构建产物里查不到任何标注工具代码。
     */
    closeBundle() {
      if (!outDir) return;
      const jsTarget = join(outDir, 'annotator.js');
      const cssTarget = join(outDir, 'mobile-annotator.css');
      if (process.env.VITE_ANNOTATOR === '1') {
        writeFileSync(jsTarget, annotatorBundle());
        copyFileSync(CSS, cssTarget);
        return;
      }
      for (const [file, markers] of [
        // public/annotator.js 是历史遗留的旧版脚本（旧标记也要认），一律清出正式产物
        [jsTarget, ['MobileAnnotator', 'roco.annot.test.v1', 'ma-root', '__ROCO_ANNOTATE_MOUNTED__', 'roco-annotate-host']],
        [cssTarget, ['ma-fab', 'ma-drawer']],
      ]) {
        if (!existsSync(file)) continue;
        const content = readFileSync(file, 'utf8');
        if (markers.some((marker) => content.includes(marker))) unlinkSync(file);
      }
    },
  };
}

/**
 * 开发环境自动注入标注工具。
 * 只在 `vite dev`（command === 'serve'）注入，生产构建完全不包含。
 */
export function annotatorPlugin() {
  let code = '';
  return {
    name: 'roco-annotator',
    apply: 'serve',
    configureServer(server) {
      // /__annotator.js 直接读盘组装，改完刷新即可，不用重启 vite
      server.middlewares.use('/__annotator.js', (req, res) => {
        try {
          code = annotatorBundle();
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(code);
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e && e.message));
        }
      });
      // 胶水按根路径加载样式；本地 dev 也要给出来
      server.middlewares.use('/mobile-annotator.css', (req, res) => {
        try {
          res.setHeader('Content-Type', 'text/css; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(readFileSync(CSS, 'utf8'));
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e && e.message));
        }
      });
      // 给「线上/测试站」用：复制脚本 → 粘到目标站控制台
      server.middlewares.use('/annotator-install.html', (req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(INSTALL_HTML);
      });
    },
    transformIndexHtml(html) {
      // VITE_ANNOTATOR=1 时由 src/main.tsx 动态 import 同一份 bundle；
      // 再往 HTML 里塞一次会初始化两个标注实例（S10 的脚本没有单例保护）。
      if (process.env.VITE_ANNOTATOR === '1') return html;
      return html.replace(
        '</body>',
        '  <script src="/__annotator.js" defer></script>\n</body>'
      );
    },
  };
}
