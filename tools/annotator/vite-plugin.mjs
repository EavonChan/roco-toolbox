import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(here, 'annotator.js');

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
    <b>R</b><span>进入 / 退出标注模式</span>
    <b>按住空格</b><span>临时操作页面，松开回到标注</span>
    <b>点击元素</b><span>打开备注框</span>
    <b>Enter / Esc</b><span>保存 / 取消</span>
    <b>Shift+点击</b><span>选中父级元素</span>
    <b>T</b><span>打开标注列表</span>
    <b>[ ]</b><span>上一条 / 下一条</span>
    <b>Ctrl+Shift+E</b><span>导出 JSON（到下载目录）</span>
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
 * 开发环境自动注入标注工具。
 * 只在 `vite dev`（command === 'serve'）注入，生产构建完全不包含。
 */
export function annotatorPlugin() {
  let code = '';
  return {
    name: 'roco-annotator',
    apply: 'serve',
    configureServer(server) {
      // /__annotator.js 直接读盘，改完刷新即可，不用重启 vite
      server.middlewares.use('/__annotator.js', (req, res) => {
        try {
          code = readFileSync(SRC, 'utf8');
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(code);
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
      return html.replace(
        '</body>',
        '  <script src="/__annotator.js" defer></script>\n</body>'
      );
    },
  };
}
