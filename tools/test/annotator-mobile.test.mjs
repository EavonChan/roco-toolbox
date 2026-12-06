/**
 * 测试站注入自测（S22，2026-12-06）。
 *
 * 跑法：`node --test tools/test/annotator-mobile.test.mjs`
 *
 * 注入内容 = `tools/annotator/host-bridge.js` + S10 的 `tools/annotator/annotator.js` 原文。
 * 用 jsdom 直接跑这份 bundle（不打包），验证真页面上的使用路径：
 *   - data-testid 被胶水补成 data-ann，S10 的悬浮按钮 / 底部抽屉能工作；
 *   - 标注保存进独立 storage key（roco.annot.test.v1）；
 *   - 挪动 2px 吸附、记录 dx/dy；
 *   - 导出只有复制（文本 + JSON），没有下载文件；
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

const HTML = `<!doctype html><html><body>
  <div data-testid="hero-card" style="width:200px;height:80px">我的蛋仓 · 换蛋</div>
  <button data-testid="cta">开始采集</button>
  <a href="#x">普通链接</a>
</body></html>`;

async function boot({ mobile = true } = {}) {
  const dom = new JSDOM(HTML, {
    url: 'https://test.example/market',
    pretendToBeVisual: true,
    runScripts: 'dangerously',
  });
  const { window } = dom;
  Object.defineProperty(window, 'innerWidth', { value: mobile ? 390 : 1200, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: mobile ? 844 : 800, configurable: true });
  window.eval(`${BRIDGE_SOURCE}\n${S10_SOURCE}`);
  await new Promise((resolve) => setTimeout(resolve, 80));
  return { window, page: window.document, close: () => window.close() };
}

function pointer(window, type, x, y, pointerId = 1) {
  const event = new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
}

test('手机端：S10 悬浮按钮在，data-testid 被补成 data-ann', async () => {
  const { window, page, close } = await boot();
  try {
    const buttons = ['#ma-move', '#ma-mode', '#ma-list'].map(
      (sel) => page.querySelector(sel) && page.querySelector(sel).textContent.trim(),
    );
    assert.deepEqual(buttons, ['挪动', '标注', '列表 0']);
    assert.equal(page.querySelector('[data-testid="hero-card"]').getAttribute('data-ann'), 'hero-card');
    assert.equal(page.body.classList.contains('mobile-ann'), true);
    assert.equal(window.__ANN_KEY, STORAGE_KEY);
  } finally {
    close();
  }
});

test('手机端：点「标注」再点元素 → 底部抽屉写批注并保存', async () => {
  const { window, page, close } = await boot();
  try {
    const hero = page.querySelector('[data-testid="hero-card"]');
    page.querySelector('#ma-mode').click();
    hero.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));

    const drawer = page.querySelector('#ma-drawer');
    assert.equal(drawer.classList.contains('ma-show'), true, '底部抽屉应弹出');
    assert.match(page.querySelector('#ma-title').textContent, /我的蛋仓/);

    page.querySelector('#ma-note').value = '标题太大';
    page.querySelector('#ma-save').click();

    assert.equal(page.querySelector('#ma-count').textContent, '1');
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].note, '标题太大');
    assert.equal(saved[0].sel, 'hero-card');
  } finally {
    close();
  }
});

test('挪动：拖动 data-ann 块 2px 吸附，dx/dy 入库，列表可重置', async () => {
  const { window, page, close } = await boot();
  try {
    const hero = page.querySelector('[data-testid="hero-card"]');
    page.querySelector('#ma-move').click();
    assert.equal(page.documentElement.style.overflow, 'hidden', '挪动模式锁滚动');

    hero.dispatchEvent(pointer(window, 'pointerdown', 100, 100));
    hero.dispatchEvent(pointer(window, 'pointermove', 113, 96));
    hero.dispatchEvent(pointer(window, 'pointerup', 113, 96));

    assert.equal(hero.style.transform, 'translate(14px,-4px)');
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    assert.deepEqual(saved[0].moves.p, { dx: 14, dy: -4 });

    page.querySelector('#ma-list').click();
    assert.match(page.querySelector('#ma-body').textContent, /右移 14/);
    const reset = page.querySelector('[data-ma-reset]');
    assert.ok(reset, '列表里有重置位移按钮');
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

test('桌面端：完全不介入（不建悬浮按钮）', async () => {
  const { page, close } = await boot({ mobile: false });
  try {
    assert.equal(page.querySelector('#ma-root'), null);
    assert.equal(page.body.classList.contains('mobile-ann'), false);
  } finally {
    close();
  }
});
