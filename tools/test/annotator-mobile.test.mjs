/**
 * 测试站注入自测（S22，2026-12-06）。
 *
 * 跑法：`node --test tools/test/annotator-mobile.test.mjs`
 *
 * 注入内容 = `tools/annotator/host-bridge.js` + S10 的 `tools/annotator/annotator.js` 原文。
 * 用 jsdom 直接跑这份 bundle（不打包），验证真页面上的使用路径：
 *   - 桥**不再**给全页 data-testid 预打 data-ann（原始 DOM 不被整体改写）；
 *   - 选中一个没有 data-testid 的 span：生成稳定选择器、补唯一 data-ann、刷新后仍能定位；
 *   - 有锚点后 S10 的悬浮按钮 / 底部抽屉 / 挪动 / 导出照常工作；
 *   - 横竖屏按钮在不支持的环境提示「请手动旋转手机」；
 *   - 桌面（>600px）完全不介入。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const S10_SOURCE = readFileSync(new URL('../../tools/annotator/annotator.js', import.meta.url), 'utf8');
const BRIDGE_SOURCE = readFileSync(new URL('../../tools/annotator/host-bridge.js', import.meta.url), 'utf8');
const STORAGE_KEY = 'roco.annot.test.v1';
const ANCHORS_KEY = 'roco.annot.anchors.v1';

const HTML = `<!doctype html><html><body>
  <div data-testid="hero-card" style="width:200px;height:80px">我的蛋仓 <span class="price">¥648</span></div>
  <button data-testid="cta">开始采集</button>
  <a href="#x">普通链接</a>
</body></html>`;

async function boot({ mobile = true, withS10 = true, seed = null, sendUrl = null } = {}) {
  const dom = new JSDOM(HTML, {
    url: 'https://test.example/market',
    pretendToBeVisual: true,
    runScripts: 'dangerously',
  });
  const { window } = dom;
  Object.defineProperty(window, 'innerWidth', { value: mobile ? 390 : 1200, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: mobile ? 844 : 800, configurable: true });
  if (seed) {
    for (const [key, value] of Object.entries(seed)) window.localStorage.setItem(key, value);
  }
  if (sendUrl) window.__ANN_SEND_URL = sendUrl;
  window.eval(withS10 ? `${BRIDGE_SOURCE}\n${S10_SOURCE}` : BRIDGE_SOURCE);
  await new Promise((resolve) => setTimeout(resolve, 80));
  return {
    window,
    page: window.document,
    bridge: window.__ROCO_ANN_BRIDGE__,
    close: () => window.close(),
  };
}

function pointer(window, type, x, y, pointerId = 1) {
  const event = new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
}

test('注入后不预改写 DOM：data-testid 元素没有 data-ann，桥只暴露按需锚点', async () => {
  const { window, page, bridge, close } = await boot();
  try {
    assert.equal(page.querySelector('[data-testid="hero-card"]').hasAttribute('data-ann'), false);
    assert.equal(page.querySelector('[data-testid="cta"]').hasAttribute('data-ann'), false);
    assert.ok(bridge, '应暴露 window.__ROCO_ANN_BRIDGE__');
    for (const name of ['selectorOf', 'anchor', 'rehydrate', 'anchors']) {
      assert.equal(typeof bridge[name], 'function', `bridge.${name} 应是函数`);
    }
    const buttons = ['#ma-move', '#ma-mode', '#ma-list'].map(
      (sel) => page.querySelector(sel) && page.querySelector(sel).textContent.trim(),
    );
    assert.deepEqual(buttons, ['挪动', '标注', '列表 0']);
  } finally {
    close();
  }
});

test('无 data-testid 的 span：生成选择器 + 唯一 data-ann，刷新后仍能定位', async () => {
  const first = await boot();
  let selector = '';
  let anchorId = '';
  try {
    const span = first.page.querySelector('.price');
    assert.equal(span.hasAttribute('data-testid'), false);
    selector = first.bridge.selectorOf(span);
    assert.equal(selector, '[data-testid="hero-card"] > span');
    assert.equal(first.page.querySelector(selector), span, '选择器应能定位到这个 span');

    const anchored = first.bridge.anchor(span);
    assert.equal(anchored.selector, selector);
    anchorId = anchored.ann;
    assert.match(anchorId, /^sel[0-9a-z]+$/);
    assert.equal(span.getAttribute('data-ann'), anchorId, '锚点应写进 DOM（S10 6a3a806 起可安全写）');
    assert.equal(first.page.querySelector(selector), span, '锚点后仍可用选择器定位');

    // 模拟刷新：同样的 HTML、把锚点记录带过去、只跑 bridge
    const stored = first.window.localStorage.getItem(ANCHORS_KEY);
    assert.match(stored, /hero-card/);
    const second = await boot({ withS10: false, seed: { [ANCHORS_KEY]: stored } });
    try {
      const found = second.page.querySelector(selector);
      assert.ok(found, `刷新后 querySelector(${selector}) 应命中`);
      assert.equal(second.bridge.rehydrate(), 1, '刷新后记录应能解析到 1 个元素');
      assert.equal(found.getAttribute('data-ann'), anchorId, '刷新后 data-ann 应补回');
      // 模拟 React 重渲染把节点换掉：新节点再一次按记录补回
      const replacement = second.page.createElement('span');
      replacement.className = 'price';
      replacement.textContent = '¥648';
      found.replaceWith(replacement);
      second.bridge.rehydrate();
      assert.equal(second.page.querySelector(selector).getAttribute('data-ann'), anchorId);
    } finally {
      second.close();
    }
  } finally {
    first.close();
  }
  console.log(`    选择器=${selector} · 锚点=${anchorId} · 刷新后命中=true（data-ann 已补回）`);
});

test('手机端：精细选择直接点中小元素，S10 自己生成选择器', async () => {
  const { window, page, close } = await boot();
  try {
    page.querySelector('#ma-mode').click();
    // 点卡片里的 span（没有 data-testid），精细选择应保存 span 级别的选择器
    page.querySelector('.price').dispatchEvent(
      new window.MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }),
    );
    assert.equal(page.querySelector('#ma-drawer').classList.contains('ma-show'), true);
    page.querySelector('#ma-note').value = '价格字号偏大';
    page.querySelector('#ma-save').click();

    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].note, '价格字号偏大');
    assert.equal(saved[0].sel, '[data-testid="hero-card"] > span:nth-of-type(1)');
    assert.equal(page.querySelector(saved[0].sel).textContent.trim(), '¥648');
  } finally {
    close();
  }
});

test('S10 保存时调用桥 anchor：记录选择器并写 data-ann', async () => {
  const { window, page, bridge, close } = await boot();
  try {
    page.querySelector('#ma-mode').click();
    page.querySelector('.price').dispatchEvent(
      new window.MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }),
    );
    page.querySelector('#ma-note').value = '标题太大';
    page.querySelector('#ma-save').click();

    const expected = '[data-testid="hero-card"] > span:nth-of-type(1)';
    const records = bridge.anchors();
    assert.ok(
      records.some((record) => record.selector === expected),
      `桥应记录 S10 传入的选择器，实际：${JSON.stringify(records)}`,
    );
    const ann = page.querySelector('.price').getAttribute('data-ann');
    assert.match(ann || '', /^sel[0-9a-z]+$/, 'S10 保存后桥应给该元素补 data-ann');
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    assert.equal(saved[0].sel, expected);
  } finally {
    close();
  }
});

test('挪动：拖动小元素 2px 吸附，dx/dy 入库，列表可重置', async () => {
  const { window, page, close } = await boot();
  try {
    const price = page.querySelector('.price');
    page.querySelector('#ma-move').click();
    assert.equal(page.documentElement.style.overflow, 'hidden', '挪动模式锁滚动');

    price.dispatchEvent(pointer(window, 'pointerdown', 100, 100));
    price.dispatchEvent(pointer(window, 'pointermove', 113, 96));
    price.dispatchEvent(pointer(window, 'pointerup', 113, 96));

    assert.equal(price.style.transform, 'translate(14px,-4px)');
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    assert.deepEqual(saved[0].moves.p, { dx: 14, dy: -4 });
    assert.equal(saved[0].sel, '[data-testid="hero-card"] > span:nth-of-type(1)');
    assert.match(price.getAttribute('data-ann') || '', /^sel/, '挪动保存后桥应补 data-ann');

    // 触发一次 resize（S10 会重跑 applyAllMoves）：新逻辑按 id 反查，不应复位
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(price.style.transform, 'translate(14px,-4px)', '触发 applyAllMoves 后位移不应被复位');

    page.querySelector('#ma-list').click();
    assert.match(page.querySelector('#ma-body').textContent, /右移 14/);
    const reset = page.querySelector('[data-ma-reset]');
    assert.ok(reset, '列表里有重置按钮');
    reset.click();
    assert.match(page.querySelector('#ma-body').textContent, /还没有标注|未写备注/);
  } finally {
    close();
  }
});

test('导出：只有复制（文本 + JSON），没有下载文件', async () => {
  const { window, page, close } = await boot();
  try {
    page.querySelector('#ma-mode').click();
    page.querySelector('[data-testid="hero-card"]').dispatchEvent(
      new window.MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }),
    );
    page.querySelector('#ma-note').value = '标题太大';
    page.querySelector('#ma-save').click();

    page.querySelector('#ma-list').click();
    page.querySelector('#ma-export-open').click();
    const textarea = page.querySelector('#ma-export-text');
    assert.match(textarea.value, /标题太大/);
    assert.match(textarea.value, /----- JSON -----/);
    assert.match(textarea.value, /"dx": 0/);
    assert.equal(page.querySelectorAll('a[download]').length, 0, '不再下载文件');

    // jsdom 没有 clipboard / execCommand —— 走手动复制反馈
    page.querySelector('#ma-copy').click();
    assert.equal(page.querySelector('#ma-copy').textContent, '请手动复制');
  } finally {
    close();
  }
});

function addAnnotationAndOpenExport(window, page) {
  page.querySelector('#ma-mode').click();
  page.querySelector('[data-testid="hero-card"]').dispatchEvent(
    new window.MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }),
  );
  page.querySelector('#ma-note').value = '标题太大';
  page.querySelector('#ma-save').click();
  page.querySelector('#ma-list').click();
  page.querySelector('#ma-export-open').click();
}

test('发送到本机：POST 页面上下文与标注 JSON，成功反馈且本地不变', async () => {
  const { window, page, close } = await boot();
  try {
    addAnnotationAndOpenExport(window, page);
    const send = page.querySelector('#ma-send');
    assert.ok(send, '导出抽屉应有「发送到本机」按钮');
    assert.equal(send.textContent, '发送到本机');

    const calls = [];
    window.fetch = (url, init) => {
      calls.push({ url, init });
      return Promise.resolve({ ok: true, status: 200 });
    };
    const before = window.localStorage.getItem(STORAGE_KEY);
    send.click();
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://192.168.31.190:8788/annot');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    const payload = JSON.parse(calls[0].init.body);
    assert.equal(payload.url, 'https://test.example/market');
    assert.equal(payload.path, '/market');
    assert.equal(payload.width, 390);
    assert.equal(payload.height, 844);
    assert.equal(payload.orient, 'p');
    assert.equal(typeof payload.page, 'string');
    assert.equal(typeof payload.ua, 'string');
    assert.equal(typeof payload.nav, 'object');
    assert.equal(typeof payload.screen.pixelRatio, 'number');
    assert.ok(Array.isArray(payload.anns), '标注列表按 JSON 数组发送');
    assert.equal(payload.anns.length, 1);
    assert.equal(payload.anns[0].note, '标题太大');
    assert.equal(send.textContent, '已发送 ✓');
    assert.equal(send.classList.contains('ma-sent'), true);
    assert.equal(page.querySelector('#ma-toast').textContent, '已发送到本机');
    assert.equal(window.localStorage.getItem(STORAGE_KEY), before, '发送不应改写本地标注');
  } finally {
    close();
  }
});

test('发送失败：网络拒绝与 HTTP 错误都有失败反馈，本地标注仍在', async () => {
  const { window, page, close } = await boot();
  try {
    addAnnotationAndOpenExport(window, page);
    const before = window.localStorage.getItem(STORAGE_KEY);
    const send = page.querySelector('#ma-send');

    window.fetch = () => Promise.reject(new Error('offline'));
    send.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(send.textContent, '失败');
    assert.equal(send.classList.contains('ma-failed'), true);
    assert.equal(page.querySelector('#ma-toast').textContent, '发送失败，请重试');
    assert.equal(window.localStorage.getItem(STORAGE_KEY), before, '断网不应丢失本地标注');

    window.fetch = () => Promise.resolve({ ok: false, status: 500 });
    send.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(send.textContent, '失败');
    assert.equal(send.classList.contains('ma-sent'), false, '重试失败不应残留成功态');
    assert.equal(page.querySelector('#ma-toast').textContent, '发送失败，请重试');
    assert.equal(window.localStorage.getItem(STORAGE_KEY), before, 'HTTP 错误不应丢失本地标注');
  } finally {
    close();
  }
});

test('window.__ANN_SEND_URL 可覆盖默认发送地址', async () => {
  const { window, page, close } = await boot({ sendUrl: 'http://127.0.0.1:9999/custom-annot' });
  try {
    addAnnotationAndOpenExport(window, page);
    const calls = [];
    window.fetch = (url, init) => {
      calls.push({ url, init });
      return Promise.resolve({ ok: true, status: 204 });
    };
    page.querySelector('#ma-send').click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://127.0.0.1:9999/custom-annot');
  } finally {
    close();
  }
});

test('横竖屏：不支持的环境提示「请手动旋转手机」', async () => {
  const { page, close } = await boot();
  try {
    const button = page.querySelector('#ma-orient');
    assert.ok(button, 'S10 抽屉标题栏里应有横屏按钮');
    assert.equal(button.textContent, '横屏');
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.match(page.querySelector('#ma-toast').textContent, /请手动旋转手机/);
  } finally {
    close();
  }
});

test('桌面端：与手机端统一使用悬浮标注工具（不预改写 DOM）', async () => {
  const { page, bridge, close } = await boot({ mobile: false });
  try {
    assert.ok(page.querySelector('#ma-root'), '桌面宽度也应建悬浮根（PR112 全宽统一）');
    assert.ok(page.querySelector('#ma-fabs'), '桌面宽度也显示悬浮按钮');
    assert.equal(page.body.classList.contains('mobile-ann'), true);
    assert.ok(bridge, '按需锚点桥仍可用');
    assert.equal(page.querySelector('[data-testid="hero-card"]').hasAttribute('data-ann'), false);
  } finally {
    close();
  }
});
