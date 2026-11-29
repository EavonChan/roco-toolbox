/**
 * 标注工具冒烟测试（jsdom）
 * 目的：不依赖浏览器，验证脚本能挂载、能标、能存、刷新后仍在、同元素允许多条。
 * 运行：node tools/annotator/smoke.mjs
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(here, 'annotator.js'), 'utf8');

const PAGE = `<!doctype html><html><body>
  <div id="app">
    <header id="bar"><button data-testid="nav-profile">我的</button><button data-testid="nav-board">看板</button></header>
    <section id="card">
      <h2>附近精灵</h2>
      <p class="meta">0 只</p>
      <button data-testid="start-capture">开始采集</button>
    </section>
  </div>
</body></html>`;

let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name} ${extra}`);
  }
};

const dom = new JSDOM(PAGE, {
  url: 'http://localhost/profile',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const { window } = dom;

// jsdom 缺失的少量 API
window.CSS = window.CSS || { escape: (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&') };
window.Element.prototype.scrollIntoView = window.Element.prototype.scrollIntoView || function () {};
window.URL.createObjectURL = window.URL.createObjectURL || (() => 'blob:mock');
window.URL.revokeObjectURL = window.URL.revokeObjectURL || (() => {});

window.eval(SRC);
// jsdom 里 readyState 还是 loading，脚本挂在 DOMContentLoaded 上，等一拍
await new Promise((r) => setTimeout(r, 30));

const A = window.__ROCO_ANNOTATE__;
ok('脚本挂载', !!A, A ? '' : 'window.__ROCO_ANNOTATE__ 不存在');
ok('浮层已插入', !!window.document.getElementById('roco-annotate-host'));

// R 进入标注模式
window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'r', bubbles: true }));
const host = window.document.getElementById('roco-annotate-host');
const shadow = host.shadowRoot;
ok('shadow root 存在', !!shadow);

// 点元素 → 开编辑框
const target = window.document.querySelector('[data-testid="start-capture"]');
target.getBoundingClientRect = () => ({ left: 20, top: 40, right: 140, bottom: 76, width: 120, height: 36, x: 20, y: 40 });
window.document.elementFromPoint = () => target;
target.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 30, clientY: 50 }));
const editor = shadow.querySelector('.editor');
ok('点击后打开备注框', editor && editor.style.display === 'block', `display=${editor && editor.style.display}`);

// 写备注 + Enter
const ta = shadow.querySelector('.editor textarea');
ta.value = '这个按钮太宽了';
ta.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

let items = A.items();
ok('保存了 1 条标注', items.length === 1, `实际 ${items.length}`);
ok('备注内容正确', items[0] && items[0].note === '这个按钮太宽了');
ok('选择器带 testid', items[0] && items[0].selector === '[data-testid="start-capture"]', items[0] && items[0].selector);
ok('记了路由', items[0] && items[0].route === '/profile');
ok('初始状态 todo', items[0] && items[0].status === 'todo');

// 同一元素再标一条（允许多条）
target.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 30, clientY: 50 }));
const ta2 = shadow.querySelector('.editor textarea');
ta2.value = '再加个 hover 效果';
ta2.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
items = A.items();
ok('同一元素可标第 2 条', items.length === 2, `实际 ${items.length}`);
ok('两条不覆盖', items[0].note !== items[1].note);

// 持久化
const raw = window.localStorage.getItem('roco.annotate.v1');
let persisted = null;
try {
  persisted = JSON.parse(raw);
} catch (e) {}
ok('写入 localStorage', !!persisted && Array.isArray(persisted.items) && persisted.items.length === 2);

// 重新加载（模拟刷新）
const dom2 = new JSDOM(PAGE, { url: 'http://localhost/profile', runScripts: 'outside-only', pretendToBeVisual: true });
dom2.window.localStorage.setItem('roco.annotate.v1', raw);
dom2.window.CSS = window.CSS;
dom2.window.Element.prototype.scrollIntoView = function () {};
dom2.window.eval(SRC);
await new Promise((r) => setTimeout(r, 30));
const items2 = dom2.window.__ROCO_ANNOTATE__.items();
ok('刷新后标注仍在', items2.length === 2, `实际 ${items2.length}`);

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
