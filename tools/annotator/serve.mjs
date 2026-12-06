/**
 * 标注工具 · 本地静态服务（零依赖）
 * 用途：不想开 `npm run dev` 时，用它能给任意页面提供「标注脚本」。
 *
 * 启动：双击仓库根目录的 `启动标注工具.cmd`
 *       或 node tools/annotator/serve.mjs
 * 打开：http://127.0.0.1:5199/
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.ANNOTATE_PORT || 5199);
const SRC = resolve(here, 'annotator.js');

const INSTALL = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>标注工具 · 安装到任意页面</title>
<style>
  :root{color-scheme:light}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f8fb;color:#1f2733;
    font:14px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .card{width:min(760px,94vw);background:#fff;border:1px solid #e3e8ef;border-radius:14px;padding:26px 28px;
    box-shadow:0 18px 50px #0b122014}
  h1{margin:0 0 4px;font-size:19px}
  .sub{color:#6b7787;margin:0 0 18px}
  h2{font-size:14px;margin:22px 0 8px;color:#39434f}
  ol{margin:8px 0 12px;padding-left:20px;color:#3f4a59}
  li{margin:5px 0}
  code{background:#f2f5f9;border:1px solid #e3e8ef;border-radius:5px;padding:1px 5px;color:#1668c0;font-size:12px}
  button,a.btn{display:inline-block;background:#1a9b63;color:#fff;border:0;border-radius:9px;padding:9px 16px;
    font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
  button:hover,a.btn:hover{background:#158a57}
  a.btn.alt{background:#fff;color:#2f7ff0;border:1px solid #bcd4f5}
  .ok{color:#1a9b63;margin-left:10px;font-size:13px}
  .keys{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:13px;color:#5b6776;
    border-top:1px solid #eef1f5;padding-top:12px;margin-top:6px}
  .keys b{color:#1f2733}
  .note{background:#f7fafc;border:1px solid #eef1f5;border-radius:9px;padding:10px 12px;color:#5b6776;font-size:13px}
</style></head><body><div class="card">
  <h1>标注工具 · 安装到任意页面</h1>
  <p class="sub">不用本地服务也能用：把下面的书签拖到书签栏，以后在任意页面点一下即可。</p>

  <h2>方式一：书签小工具（以后最省事）</h2>
  <p>把下面这个按钮<b>拖到书签栏</b>，之后在目标页面点它就注入标注工具。</p>
  <a class="btn" id="bm" href="#">标注工具</a>
  <p class="note">如果拖不动，右键复制链接，然后在书签栏新建书签、把网址粘进去。</p>

  <h2>方式二：控制台粘贴（一次性）</h2>
  <ol>
    <li>点右边按钮复制脚本 <button id="copy">复制标注脚本</button><span class="ok" id="tip"></span></li>
    <li>目标页面按 <code>F12</code> 打开控制台（首次可能需要输入 <code>allow pasting</code>）</li>
    <li>粘贴回车，页面右下角出现「标注 R」</li>
  </ol>

  <h2>键位 / 手机操作</h2>
  <div class="keys">
    <b>手机右下角</b><span>「标注」「列表 N」「挪动」三个悬浮按钮</span>
    <b>点元素</b><span>底部抽屉写批注（≤45vh，可下滑或点「收起」）</span>
    <b>挪动模式</b><span>按住 data-ann 元素拖动，2px 吸附；dx/dy 进列表，可重置；双指可滚</span>
    <b>横屏</b><span>列表里的「横屏」按钮（全屏 + 方向锁定）；不支持时请手动旋转手机</span>
    <b>复制</b><span>只复制「文本 + JSON」，复制成功显示「已复制 ✓」，不再下载文件</span>
    <b>R</b><span>桌面：进入 / 退出标注模式</span>
    <b>按住空格</b><span>桌面：临时操作页面，松开回到标注</span>
    <b>Enter / 保存按钮</b><span>保存这一条；Esc / 取消按钮 取消</span>
    <b>Shift+点击</b><span>桌面：选中父级元素</span>
    <b>T</b><span>桌面：打开标注列表</span>
    <b>Ctrl+Shift+E</b><span>桌面：复制「文本 + JSON」</span>
  </div>
</div>
<script>
const ORIGIN = location.origin;
const bookmarklet = "javascript:(function(){if(window.__ROCO_ANNOTATE_MOUNTED__)return;var s=document.createElement('script');s.src='" + ORIGIN + "/annotator.js?t='+Date.now();document.body.appendChild(s)})()";
document.getElementById('bm').setAttribute('href', bookmarklet);
document.getElementById('copy').addEventListener('click', async () => {
  try {
    const code = await (await fetch('/annotator.js', { cache: 'no-store' })).text();
    await navigator.clipboard.writeText(code);
    document.getElementById('tip').textContent = '已复制（' + Math.round(code.length / 1024) + ' KB）';
  } catch (e) {
    document.getElementById('tip').textContent = '复制失败：' + e.message;
  }
});
</script></body></html>`;

const server = createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/' || url === '/annotator-install.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(INSTALL);
    return;
  }
  if (url === '/annotator.js') {
    try {
      const js = readFileSync(SRC, 'utf8');
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(js);
    } catch (e) {
      res.statusCode = 500;
      res.end(String(e && e.message));
    }
    return;
  }
  res.statusCode = 404;
  res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`标注工具服务已启动：http://127.0.0.1:${PORT}/`);
  console.log('在这个页面里把「标注工具」按钮拖到书签栏，之后任意页面可用。');
  console.log('关闭这个窗口即可停止服务。');
});
