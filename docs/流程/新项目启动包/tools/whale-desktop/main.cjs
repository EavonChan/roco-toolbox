'use strict';

const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const usage = require('./usage.cjs');
const historyArchive = require('./history.cjs');

const WIN_W = 560;
const WIN_H = 760;
const EDGE_MARGIN = 6;

let win = null;
let tray = null;
let isQuitting = false;
let boardOpen = false;
let dragOrigin = null;
let saveTimer = null;
let lastIgnoreMouse = null;

let settings = { muted: false, pinned: true, side: 'right', boardScale: 'normal', x: null, y: null };

function curSize() {
  return { w: WIN_W, h: WIN_H };
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

/* ------------------------------------------------------------------ */
/* 设置持久化（userData/settings.json）                                 */
/* ------------------------------------------------------------------ */

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    if (parsed && typeof parsed === 'object') settings = { ...settings, ...parsed };
  } catch {}
  settings.muted = Boolean(settings.muted);
  settings.pinned = settings.pinned !== false;
  settings.side = settings.side === 'left' ? 'left' : 'right';
  settings.boardScale = settings.boardScale === 'large' ? 'large' : 'normal';
  if (!Number.isFinite(settings.x)) settings.x = null;
  if (!Number.isFinite(settings.y)) settings.y = null;
}

function writeSettingsNow() {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  } catch {}
}

function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeSettingsNow, 150);
}

function publicSettings() {
  return {
    muted: settings.muted,
    pinned: settings.pinned,
    side: settings.side,
    boardScale: settings.boardScale,
  };
}

function pushSettings() {
  if (win && !win.isDestroyed()) win.webContents.send('settings:changed', publicSettings());
}

/* ------------------------------------------------------------------ */
/* 窗口与自动贴边 / 左右朝向                                           */
/* ------------------------------------------------------------------ */

function savedPositionOnScreen() {
  if (settings.x === null || settings.y === null) return false;
  const sz = curSize();
  return screen.getAllDisplays().some(({ workArea: wa }) => (
    settings.x + sz.w > wa.x + 60 &&
    settings.x < wa.x + wa.width - 60 &&
    settings.y + sz.h > wa.y + 60 &&
    settings.y < wa.y + wa.height - 60
  ));
}

function isWindowFullyVisible(b) {
  if (!b) return false;
  return screen.getAllDisplays().some(({ workArea: wa }) => (
    b.x >= wa.x &&
    b.y >= wa.y &&
    b.x + b.width <= wa.x + wa.width &&
    b.y + b.height <= wa.y + wa.height
  ));
}

function clampBoundsToWorkArea(x, y, sz) {
  const cx = Math.round(x + sz.w / 2);
  const cy = Math.round(y + sz.h / 2);
  const wa = screen.getDisplayNearestPoint({ x: cx, y: cy }).workArea;
  const minX = wa.x + EDGE_MARGIN;
  const maxX = Math.max(minX, wa.x + wa.width - sz.w - EDGE_MARGIN);
  const minY = wa.y + EDGE_MARGIN;
  const maxY = Math.max(minY, wa.y + wa.height - sz.h - EDGE_MARGIN);
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, x))),
    y: Math.round(Math.min(maxY, Math.max(minY, y))),
    width: sz.w,
    height: sz.h,
  };
}

function ensureVisibleOnScreen() {
  if (!win || win.isDestroyed()) return false;
  const b = win.getBounds();
  if (isWindowFullyVisible(b)) return false;
  const sz = curSize();
  const next = clampBoundsToWorkArea(b.x, b.y, sz);
  win.setBounds(next);
  syncSideFromBounds(next);
  settings.x = next.x;
  settings.y = next.y;
  clearTimeout(saveTimer);
  writeSettingsNow();
  return true;
}

function initialBounds() {
  const sz = curSize();
  if (savedPositionOnScreen()) {
    // 若历史 settings.json 是旧画布尺寸保存的坐标，按底边/贴边锚点自动夹回屏幕内，防止小鲸鱼跑出屏幕
    return clampBoundsToWorkArea(settings.x, settings.y, sz);
  }
  const wa = screen.getPrimaryDisplay().workArea;
  settings.side = 'right';
  return {
    x: Math.round(wa.x + wa.width - sz.w - EDGE_MARGIN),
    y: Math.round(wa.y + wa.height - sz.h - EDGE_MARGIN),
    width: sz.w,
    height: sz.h,
  };
}

function syncSideFromBounds(b) {
  const wa = screen.getDisplayMatching(b).workArea;
  const centerX = b.x + b.width / 2;
  const nextSide = centerX < wa.x + wa.width / 2 ? 'left' : 'right';
  if (settings.side !== nextSide) {
    settings.side = nextSide;
    pushSettings();
  }
  return { wa, nextSide };
}

