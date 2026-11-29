/**
 * PC 悬浮小窗：战斗卡（上）+ 附近（小地图 + 列表，下）。
 *
 * 交互（2026-11-08 定稿，2026-11-29 R12 扩成双块）：
 * - 主交互是「收起 / 展开」：收起后只剩一条状态条，点「展开」再回来；
 * - 主题可切明 / 暗，默认暗色，选择会记住；
 * - 「鼠标不挡点击」属于高级选项，放在工具箱「附近」页里，不占小窗按钮；
 *   打开后点击会落到游戏里，按 Ctrl+Alt+O 恢复。
 * - 战斗 / 附近两块各自跟 `showBattle` / `showNearby` 显隐；都关时给一句提示。
 *   内容口径与手机悬浮面板一致（docs/手机悬浮窗-面板规格.md），不另起一套。
 */
'use strict';

const KIND_COLOR = {
  pollution: '#7c3aed', shiny: '#f59e0b', colorful: '#ec4899',
  big: '#0ea5e9', small: '#0ea5e9', high: '#059669', low: '#059669',
};
const KIND_PRIORITY = ['pollution', 'shiny', 'colorful', 'big', 'small', 'high', 'low'];
const KIND_LABEL = {
  colorful: '炫彩', shiny: '异色', pollution: '污染',
  big: '大块头', small: '小不点', high: '婉转声', low: '粗嗓门',
};
const TARGET_KINDS = new Set(['colorful', 'shiny', 'pollution']);
/** 列表最多渲染 24 条（与移动端 MAX_ROWS 一致，超出的在框内滚动） */
const MAX_ROWS = 24;
const VIEW_METERS = 300; // 横向 300m（半径 150m），120m 圈完整可见
const THEME_KEY = 'roco.overlayTheme';
const COLLAPSED_KEY = 'roco.overlayCollapsed';

const state = {
  payload: null,
  calibration: null,
  image: null,
  theme: 'dark',
  collapsed: false,
};

const statusEl = document.getElementById('status');
const battleEl = document.getElementById('battle');
const battleRow1 = document.getElementById('battle-row1');
const battleRow2 = document.getElementById('battle-row2');
const battleEmpty = document.getElementById('battle-empty');
const nearbyEl = document.getElementById('nearby');
const nearbyTitle = document.getElementById('nearby-title');
const estimatedEl = document.getElementById('estimated');
const panelsOffEl = document.getElementById('panels-off');
const listEl = document.getElementById('list');
const emptyEl = document.getElementById('empty');
const emptyMainEl = document.getElementById('empty-main');
const emptyHintEl = document.getElementById('empty-hint');
const nearbyFootEl = document.getElementById('nearby-foot');
const sceneEl = document.getElementById('scene');
const updatedEl = document.getElementById('updated');
const mapHintEl = document.getElementById('map-hint');
const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const headerEl = document.querySelector('header');
const mainEl = document.querySelector('main');
const footerEl = document.querySelector('footer');

const colorOf = (kinds) => {
  for (const kind of KIND_PRIORITY) if (kinds.includes(kind)) return KIND_COLOR[kind];
  return '#64748b';
};
const labelsOf = (kinds) => kinds.map((kind) => KIND_LABEL[kind] || kind).join('·');

/** 百分位：只截断不四舍五入（12.38 → 12.3），与移动端 pctText 一致。 */
function pctText(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  const truncated = Math.trunc(value * 10) / 10;
  return `${truncated.toFixed(1)}%`;
}

/** 声音：直接给分贝（列表带 +，战斗卡不带 +，与移动端两处口径一致）。 */
function voiceText(value, plus) {
  if (value == null || !Number.isFinite(value)) return '';
  const db = Math.round(value);
  return `${plus && db > 0 ? '+' : ''}${db}dB`;
}

/** 面板显隐：缺字段按开（旧主进程 / 旧 payload），两块都关时由页面给提示。 */
function panelFlags(payload) {
  return {
    battle: !payload || payload.showBattle !== false,
    nearby: !payload || payload.showNearby !== false,
  };
}

function setStatus() {
  const payload = state.payload;
  const nearbyCount = payload ? (payload.total ?? payload.pets?.length ?? 0) : 0;
  const rare = payload ? (payload.rareTotal ?? (payload.pets || []).filter((pet) => pet.rare).length) : 0;
  if (!payload) {
    statusEl.textContent = state.collapsed ? '附近 · 等待采集' : '等待采集数据…';
    return;
  }
  if (state.collapsed) {
    statusEl.innerHTML = `<b>${payload.capturing ? '采集中' : '已停止'}</b> · ${nearbyCount} 只 · 稀有 ${rare}`;
    return;
  }
  const key = payload.hasKey ? '已接通' : '等待登录';
  statusEl.innerHTML = `<b>${payload.capturing ? '采集中' : '已停止'}</b> · ${key} · 附近 ${nearbyCount} 只`;
}

