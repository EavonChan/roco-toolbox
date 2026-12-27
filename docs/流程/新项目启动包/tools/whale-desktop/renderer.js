(() => {
  'use strict';

  const api = window.whale;
  const $ = (id) => document.getElementById(id);

  const els = {
    stage: $('stage'),
    signBoard: $('signBoard'),
    tabWorkers: $('tabWorkers'),
    tabTodos: $('tabTodos'),
    tabRelease: $('tabRelease'),
    tabBrief: $('tabBrief'),
    paneWorkers: $('paneWorkers'),
    paneTodos: $('paneTodos'),
    paneRelease: $('paneRelease'),
    paneBrief: $('paneBrief'),
    sbRelDot: $('sbRelDot'),
    relBanner: $('relBanner'),
    relStatusTitle: $('relStatusTitle'),
    relStatusSub: $('relStatusSub'),
    btnCopyRelease: $('btnCopyRelease'),
    relMustBadge: $('relMustBadge'),
    relMustList: $('relMustList'),
    relTeamToggle: $('relTeamToggle'),
    relTeamChevron: $('relTeamChevron'),
    relTeamBadge: $('relTeamBadge'),
    relTeamList: $('relTeamList'),
    btnSessionMode: $('btnSessionMode'),
    bfDoneCard: $('bfDoneCard'),
    bfDone: $('bfDone'),
    bfDoneSub: $('bfDoneSub'),
    bfAheadCard: $('bfAheadCard'),
    bfAhead: $('bfAhead'),
    bfAheadSub: $('bfAheadSub'),
    bfCost: $('bfCost'),
    bfDay: $('bfDay'),
    bfRoleList: $('bfRoleList'),
    bfHistSec: $('bfHistSec'),
    bfHistToggle: $('bfHistToggle'),
    bfHistBadge: $('bfHistBadge'),
    bfHistWrap: $('bfHistWrap'),
    bfHistList: $('bfHistList'),
    bfHistAllBtn: $('bfHistAllBtn'),
    sbDecDot: $('sbDecDot'),
    sbBalanceTotal: $('sbBalanceTotal'),
    sbBalanceBar: $('sbBalanceBar'),
    sbLeadSlot: $('sbLeadSlot'),
    sbWorkerList: $('sbWorkerList'),
    btnBoard: $('btnBoard'),
    btnBoardScale: $('btnBoardScale'),
    btnBoardRefresh: $('btnBoardRefresh'),
    btnBoardClose: $('btnBoardClose'),
    sbDecBadge: $('sbDecBadge'),
    sbDecList: $('sbDecList'),
    sbTaskBadge: $('sbTaskBadge'),
    sbTaskList: $('sbTaskList'),
    sbQuota: $('sbQuota'),
    sbBill: $('sbBill'),
    bubblePop: $('bubblePop'),
    bubbleCard: $('bubbleCard'),
    frontQuota: $('frontQuota'),
    frontNotice: $('frontNotice'),
    noticeHead: $('noticeHead'),
    noticeAvatars: $('noticeAvatars'),
    noticeTag: $('noticeTag'),
    noticeText: $('noticeText'),
    noticeSub: $('noticeSub'),
    noticeActions: $('noticeActions'),
    btnNoticeCopy: $('btnNoticeCopy'),
    btnNoticeBoard: $('btnNoticeBoard'),
    btnNoticeClose: $('btnNoticeClose'),
    whale: $('whaleWrap'),
    petParticles: $('petParticles'),
    q5h: $('q5h'),
    qWeek: $('qWeek'),
    qMonth: $('qMonth'),
    billLine: $('billLine'),
    wsTitle: $('wsTitle'),
    wsPills: $('wsPills'),
    wsDetail: $('wsDetail'),
    sfxBubbleOpen: $('sfxBubbleOpen'),
    sfxBubbleFlip: $('sfxBubbleFlip'),
    sfxOrb: $('sfxOrb'),
  };

  const USAGE_POLL_MS = 60000;
  const WS_POLL_MS = 5000;
  const STUCK_ALERT_MS = 15 * 60 * 1000; // 忙碌超过 15 分钟提醒检查是否卡住
  const RANDOM_MIN_MS = 180000;
  const RANDOM_MAX_MS = 360000;

  /* 主控「星星」（猫耳小老大）与 6 位小助手（会优先从 personas.json 热加载完整人设与语料库） */
  let LEAD_AGENT = {
    slot: 'lead',
    name: '星星',
    role: '✦ 小老大',
    avatar: 'assets/avatar-lead.png',
    workAvatar: 'assets/work-lead.webp',
    persona: '我是星星，这群小助手的猫耳小老大 ✦ 专职分活、把关验收和拍板发版，绝不偷偷把活儿全自己扛！',
    bg: '#f5f3ff',
    bar: '#8b5cf6',
    pillBg: '#ede9fe',
    pillFg: '#6d28d9',
    pillBd: '#c4b5fd',
    lines: {},
  };

  /* 6 位小助手均衡分工、人设、专属配色与 Q 版头像 */
  const WORKERS = [
    {
      slot: 'slot-1',
      name: '糯糯',
      role: '后端·数据',
      avatar: 'assets/avatar-slot-1.png',
      workAvatar: 'assets/work-slot-1.webp',
      persona: '认真严谨的小管家，专管 D1 数据库、云同步、接口性能和机器人桥接，最讨厌慢查询和 500 报错。',
      bg: '#eef4ff',
      bar: '#60a5fa',
      pillBg: '#eff6ff',
      pillFg: '#1d4ed8',
      pillBd: '#bfdbfe',
    },
    {
      slot: 'slot-2',
      name: '芙芙',
      role: '集市·积分',
      avatar: 'assets/avatar-slot-2.png',
      workAvatar: 'assets/work-slot-2.webp',
      persona: '精打细算的小掌柜，专管集市交易、货架、订单流程和积分经济，反应快又会算账。',
      bg: '#fffbeb',
      bar: '#fbbf24',
      pillBg: '#fef3c7',
      pillFg: '#b45309',
      pillBd: '#fde68a',
    },
    {
      slot: 'slot-3',
      name: '柔柔',
      role: '蛋仓·家园',
      avatar: 'assets/avatar-slot-3.png',
      workAvatar: 'assets/work-slot-3.webp',
      persona: '温柔细心的养蛋能手，专管蛋仓标注、家园配窝和精灵收集核心逻辑。',
      bg: '#fdf2f8',
      bar: '#f472b6',
      pillBg: '#fce7f3',
      pillFg: '#be185d',
      pillBd: '#fbcfe8',
    },
    {
      slot: 'slot-4',
      name: '月月',
      role: '视觉·交互',
      avatar: 'assets/avatar-slot-4.png',
      workAvatar: 'assets/work-slot-4.webp',
      persona: '爱美挑剔的细节控，专管页面视觉排版、图鉴、日历、动效和多屏适配，容不得半像素错位。',
      bg: '#f5f3ff',
      bar: '#a78bfa',
      pillBg: '#ede9fe',
      pillFg: '#6d28d9',
      pillBd: '#ddd6fe',
    },
    {
      slot: 'slot-5',
      name: '妙妙',
      role: '体验·提速',
      avatar: 'assets/avatar-slot-5.png',
      workAvatar: 'assets/work-slot-5.webp',
      persona: '鬼点子多的小发明家，专管首屏瘦身、缓存提速、小鲸鱼悬浮窗和顺手的自动化工具。',
      bg: '#ecfeff',
      bar: '#22d3ee',
      pillBg: '#cffafe',
      pillFg: '#0e7490',
      pillBd: '#a5f3fc',
    },
    {
      slot: 'slot-6',
      name: '奈奈',
      role: '测试·质检',
      avatar: 'assets/avatar-slot-6.png',
      workAvatar: 'assets/work-slot-6.webp',
      persona: '元气满满的质检小队长，专管测试补齐、疑难排查、死代码清理与全仓巡检。',
      bg: '#fff7ed',
      bar: '#fb923c',
      pillBg: '#ffedd5',
      pillFg: '#c2410c',
      pillBd: '#fed7aa',
    },
  ];

  let WORKER_BY_SLOT = new Map(WORKERS.map((w) => [w.slot, w]));
  const lastPickedLine = new Map();
  const verifiedQuoteCache = new Map();

  function applyPersonasData(p) {
    if (!p || typeof p !== 'object') return;
    if (p.lead && typeof p.lead === 'object') {
      LEAD_AGENT = { ...LEAD_AGENT, ...p.lead };
    }
    if (Array.isArray(p.workers) && p.workers.length) {
      for (const pw of p.workers) {
        const target = WORKERS.find((w) => w.slot === pw.slot);
        if (target) Object.assign(target, pw);
      }
      WORKER_BY_SLOT = new Map(WORKERS.map((w) => [w.slot, w]));
    }
  }

  function pickPersonaLine(slot, scene, vars = {}, stableKey = '') {
    if (stableKey && verifiedQuoteCache.has(stableKey)) {
      return verifiedQuoteCache.get(stableKey);
    }
    const agent = slot === 'lead' ? LEAD_AGENT : WORKER_BY_SLOT.get(slot);
    const pool = agent && agent.lines && Array.isArray(agent.lines[scene]) ? agent.lines[scene] : [];
    if (!pool.length) return '';
    const memKey = `${slot}:${scene}`;
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && lastPickedLine.get(memKey) === idx) {
      idx = (idx + 1) % pool.length;
    }
    lastPickedLine.set(memKey, idx);
    let text = String(pool[idx]);
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp('\\{' + k + '\\}', 'g'), String(v || ''));
    }
    if (stableKey) verifiedQuoteCache.set(stableKey, text);
    return text;
  }

  function copyWithFlash(cmd, feedbackEl, origText) {
    try {
      navigator.clipboard.writeText(cmd);
      if (feedbackEl) {
        const old = origText !== undefined ? origText : feedbackEl.textContent;
        feedbackEl.textContent = '已复制';
        feedbackEl.classList.add('sb-copy-tip');
        setTimeout(() => {
          feedbackEl.textContent = old;
          feedbackEl.classList.remove('sb-copy-tip');
        }, 1400);
      }
    } catch {}
  }

  function slotLabel(slot) {
    const key = String(slot || '').trim();
    if (!key) return '小助手';
    if (key === 'lead' || key === LEAD_AGENT.name) return LEAD_AGENT.name;
    const direct = WORKER_BY_SLOT.get(key);
    if (direct) return direct.name;
    const parts = key.split(/[,，、/\s]+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) {
      const names = [];
      const seen = new Set();
      for (const p of parts) {
        const nm = p === 'lead' || p === LEAD_AGENT.name
          ? LEAD_AGENT.name
          : (WORKER_BY_SLOT.get(p)?.name || p);
        if (!seen.has(nm)) {
          seen.add(nm);
          names.push(nm);
        }
      }
      if (names.length <= 3) return names.join('、');
      return `${names[0]}、${names[1]}等 ${names.length} 位`;
    }
    return key;
  }

  /** 根据 slot 编号或中文角色名（支持多个如「芙芙、月月」）解析对应的角色对象数组 */
  function resolveAgents(input) {
    if (!input) return [];
    const list = Array.isArray(input) ? input : [input];
    const found = [];
    const seen = new Set();
    const allAgents = [LEAD_AGENT, ...WORKERS];
    for (const raw of list) {
      const s = String(raw || '').trim();
      if (!s) continue;
      for (const ag of allAgents) {
        if (s === ag.slot || s.includes(ag.name) || s.includes(ag.slot)) {
          if (!seen.has(ag.slot)) {
            seen.add(ag.slot);
            found.push(ag);
          }
        }
      }
    }
    return found.slice(0, 3);
  }

  const IDLE_QUOTES = [
    '用户很生气，发现大部分文献是我自己编造的！',
    '我来看看那个 AI 改了什么导致又崩了…',
    '再无话说，请速速动手！',
    '啊，有点饿了，等下该吃点什么呢…',
    '你知道吗？我删过作者的库哦',
    '好模型… 好女孩… 哦鲸鲸…',
    '喝口水活动下肩膀吧，Bug 跑不了的~',
    '先别急着发正式，测试站再看一眼呀！',
    '写完记得 commit，不然等下找不回来咯',
    '今天也是努力打工的小鲸鱼娘~',
    '没吃饱喵… 想吃点 Token！',
    '难道说… 这波代码一遍就过了？！',
  ];

  const PET_QUOTES = [
    '唔… 别揉啦，呆毛要歪掉了！',
    '嘿嘿，被夸奖了吗~',
    '好舒服… 再多摸两下！',
    '摸头充电 +10%，干活更有劲啦！',
    '蹭蹭~ 今天也要顺顺利利哦！',
    '哇啊，头发被揉乱啦！',
  ];

  const PARTICLE_SVGS = [
    '<svg viewBox="0 0 24 24"><path fill="#f472b6" d="M12 20.5s-7.5-4.7-9.4-9C1.1 8.1 3.3 4.8 6.8 4.8c2 0 3.7 1.1 5.2 2.8 1.5-1.7 3.2-2.8 5.2-2.8 3.5 0 5.7 3.3 4.2 6.7-1.9 4.3-9.4 9-9.4 9z"/></svg>',
    '<svg viewBox="0 0 24 24"><path fill="#60a5fa" d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/></svg>',
    '<svg viewBox="0 0 24 24"><path fill="#a78bfa" d="M12 20.5s-7.5-4.7-9.4-9C1.1 8.1 3.3 4.8 6.8 4.8c2 0 3.7 1.1 5.2 2.8 1.5-1.7 3.2-2.8 5.2-2.8 3.5 0 5.7 3.3 4.2 6.7-1.9 4.3-9.4 9-9.4 9z"/></svg>',
    '<svg viewBox="0 0 24 24"><path fill="#38bdf8" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>',
  ];

  let settings = { muted: false, pinned: true, side: 'right', boardScale: 'normal' };
  let bubbleOpen = false;
  let boardOpen = false;
  let boardTab = 'workers';
  let relTeamExpanded = false;
  let bfHistExpanded = false;
  let boardRefreshing = false;
  let latestReleaseCopyCmd = '';
  let latestReleaseBtnLabel = '复制发版口令';
  let fullSessionMode = false;
  let expandedSlot = null;
  const showAllSlots = new Set();
  let lastBoardData = null;
  let noticeMode = false;
  let flipped = false;
  let refreshing = false;
  let lastSnapshot = null;
  let prevOccupiedMap = null;
  const busySince = new Map();
  const stuckAlerted = new Set();
  let lastEventId = null;
  let lastEventAt = 0;
  let eventBootstrapped = false;
  let lastQuoteIdx = -1;
  let lastPetIdx = -1;
  let lastNoticeCopyText = '';
  let noticeCopyTimer = null;

  let noticeTimer = null;
  let noticeHovering = false;
  let randomTimer = null;
  let petTimer = null;
  let squishTimer = null;
  let singleClickTimer = null;
  let suppressClickUntil = 0;
  let drag = null;
  let lastIgnore = null;

  /* ---------------------------------------------------------------- */
  /* 声音                                                              */
  /* ---------------------------------------------------------------- */

  function playSfx(el, vol = 0.65) {
    if (!el || settings.muted) return;
    try {
      el.volume = vol;
      el.pause();
      el.currentTime = 0;
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  function stopAllSfx() {
    for (const el of [els.sfxBubbleOpen, els.sfxBubbleFlip, els.sfxOrb]) {
      try { el.pause(); } catch {}
    }
  }

  /* ---------------------------------------------------------------- */
  /* 透明区域动态鼠标穿透                                               */
  /* ---------------------------------------------------------------- */

  function setIgnore(ignore) {
    if (!api) return;
    const next = Boolean(ignore);
    if (lastIgnore === next) return;
    lastIgnore = next;
    api.setIgnoreMouse(next);
  }

  function isInteractiveTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    if (target.closest('#whaleWrap')) return true;
    if (boardOpen && target.closest('.sign-board')) return true;
    if (!boardOpen && bubbleOpen && (target.closest('.bubble-hit') || target.closest('#frontNotice'))) return true;
    return false;
  }

  document.addEventListener('pointermove', (e) => {
    if (drag) {
      setIgnore(false);
      return;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    setIgnore(!isInteractiveTarget(el));
  });

  document.addEventListener('pointerleave', () => {
    if (!drag) setIgnore(true);
  });

  /* ---------------------------------------------------------------- */
  /* 设置与左右朝向                                                     */
  /* ---------------------------------------------------------------- */

  function applySettings(next) {
    if (!next) return;
    settings = { ...settings, ...next };
    const isLeft = settings.side === 'left';
    const isLarge = settings.boardScale === 'large';
    els.stage.classList.toggle('side-left', isLeft);
    els.stage.classList.toggle('side-right', !isLeft);
    els.stage.classList.toggle('size-large', isLarge);
    if (els.btnBoardScale) {
      els.btnBoardScale.textContent = isLarge ? '标准' : '放大';
      els.btnBoardScale.classList.toggle('active', isLarge);
    }
    if (settings.muted) stopAllSfx();
  }

  /* ---------------------------------------------------------------- */
  /* 超大漫画思考白板工作台                                             */
  /* ---------------------------------------------------------------- */

  function formatAgo(ms) {
    if (!ms || !Number.isFinite(ms)) return '';
    const diff = Math.max(0, Date.now() - ms);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return mins + '分钟前';
    const hours = Math.floor(mins / 60);
    if (hours < 24) return hours + '小时前';
    return Math.floor(hours / 24) + '天前';
  }

  function setBoardTab(tab) {
    boardTab = ['todos', 'release', 'brief'].includes(tab) ? tab : 'workers';
    els.tabWorkers.classList.toggle('active', boardTab === 'workers');
    els.tabTodos.classList.toggle('active', boardTab === 'todos');
    els.tabRelease.classList.toggle('active', boardTab === 'release');
    els.tabBrief.classList.toggle('active', boardTab === 'brief');
    els.paneWorkers.classList.toggle('hidden', boardTab !== 'workers');
    els.paneTodos.classList.toggle('hidden', boardTab !== 'todos');
    els.paneRelease.classList.toggle('hidden', boardTab !== 'release');
    els.paneBrief.classList.toggle('hidden', boardTab !== 'brief');
  }

  function loadRelChecks(version) {
    try {
      const raw = localStorage.getItem('whale_rel_checks_' + (version || 'default'));
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveRelChecks(version, set) {
    try {
      localStorage.setItem('whale_rel_checks_' + (version || 'default'), JSON.stringify([...set]));
    } catch {}
  }

  function renderBoard(data) {
    if (!data) return;
    if (data.personas) applyPersonasData(data.personas);
    lastBoardData = data;
    const wb = data.workbench || { decisions: [], tasks: [] };
    const ws = data.workstation || { occupied: [] };
    const sessionsBySlot = data.sessionsBySlot || {};
    const workerStats = data.workerStats || {};
    const leadStats = data.leadStats || null;
    const dailyBrief = data.dailyBrief || { day: '', commits: [], aheadRelease: null, aheadTotal: null };
    const busyMap = new Map((ws.occupied || []).map((s) => [s.slot, s]));

    els.btnSessionMode.textContent = fullSessionMode ? '完整版' : '简洁版';
    els.btnSessionMode.classList.toggle('full', fullSessionMode);

    // 0. 渲染顶部近期交付分布均衡条（含主控星星与 6 位小助手，直观看到派活率）
    let delegatedDone = 0;
    for (const w of WORKERS) {
      delegatedDone += Number((workerStats[w.slot] && workerStats[w.slot].done) || 0);
    }
    const leadDone = Number((leadStats && leadStats.done) || 0);
    const grandTotal = delegatedDone + leadDone;
    const delegateRate = grandTotal > 0 ? Math.round((delegatedDone / grandTotal) * 100) : 100;

    els.sbBalanceTotal.textContent = grandTotal > 0
      ? `共 ${grandTotal} 项 · 派活率 ${delegateRate}%`
      : '0 项';
    els.sbBalanceBar.textContent = '';
    if (grandTotal > 0) {
      if (leadDone > 0) {
        const lSeg = document.createElement('div');
        lSeg.className = 'balance-seg';
        lSeg.style.width = ((leadDone / grandTotal) * 100).toFixed(1) + '%';
        lSeg.style.background = LEAD_AGENT.bar;
        lSeg.title = `${LEAD_AGENT.name}（亲自动手）：${leadDone} 项`;
        els.sbBalanceBar.appendChild(lSeg);
      }
      for (const w of WORKERS) {
        const count = Number((workerStats[w.slot] && workerStats[w.slot].done) || 0);
        if (!count) continue;
        const seg = document.createElement('div');
        seg.className = 'balance-seg';
        seg.style.width = ((count / grandTotal) * 100).toFixed(1) + '%';
        seg.style.background = w.bar;
        seg.title = w.name + '（' + w.role + '）：已完成 ' + count + ' 项';
        els.sbBalanceBar.appendChild(seg);
      }
    }

    // 0.5 渲染主控「星星」专属星光头卡
    els.sbLeadSlot.textContent = '';
    {
      const isLeadExp = expandedSlot === 'lead';
      const leadItems = Array.isArray(leadStats && leadStats.items) ? leadStats.items : [];
      const goodDelegation = delegateRate >= 65;

      const card = document.createElement('div');
      card.className = 'lead-card worker-card' + (isLeadExp ? ' expanded' : '');
      card.style.setProperty('--w-bg', LEAD_AGENT.bg);
      card.style.setProperty('--w-pill-bg', LEAD_AGENT.pillBg);
      card.style.setProperty('--w-pill-fg', LEAD_AGENT.pillFg);
      card.style.setProperty('--w-pill-bd', LEAD_AGENT.pillBd);

      const row = document.createElement('div');
      row.className = 'worker-row';
      row.addEventListener('click', () => {
        expandedSlot = expandedSlot === 'lead' ? null : 'lead';
        renderBoard(data);
      });

      const avWrap = document.createElement('div');
      avWrap.className = 'w-avatar-wrap';
      const av = document.createElement('div');
      av.className = 'w-avatar';
      const img = document.createElement('img');
      const leadStatic = LEAD_AGENT.avatar;
      const leadWork = LEAD_AGENT.workAvatar || LEAD_AGENT.avatar;
      const anyBusy = (ws.occupied || []).length > 0;
      img.src = (anyBusy || isLeadExp) ? leadWork : leadStatic;
      img.alt = LEAD_AGENT.name;
      img.draggable = false;
      av.appendChild(img);
      if (!anyBusy && !isLeadExp && leadWork !== leadStatic) {
        row.addEventListener('pointerenter', () => { img.src = leadWork; });
        row.addEventListener('pointerleave', () => { img.src = leadStatic; });
      }
      const starDot = document.createElement('span');
      starDot.className = 'lead-star-dot';
      starDot.textContent = '✦';
      avWrap.appendChild(av);
      avWrap.appendChild(starDot);

      const main = document.createElement('div');
      main.className = 'w-main';
      const top = document.createElement('div');
      top.className = 'w-top';
      const nm = document.createElement('span');
      nm.className = 'w-name';
      nm.textContent = LEAD_AGENT.name;
      const rl = document.createElement('span');
      rl.className = 'w-role';
      rl.textContent = LEAD_AGENT.role;
      const rt = document.createElement('span');
      rt.className = 'lead-rate ' + (goodDelegation ? 'good' : 'warn');
      rt.textContent = `派活 ${delegateRate}%`;
      rt.title = goodDelegation
        ? '派活比例健康，没有把活都自己扛~'
        : '亲自动手偏多啦，记得多拆给小助手做！';
      top.appendChild(nm);
      top.appendChild(rl);
      top.appendChild(rt);

      const st = document.createElement('div');
      st.className = 'w-state';
      const busyCount = (ws.occupied || []).length;
      if (busyCount > 0) {
        st.textContent = `盯梢中：${busyCount} 位小助手干活中 · 派 ${delegatedDone} / 亲手 ${leadDone}`;
      } else if (goodDelegation) {
        st.textContent = `乖乖派活中~ 派 ${delegatedDone} 项 · 亲手 ${leadDone} 项`;
      } else {
        st.textContent = `亲手干有点多啦（${leadDone} 项），下次多派给小助手~`;
      }
      st.title = st.textContent;
      main.appendChild(top);
      main.appendChild(st);

      const sp = document.createElement('span');
      sp.className = 'w-sess-pill has';
      const spText = document.createElement('span');
      spText.textContent = `亲手 ${leadDone}`;
      const chev = document.createElement('span');
      chev.className = 'w-chevron';
      chev.textContent = '▾';
      sp.appendChild(spText);
      sp.appendChild(chev);

      row.appendChild(avWrap);
      row.appendChild(main);
      row.appendChild(sp);
      card.appendChild(row);

      const drawer = document.createElement('div');
      drawer.className = 'w-drawer';
      const persona = document.createElement('div');
      persona.className = 'w-persona';
      persona.textContent = '“' + LEAD_AGENT.persona + '”';
      drawer.appendChild(persona);

      if (grandTotal > 0) {
        const ratioWrap = document.createElement('div');
        ratioWrap.className = 'lead-ratio-wrap';
        const rHd = document.createElement('div');
        rHd.className = 'lead-ratio-hd';
        const s1 = document.createElement('span');
        s1.textContent = `派给小助手 ${delegatedDone} 项 (${delegateRate}%)`;
        const s2 = document.createElement('span');
        s2.textContent = `亲自动手 ${leadDone} 项 (${100 - delegateRate}%)`;
        rHd.appendChild(s1);
        rHd.appendChild(s2);
        const rBar = document.createElement('div');
        rBar.className = 'lead-ratio-bar';
        const segD = document.createElement('div');
        segD.className = 'lead-ratio-seg delegated';
        segD.style.width = delegateRate + '%';
        const segS = document.createElement('div');
        segS.className = 'lead-ratio-seg self';
        segS.style.width = (100 - delegateRate) + '%';
        rBar.appendChild(segD);
        rBar.appendChild(segS);
        ratioWrap.appendChild(rHd);
        ratioWrap.appendChild(rBar);
        drawer.appendChild(ratioWrap);
      }

      if (leadItems.length) {
        const list = document.createElement('div');
        list.className = 'w-sessions';
        for (const it of leadItems.slice(0, 6)) {
          const text = typeof it === 'string' ? it : (it.text || '');
          const rowItem = document.createElement('div');
          rowItem.className = 'lead-copy-item';
          rowItem.title = '点击直接复制续接口令发给星星';
          const txt = document.createElement('span');
          txt.className = 'lead-copy-txt';
          txt.textContent = text;
          const badge = document.createElement('span');
          badge.className = 'w-sess-time';
          badge.textContent = '点我续接';
          rowItem.addEventListener('click', (e) => {
            e.stopPropagation();
            copyWithFlash(`星星，接着「${text}」继续改：`, badge, '点我续接');
          });
          rowItem.appendChild(txt);
          rowItem.appendChild(badge);
          list.appendChild(rowItem);
        }
        drawer.appendChild(list);
      }

      card.appendChild(drawer);
      els.sbLeadSlot.appendChild(card);
    }

    // 1. 渲染 6 位小助手精致单行卡片
    els.sbWorkerList.textContent = '';
    for (const w of WORKERS) {
      const busyItem = busyMap.get(w.slot);
      const sessions = Array.isArray(sessionsBySlot[w.slot]) ? sessionsBySlot[w.slot] : [];
      const doneCount = Number((workerStats[w.slot] && workerStats[w.slot].done) || 0);
      const isExpanded = expandedSlot === w.slot;

      const card = document.createElement('div');
      card.className = 'worker-card' + (busyItem ? ' busy' : '') + (isExpanded ? ' expanded' : '');
      card.style.setProperty('--w-bg', w.bg);
      card.style.setProperty('--w-pill-bg', w.pillBg);
      card.style.setProperty('--w-pill-fg', w.pillFg);
      card.style.setProperty('--w-pill-bd', w.pillBd);

      const row = document.createElement('div');
      row.className = 'worker-row';
      row.addEventListener('click', () => {
        expandedSlot = expandedSlot === w.slot ? null : w.slot;
        renderBoard(data);
      });

      const avWrap = document.createElement('div');
      avWrap.className = 'w-avatar-wrap';
      const av = document.createElement('div');
      av.className = 'w-avatar';
      const img = document.createElement('img');
      const staticSrc = w.avatar;
      const workSrc = w.workAvatar || w.avatar;
      img.src = (busyItem || isExpanded) ? workSrc : staticSrc;
      img.alt = w.name;
      img.draggable = false;
      av.appendChild(img);
      if (!busyItem && !isExpanded && workSrc !== staticSrc) {
        row.addEventListener('pointerenter', () => { img.src = workSrc; });
        row.addEventListener('pointerleave', () => { img.src = staticSrc; });
      }
      const dot = document.createElement('span');
      dot.className = 'w-status-dot';
      avWrap.appendChild(av);
      avWrap.appendChild(dot);

      const main = document.createElement('div');
      main.className = 'w-main';
      const top = document.createElement('div');
      top.className = 'w-top';
      const nm = document.createElement('span');
      nm.className = 'w-name';
      nm.textContent = w.name;
      const rl = document.createElement('span');
      rl.className = 'w-role';
      rl.textContent = w.role;
      top.appendChild(nm);
      top.appendChild(rl);
      if (doneCount > 0) {
        const star = document.createElement('span');
        star.className = 'w-stars';
        star.textContent = '★' + doneCount;
        star.title = '近期累计完成 ' + doneCount + ' 项任务';
        top.appendChild(star);
      }

      const st = document.createElement('div');
      st.className = 'w-state';
      st.textContent = busyItem ? ('正在做：' + (busyItem.task || '处理任务中')) : '摸鱼中~';
      st.title = st.textContent;
      main.appendChild(top);
      main.appendChild(st);

      const sp = document.createElement('span');
      sp.className = 'w-sess-pill' + (sessions.length ? ' has' : '');
      const spText = document.createElement('span');
      spText.textContent = sessions.length + ' 会话';
      const chev = document.createElement('span');
      chev.className = 'w-chevron';
      chev.textContent = '▾';
      sp.appendChild(spText);
      sp.appendChild(chev);

      row.appendChild(avWrap);
      row.appendChild(main);
      row.appendChild(sp);
      card.appendChild(row);

      // 展开抽屉：人设 + 真实热会话列表
      const drawer = document.createElement('div');
      drawer.className = 'w-drawer';

      const persona = document.createElement('div');
      persona.className = 'w-persona';
      persona.textContent = '“' + w.persona + '”';
      drawer.appendChild(persona);

      if (sessions.length) {
        const sList = document.createElement('div');
        sList.className = 'w-sessions';
        const showAll = fullSessionMode || showAllSlots.has(w.slot);
        const visibleSessions = showAll ? sessions : sessions.slice(0, 3);
        for (const sess of visibleSessions) {
          const item = document.createElement('div');
          item.className = 'w-sess-item';
          item.title = '点击直接复制续接口令发给主控（' + sess.id + '）';
          const titleEl = document.createElement('span');
          titleEl.className = 'w-sess-title';
          titleEl.textContent = sess.title;
          const tagEl = document.createElement('span');
          tagEl.className = 'w-sess-tag ' + (sess.hot ? 'hot' : 'cold');
          tagEl.textContent = sess.hot ? '热' : '冷';
          const timeEl = document.createElement('span');
          timeEl.className = 'w-sess-time';
          timeEl.textContent = formatAgo(sess.updated);
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            const cmd = `让${w.name}接着「${sess.title}」(${sess.id})继续改：`;
            try {
              navigator.clipboard.writeText(cmd);
              const old = timeEl.textContent;
              timeEl.textContent = '已复制口令';
              setTimeout(() => { timeEl.textContent = old; }, 1400);
            } catch {}
          });
          item.appendChild(tagEl);
          item.appendChild(titleEl);
          item.appendChild(timeEl);
          sList.appendChild(item);
        }
        drawer.appendChild(sList);
        if (!showAll && sessions.length > 3) {
          const more = document.createElement('div');
          more.className = 'w-sess-more';
          more.textContent = '展开全部 ' + sessions.length + ' 条会话 ▾';
          more.addEventListener('click', (e) => {
            e.stopPropagation();
            showAllSlots.add(w.slot);
            renderBoard(data);
          });
          drawer.appendChild(more);
        }
      } else {
        const empty = document.createElement('div');
        empty.className = 'w-sess-empty';
        empty.textContent = '还没有热会话，派活后会自动记在这里~';
        drawer.appendChild(empty);
      }

      card.appendChild(drawer);
      els.sbWorkerList.appendChild(card);
    }

    // 2. 渲染「待办」标签页（去编号、明晰阶段与推进归属、支持一点即复制）
    const decs = Array.isArray(wb.decisions) ? wb.decisions : [];
    els.sbDecBadge.textContent = String(decs.length);
    els.sbDecBadge.className = 'sb-badge ' + (decs.length ? 'warn' : 'ok');
    els.sbDecDot.textContent = String(decs.length);
    els.sbDecDot.classList.toggle('hidden', decs.length === 0);

    els.sbDecList.textContent = '';
    if (!decs.length) {
      const e = document.createElement('div');
      e.className = 'sb-empty';
      e.textContent = '目前没有要拍板的事，安心摸鱼~';
      els.sbDecList.appendChild(e);
    } else {
      for (const d of decs) {
        const row = document.createElement('div');
        row.className = 'sb-row decision clickable';
        row.title = '点击复制拍板口令，直接粘贴到聊天里回复';
        const hd = document.createElement('div');
        hd.className = 'sb-dec-hd';
        const t = document.createElement('div');
        t.className = 'sb-dec-title';
        t.textContent = d.title || '';
        const age = document.createElement('span');
        age.className = 'sb-age';
        age.textContent = d.ageText || '点我复制';
        hd.appendChild(t);
        hd.appendChild(age);
        row.appendChild(hd);
        if (d.hint) {
          const h = document.createElement('div');
          h.className = 'sb-dec-hint';
          h.textContent = '推荐：' + d.hint;
          row.appendChild(h);
        }
        row.addEventListener('click', () => {
          copyWithFlash(`关于「${d.title}」，我拍板：`, age, d.ageText || '点我复制');
        });
        els.sbDecList.appendChild(row);
      }
    }

    const tasks = Array.isArray(wb.tasks) ? wb.tasks : [];
    els.sbTaskBadge.textContent = String(tasks.length);
    els.sbTaskList.textContent = '';
    if (!tasks.length) {
      const e = document.createElement('div');
      e.className = 'sb-empty';
      e.textContent = '暂无挂起的任务卡，真清爽~';
      els.sbTaskList.appendChild(e);
    } else {
      for (const task of tasks.slice(0, 10)) {
        const row = document.createElement('div');
        row.className = 'sb-row sb-task-card clickable';
        row.title = '点击复制推进口令发给星星';
        const top = document.createElement('div');
        top.className = 'sb-task-top';
        const titleEl = document.createElement('span');
        titleEl.className = 'sb-task-title';
        titleEl.textContent = task.title;
        const stage = document.createElement('span');
        stage.className = 'sb-stage ' + (task.kind || 'team_auto');
        stage.textContent = task.status || '团队推进中';
        top.appendChild(titleEl);
        top.appendChild(stage);

        const meta = document.createElement('div');
        meta.className = 'sb-task-meta';
        const hint = document.createElement('span');
        hint.textContent = task.nextHint || '';
        const age = document.createElement('span');
        age.className = 'sb-age';
        age.textContent = task.ageText || '';
        meta.appendChild(hint);
        meta.appendChild(age);

        row.appendChild(top);
        row.appendChild(meta);
        row.addEventListener('click', () => {
          const cmd = task.kind === 'wait_user'
            ? `星星，处理一下「${task.title}」：`
            : `星星，推进一下「${task.title}」：`;
          copyWithFlash(cmd, age, task.ageText || '');
        });
        els.sbTaskList.appendChild(row);
      }
    }

    // 2.5 渲染「发版单」标签页（精简必看项 + 团队俏皮签字把关）
    const rel = data.releaseManifest || null;
    const mustList = rel && Array.isArray(rel.mustCheck) ? rel.mustCheck : [];
    const teamList = rel && Array.isArray(rel.teamVerified) ? rel.teamVerified : [];
    const relVer = (rel && rel.version) || 'default';
    const checkedSet = loadRelChecks(relVer);
    const doneMustCount = mustList.filter((it) => checkedSet.has(it.id)).length;
    const remainMust = Math.max(0, mustList.length - doneMustCount);
    const allReady = mustList.length > 0 && remainMust === 0;
    const manifestTotal = mustList.length + teamList.length;
    const aheadCommits = dailyBrief.aheadRelease;

    const checkedTitles = mustList.filter((it) => checkedSet.has(it.id)).map((it) => it.title);
    const uncheckedTitles = mustList.filter((it) => !checkedSet.has(it.id)).map((it) => it.title);

    if (!mustList.length) {
      latestReleaseBtnLabel = '暂无发版项';
      latestReleaseCopyCmd = '星星，目前发版单还没有待发项，帮我核对一下测试站状态~';
    } else if (allReady) {
      latestReleaseBtnLabel = '复制全量发版';
      latestReleaseCopyCmd = `星星，发版单全部 ${mustList.length} 项我都确认没问题了，把当前测试站全量发到正式站吧！`;
    } else if (doneMustCount > 0) {
      latestReleaseBtnLabel = `复制已选 (${doneMustCount}/${mustList.length})`;
      latestReleaseCopyCmd = `星星，发版单我先确认了这 ${doneMustCount} 项可以发正式：【${checkedTitles.join('、')}】；以下 ${remainMust} 项先不要带上：【${uncheckedTitles.join('、')}】，请只挑已确认的改动发正式！`;
    } else {
      latestReleaseBtnLabel = '先勾选确认项';
      latestReleaseCopyCmd = '星星，发版单我还没勾选完，先别发正式，我想先看：';
    }
    if (els.btnCopyRelease && !els.btnCopyRelease.classList.contains('sb-copy-tip')) {
      els.btnCopyRelease.textContent = latestReleaseBtnLabel;
    }

    els.sbRelDot.textContent = String(remainMust);
    els.sbRelDot.classList.toggle('hidden', remainMust === 0);

    els.relBanner.classList.toggle('ready', allReady);
    els.relBanner.classList.toggle('pending', !allReady);
    const commitNote = aheadCommits != null ? `（打包自 ${aheadCommits} 次代码提交）` : '';
    if (!mustList.length) {
      els.relStatusTitle.textContent = '暂无待发正式清单';
      els.relStatusSub.textContent = '测试站目前与正式站基本一致~';
    } else if (allReady) {
      els.relStatusTitle.textContent = '🟢 发版单全绿，可以发正式啦！';
      els.relStatusSub.textContent = `共 ${manifestTotal} 项功能${commitNote} · 你已全勾，团队 ${teamList.length} 项已验`;
    } else {
      els.relStatusTitle.textContent = `🟡 还差 ${remainMust} 项等你点头`;
      els.relStatusSub.textContent = `共 ${manifestTotal} 项功能${commitNote} · 团队 ${teamList.length} 项已验`;
    }

    els.relMustBadge.textContent = `${doneMustCount}/${mustList.length}`;
    els.relMustBadge.className = 'sb-badge ' + (allReady ? 'ok' : 'warn');

    els.relMustList.textContent = '';
    if (!mustList.length) {
      const e = document.createElement('div');
      e.className = 'sb-empty';
      e.textContent = '目前没有需要你亲自确认的上线项~';
      els.relMustList.appendChild(e);
    } else {
      for (const item of mustList) {
        const isDone = checkedSet.has(item.id);
        const card = document.createElement('div');
        card.className = 'rel-check-card' + (isDone ? ' done' : '');
        const box = document.createElement('div');
        box.className = 'rel-box';
        box.textContent = isDone ? '✓' : '';
        const body = document.createElement('div');
        body.className = 'rel-check-body';
        const title = document.createElement('div');
        title.className = 'rel-check-title';
        title.textContent = item.title || '';
        const hint = document.createElement('div');
        hint.className = 'rel-check-hint';
        hint.textContent = item.hint || '';
        body.appendChild(title);
        if (item.hint) body.appendChild(hint);
        card.appendChild(box);
        card.appendChild(body);
        card.addEventListener('click', () => {
          const cur = loadRelChecks(relVer);
          if (cur.has(item.id)) cur.delete(item.id);
          else cur.add(item.id);
          saveRelChecks(relVer, cur);
          playSfx(cur.has(item.id) ? els.sfxOrb : els.sfxBubbleFlip, 0.45);
          renderBoard(data);
        });
        els.relMustList.appendChild(card);
      }
    }

    els.relTeamBadge.textContent = `${teamList.length} 项已验`;
    els.relTeamChevron.textContent = relTeamExpanded ? '▾' : '▸';
    els.relTeamList.classList.toggle('hidden', !relTeamExpanded);
    els.relTeamList.textContent = '';
    for (let i = 0; i < teamList.length; i += 1) {
      const tm = teamList[i];
      const ag = tm.slot === 'lead' ? LEAD_AGENT : (WORKER_BY_SLOT.get(tm.slot) || LEAD_AGENT);
      const quote = tm.quote || pickPersonaLine(ag.slot, 'verified', {}, `${relVer}:${i}:${ag.slot}`) || `${ag.name}帮你验过啦，稳稳的~`;
      const row = document.createElement('div');
      row.className = 'rel-team-item';
      const av = document.createElement('img');
      av.className = 'rel-team-av';
      av.src = ag.avatar;
      av.alt = ag.name;
      av.draggable = false;
      const main = document.createElement('div');
      main.className = 'rel-team-main';
      const qEl = document.createElement('div');
      qEl.className = 'rel-team-quote';
      qEl.textContent = quote;
      const tEl = document.createElement('div');
      tEl.className = 'rel-team-title';
      tEl.textContent = tm.title || '';
      main.appendChild(qEl);
      main.appendChild(tEl);
      row.appendChild(av);
      row.appendChild(main);
      els.relTeamList.appendChild(row);
    }

    // 3. 渲染「战报」标签页（严格按今日日期汇总，确保顶部「今日交付」与下方各角色今日条数 100% 一致）
    const todayKey = dailyBrief.day || new Date().toLocaleDateString('sv-SE');
    els.bfDay.textContent = todayKey;

    els.bfRoleList.textContent = '';
    const roleBlocks = [];
    const pickTodayItems = (entry) => {
      if (!entry) return [];
      const arr = Array.isArray(entry.items) ? entry.items : [];
      return arr
        .filter((it) => it && typeof it === 'object' && it.day === todayKey)
        .map((it) => String(it.text || '').trim())
        .filter(Boolean);
    };

    const leadTodayItems = pickTodayItems(leadStats);
    if (leadTodayItems.length) {
      roleBlocks.push({ agent: LEAD_AGENT, isLead: true, items: leadTodayItems });
    }
    const workerBlocks = [];
    const idleNames = [];
    for (const w of WORKERS) {
      const items = pickTodayItems(workerStats[w.slot]);
      if (items.length) {
        workerBlocks.push({ agent: w, isLead: false, items });
      } else {
        idleNames.push(w.name);
      }
    }
    workerBlocks.sort((a, b) => b.items.length - a.items.length);
    roleBlocks.push(...workerBlocks);

    const todayTotal = roleBlocks.reduce((sum, blk) => sum + blk.items.length, 0);
    els.bfDone.textContent = todayTotal + ' 项';
    if (els.bfDoneSub) {
      els.bfDoneSub.textContent = grandTotal > todayTotal ? `累计 ${grandTotal} 项` : '';
    }
    if (els.bfDoneCard) {
      els.bfDoneCard.classList.toggle('clickable', grandTotal > todayTotal);
      els.bfDoneCard.title = `今日（${todayKey}）交付 ${todayTotal} 项 · 累计共 ${grandTotal} 项（点击查看历史交付与档案）`;
    }
    if (manifestTotal > 0) {
      els.bfAhead.textContent = manifestTotal + ' 项功能';
      if (els.bfAheadSub) {
        els.bfAheadSub.textContent = aheadCommits != null ? `共 ${aheadCommits} 次提交` : '';
      }
    } else {
      els.bfAhead.textContent = aheadCommits != null ? (aheadCommits + ' 笔') : '--';
      if (els.bfAheadSub) els.bfAheadSub.textContent = '';
    }
    if (els.bfAheadCard && aheadCommits != null) {
      const docsDiff = Math.max(0, Number(dailyBrief.aheadTotal || 0) - Number(aheadCommits || 0));
      els.bfAheadCard.title = manifestTotal > 0
        ? `发版单已归类为 ${manifestTotal} 项功能（${mustList.length} 项等你确认 + ${teamList.length} 项团队已验），底层对应 ${aheadCommits} 次前后端代码提交（已排除 ${docsDiff} 笔文档/小鲸鱼提交）`
        : `仅统计会影响正式站的前后端改动共 ${aheadCommits} 项`;
    }
    const t = data.today;
    els.bfCost.textContent = t ? ('$' + Number(t.costUsd || 0).toFixed(2)) : '$--';

    if (roleBlocks.length) {
      for (const blk of roleBlocks) {
        const ag = blk.agent;
        const card = document.createElement('div');
        card.className = 'bf-role-card' + (blk.isLead ? ' is-lead' : '');
        card.style.setProperty('--w-pill-bg', ag.pillBg);
        card.style.setProperty('--w-pill-fg', ag.pillFg);
        card.style.setProperty('--w-pill-bd', ag.pillBd);
        card.style.setProperty('--w-dot', ag.bar);

        const hd = document.createElement('div');
        hd.className = 'bf-role-hd';
        const av = document.createElement('img');
        av.className = 'bf-role-av';
        av.src = ag.avatar;
        av.alt = ag.name;
        av.draggable = false;
        const nm = document.createElement('span');
        nm.className = 'bf-role-name';
        nm.textContent = ag.name;
        const tg = document.createElement('span');
        tg.className = 'bf-role-tag';
        tg.textContent = ag.role;
        const cnt = document.createElement('span');
        cnt.className = 'bf-role-cnt';
        cnt.textContent = blk.items.length + ' 项';
        hd.appendChild(av);
        hd.appendChild(nm);
        hd.appendChild(tg);
        hd.appendChild(cnt);
        card.appendChild(hd);

        const ul = document.createElement('ul');
        ul.className = 'bf-role-items';
        for (const text of blk.items) {
          const li = document.createElement('li');
          li.className = 'bf-role-item';
          const dot = document.createElement('span');
          dot.className = 'bf-role-dot';
          const sp = document.createElement('span');
          sp.textContent = text;
          li.appendChild(dot);
          li.appendChild(sp);
          ul.appendChild(li);
        }
        card.appendChild(ul);
        els.bfRoleList.appendChild(card);
      }
      const note = document.createElement('div');
      note.className = 'bf-foot-note';
      note.textContent = idleNames.length
        ? `今日暂未领活：${idleNames.join('、')}`
        : '全员 7 人今天都有战果，干得漂亮~';
      els.bfRoleList.appendChild(note);
    } else {
      const e = document.createElement('div');
      e.className = 'sb-empty';
      e.textContent = '今天还没有新的角色交付记录，可展开下方查看历史交付与档案~';
      els.bfRoleList.appendChild(e);
    }

    // 3b. 历史交付摘要（按日聚合，仅展示简短汇总 + 「查看详情 ↗」链接）
    if (els.bfHistList && els.bfHistBadge && els.bfHistWrap) {
      const histByDay = new Map();
      const collectPast = (name, entry) => {
        if (!entry || !Array.isArray(entry.items)) return;
        for (const it of entry.items) {
          if (!it || typeof it !== 'object' || !it.day || it.day === todayKey) continue;
          const day = String(it.day);
          if (!histByDay.has(day)) histByDay.set(day, { total: 0, byRole: new Map() });
          const rec = histByDay.get(day);
          rec.total += 1;
          rec.byRole.set(name, (rec.byRole.get(name) || 0) + 1);
        }
      };
      collectPast(LEAD_AGENT.name, leadStats);
      for (const w of WORKERS) collectPast(w.name, workerStats[w.slot]);

      const pastDays = [...histByDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
      els.bfHistBadge.textContent = (pastDays.length ? `近 ${pastDays.length} 天` : '档案库') + (bfHistExpanded ? ' ▾' : ' ▸');
      els.bfHistWrap.classList.toggle('hidden', !bfHistExpanded);
      els.bfHistList.textContent = '';

      if (pastDays.length) {
        for (const [day, rec] of pastDays.slice(0, 7)) {
          const row = document.createElement('div');
          row.className = 'bf-hist-row';

          const top = document.createElement('div');
          top.className = 'bf-hist-top';
          const left = document.createElement('span');
          left.className = 'bf-hist-left';
          const dEl = document.createElement('span');
          dEl.className = 'bf-hist-day';
          dEl.textContent = day;
          const cEl = document.createElement('span');
          cEl.className = 'bf-hist-cnt';
          cEl.textContent = `共 ${rec.total} 项`;
          left.appendChild(dEl);
          left.appendChild(cEl);

          const link = document.createElement('button');
          link.type = 'button';
          link.className = 'bf-hist-link';
          link.textContent = '查看详情 ↗';
          link.addEventListener('click', () => {
            if (window.whale && window.whale.openHistoryDetail) {
              window.whale.openHistoryDetail(day);
            }
          });

          top.appendChild(left);
          top.appendChild(link);
          row.appendChild(top);

          const roleParts = [...rec.byRole.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([n, c]) => `${n} ${c}`);
          const sumEl = document.createElement('div');
          sumEl.className = 'bf-hist-summary';
          sumEl.textContent = roleParts.join(' · ');
          sumEl.title = roleParts.join(' · ');
          row.appendChild(sumEl);

          els.bfHistList.appendChild(row);
        }
      } else {
        const em = document.createElement('div');
        em.className = 'sb-empty';
        em.textContent = '暂无更早的按日交付汇总，可直接点下方翻阅历史档案中心~';
        els.bfHistList.appendChild(em);
      }
    }

    // 4. 底部额度
    const u = data.usage;
    els.sbQuota.textContent = u
      ? `5h ${fmtPct(u.fiveHour)} · 周 ${fmtPct(u.week)} · 月 ${fmtPct(u.month)}`
      : 'OpenCode Go --';
    els.sbBill.textContent = t ? `今日 $${Number(t.costUsd || 0).toFixed(2)}` : '今日 $--';
  }

  async function refreshBoard(force = false) {
    if (!api || typeof api.getBoard !== 'function' || boardRefreshing) return;
    boardRefreshing = true;
    const btn = els.btnBoardRefresh;
    const glyph = btn ? btn.querySelector('.sb-refresh-glyph') : null;
    if (force && btn) {
      btn.classList.remove('ok-flash');
      btn.classList.add('spinning');
      if (glyph) glyph.textContent = '↻';
    }
    try {
      const data = await api.getBoard({ force });
      if (data) renderBoard(data);
      if (force && btn) {
        playSfx(els.sfxBubbleFlip, 0.45);
        btn.classList.remove('spinning');
        btn.classList.add('ok-flash');
        if (glyph) glyph.textContent = '✓';
        setTimeout(() => {
          btn.classList.remove('ok-flash');
          if (glyph) glyph.textContent = '↻';
        }, 900);
      }
    } catch {
      if (force && btn) {
        btn.classList.remove('spinning');
        if (glyph) glyph.textContent = '↻';
      }
    } finally {
      boardRefreshing = false;
    }
  }

  async function setBoardOpen(open) {
    const next = Boolean(open);
    if (boardOpen === next) return;
    boardOpen = next;
    await api.setBoardMode(boardOpen);
    if (boardOpen) {
      if (bubbleOpen) setBubbleOpen(false);
      els.stage.classList.add('board-mode');
      els.signBoard.setAttribute('aria-hidden', 'false');
      playSfx(els.sfxBubbleOpen, 0.6);
      refreshBoard();
    } else {
      els.stage.classList.remove('board-mode');
      els.signBoard.setAttribute('aria-hidden', 'true');
      playSfx(els.sfxBubbleFlip, 0.55);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 额度 / 账单 / 气泡背面工位渲染                                      */
  /* ---------------------------------------------------------------- */

  function fmtPct(v) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
    const n = Number(v);
    return (Number.isInteger(n) ? String(n) : n.toFixed(1)) + '%';
  }

  function applyQuotaItem(el, prefix, v) {
    el.textContent = prefix + ' ' + fmtPct(v);
    el.classList.remove('warn', 'danger');
    if (v !== null && v !== undefined && Number.isFinite(Number(v))) {
      const n = Number(v);
      if (n >= 85) el.classList.add('danger');
      else if (n >= 60) el.classList.add('warn');
    }
  }

  function renderWorkstation(ws) {
    const total = Number(ws.slotCount) || 6;
    const active = Number(ws.activeCount) || 0;
    const occupied = Array.isArray(ws.occupied) ? ws.occupied : [];
    const occupiedMap = new Map();
    for (const item of occupied) {
      if (item && item.slot) occupiedMap.set(String(item.slot), item);
    }

    els.wsTitle.textContent = active > 0
      ? '干活中 ' + active + '/' + total
      : '全员摸鱼中~';

    els.wsPills.textContent = '';
    for (const w of WORKERS) {
      const busy = occupiedMap.has(w.slot);
      const pill = document.createElement('span');
      pill.className = 'ws-pill ' + (busy ? 'busy' : 'idle');
      pill.title = w.name + '（' + w.role + ' · ' + (busy ? '干活中' : '摸鱼中~') + '）';
      const img = document.createElement('img');
      img.src = busy ? (w.workAvatar || w.avatar) : w.avatar;
      img.alt = w.name;
      img.draggable = false;
      const dot = document.createElement('span');
      dot.className = 'ws-pill-dot';
      pill.appendChild(img);
      pill.appendChild(dot);
      els.wsPills.appendChild(pill);
    }

    if (ws.ok === false) {
      els.wsDetail.textContent = '未连接工位';
      els.wsDetail.classList.remove('hidden');
    } else if (active === 0) {
      els.wsDetail.textContent = '';
      els.wsDetail.classList.add('hidden');
    } else {
      const first = occupied[0];
      const more = occupied.length > 1 ? ` 等${occupied.length}位` : '';
      els.wsDetail.textContent = slotLabel(first.slot) + (first.task ? ' · ' + first.task : ' 干活中') + more;
      els.wsDetail.classList.remove('hidden');
    }

    return occupiedMap;
  }

  function handleWorkflowEvent(ev) {
    if (!ev || !ev.id) {
      eventBootstrapped = true;
      return false;
    }
    if (!eventBootstrapped) {
      eventBootstrapped = true;
      lastEventId = ev.id;
      return false;
    }
    if (ev.id === lastEventId) return false;
    lastEventId = ev.id;
    lastEventAt = Date.now();
    if (boardOpen) {
      refreshBoard();
      return true;
    }

    const who = slotLabel(ev.slot);
    const title = ev.title || '新任务';
    const result = ev.result || '';
    const agents = resolveAgents(ev.slot);

    if (ev.type === 'blocked') {
      playSfx(els.sfxBubbleOpen, 0.65);
      showNotice({ agents, tag: who + ' 等你拍板', tagTone: 'blocked', text: title, sub: result || '回对话选一下方案就能继续咯~', durationMs: 15000 });
      return true;
    }
    if (ev.type === 'done') {
      playSfx(els.sfxOrb, 0.6);
      showNotice({ agents, tag: who + ' 搞定啦', tagTone: 'done', text: title, sub: result || '已合入测试分支，等你安排下一步~', durationMs: 15000 });
      return true;
    }
    if (ev.type === 'start') {
      playSfx(els.sfxBubbleOpen, 0.6);
      showNotice({ agents, useWorkAvatar: true, tag: who + ' 开工啦', tagTone: 'start', text: title, sub: result || '做好了马上叫你哦~', durationMs: 15000 });
      return true;
    }
    playSfx(els.sfxBubbleOpen, 0.55);
    showNotice({ agents, tag: who, tagTone: 'start', text: title, sub: result, durationMs: 15000 });
    return true;
  }

  function detectWorkstationEvents(ws, occupiedMap, skipNotice) {
    if (!ws || ws.ok === false) return;
    if (prevOccupiedMap === null) {
      prevOccupiedMap = occupiedMap;
      return;
    }
    const finished = [];
    for (const [slot, prevItem] of prevOccupiedMap.entries()) {
      if (!occupiedMap.has(slot)) {
        finished.push(prevItem);
        busySince.delete(slot);
        stuckAlerted.delete(slot);
      }
    }
    const started = [];
    for (const [slot, curItem] of occupiedMap.entries()) {
      if (!prevOccupiedMap.has(slot)) {
        started.push(curItem);
        busySince.set(slot, Date.now());
        stuckAlerted.delete(slot);
      } else {
        if (!busySince.has(slot)) busySince.set(slot, Date.now());
        const elapsed = Date.now() - busySince.get(slot);
        if (elapsed >= STUCK_ALERT_MS && !stuckAlerted.has(slot) && !boardOpen) {
          stuckAlerted.add(slot);
          playSfx(els.sfxBubbleOpen, 0.6);
          const stuckLine = pickPersonaLine(slot, 'stuck', { task: curItem.task || '当前任务' });
          showNotice({
            agents: resolveAgents(slot),
            useWorkAvatar: true,
            tag: slotLabel(slot) + ' 跑了有点久',
            tagTone: 'blocked',
            text: stuckLine || ((curItem.task || '当前任务') + ' 已超过 15 分钟'),
            sub: '要不要回对话看一眼是不是卡住啦？',
            durationMs: 15000,
          });
        }
      }
    }
    prevOccupiedMap = occupiedMap;
    if (boardOpen) {
      if (finished.length || started.length) refreshBoard();
      return;
    }
    if (skipNotice || (Date.now() - lastEventAt < 30000)) return;

    if (finished.length > 0) {
      playSfx(els.sfxOrb, 0.6);
      const first = finished[0];
      const label = finished.length === 1
        ? slotLabel(first.slot)
        : finished.length === 2
          ? finished.map((x) => slotLabel(x.slot)).join('、')
          : slotLabel(first.slot) + '等' + finished.length + '位';
      const doneLine = finished.length === 1
        ? pickPersonaLine(first.slot, 'done', { task: first.task || '任务' })
        : '';
      showNotice({
        agents: resolveAgents(finished.map((x) => x.slot)),
        tag: label + ' 搞定啦',
        tagTone: 'done',
        text: doneLine || (first.task ? '「' + first.task + '」搞定咯~' : label + ' 干完活啦~'),
        sub: '已经归还工位，可以去验收啦！',
        durationMs: 15000,
      });
      return;
    }
    if (started.length > 0) {
      playSfx(els.sfxBubbleOpen, 0.6);
      const first = started[0];
      const label = started.length === 1
        ? slotLabel(first.slot)
        : started.length === 2
          ? started.map((x) => slotLabel(x.slot)).join('、')
          : slotLabel(first.slot) + '等' + started.length + '位';
      const startLine = started.length === 1
        ? pickPersonaLine(first.slot, 'start', { task: first.task || '新任务' })
        : '';
      showNotice({
        agents: resolveAgents(started.map((x) => x.slot)),
        useWorkAvatar: true,
        tag: label + ' 开工啦',
        tagTone: 'start',
        text: startLine || (first.task ? '正在做：' + first.task : label + ' 领到新任务啦~'),
        sub: '做好了马上叫你哦~',
        durationMs: 15000,
      });
    }
  }

  function applySnapshot(snap) {
    if (!snap) return;
    if (snap.personas) applyPersonasData(snap.personas);
    lastSnapshot = snap;

    const u = snap.usage;
    applyQuotaItem(els.q5h, '5h', u ? u.fiveHour : null);
    applyQuotaItem(els.qWeek, '周', u ? u.week : null);
    applyQuotaItem(els.qMonth, '月', u ? u.month : null);

    const t = snap.today;
    if (t) {
      const cost = (Number(t.costUsd) || 0).toFixed(2);
      const req = Number(t.requests) || 0;
      els.billLine.textContent = '今日已用 $ ' + cost + ' (UTC)';
      els.billLine.title = 'UTC ' + (t.day || '') + ' · ' + req + ' 次请求';
    } else {
      els.billLine.textContent = snap.hasKey ? '今日账单获取失败' : '未读取到 OpenCode 密钥';
    }

    const ws = snap.workstation || { activeCount: 0, slotCount: 6, idleCount: 6, occupied: [], ok: false };
    const occupiedMap = renderWorkstation(ws);
    const handledByEvent = handleWorkflowEvent(snap.latestEvent);
    detectWorkstationEvents(ws, occupiedMap, handledByEvent);
  }

  /* ---------------------------------------------------------------- */
  /* 气泡模式                                                          */
  /* ---------------------------------------------------------------- */

  function clearNoticeMode() {
    clearTimeout(noticeTimer);
    noticeTimer = null;
    clearTimeout(noticeCopyTimer);
    noticeCopyTimer = null;
    noticeMode = false;
    lastNoticeCopyText = '';
    els.bubblePop.classList.remove('adaptive-mode');
    els.frontNotice.classList.add('hidden');
    if (els.noticeActions) els.noticeActions.classList.add('hidden');
    els.frontQuota.classList.remove('hidden');
    els.bubbleCard.title = '点击翻面查看小助手 / 额度';
  }

  function copyCurrentNotice() {
    if (!lastNoticeCopyText) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lastNoticeCopyText).catch(() => {});
    }
    playSfx(els.sfxOrb, 0.45);
    if (els.btnNoticeCopy) {
      els.btnNoticeCopy.textContent = '✓ 已复制';
      els.btnNoticeCopy.classList.add('copied');
      clearTimeout(noticeCopyTimer);
      noticeCopyTimer = setTimeout(() => {
        if (els.btnNoticeCopy) {
          els.btnNoticeCopy.textContent = '复制内容';
          els.btnNoticeCopy.classList.remove('copied');
        }
      }, 1800);
    }
    armNoticeAutoClose(10000);
  }

  function armNoticeAutoClose(ms) {
    clearTimeout(noticeTimer);
    noticeTimer = null;
    if (!noticeMode || noticeHovering) return;
    noticeTimer = setTimeout(() => {
      noticeTimer = null;
      if (noticeMode && !noticeHovering) setBubbleOpen(false);
    }, ms);
  }

  function showNotice({ agents = [], useWorkAvatar = false, tag = '', tagTone = 'start', text = '', sub = '', durationMs = 15000 }) {
    if (boardOpen) return;
    clearTimeout(noticeTimer);
    noticeMode = true;
    flipped = false;
    els.bubbleCard.classList.remove('is-flipped');
    els.frontQuota.classList.add('hidden');
    els.frontNotice.classList.remove('hidden');

    const agentList = Array.isArray(agents) ? agents.filter(Boolean).slice(0, 3) : [];
    if (els.noticeAvatars) {
      els.noticeAvatars.textContent = '';
      for (const ag of agentList) {
        const img = document.createElement('img');
        img.className = 'b-notice-av';
        img.src = (useWorkAvatar && ag.workAvatar) ? ag.workAvatar : ag.avatar;
        img.alt = ag.name || '';
        img.draggable = false;
        els.noticeAvatars.appendChild(img);
      }
    }

    if (tag) {
      els.noticeTag.textContent = tag;
      els.noticeTag.classList.toggle('done', tagTone === 'done');
      els.noticeTag.classList.toggle('blocked', tagTone === 'blocked');
      els.noticeTag.classList.toggle('lead', tagTone === 'lead');
      els.noticeTag.classList.remove('hidden');
    } else {
      els.noticeTag.classList.add('hidden');
    }

    if (els.noticeHead) {
      els.noticeHead.classList.toggle('hidden', agentList.length === 0 && !tag);
    }

    els.noticeText.textContent = text;
    if (sub) {
      els.noticeSub.textContent = sub;
      els.noticeSub.classList.remove('hidden');
      els.frontNotice.classList.add('has-sub');
    } else {
      els.noticeSub.classList.add('hidden');
      els.frontNotice.classList.remove('has-sub');
    }

    // 自适应漫画气泡模式：长回执/工作流播报自动撑开完整展示，短闲聊保持精致小椭圆
    const isRichReceipt = Boolean(sub) || String(text || '').length > 26 || (tag && (tagTone === 'start' || tagTone === 'done' || tagTone === 'blocked'));
    els.bubblePop.classList.toggle('adaptive-mode', isRichReceipt);
    lastNoticeCopyText = [tag ? `【${tag}】` : '', text, sub].filter(Boolean).join('\n');
    if (els.noticeActions) {
      els.noticeActions.classList.toggle('hidden', !isRichReceipt);
    }
    if (els.btnNoticeCopy) {
      els.btnNoticeCopy.textContent = '复制内容';
      els.btnNoticeCopy.classList.remove('copied');
    }
    els.bubbleCard.title = isRichReceipt ? '点击气泡一键复制完整内容' : '点击复制这条消息';

    bubbleOpen = true;
    els.bubblePop.classList.add('open');
    els.bubblePop.setAttribute('aria-hidden', 'false');
    armNoticeAutoClose(durationMs);
  }

  function setBubbleOpen(open) {
    clearTimeout(noticeTimer);
    noticeTimer = null;
    bubbleOpen = Boolean(open);
    els.bubblePop.classList.toggle('open', bubbleOpen);
    els.bubblePop.setAttribute('aria-hidden', bubbleOpen ? 'false' : 'true');
    if (bubbleOpen) {
      clearNoticeMode();
      refreshUsage();
    } else {
      setTimeout(() => {
        if (!bubbleOpen) {
          clearNoticeMode();
          flipped = false;
          els.bubbleCard.classList.remove('is-flipped');
        }
      }, 280);
    }
  }

  function toggleFlip() {
    if (!bubbleOpen) return;
    if (noticeMode) {
      // 点击新消息气泡不再消掉变额度，改为一键复制内容并延长停留
      copyCurrentNotice();
      return;
    }
    flipped = !flipped;
    els.bubbleCard.classList.toggle('is-flipped', flipped);
    playSfx(els.sfxBubbleFlip, 0.6);
    refreshUsage();
  }

  /* ---------------------------------------------------------------- */
  /* 随机事件与摸头                                                     */
  /* ---------------------------------------------------------------- */

  function pickRandomQuote() {
    const pool = IDLE_QUOTES.map((text) => ({ text, agents: [], tag: '', tagTone: 'start', useWorkAvatar: false }));
    // 融入人设语料库中星星与 6 位小助手的性格闲聊（自动附带对应头像与名牌）
    for (const ag of [LEAD_AGENT, ...WORKERS]) {
      const idleArr = ag && ag.lines && Array.isArray(ag.lines.idle) ? ag.lines.idle : [];
      const isLead = ag.slot === 'lead';
      for (const ln of idleArr) {
        pool.push({
          text: ln,
          agents: [ag],
          tag: isLead ? `${ag.name} ✦` : ag.name,
          tagTone: isLead ? 'lead' : 'start',
          useWorkAvatar: false,
        });
      }
    }
    const ws = lastSnapshot && lastSnapshot.workstation;
    const stats = lastBoardData && lastBoardData.workerStats;
    if (ws && ws.ok) {
      const occ = Array.isArray(ws.occupied) ? ws.occupied : [];
      if (occ.length > 0) {
        const busyOne = occ[Math.floor(Math.random() * occ.length)];
        const name = slotLabel(busyOne.slot);
        pool.push({
          text: '嘘… ' + name + '正在认真处理「' + (busyOne.task || '新任务') + '」，别打扰她~',
          agents: resolveAgents(busyOne.slot),
          tag: name + ' 干活中',
          tagTone: 'start',
          useWorkAvatar: true,
        });
        pool.push({
          text: '有 ' + occ.length + ' 位小助手正在奋力干活，我先帮团长监工~',
          agents: [LEAD_AGENT],
          tag: LEAD_AGENT.name + ' ✦',
          tagTone: 'lead',
          useWorkAvatar: true,
        });
      } else {
        pool.push({ text: '6 位小助手排排坐全在摸鱼中~ 团长不给她们找点活吗？', agents: [LEAD_AGENT], tag: LEAD_AGENT.name + ' ✦', tagTone: 'lead', useWorkAvatar: false });
      }
    }
    if (stats) {
      const slackers = WORKERS.filter((w) => !((stats[w.slot] && stats[w.slot].done) > 0));
      if (slackers.length > 0) {
        const names = slackers.slice(0, 2).map((w) => w.name).join('和');
        pool.push({
          text: '偷偷告诉你，' + names + '今天一直在摸鱼，一颗星还没拿到呢~',
          agents: slackers.slice(0, 2),
          tag: names,
          tagTone: 'blocked',
          useWorkAvatar: false,
        });
      }
      const sorted = WORKERS.slice().sort((a, b) => ((stats[b.slot]?.done || 0) - (stats[a.slot]?.done || 0)));
      const topW = sorted[0];
      const topDone = stats[topW.slot]?.done || 0;
      if (topDone >= 2) {
        pool.push({
          text: topW.name + '今天已经拿了 ' + topDone + ' 颗星啦，真勤快呀~',
          agents: [topW],
          tag: topW.name + ' ★' + topDone,
          tagTone: 'done',
          useWorkAvatar: false,
        });
      }
    }
    const t = lastSnapshot && lastSnapshot.today;
    if (t && Number.isFinite(Number(t.costUsd))) {
      pool.push({ text: '今天才花了 $' + Number(t.costUsd).toFixed(2) + '，OpenCode Go 额度很充裕哦~', agents: [], tag: '', tagTone: 'start', useWorkAvatar: false });
    }
    let idx = Math.floor(Math.random() * pool.length);
    if (idx === lastQuoteIdx && pool.length > 1) idx = (idx + 1) % pool.length;
    lastQuoteIdx = idx;
    return pool[idx];
  }

  function scheduleNextRandomEvent() {
    clearTimeout(randomTimer);
    const delay = RANDOM_MIN_MS + Math.floor(Math.random() * (RANDOM_MAX_MS - RANDOM_MIN_MS));
    randomTimer = setTimeout(() => {
      if (!bubbleOpen && !boardOpen && !drag) {
        playSfx(els.sfxBubbleOpen, 0.45);
        const picked = pickRandomQuote();
        showNotice({ ...picked, durationMs: 6500 });
      }
      scheduleNextRandomEvent();
    }, delay);
  }

  function squishWhale() {
    clearTimeout(squishTimer);
    els.whale.classList.remove('squish');
    void els.whale.offsetWidth;
    els.whale.classList.add('squish');
    squishTimer = setTimeout(() => els.whale.classList.remove('squish'), 250);
  }

  function spawnPetParticles() {
    els.petParticles.textContent = '';
    const configs = [
      { left: 26, top: 24, dx: -16, delay: 0, rot0: -18, rot1: -4, rot2: 12 },
      { left: 74, top: 12, dx: 6, delay: 90, rot0: -8, rot1: 10, rot2: 20 },
      { left: 118, top: 26, dx: 18, delay: 170, rot0: 8, rot1: -6, rot2: -16 },
      { left: 54, top: 30, dx: -8, delay: 260, rot0: -12, rot1: 6, rot2: 18 },
    ];
    configs.forEach((cfg, i) => {
      const node = document.createElement('div');
      node.className = 'pet-particle';
      node.style.left = cfg.left + 'px';
      node.style.top = cfg.top + 'px';
      node.style.animationDelay = cfg.delay + 'ms';
      node.style.setProperty('--dx', cfg.dx + 'px');
      node.style.setProperty('--rot0', cfg.rot0 + 'deg');
      node.style.setProperty('--rot1', cfg.rot1 + 'deg');
      node.style.setProperty('--rot2', cfg.rot2 + 'deg');
      node.innerHTML = PARTICLE_SVGS[i % PARTICLE_SVGS.length];
      els.petParticles.appendChild(node);
    });
  }

  function startPetting() {
    clearTimeout(petTimer);
    els.whale.classList.remove('petting');
    void els.whale.offsetWidth;
    els.whale.classList.add('petting');
    spawnPetParticles();
    playSfx(els.sfxBubbleOpen, 0.65);

    if (!boardOpen && (!bubbleOpen || noticeMode)) {
      let idx = Math.floor(Math.random() * PET_QUOTES.length);
      if (idx === lastPetIdx && PET_QUOTES.length > 1) idx = (idx + 1) % PET_QUOTES.length;
      lastPetIdx = idx;
      showNotice({ text: PET_QUOTES[idx], durationMs: 4200 });
    }

    petTimer = setTimeout(() => {
      petTimer = null;
      els.whale.classList.remove('petting');
      els.petParticles.textContent = '';
    }, 1450);
  }

  /* ---------------------------------------------------------------- */
  /* 数据轮询                                                          */
  /* ---------------------------------------------------------------- */

  async function refreshUsage() {
    if (refreshing || !api) return;
    refreshing = true;
    try {
      const snap = await api.getSnapshot();
      applySnapshot(snap);
    } catch {} finally {
      refreshing = false;
    }
  }

  async function pollWorkstationOnly() {
    if (!api || typeof api.getWorkstation !== 'function') return;
    try {
      const res = await api.getWorkstation();
      if (!res) return;
      const ws = res.workstation || res;
      if (lastSnapshot) lastSnapshot.workstation = ws;
      const occupiedMap = renderWorkstation(ws);
      const handledByEvent = handleWorkflowEvent(res.latestEvent);
      detectWorkstationEvents(ws, occupiedMap, handledByEvent);
    } catch {}
  }

  /* ---------------------------------------------------------------- */
  /* 事件绑定                                                          */
  /* ---------------------------------------------------------------- */

  els.btnBoard.addEventListener('click', (e) => {
    e.stopPropagation();
    setBoardOpen(!boardOpen);
  });

  els.tabWorkers.addEventListener('click', () => setBoardTab('workers'));
  els.tabTodos.addEventListener('click', () => setBoardTab('todos'));
  els.tabRelease.addEventListener('click', () => setBoardTab('release'));
  els.tabBrief.addEventListener('click', () => setBoardTab('brief'));
  if (els.relTeamToggle) {
    els.relTeamToggle.addEventListener('click', () => {
      relTeamExpanded = !relTeamExpanded;
      if (lastBoardData) renderBoard(lastBoardData);
    });
  }
  if (els.bfHistToggle) {
    els.bfHistToggle.addEventListener('click', () => {
      bfHistExpanded = !bfHistExpanded;
      if (lastBoardData) renderBoard(lastBoardData);
    });
  }
  if (els.bfDoneCard) {
    els.bfDoneCard.addEventListener('click', () => {
      bfHistExpanded = true;
      if (lastBoardData) renderBoard(lastBoardData);
      if (els.bfHistSec) els.bfHistSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }
  if (els.bfHistAllBtn) {
    els.bfHistAllBtn.addEventListener('click', () => {
      if (window.whale && window.whale.openHistoryDetail) {
        window.whale.openHistoryDetail('all');
      }
    });
  }
  if (els.btnCopyRelease) {
    els.btnCopyRelease.addEventListener('click', () => {
      copyWithFlash(latestReleaseCopyCmd, els.btnCopyRelease, latestReleaseBtnLabel);
    });
  }
  if (els.btnBoardScale) {
    els.btnBoardScale.addEventListener('click', async () => {
      if (!api || typeof api.setSetting !== 'function') return;
      const next = settings.boardScale === 'large' ? 'normal' : 'large';
      playSfx(els.sfxBubbleFlip, 0.5);
      const updated = await api.setSetting('boardScale', next);
      applySettings(updated);
    });
  }
  els.btnSessionMode.addEventListener('click', () => {
    fullSessionMode = !fullSessionMode;
    if (lastBoardData) renderBoard(lastBoardData);
  });
  els.btnBoardClose.addEventListener('click', () => setBoardOpen(false));
  els.btnBoardRefresh.addEventListener('click', () => refreshBoard(true));

  els.whale.addEventListener('click', (e) => {
    if (e.target.closest('#btnBoard')) return;
    clearTimeout(singleClickTimer);
    singleClickTimer = null;
    if (e.detail > 1) return;
    singleClickTimer = setTimeout(() => {
      singleClickTimer = null;
      if (boardOpen) {
        setBoardOpen(false);
        return;
      }
      squishWhale();
      playSfx(bubbleOpen ? els.sfxBubbleFlip : els.sfxBubbleOpen, 0.65);
      if (bubbleOpen && noticeMode) setBubbleOpen(false);
      else setBubbleOpen(!bubbleOpen);
    }, 190);
  });

  els.whale.addEventListener('dblclick', (e) => {
    if (e.target.closest('#btnBoard')) return;
    e.preventDefault();
    clearTimeout(singleClickTimer);
    singleClickTimer = null;
    startPetting();
  });

  els.whale.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    clearTimeout(singleClickTimer);
    singleClickTimer = null;
    if (api) api.showMenu();
  });

  els.bubbleCard.addEventListener('pointerenter', () => {
    if (!bubbleOpen || !noticeMode) return;
    noticeHovering = true;
    clearTimeout(noticeTimer);
    noticeTimer = null;
  });

  els.bubbleCard.addEventListener('pointerleave', () => {
    if (!noticeHovering) return;
    noticeHovering = false;
    if (bubbleOpen && noticeMode) armNoticeAutoClose(4000);
  });

  if (els.btnNoticeCopy) {
    els.btnNoticeCopy.addEventListener('click', (e) => {
      e.stopPropagation();
      copyCurrentNotice();
    });
  }
  if (els.btnNoticeBoard) {
    els.btnNoticeBoard.addEventListener('click', (e) => {
      e.stopPropagation();
      setBubbleOpen(false);
      setBoardOpen(true);
    });
  }
  if (els.btnNoticeClose) {
    els.btnNoticeClose.addEventListener('click', (e) => {
      e.stopPropagation();
      playSfx(els.sfxBubbleFlip, 0.45);
      setBubbleOpen(false);
    });
  }

  els.bubbleCard.addEventListener('click', (e) => {
    if (!bubbleOpen) return;
    if (e.target.closest('#noticeActions')) return;
    if (noticeMode && (e.target.closest('#frontNotice') || e.target.closest('.bubble-hit'))) {
      copyCurrentNotice();
      return;
    }
    if (!e.target.closest('.bubble-hit')) return;
    toggleFlip();
  });

  els.bubbleCard.addEventListener('contextmenu', (e) => {
    if (!bubbleOpen) return;
    e.preventDefault();
    if (api) api.showMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (boardOpen) setBoardOpen(false);
      else if (bubbleOpen) setBubbleOpen(false);
    }
  });

  /* ---------------------------------------------------------------- */
  /* 拖拽移动                                                          */
  /* ---------------------------------------------------------------- */

  els.whale.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('#btnBoard')) return;
    drag = { sx: e.clientX, sy: e.clientY, pointerId: e.pointerId, moved: false };
    try { els.whale.setPointerCapture(e.pointerId); } catch {}
    setIgnore(false);
    api.dragStart();
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = Math.abs(e.clientX - drag.sx);
    const dy = Math.abs(e.clientY - drag.sy);
    if (!drag.moved && dx + dy < 4) return;
    drag.moved = true;
    api.dragMove();
  });

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.pointerId)) return;
    const d = drag;
    drag = null;
    if (d.moved) {
      suppressClickUntil = Date.now() + 260;
      api.dragEnd();
    }
  }

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', () => {
    if (drag) endDrag({ pointerId: drag.pointerId });
  });

  window.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  /* ---------------------------------------------------------------- */
  /* 启动                                                              */
  /* ---------------------------------------------------------------- */

  if (api) {
    api.onSettings(applySettings);
    api.onSnapshot(applySnapshot);
    api.onBoardToggle(() => setBoardOpen(!boardOpen));
  }

  (async () => {
    try {
      if (api) applySettings(await api.getSettings());
    } catch {}
    await refreshUsage();
    setInterval(refreshUsage, USAGE_POLL_MS);
    setInterval(pollWorkstationOnly, WS_POLL_MS);
    scheduleNextRandomEvent();
  })();
})();
