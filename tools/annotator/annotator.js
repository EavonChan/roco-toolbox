/**
 * 小布助手 · 页面内标注工具（2026-11-29）
 *
 * 设计参考：Codex「点哪问哪」、Cursor Design Mode、react-grab 的 fiber 回溯。
 * 核心取舍：不做推流、不截图、不算坐标 —— 全部在页面内用原生 DOM 事件完成，
 * 所以不会出现侧边栏插件那类「糊 / 偏 / 抖」的问题。
 *
 * 用法（三种注入方式任选）：
 *   1) 本地 dev：vite 插件自动注入（见 vite-plugin.mjs）
 *   2) 线上/测试站：书签小工具 / 控制台粘贴本文件内容
 *   3) 程序化：window.__ROCO_ANNOTATE__.mount()
 *
 * 键位：
 *   R            进入/退出标注模式
 *   按住空格      临时回到浏览器交互（松开回标注）
 *   点击元素      选中并打开备注框
 *   Enter        保存（备注为空时用元素文本）
 *   Esc          逐级退出（输入框 → 标注模式）
 *   Shift+点击    选中父级元素（逐级）
 *   Alt+点击      保存后保持标注模式
 *   T            打开/收起标注列表
 *   ↑ ↓          列表里选择 / 页面里切换上下一条
 *   [  ]         上一条 / 下一条标注
 *   Delete       删除选中标注（可撤销）
 *   Ctrl+Shift+E 导出 JSON（下载到本地，agent 可读）
 *   Ctrl+Shift+M 导出 Markdown
 */