function createWindow() {
  win = new BrowserWindow({
    ...initialBounds(),
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: settings.pinned,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    title: '小鲸鱼 · OpenCode Go',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  win.setAlwaysOnTop(settings.pinned, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer.html'));

  win.once('ready-to-show', () => {
    if (!win || win.isDestroyed()) return;
    clampToScreen();
    win.show();
    win.setAlwaysOnTop(settings.pinned, 'floating');
    updateTrayMenu();
  });

  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
      updateTrayMenu();
    }
  });
  win.on('moved', () => {
    if (!win || win.isDestroyed() || dragOrigin) return;
    const nb = win.getBounds();
    settings.x = nb.x;
    settings.y = nb.y;
    saveSettings();
  });
  win.on('show', updateTrayMenu);
  win.on('hide', updateTrayMenu);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function clampToScreen() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  const sz = curSize();
  const { wa } = syncSideFromBounds(b);
  const minX = wa.x + EDGE_MARGIN;
  const maxX = Math.max(minX, wa.x + wa.width - sz.w - EDGE_MARGIN);
  const minY = wa.y + EDGE_MARGIN;
  const maxY = Math.max(minY, wa.y + wa.height - sz.h - EDGE_MARGIN);
  const x = Math.min(maxX, Math.max(minX, b.x));
  const y = Math.min(maxY, Math.max(minY, b.y));
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: sz.w, height: sz.h });
  const nb = win.getBounds();
  settings.x = nb.x;
  settings.y = nb.y;
  clearTimeout(saveTimer);
  writeSettingsNow();
}

function applyBoardScale(scale) {
  // 恒定 560x760 透明穿透画布，放大/标准纯 CSS 平滑过渡，绝不调 setBounds 改窗口大小，彻底消灭 DWM 闪烁
  const next = scale === 'large' ? 'large' : 'normal';
  if (settings.boardScale === next) return publicSettings();
  settings.boardScale = next;
  writeSettingsNow();
  pushSettings();
  updateTrayMenu();
  return publicSettings();
}

function setBoardMode(open) {
  // 恒定 420x610 透明穿透画布，完全不调用 setBounds 变更窗口大小，彻底消灭 Windows DWM 闪烁
  boardOpen = Boolean(open);
  updateTrayMenu();
  return boardOpen;
}

/* ------------------------------------------------------------------ */
/* 托盘 & 简洁右键菜单                                                 */
/* ------------------------------------------------------------------ */

function buildMenu() {
  const visible = Boolean(win && !win.isDestroyed() && win.isVisible());
  return Menu.buildFromTemplate([
    {
      label: boardOpen ? '收起工作台' : '打开工作台',
      click: () => {
        if (!win || win.isDestroyed()) return;
        ensureVisibleOnScreen();
        if (!win.isVisible()) win.show();
        win.focus();
        win.webContents.send('board:toggle');
      },
    },
    { type: 'separator' },
    {
      label: visible ? '隐藏小鲸鱼' : '显示小鲸鱼',
      click: toggleWindow,
    },
    {
      label: '立即刷新',
      click: () => { refreshAndPush(); },
    },
    { type: 'separator' },
    {
      label: '放大版工作台',
      type: 'checkbox',
      checked: settings.boardScale === 'large',
      click: (item) => {
        applyBoardScale(item.checked ? 'large' : 'normal');
      },
    },
    {
      label: '置顶显示',
      type: 'checkbox',
      checked: settings.pinned,
      click: (item) => {
        settings.pinned = Boolean(item.checked);
        if (win && !win.isDestroyed()) win.setAlwaysOnTop(settings.pinned, 'floating');
        saveSettings();
        pushSettings();
        updateTrayMenu();
      },
    },
    {
      label: '静音',
      type: 'checkbox',
      checked: settings.muted,
      click: (item) => {
        settings.muted = Boolean(item.checked);
        saveSettings();
        pushSettings();
        updateTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: quitApp,
    },
  ]);
}

function createTray() {
  let img = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16, quality: 'best' });
  tray = new Tray(img);
  tray.setToolTip('小鲸鱼 · OpenCode Go');
  tray.on('click', toggleWindow);
  tray.on('double-click', toggleWindow);
  updateTrayMenu();
}

function toggleWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) {
    // 如果小鲸鱼此时有一部分或全部跑出屏幕外，点击托盘直接拉回最近可见位置，而不是误隐藏
    if (ensureVisibleOnScreen()) {
      win.setAlwaysOnTop(settings.pinned, 'floating');
      win.focus();
      updateTrayMenu();
      return;
    }
    win.hide();
    updateTrayMenu();
  } else {
    ensureVisibleOnScreen();
    win.show();
    win.setAlwaysOnTop(settings.pinned, 'floating');
    win.focus();
    updateTrayMenu();
    setTimeout(refreshAndPush, 120);
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(buildMenu());
}