function chip(text, className) {
  const el = document.createElement('span');
  el.className = className ? `chip ${className}` : 'chip';
  el.textContent = text;
  return el;
}

/**
 * 战斗卡：与移动端 `battleOverlayFields` 同一套字段 / 顺序 / 占位。
 * 第一排 名字 / 性别 / 等级 / 性格 / 声音，第二排 身高 / 体重；命中目标追加一枚红标。
 */
function renderBattle(payload, show) {
  battleEl.hidden = !show;
  if (!show) return;
  battleRow1.textContent = '';
  battleRow2.textContent = '';
  const battle = payload?.battle ?? null;
  battleEmpty.hidden = battle != null;
  if (!battle) return;

  battleRow1.append(chip(battle.name || battle.guardName || '守卫', 'primary'));
  if (battle.gender) battleRow1.append(chip(battle.gender === '公' ? '♂' : '♀'));
  battleRow1.append(chip(`${battle.level}级`));
  battleRow1.append(chip(battle.nature || '性格 --'));
  battleRow1.append(chip(
    battle.voiceDb == null ? '声音 --' : voiceText(battle.voiceDb, false),
    battle.voiceDb != null && (battle.voiceDb >= 96 || battle.voiceDb <= -96) ? 'hot' : '',
  ));

  if (battle.heightM != null) {
    battleRow2.append(chip(`${battle.heightM.toFixed(2)}m${battle.heightPct != null ? `（${battle.heightPct}%）` : ''}`));
  }
  if (battle.weightKg != null) {
    const bodyKinds = battle.bodyKinds || [];
    battleRow2.append(chip(
      `${battle.weightKg.toFixed(2)}kg${battle.weightPct != null ? `（${battle.weightPct}%）` : ''}`,
      bodyKinds.length > 0 ? 'hot' : '',
    ));
  }
  if (battle.hitTarget) battleRow1.append(chip('命中目标', 'hit'));
}

/** 列表卡片底色档位：与移动端 toneOf 同一优先级。 */
function toneOf(pet) {
  const kinds = pet.kinds || [];
  if (pet.alert) return 'demand';
  if (kinds.includes('colorful')) return 'colorful';
  if (kinds.includes('shiny')) return 'shiny';
  if (kinds.includes('pollution')) return 'pollution';
  if (pet.rare) return 'rare';
  return 'normal';
}

function tag(text, className) {
  const el = document.createElement('span');
  el.className = `tag ${className}`;
  el.textContent = text;
  return el;
}

/** 列表标签：需求 / 稀有 / 炫彩 / 异色 / 污染 / 大块头 / 小不点（移动端同一批标识）。 */
function tagsOf(pet) {
  const kinds = pet.kinds || [];
  const out = [];
  if (pet.alert) out.push(tag('需求', 'tag-demand'));
  if (pet.rare) out.push(tag('稀有', 'tag-rare'));
  for (const kind of kinds) {
    if (!TARGET_KINDS.has(kind)) continue;
    out.push(tag(KIND_LABEL[kind] || kind, `tag-${kind}`));
  }
  if (kinds.includes('big')) out.push(tag('大块头', 'tag-body'));
  if (kinds.includes('small')) out.push(tag('小不点', 'tag-body'));
  return out;
}

function renderList(payload) {
  listEl.textContent = '';
  const pets = payload?.pets || [];
  if (pets.length === 0) {
    emptyEl.hidden = false;
    const waiting = payload != null && !payload.hasKey && (payload.total ?? 0) === 0;
    emptyMainEl.textContent = payload == null
      ? '等待采集数据…'
      : waiting ? '登录后显示附近精灵' : '附近暂时没有精灵';
    emptyHintEl.textContent = payload == null || waiting ? '' : '进入野外后自动出现';
    return;
  }
  emptyEl.hidden = true;
  for (const pet of pets.slice(0, MAX_ROWS)) {
    const li = document.createElement('li');
    li.className = `tone-${toneOf(pet)}${pet.alert ? ' alert' : ''}`;

    const line1 = document.createElement('div');
    line1.className = 'line1';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = pet.name;
    line1.append(name);
    if (pet.level > 0) {
      const lv = document.createElement('span');
      lv.className = 'lv';
      lv.textContent = `Lv${pet.level}`;
      line1.append(lv);
    }
    const tags = tagsOf(pet);
    if (tags.length) {
      const box = document.createElement('span');
      box.className = 'tags';
      box.append(...tags);
      line1.append(box);
    }
    const dist = document.createElement('span');
    dist.className = 'dist';
    dist.textContent = `${pet.bearingArrow ? `${pet.bearingArrow} ` : ''}${pet.distanceM == null ? '—' : `${Math.round(pet.distanceM)}m`}`;
    line1.append(dist);

    // 第二行：高 / 重 / 声音（移动端 metaTextLine2 同口径，没有数据整段省略）
    const line2 = document.createElement('div');
    line2.className = 'line2';
    const parts = [];
    if (pet.heightPct != null) parts.push(`高:${pctText(pet.heightPct)}`);
    if (pet.weightPct != null) parts.push(`重:${pctText(pet.weightPct)}`);
    const voice = voiceText(pet.voiceDb, true);
    if (voice) parts.push(voice);
    for (const part of parts) {
      const span = document.createElement('span');
      span.textContent = part;
      line2.append(span);
    }

    li.append(line1, line2);
    listEl.append(li);
  }
}