(function () {
  if (window.__ROCO_ANNOTATE_MOUNTED__) return;

  const VERSION = 1;
  const STORAGE_KEY = 'roco.annotate.v1';
  const Z = 2147483000;
  const HOST_ID = 'roco-annotate-host';

  /* ---------------- 存储 ---------------- */

  const store = {
    items: [],
    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (Array.isArray(data && data.items)) this.items = data.items;
      } catch (e) {
        this.items = [];
      }
    },
    save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, items: this.items }));
        return true;
      } catch (e) {
        // 绝不静默失败：写不进去必须让人看到
        ui.toast('保存失败：本机存储写入被拒绝（可能已满）', true);
        return false;
      }
    },
  };

  /* ---------------- 路由 ---------------- */

  const router = {
    current() {
      return location.pathname + location.search;
    },
    onChange(fn) {
      const fire = () => fn(this.current());
      window.addEventListener('popstate', fire);
      const wrap = (orig) =>
        function () {
          const r = orig.apply(this, arguments);
          setTimeout(fire, 0);
          return r;
        };
      try {
        history.pushState = wrap(history.pushState);
        history.replaceState = wrap(history.replaceState);
      } catch (e) {}
      return () => window.removeEventListener('popstate', fire);
    },
  };

  /* ---------------- 元素 → 载荷 ---------------- */

  function cssSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    const tid = el.getAttribute && el.getAttribute('data-testid');
    if (tid) return `[data-testid="${tid}"]`;
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && depth < 6) {
      let part = cur.tagName.toLowerCase();
      const cls = (cur.className || '')
        .toString()
        .split(/\s+/)
        .filter((c) => c && !/^(hover|focus|active|jsx-)/.test(c))
        .slice(0, 2);
      if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.');
      const parent = cur.parentElement;
      if (parent) {
        const sibs = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (sibs.length > 1) part += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      if (cur.id) break;
      cur = parent;
      depth++;
    }
    return parts.join(' > ');
  }

  function pathOf(el) {
    const out = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && depth < 8) {
      let s = cur.tagName.toLowerCase();
      const tid = cur.getAttribute && cur.getAttribute('data-testid');
      if (tid) s += `[data-testid="${tid}"]`;
      else if (cur.id) s += `#${cur.id}`;
      out.unshift(s);
      cur = cur.parentElement;
      depth++;
    }
    return out;
  }

  /** React fiber 回溯：拿组件名与源码位置（仅开发构建有 _debugSource） */
  function reactInfo(el) {
    try {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
      if (!key) return null;
      let fiber = el[key];
      let name = '';
      let source = '';
      let hops = 0;
      while (fiber && hops < 40) {
        const t = fiber.type;
        const nm = typeof t === 'function' ? t.displayName || t.name : typeof t === 'string' ? '' : t && t.displayName;
        if (nm && !name) name = nm;
        if (fiber._debugSource && !source) {
          const s = fiber._debugSource;
          source = `${String(s.fileName || '').split(/[\\/]/).slice(-2).join('/')}:${s.lineNumber}:${s.columnNumber}`;
        }
        if (name && source) break;
        fiber = fiber.return;
        hops++;
      }
      return name || source ? { component: name, source } : null;
    } catch (e) {
      return null;
    }
  }

  function payloadOf(el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const react = reactInfo(el);
    return {
      selector: cssSelector(el),
      path: pathOf(el),
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120),
      ariaLabel: el.getAttribute('aria-label') || '',
      role: el.getAttribute('role') || '',
      component: react ? react.component : '',
      source: react ? react.source : '',
      rect: { x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) },
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      styleHint: [cs.display, cs.fontSize, cs.color].filter(Boolean).join(' · '),
    };
  }

  /* ---------------- 定位（锚点三级回退） ---------------- */

  function locate(item) {
    try {
      if (item.selector) {
        const nodes = document.querySelectorAll(item.selector);
        if (nodes.length === 1) return nodes[0];
      }
    } catch (e) {}
    if (Array.isArray(item.path) && item.path.length) {
      const sel = item.path.join(' > ');
      try {
        const nodes = document.querySelectorAll(sel);
        if (nodes.length === 1) return nodes[0];
        if (nodes.length > 1 && item.text) {
          const hit = Array.from(nodes).find((n) => (n.textContent || '').includes(item.text.slice(0, 12)));
          if (hit) return hit;
        }
      } catch (e) {}
    }
    if (item.text) {
      const t = item.text.slice(0, 12);
      const cands = Array.from(document.querySelectorAll('button,a,div,span,li,section,header'));
      const hit = cands.find((n) => (n.innerText || '').trim().startsWith(t));
      if (hit) return hit;
    }
    return null;
  }

  /* ---------------- UI（Shadow DOM 隔离） ---------------- */

  const ui = {
    root: null,
    shadow: null,
    refs: {},
    toastTimer: 0,

    mountStyles(shadow) {
      const style = document.createElement('style');
      style.textContent = `
        :host{all:initial}
        :host{all:initial}
        .wrap{position:fixed;inset:0;pointer-events:none;z-index:${Z};
          font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
          color:#1f2733;--ink:#1f2733;--dim:#6b7787;--line:#e3e8ef;--ok:#1a9b63;--warn:#c98a12;--bad:#d94b4b;
          --card:#fffffff7;--hover:#f2f5f9}
        .on .pill{background:#e8f7ef;border-color:#9ad7b6;color:#137a4d}
        .pill{position:fixed;right:16px;bottom:16px;pointer-events:auto;display:flex;align-items:center;gap:8px;
          padding:7px 12px;border-radius:999px;background:#fffffff2;color:#39434f;border:1px solid #d9e0e9;
          box-shadow:0 6px 18px #0b122020;cursor:pointer;user-select:none;font-weight:600}
        .pill b{font-variant-numeric:tabular-nums}
        .pill .k{opacity:.6;font-weight:500;font-size:11px;border:1px solid #cfd8e3;border-radius:4px;padding:0 4px}
        .hl{position:fixed;pointer-events:none;border:2px solid #2f7ff0;background:#2f7ff014;border-radius:3px;display:none}
        .hl .tag{position:absolute;left:-2px;top:-22px;background:#2f7ff0;color:#fff;font-size:11px;font-weight:700;
          padding:1px 6px;border-radius:4px;white-space:nowrap;max-width:70vw;overflow:hidden;text-overflow:ellipsis}
        .pin{position:absolute;pointer-events:auto;min-width:20px;height:20px;border-radius:10px;padding:0 5px;
          display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;
          color:#fff;background:var(--ok);border:2px solid #fff;cursor:pointer;
          box-shadow:0 2px 8px #0b122028;font-variant-numeric:tabular-nums}
        .pin.st-fixed{background:#8b98a9}
        .pin.st-verified{background:#2f7ff0}
        .pin.st-orphan{background:var(--bad)}
        .pin.flash{animation:pulse .5s ease-in-out 3}
        @keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.5)}}
        .editor{position:fixed;pointer-events:auto;width:290px;background:var(--card);backdrop-filter:blur(8px);
          border:1px solid var(--line);border-radius:10px;padding:10px;box-shadow:0 12px 32px #0b122024;display:none}
        .editor textarea{width:100%;box-sizing:border-box;height:104px;resize:vertical;background:#fff;color:var(--ink);
          border:1px solid var(--line);border-radius:6px;padding:7px 8px;font:inherit;outline:none}
        .editor textarea:focus{border-color:#2f7ff0;box-shadow:0 0 0 3px #2f7ff01f}
        .editor .meta{display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:11px;color:var(--dim);
          white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .editor .src{color:#2f7ff0}
        .editor .dup{color:var(--warn)}
        .editor .hint{margin-top:6px;font-size:11px;color:var(--dim);display:flex;justify-content:space-between;gap:8px}
        .editor .hint em{font-style:normal;color:#3f4a59;font-weight:600}
        .editor .ed-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}
        .editor .ed-acts button{border:1px solid #d9e0e9;background:#fff;color:#3f4a59;border-radius:6px;
          padding:5px 12px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}
        .editor .ed-acts button:hover{border-color:#2f7ff0;color:#2f7ff0}
        .editor .ed-acts button.primary{background:#1a9b63;border-color:#1a9b63;color:#fff}
        .editor .ed-acts button.primary:hover{background:#158a57;border-color:#158a57;color:#fff}
        .drawer{position:fixed;top:0;right:0;height:100%;width:330px;background:#fffffff7;backdrop-filter:blur(10px);
          border-left:1px solid var(--line);pointer-events:auto;display:none;flex-direction:column;z-index:${Z + 1};
          box-shadow:-12px 0 32px #0b122014}
        .drawer header{padding:10px 12px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px}
        .drawer header h3{margin:0;font-size:13px;flex:1;color:var(--ink)}
        .drawer .stat{font-size:11px;color:var(--dim)}
        .drawer .list{overflow:auto;flex:1;padding:6px}
        .drawer .grp{margin:8px 4px 4px;font-size:11px;color:var(--dim);display:flex;gap:6px;align-items:center}
        .drawer .row{display:flex;gap:8px;padding:7px 8px;border-radius:8px;cursor:pointer;align-items:flex-start}
        .drawer .row:hover{background:var(--hover)}
        .drawer .row.sel{background:#2f7ff014;outline:1px solid #2f7ff040}
        .drawer .row .n{flex:none;width:20px;height:20px;border-radius:10px;background:var(--ok);color:#fff;
          font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}
        .drawer .row.st-fixed .n{background:#8b98a9}
        .drawer .row.st-verified .n{background:#2f7ff0}
        .drawer .row.st-orphan .n{background:var(--bad)}
        .drawer .row .body{flex:1;min-width:0}
        .drawer .row .note{font-size:12px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .drawer .row .sub{font-size:11px;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .drawer .row .racts{display:flex;gap:3px;flex:none;opacity:.35;transition:opacity .15s}
                .drawer .row:hover .racts{opacity:1}
                .drawer .row .racts button{background:#fff;border:1px solid #d9e0e9;border-radius:5px;padding:2px 5px;
                  font:inherit;font-size:10px;line-height:1.3;color:#5b6776;cursor:pointer}
                .drawer .row .racts button:hover{border-color:#2f7ff0;color:#2f7ff0}
                .drawer .row .racts button.danger:hover{border-color:#d94b4b;color:#d94b4b}
        .drawer .acts{display:flex;gap:6px;padding:8px 12px;border-top:1px solid var(--line);flex-wrap:wrap}
        .drawer button{background:#fff;color:#3f4a59;border:1px solid #d9e0e9;border-radius:6px;
          padding:4px 8px;font:inherit;font-size:12px;cursor:pointer}
        .drawer button:hover{border-color:#2f7ff0;color:#2f7ff0}
        .toast{position:fixed;left:50%;top:18px;transform:translateX(-50%);background:#fffffff7;color:var(--ink);
          border:1px solid var(--line);border-radius:8px;padding:7px 12px;box-shadow:0 8px 24px #0b122018;display:none;
          pointer-events:none;max-width:80vw}
        .toast.bad{background:#fdecec;border-color:#f0b4b4;color:#a32323}
        .crosshair-on *{cursor:crosshair !important}
      `;
      shadow.appendChild(style);
    },

    build(shadow) {
      const wrap = document.createElement('div');
      wrap.className = 'wrap';
      wrap.innerHTML = `
        <div class="hl"><span class="tag"></span></div>
        <div class="editor">
          <div class="meta"><span class="sel"></span><span class="src"></span></div>
          <textarea placeholder="要改什么？（Enter 保存 · Esc 取消）"></textarea>
          <div class="hint"><span class="dup"></span><span><em>Enter</em> 保存 · <em>Esc</em> 取消</span></div>
          <div class="ed-acts"><button data-act="save" class="primary">Enter 保存</button><button data-act="cancel">Esc 取消</button></div>
        </div>
        <div class="drawer">
          <header><h3>标注</h3><span class="stat"></span></header>
          <div class="list"></div>
          <div class="acts">
            <button data-act="export-json">导出 JSON</button>
            <button data-act="export-md">导出 MD</button>
            <button data-act="clear-verified">清空已验收</button>
            <button data-act="close">关闭 T</button>
          </div>
        </div>
        <div class="pill"><span class="txt">标注</span><b class="cnt">0</b><span class="k">R</span></div>
        <div class="toast"></div>
      `;
      shadow.appendChild(wrap);
      this.refs = {
        wrap,
        hl: wrap.querySelector('.hl'),
        hlTag: wrap.querySelector('.hl .tag'),
        editor: wrap.querySelector('.editor'),
        editorSel: wrap.querySelector('.editor .sel'),
        editorSrc: wrap.querySelector('.editor .src'),
        editorDup: wrap.querySelector('.editor .dup'),
        textarea: wrap.querySelector('.editor textarea'),
        drawer: wrap.querySelector('.drawer'),
        list: wrap.querySelector('.drawer .list'),
        stat: wrap.querySelector('.drawer .stat'),
        pill: wrap.querySelector('.pill'),
        pillTxt: wrap.querySelector('.pill .txt'),
        pillCnt: wrap.querySelector('.pill .cnt'),
        toast: wrap.querySelector('.toast'),
      };
      this.refs.pill.addEventListener('click', () => modes.toggleAnnotate());
      this.refs.drawer.querySelector('[data-act="close"]').addEventListener('click', () => this.toggleDrawer(false));
      this.refs.drawer.querySelector('[data-act="export-json"]').addEventListener('click', () => exporter.json());
      this.refs.drawer.querySelector('[data-act="export-md"]').addEventListener('click', () => exporter.markdown());
      this.refs.drawer.querySelector('[data-act="clear-verified"]').addEventListener('click', () => actions.clearVerified());
    },

    toast(text, bad) {
      const t = this.refs.toast;
      if (!t) return;
      t.textContent = text;
      t.className = 'toast' + (bad ? ' bad' : '');
      t.style.display = 'block';
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => (t.style.display = 'none'), bad ? 4200 : 2000);
    },

    showHighlight(el) {
      if (!el) return this.hideHighlight();
      const r = el.getBoundingClientRect();
      const hl = this.refs.hl;
      hl.style.display = 'block';
      hl.style.left = r.left + 'px';
      hl.style.top = r.top + 'px';
      hl.style.width = r.width + 'px';
      hl.style.height = r.height + 'px';
      const info = reactInfo(el);
      const name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '');
      this.refs.hlTag.textContent = info && info.component ? `${name} · ${info.component}` : name;
    },

    hideHighlight() {
      if (this.refs.hl) this.refs.hl.style.display = 'none';
    },

    openEditor(el, anchorRect) {
      const ed = this.refs.editor;
      const data = payloadOf(el);
      const dup = store.items.filter((i) => i.selector === data.selector && i.route === router.current());
      this.refs.editorSel.textContent = data.component || data.tag;
      this.refs.editorSrc.textContent = data.source || '';
      this.refs.editorDup.textContent = dup.length ? `该元素已有 ${dup.length} 条，将追加第 ${dup.length + 1} 条` : '';
      this.refs.textarea.value = '';
      const w = 290;
      const left = Math.min(Math.max(8, anchorRect.left), window.innerWidth - w - 12);
      const top = Math.min(anchorRect.bottom + 8, window.innerHeight - 150);
      ed.style.left = left + 'px';
      ed.style.top = top + 'px';
      ed.style.display = 'block';
      this._editingEl = el;
      this._editingData = data;
      setTimeout(() => this.refs.textarea.focus(), 0);
    },

    closeEditor() {
      this.refs.editor.style.display = 'none';
      this._editingEl = null;
      this._editingData = null;
    },

    toggleDrawer(force) {
      const d = this.refs.drawer;
      const next = typeof force === 'boolean' ? force : d.style.display !== 'flex';
      d.style.display = next ? 'flex' : 'none';
      this._drawerOpen = next;
      if (next) list.render();
    },
  };

  /* ---------------- 模式 ---------------- */

  const modes = {
    annotate: false,
    spaceHeld: false,

    setAnnotate(on) {
      this.annotate = on;
      ui.refs.wrap.classList.toggle('on', on);
      ui.refs.pillTxt.textContent = on ? '标注中' : '标注';
      document.documentElement.classList.toggle('crosshair-on', on);
      if (!on) {
        ui.hideHighlight();
        ui.closeEditor();
      }
      ui.toast(on ? '标注模式：点元素写备注（按住空格可操作页面）' : '已退出标注模式');
    },

    toggleAnnotate() {
      this.setAnnotate(!this.annotate);
    },

    /** 空格按住时把整个浮层让开，让页面能正常点；松开后才恢复标注 */
    setPassthrough(on) {
      this.spaceHeld = on;
      ui.refs.wrap.style.pointerEvents = 'none';
      document.documentElement.classList.toggle('crosshair-on', !on && this.annotate);
      if (on) {
        // 按住空格先收掉输入框，否则它挡着页面没法操作
        ui.closeEditor();
        ui.hideHighlight();
      } else {
        // 松手瞬间会补一个 click（mousedown 在空格期间、click 在松手后），不屏蔽就会莫名弹输入框
        this._suppressClicksUntil = Date.now() + 260;
      }
    },
  };

  /* ---------------- 标注列表 ---------------- */

  const list = {
    selected: -1,
    visibleItems() {
      return store.items.filter((i) => i.route === route);
    },
    render() {
      const el = ui.refs.list;
      const route = router.current();
      const all = store.items;
      const todo = all.filter((i) => i.status === 'todo').length;
      const fixed = all.filter((i) => i.status === 'fixed').length;
      const orph = all.filter((i) => i.status === 'orphan').length;
      ui.refs.stat.textContent = `待改 ${todo} · 已修 ${fixed} · 失联 ${orph}`;
      const groups = new Map();
      all.forEach((i) => {
        if (!groups.has(i.route)) groups.set(i.route, []);
        groups.get(i.route).push(i);
      });
      el.innerHTML = '';
      let idx = 0;
      groups.forEach((items, r) => {
        const head = document.createElement('div');
        head.className = 'grp';
        const t = items.filter((i) => i.status === 'todo').length;
        head.textContent = `${r === route ? '● ' : ''}${r} · ${items.length} 条 · ${t} 待改`;
        el.appendChild(head);
        items.forEach((item) => {
          const found = !!locate(item);
          const row = document.createElement('div');
          row.className = `row st-${found ? item.status : 'orphan'}` + (idx === this.selected ? ' sel' : '');
          row.innerHTML = `
            <span class="n">${item.n}</span>
            <span class="body">
              <span class="note">${escapeHtml(item.note || item.text || '(无备注)')}</span>
              <span class="sub">${found ? '' : '⚠ 元素未找到 · '}${escapeHtml(item.selector)}${item.source ? ' · ' + escapeHtml(item.source) : ''}</span>
            </span>
            <span class="racts">
              <button data-ra="fixed" title="标为已修复">已修</button>
              <button data-ra="verified" title="标为已验收">验收</button>
              <button data-ra="copy" title="复制选择器">复制</button>
              <button data-ra="del" class="danger" title="删除">删</button>
            </span>`;
          row.addEventListener('click', () => actions.jump(item));
          row.querySelectorAll('[data-ra]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const act = btn.dataset.ra;
              if (act === 'copy') {
                try {
                  navigator.clipboard.writeText(item.selector);
                  ui.toast('已复制选择器');
                } catch (err) {
                  ui.toast('复制失败', true);
                }
                return;
              }
              if (act === 'del') return actions.remove(item.id);
              item.status = act;
              item.updatedAt = new Date().toISOString();
              store.save();
              pins.render();
              list.render();
              ui.toast(`#${item.n} → ${act === 'fixed' ? '已修复' : '已验收'}`);
            });
          });
          el.appendChild(row);
          idx++;
        });
      });
      if (!all.length) {
        el.innerHTML = '<div class="grp">还没有标注。按 R 进入标注模式，点页面元素开始。</div>';
      }
    },
  };

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  /* ---------------- 动作 ---------------- */

  const actions = {
    save(note) {
      const el = ui._editingEl;
      const data = ui._editingData;
      if (!el || !data) return;
      const sameRoute = store.items.filter((i) => i.route === router.current());
      const item = {
        id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        n: sameRoute.length + 1,
        route: router.current(),
        ...data,
        note: (note || '').trim() || data.text || '(无备注)',
        status: 'todo',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        history: [{ at: new Date().toISOString(), action: 'created' }],
      };
      store.items.push(item);
      if (!store.save()) {
        store.items.pop(); // 写失败就不假装成功
        return;
      }
      pins.render();
      ui.closeEditor();
      // 保存后保持标注模式（连续标注更顺），按 Esc 或 R 退出
      ui.toast("已保存 #" + item.n + " · 继续点下一个");
    },

    jump(item) {
      if (item.route !== router.current()) {
        history.pushState({}, '', item.route);
        setTimeout(() => this.jump(item), 260);
        return;
      }
      const el = locate(item);
      if (!el) {
        item.status = 'orphan';
        store.save();
        pins.render();
        list.render();
        ui.toast('找不到这个元素了（已标为失联）', true);
        return;
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const r = el.getBoundingClientRect();
      ui.showHighlight(el);
      setTimeout(() => ui.hideHighlight(), 1600);
      ui.toast(`#${item.n} ${item.note}`);
      if (ui._drawerOpen) list.render();
    },

    remove(id) {
      const i = store.items.findIndex((x) => x.id === id);
      if (i < 0) return;
      const [removed] = store.items.splice(i, 1);
      store.save();
      pins.render();
      list.render();
      ui.toast(`已删除 #${removed.n}（Ctrl+Z 撤销）`);
      this._undo = { item: removed, index: i };
    },

    undo() {
      if (!this._undo) return;
      store.items.splice(this._undo.index, 0, this._undo.item);
      store.save();
      pins.render();
      list.render();
      ui.toast('已撤销删除');
      this._undo = null;
    },

    cycleStatus(item) {
      const order = ['todo', 'fixed', 'verified'];
      const at = order.indexOf(item.status);
      item.status = order[(at + 1) % order.length];
      item.updatedAt = new Date().toISOString();
      store.save();
      pins.render();
      list.render();
      ui.toast(`#${item.n} → ${item.status === 'todo' ? '待改' : item.status === 'fixed' ? '已修复' : '已验收'}`);
    },

    clearVerified() {
      const before = store.items.length;
      store.items = store.items.filter((i) => i.status !== 'verified');
      store.save();
      pins.render();
      list.render();
      ui.toast(`已清空 ${before - store.items.length} 条已验收`);
    },

    next(delta) {
      const items = list.visibleItems();
      if (!items.length) return;
      list.selected = (list.selected + delta + items.length) % items.length;
      this.jump(items[list.selected]);
    },
  };

  /* ---------------- 标注钉 ---------------- */

  const pins = {
    layer: null,
    render() {
      if (!this.layer) {
        this.layer = document.createElement('div');
        this.layer.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;';
        ui.refs.wrap.appendChild(this.layer);
      }
      this.layer.innerHTML = '';
      const route = router.current();
      const bySel = new Map();
      store.items
        .filter((i) => i.route === route)
        .forEach((i) => {
          const el = locate(i);
          // 找不到就只是这次不画钉，绝不在这里改状态（首帧时应用可能还没渲染完，
          // 一 mutation 就会把好标注永久变成「失联」）
          if (!el) return;

          const key = i.selector;
          if (!bySel.has(key)) bySel.set(key, []);
          bySel.get(key).push(i);
        });
      bySel.forEach((items, sel) => {
        const el = locate(items[0]);
        if (!el) return;
        const r = el.getBoundingClientRect();
        const pin = document.createElement('div');
        const st = items.some((i) => i.status === 'todo') ? 'todo' : items.some((i) => i.status === 'fixed') ? 'fixed' : items[0].status;
        pin.className = 'pin st-' + st;
        pin.textContent = items.length > 1 ? `${items[0].n}+${items.length - 1}` : String(items[0].n);
        pin.style.left = Math.max(0, r.left + window.scrollX - 8) + 'px';
        pin.style.top = Math.max(0, r.top + window.scrollY - 10) + 'px';
        pin.style.pointerEvents = 'auto';
        pin.title = items.map((i) => `#${i.n} ${i.note}`).join('\n');
        pin.addEventListener('click', (ev) => {
          ev.stopPropagation();
          actions.jump(items[0]);
        });
        this.layer.appendChild(pin);
      });
      ui.refs.pillCnt.textContent = String(store.items.filter((i) => i.status === 'todo').length);
    },
  };

  /* ---------------- 导出 ---------------- */

  const exporter = {
    download(name, text, mime) {
      const blob = new Blob([text], { type: mime || 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
    },
    json() {
      const payload = {
        tool: 'roco-annotator',
        version: VERSION,
        exportedAt: new Date().toISOString(),
        origin: location.origin,
        items: store.items,
      };
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
      this.download(`roco-annotations-${stamp}.json`, JSON.stringify(payload, null, 2));
      ui.toast('已导出 JSON 到下载目录');
    },
    markdown() {
      const groups = new Map();
      store.items.forEach((i) => {
        if (!groups.has(i.route)) groups.set(i.route, []);
        groups.get(i.route).push(i);
      });
      let md = `# 标注清单（${location.origin}）\n\n导出时间：${new Date().toLocaleString()}\n\n`;
      groups.forEach((items, route) => {
        md += `## ${route}\n\n`;
        items.forEach((i) => {
          md += `### #${i.n} ${i.note}\n\n`;
          md += `- 状态：${i.status}\n- 选择器：\`${i.selector}\`\n`;
          if (i.component) md += `- 组件：${i.component}\n`;
          if (i.source) md += `- 源码：\`${i.source}\`\n`;
          md += `- 文本：${i.text}\n- 位置：${i.rect.x},${i.rect.y} · ${i.rect.w}×${i.rect.h}\n\n`;
        });
      });
      this.download('roco-annotations.md', md, 'text/markdown');
      ui.toast('已导出 Markdown 到下载目录');
    },
  };

  /* ---------------- 事件 ---------------- */

  function installEvents() {
    const isTyping = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable);

    document.addEventListener(
      'keydown',
      (e) => {
        if (isTyping(e.target)) {
          if (e.key === 'Escape') {
            ui.closeEditor();
            e.preventDefault();
          }
          return;
        }
        const k = e.key;
        if (k === 'r' || k === 'R') {
          modes.toggleAnnotate();
          e.preventDefault();
          return;
        }
        if (k === 't' || k === 'T') {
          ui.toggleDrawer();
          e.preventDefault();
          return;
        }
        if (k === ' ' && modes.annotate && !modes.spaceHeld) {
          modes.setPassthrough(true);
          e.preventDefault();
        }
        if (k === 'Escape') {
          if (ui._drawerOpen) return ui.toggleDrawer(false);
          if (modes.annotate) return modes.setAnnotate(false);
          return;
        }
        if (k === '[') return actions.next(-1);
        if (k === ']') return actions.next(1);
        if ((k === 'z' || k === 'Z') && (e.ctrlKey || e.metaKey)) return actions.undo();
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'e' || k === 'E')) {
          exporter.json();
          e.preventDefault();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'm' || k === 'M')) {
          exporter.markdown();
          e.preventDefault();
          return;
        }
        if (ui._drawerOpen && (k === 'ArrowDown' || k === 'ArrowUp')) {
          const items = list.visibleItems();
          if (!items.length) return;
          list.selected = (list.selected + (k === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          list.render();
          e.preventDefault();
          return;
        }
        if (ui._drawerOpen && k === 'Enter') {
          const items = list.visibleItems();
          const it = items[list.selected];
          if (it) actions.jump(it);
          e.preventDefault();
          return;
        }
        if (ui._drawerOpen && (k === 'Delete' || k === 'Backspace')) {
          const items = list.visibleItems();
          const it = items[list.selected];
          if (it) actions.remove(it.id);
          e.preventDefault();
        }
      },
      true
    );

    document.addEventListener(
      'keyup',
      (e) => {
        if (e.key === ' ' && modes.spaceHeld) modes.setPassthrough(false);
      },
      true
    );

    document.addEventListener(
      'mousemove',
      (e) => {
        if (!modes.annotate || modes.spaceHeld) return;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (!el || el.closest('#roco-annotate-host')) return;
        ui.showHighlight(el);
        ui._hoverEl = el;
      },
      true
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!modes.annotate || modes.spaceHeld) return;
        if (Date.now() < (modes._suppressClicksUntil || 0)) return;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (!el || el.closest('#roco-annotate-host')) return;
        e.preventDefault();
        e.stopPropagation();
        let target = el;
        if (e.shiftKey) {
          // Shift+点击：逐级上溯
          const steps = (window.__rocoShiftSteps || 0) + 1;
          for (let i = 0; i < steps && target.parentElement; i++) target = target.parentElement;
          window.__rocoShiftSteps = steps;
        } else {
          window.__rocoShiftSteps = 0;
        }
        modes._keepMode = e.altKey;
        ui.showHighlight(target);
        ui.openEditor(target, target.getBoundingClientRect());
      },
      true
    );

    document.addEventListener(
      'scroll',
      () => {
        pins.render();
        ui.hideHighlight();
      },
      true
    );

    window.addEventListener('resize', () => pins.render());
    router.onChange(() => {
      pins.render();
      if (ui._drawerOpen) list.render();
    });
  }

  /* ---------------- 备注框内部事件 ---------------- */

  function installEditorEvents() {
    const ta = ui.refs.textarea;
    // 鼠标党：点「保存」= Enter，点「取消」= Esc（两种都保留，习惯哪个用哪个）
    const actSave = ui.refs.editor.querySelector('[data-act="save"]');
    const actCancel = ui.refs.editor.querySelector('[data-act="cancel"]');
    if (actSave) actSave.addEventListener('click', (e) => { e.preventDefault(); actions.save(ta.value); });
    if (actCancel) actCancel.addEventListener('click', (e) => { e.preventDefault(); ui.closeEditor(); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        actions.save(ta.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        ui.closeEditor();
      }
      e.stopPropagation();
    });
    ta.addEventListener('keyup', (e) => e.stopPropagation());
    ta.addEventListener('keypress', (e) => e.stopPropagation());
  }

  /* ---------------- 启动 ---------------- */

  const app = {
    mount() {
      if (window.__ROCO_ANNOTATE_MOUNTED__) return;
      window.__ROCO_ANNOTATE_MOUNTED__ = true;
      store.load();
      const host = document.createElement('div');
      host.id = HOST_ID;
      host.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${Z};`;
      document.documentElement.appendChild(host);
      const shadow = host.attachShadow({ mode: 'open' });
      ui.shadow = shadow;
      ui.mountStyles(shadow);
      ui.build(shadow);
      installEvents();
      installEditorEvents();
      pins.render();
      list.render();
      // 应用是异步渲染的，晚一拍再算两次，避免首帧没找到元素就误画/误报
      setTimeout(() => { pins.render(); if (ui._drawerOpen) list.render(); }, 800);
      setTimeout(() => { pins.render(); if (ui._drawerOpen) list.render(); }, 2200);
      ui.toast('标注工具已就绪：按 R 进入标注模式');
      window.__ROCO_ANNOTATE__ = {
        version: VERSION,
        mount: () => {},
        unmount() {
          host.remove();
          window.__ROCO_ANNOTATE_MOUNTED__ = false;
        },
        items: () => store.items,
        exportJson: () => exporter.json(),
        exportMarkdown: () => exporter.markdown(),
        save: (payload) => {
          store.items.push(payload);
          store.save();
          pins.render();
        },
      };
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => app.mount());
  } else {
    app.mount();
  }
})();
