/*!
 * 测试站注入胶水（S22，2026-12-06）
 *
 * 只做三件事，不改 S10 的标注交互：
 *   1. 把 S10 的 mobile-annotator.css 指到根路径（SPA 子路由下相对路径会 404）；
 *   2. 给真页面的 data-testid 块补一个 data-ann —— S10 的脚本只认 data-ann；
 *   3. 真页面横竖屏：requestFullscreen() + screen.orientation.lock()，
 *      不支持时提示「请手动旋转手机」（按钮挂在 S10 抽屉的标题栏里）。
 *
 * S10 更新 mobile-annotator.js 后，只需要替换 tools/annotator/annotator.js，
 * 本文件不用动；storage key 单独用 roco.annot.test.v1，不和原型页混。
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'roco.annot.test.v1';
  var CSS_HREF = '/mobile-annotator.css';
  var toastTimer = null;

  // 注入在模块里执行，S10 的脚本要读 window.__ANN_KEY 决定 localStorage 键，必须先设
  window.__ANN_KEY = STORAGE_KEY;

  /* -------- 1. 样式：绝对路径，S10 看到 data-ma-css 已存在就不会重复插 -------- */
  try {
    if (document.head && !document.querySelector('link[data-ma-css]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = CSS_HREF;
      link.setAttribute('data-ma-css', '1');
      document.head.appendChild(link);
    }
  } catch (e) {}

  /* -------- 2. data-testid → data-ann（只补属性，不动布局/事件） -------- */
  function stamp(node) {
    if (!node || node.nodeType !== 1) return;
    var testid = node.getAttribute && node.getAttribute('data-testid');
    if (!testid || node.hasAttribute('data-ann')) return;
    node.setAttribute('data-ann', testid);
  }

  function stampTree(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    stamp(root);
    var nodes = root.querySelectorAll('[data-testid]:not([data-ann])');
    for (var i = 0; i < nodes.length; i++) stamp(nodes[i]);
  }

  try {
    stampTree(document.body);
    var pending = 0;
    new MutationObserver(function () {
      if (!window.document || !window.document.body) return;
      clearTimeout(pending);
      pending = setTimeout(function () { stampTree(document.body); }, 80);
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) {}

  /* -------- 3. 真页面横竖屏 -------- */
  function toast(text) {
    var el = document.getElementById('ma-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }

  function orientLabel() {
    return window.innerWidth > window.innerHeight ? '竖屏' : '横屏';
  }

  function toggleOrient() {
    var target = window.innerWidth > window.innerHeight ? 'portrait' : 'landscape';
    var done = function (ok, text) {
      toast(text);
    };
    try {
      if (!document.fullscreenElement) {
        if (typeof document.documentElement.requestFullscreen !== 'function') {
          done(false, '这台手机不支持自动横竖屏，请手动旋转手机');
          return;
        }
        var fullscreen = document.documentElement.requestFullscreen();
        if (!fullscreen || typeof fullscreen.then !== 'function') {
          done(false, '这台手机不支持自动横竖屏，请手动旋转手机');
          return;
        }
        fullscreen.then(function () { lock(); }, function () {
          done(false, '这台手机不支持自动横竖屏，请手动旋转手机');
        });
        return;
      }
      lock();
    } catch (e) {
      done(false, '这台手机不支持自动横竖屏，请手动旋转手机');
    }

    function lock() {
      if (!screen.orientation || typeof screen.orientation.lock !== 'function') {
        done(false, '这台手机不支持自动横竖屏，请手动旋转手机');
        return;
      }
      var locking = screen.orientation.lock(target);
      if (!locking || typeof locking.then !== 'function') {
        done(false, '这台手机不支持自动横竖屏，请手动旋转手机');
        return;
      }
      locking.then(
        function () { toast(target === 'landscape' ? '已切到横屏并锁定' : '已切到竖屏并锁定'); },
        function () { done(false, '这台手机不支持自动横竖屏，请手动旋转手机'); },
      );
    }
  }

  function syncOrientLabel() {
    var btn = document.getElementById('ma-orient');
    if (btn) btn.textContent = orientLabel();
  }

  /** S10 的抽屉是 init 时才建的，这里等 #ma-head 出现再插按钮 */
  function mountOrient() {
    if (!window.document) return true;
    var head = document.getElementById('ma-head');
    if (!head || document.getElementById('ma-orient')) return !!(head && document.getElementById('ma-orient'));
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'ma-orient';
    btn.textContent = orientLabel();
    btn.addEventListener('click', toggleOrient);
    var close = document.getElementById('ma-close');
    if (close && close.parentNode === head) head.insertBefore(btn, close);
    else head.appendChild(btn);
    window.addEventListener('resize', syncOrientLabel);
    window.addEventListener('orientationchange', syncOrientLabel);
    return true;
  }

  try {
    if (!mountOrient()) {
      var watcher = new MutationObserver(function () {
        if (mountOrient()) watcher.disconnect();
      });
      watcher.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(function () { watcher.disconnect(); }, 20000);
    }
  } catch (e) {}
})();