function renderNearby(payload, show) {
  nearbyEl.hidden = !show;
  if (!show) return;
  const pets = payload?.pets || [];
  const total = payload?.total ?? pets.length;
  const rare = payload?.rareTotal ?? pets.filter((pet) => pet.rare).length;
  nearbyTitle.textContent = `附近 ${total} · 稀有 ${rare}`;
  estimatedEl.hidden = !payload?.selfEstimated;
  renderList(payload);

  const shown = Math.min(pets.length, MAX_ROWS);
  const hidden = Math.max(0, total - shown);
  if (payload?.paused) {
    nearbyFootEl.hidden = false;
    nearbyFootEl.textContent = '已暂停 · 采集未在刷新';
  } else if (hidden > 0) {
    nearbyFootEl.hidden = false;
    nearbyFootEl.textContent = `还有 ${hidden} 只未显示`;
  } else {
    nearbyFootEl.hidden = true;
    nearbyFootEl.textContent = '';
  }
}

function worldToPixel(point) {
  const cal = state.calibration;
  return {
    px: ((point.x - cal.origin_x) / cal.side_units) * cal.declared_width,
    py: ((point.y - cal.origin_y) / cal.side_units) * cal.declared_height,
  };
}

function drawSelf(heading) {
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  ctx.save();
  ctx.translate(cx, cy);
  // heading：0 = 正北、顺时针（度）；地图 y 轴向下，旋转后三角形尖端指朝向
  if (Number.isFinite(heading)) ctx.rotate((heading * Math.PI) / 180);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(-5, 5);
  ctx.lineTo(0, 2);
  ctx.lineTo(5, 5);
  ctx.closePath();
  ctx.fillStyle = '#0ea5e9';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function drawMap() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (state.collapsed) return;
  const payload = state.payload;
  if (!payload) return;
  const flags = panelFlags(payload);
  if (!flags.nearby) return;
  const cal = state.calibration;
  if (!cal) {
    mapHintEl.textContent = '无坐标';
    return;
  }
  const points = (payload.mapPets && payload.mapPets.length > 0 ? payload.mapPets : payload.pets) || [];
  const self = payload.self && Number.isFinite(payload.self.x) ? payload.self : null;
  const center = self || points.find((pet) => Number.isFinite(pet.x)) || null;
  if (!center) {
    mapHintEl.textContent = '无坐标';
    return;
  }
  const metersPerPx = cal.side_units / 100 / cal.declared_width;
  const viewPx = VIEW_METERS / metersPerPx;
  const scale = canvas.width / viewPx;
  const centerPixel = worldToPixel(center);
  const toScreen = (point) => {
    const pixel = worldToPixel(point);
    return {
      x: (pixel.px - centerPixel.px) * scale + canvas.width / 2,
      y: (pixel.py - centerPixel.py) * scale + canvas.height / 2,
    };
  };

  if (state.image && state.image.complete) {
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(
      state.image,
      centerPixel.px - viewPx / 2, centerPixel.py - viewPx / 2, viewPx, viewPx,
      0, 0, canvas.width, canvas.height,
    );
    ctx.restore();
  } else {
    // 没有底图时画一层淡网格，至少能看清点位相对方位
    ctx.fillStyle = state.theme === 'light' ? '#e2e8f0' : '#1e293b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = state.theme === 'light' ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let offset = 25; offset < canvas.width; offset += 25) {
      ctx.beginPath(); ctx.moveTo(offset, 0); ctx.lineTo(offset, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, offset); ctx.lineTo(canvas.width, offset); ctx.stroke();
    }
  }

  // 120m 距离圈：深色垫底 + 白线，亮色地图上也看得清
  const ringRadius = (120 / metersPerPx) * scale;
  ctx.beginPath();
  ctx.strokeStyle = state.theme === 'light' ? 'rgba(15,23,42,0.35)' : 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3;
  ctx.arc(canvas.width / 2, canvas.height / 2, ringRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 1.3;
  ctx.arc(canvas.width / 2, canvas.height / 2, ringRadius, 0, Math.PI * 2);
  ctx.stroke();

  for (const pet of points) {
    if (!Number.isFinite(pet.x) || !Number.isFinite(pet.y)) continue;
    const point = toScreen(pet);
    if (point.x < -8 || point.y < -8 || point.x > canvas.width + 8 || point.y > canvas.height + 8) continue;
    ctx.beginPath();
    ctx.fillStyle = colorOf(pet.kinds || []);
    ctx.arc(point.x, point.y, pet.rare ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    if (pet.alert) {
      ctx.beginPath();
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 1.6;
      ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawSelf(payload.selfHeading);
  mapHintEl.textContent = `≈${VIEW_METERS / 2}m`;
}

/** 展开态窗口高度跟随内容：内容变短（例如只开战斗）不留大片空白。 */
let lastReportedHeight = 0;
function reportContentHeight() {
  if (state.collapsed || !headerEl || !mainEl || !footerEl) return;
  const height = Math.ceil(headerEl.getBoundingClientRect().height
    + mainEl.getBoundingClientRect().height
    + footerEl.getBoundingClientRect().height);
  if (height <= 0 || Math.abs(height - lastReportedHeight) < 2) return;
  lastReportedHeight = height;
  window.rocoOverlay?.setContentHeight?.(height);
}

function render() {
  const payload = state.payload;
  const flags = panelFlags(payload);
  setStatus();
  renderBattle(payload, flags.battle);
  renderNearby(payload, flags.nearby);
  panelsOffEl.hidden = flags.battle || flags.nearby;
  drawMap();
  sceneEl.textContent = payload?.paused
    ? '已暂停 · 采集未在刷新'
    : flags.nearby && payload?.scene ? `场景 ${payload.scene}` : '';
  updatedEl.textContent = payload?.updatedAt ? `更新 ${new Date(payload.updatedAt).toLocaleTimeString('zh-CN', { hour12: false })}` : '';
  requestAnimationFrame(reportContentHeight);
}

function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.body.dataset.theme = state.theme;
  try {
    window.localStorage.setItem(THEME_KEY, state.theme);
  } catch {
    /* 忽略 */
  }
  window.rocoOverlay?.setTheme?.(state.theme);
  drawMap();
}

function applyCollapsed(collapsed) {
  state.collapsed = Boolean(collapsed);
  document.body.classList.toggle('collapsed', state.collapsed);
  try {
    window.localStorage.setItem(COLLAPSED_KEY, state.collapsed ? '1' : '0');
  } catch {
    /* 忽略 */
  }
  window.rocoOverlay?.setCollapsed?.(state.collapsed);
  render();
}

async function boot() {
  let savedTheme = 'dark';
  let savedCollapsed = false;
  try {
    savedTheme = window.localStorage.getItem(THEME_KEY) || 'dark';
    savedCollapsed = window.localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    /* 忽略 */
  }
  applyTheme(savedTheme);
  applyCollapsed(savedCollapsed);

  try {
    const response = await fetch('/maps/maps.json');
    if (response.ok) {
      const raw = await response.json();
      state.calibration = raw.maps['10003'] || null;
    }
  } catch {
    /* 没有地图时只画列表 */
  }
  if (state.calibration) {
    state.image = new Image();
    state.image.onload = () => drawMap();
    state.image.src = `/maps/${state.calibration.image}`;
  }

  window.rocoOverlay?.onPayload((text) => {
    try {
      state.payload = text ? JSON.parse(text) : null;
    } catch {
      state.payload = null;
    }
    render();
  });
  const initial = await window.rocoOverlay?.getPayload();
  if (initial) {
    try {
      state.payload = JSON.parse(initial);
    } catch {
      state.payload = null;
    }
  }
  render();
}

document.getElementById('collapse').addEventListener('click', () => applyCollapsed(true));
document.getElementById('expand').addEventListener('click', () => applyCollapsed(false));
document.getElementById('theme').addEventListener('click', () => applyTheme(state.theme === 'light' ? 'dark' : 'light'));
document.getElementById('close').addEventListener('click', () => window.rocoOverlay?.hide());

window.rocoOverlay?.onClickThrough?.((flag) => {
  // 高级选项：打开后由主进程设置点击穿透，这里只更新标题提示
  document.body.dataset.clickThrough = flag ? '1' : '0';
  document.getElementById('status').title = flag ? '鼠标不挡点击已开启：Ctrl+Alt+O 恢复' : '';
});

boot();