async function refreshAndPush() {
  try {
    const snap = await usage.getSnapshot();
    if (win && !win.isDestroyed()) win.webContents.send('usage:snapshot', snap);
    return snap;
  } catch {
    return null;
  }
}

function quitApp() {
  isQuitting = true;
  clearTimeout(saveTimer);
  writeSettingsNow();
  app.quit();
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

ipcMain.handle('usage:get', async () => {
  try {
    const snap = await usage.getSnapshot();
    return snap ? { ...snap, personas: usage.readPersonas() } : null;
  } catch {
    return null;
  }
});

ipcMain.handle('workstation:get', () => {
  try {
    return {
      workstation: usage.readWorkstationState(),
      latestEvent: usage.readLatestEvent(),
    };
  } catch {
    return null;
  }
});

ipcMain.handle('board:get', async (_event, opts) => {
  try {
    const force = Boolean(opts && opts.force);
    const [snap, sessionsBySlot, dailyBrief] = await Promise.all([
      usage.getSnapshot(),
      usage.readWorkerSessions(undefined, { force }),
      usage.readDailyBrief(undefined, { force }),
    ]);
    const workbench = usage.readWorkbenchSummary();
    const fullStats = usage.readWorkerStatsFull();
    const personas = usage.readPersonas();
    const releaseManifest = usage.readReleaseManifest();
    return {
      ...snap,
      workbench,
      sessionsBySlot,
      workerStats: fullStats.workers,
      leadStats: fullStats.lead,
      personas,
      releaseManifest,
      dailyBrief,
    };
  } catch {
    return null;
  }
});

ipcMain.handle('brief:open-history', async (_event, day) => {
  try {
    const filePath = await historyArchive.generateHistoryHtml(day);
    await shell.openPath(filePath);
    return { ok: true, path: filePath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle('board:mode', (_event, open) => setBoardMode(open));

ipcMain.handle('settings:get', () => publicSettings());

ipcMain.handle('settings:set', (_event, key, value) => {
  if (key === 'muted') {
    settings.muted = Boolean(value);
  } else if (key === 'pinned') {
    settings.pinned = Boolean(value);
    if (win && !win.isDestroyed()) win.setAlwaysOnTop(settings.pinned, 'floating');
  } else if (key === 'side') {
    settings.side = value === 'left' ? 'left' : 'right';
  } else if (key === 'boardScale') {
    return applyBoardScale(value);
  }
  saveSettings();
  pushSettings();
  updateTrayMenu();
  return publicSettings();
});

ipcMain.on('win:ignore-mouse', (_event, ignore) => {
  if (!win || win.isDestroyed()) return;
  const next = Boolean(ignore);
  if (lastIgnoreMouse === next) return;
  lastIgnoreMouse = next;
  if (next) win.setIgnoreMouseEvents(true, { forward: true });
  else win.setIgnoreMouseEvents(false);
});

ipcMain.on('win:context-menu', () => {
  if (!win || win.isDestroyed()) return;
  buildMenu().popup({ window: win });
});

ipcMain.handle('win:hide', () => {
  if (win && !win.isDestroyed()) win.hide();
  updateTrayMenu();
});

ipcMain.handle('win:quit', () => quitApp());

ipcMain.handle('drag:start', () => {
  if (!win || win.isDestroyed()) return false;
  const bounds = win.getBounds();
  const cursor = screen.getCursorScreenPoint();
  dragOrigin = {
    winX: bounds.x,
    winY: bounds.y,
    cursorX: cursor.x,
    cursorY: cursor.y,
  };
  lastIgnoreMouse = false;
  win.setIgnoreMouseEvents(false);
  return true;
});

ipcMain.handle('drag:move', () => {
  if (!win || win.isDestroyed() || !dragOrigin) return;
  const sz = curSize();
  const cur = screen.getCursorScreenPoint();
  const x = Math.round(dragOrigin.winX + (cur.x - dragOrigin.cursorX));
  const y = Math.round(dragOrigin.winY + (cur.y - dragOrigin.cursorY));
  win.setBounds({ x, y, width: sz.w, height: sz.h });
});

ipcMain.handle('drag:end', () => {
  if (!dragOrigin) return;
  dragOrigin = null;
  clampToScreen();
});

/* ------------------------------------------------------------------ */
/* 生命周期                                                            */
/* ------------------------------------------------------------------ */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      ensureVisibleOnScreen();
      win.show();
      win.focus();
      updateTrayMenu();
    }
  });

  app.whenReady().then(() => {
    loadSettings();
    createWindow();
    createTray();
    screen.on('display-metrics-changed', () => ensureVisibleOnScreen());
    screen.on('display-removed', () => ensureVisibleOnScreen());
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('window-all-closed', () => {
    // 常驻托盘，不退出
  });

  app.on('activate', () => {
    if (win && !win.isDestroyed()) win.show();
  });
}
