#!/usr/bin/env node
/**
 * PC 悬浮窗截图（2026-11-29 R12）。
 *
 * 1）直接以 file:// 打开 desktop/overlay/index.html，注入假的 window.rocoOverlay，
 *    得到「战斗+跑图 / 只有跑图 / 未检测到守卫」三张；
 * 2）给一个本地 dev server 地址时，再截「我的 → 强提醒」在桌面壳下的开关卡。
 *
 * 用法：
 *   node tools/pc-overlay-screenshots.mjs
 *   node tools/pc-overlay-screenshots.mjs --app=http://127.0.0.1:5199
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'preview', 'pc-overlay-2026-11-29');
const appArg = process.argv.find((arg) => arg.startsWith('--app='));
const APP_URL = appArg ? appArg.slice('--app='.length) : '';

const calibration = {
  origin_x: 306000,
  origin_y: 408000,
  side_units: 408000,
  declared_width: 4096,
  declared_height: 4096,
  image: '10003.webp',
};
const self = { x: 500000, y: 600000 };
// file:// 下拿不到 /maps：直接把仓库里的底图内联进初始化脚本
const mapDataUrl = `data:image/webp;base64,${readFileSync(join(ROOT, 'public', 'maps', '10003.webp')).toString('base64')}`;

/** 附近 5 只：坐标围绕自身，距离与 payload 的 distanceM 对得上（100 世界单位 = 1 米）。 */
const nearbyPets = [
  {
    key: 'snow', name: '雪豆丁', level: 45, kinds: ['colorful'], rare: true, alert: true, reason: 'alert',
    nature: '沉着', gender: '母', distanceM: 68, bearingLabel: '西南', bearingArrow: '↙',
    voiceDb: 60, heightPct: 88.2, weightPct: 72.4, x: self.x - 4800, y: self.y + 4800,
  },
  {
    key: 'fire', name: '火神', level: 52, kinds: ['shiny'], rare: true, alert: false, reason: 'shiny',
    nature: '固执', gender: '公', distanceM: 72, bearingLabel: '西北', bearingArrow: '↖',
    voiceDb: 14, heightPct: 96.1, weightPct: 99.3, x: self.x - 5100, y: self.y - 5100,
  },
  {
    key: 'dog', name: '护主犬', level: 37, kinds: ['low'], rare: true, alert: false, reason: 'rare',
    nature: '勇敢', gender: '公', distanceM: 89, bearingLabel: '东', bearingArrow: '→',
    voiceDb: -100, heightPct: 62.3, weightPct: 48.1, x: self.x + 8900, y: self.y,
  },
  {
    key: 'miao', name: '喵喵', level: 12, kinds: [], rare: false, alert: false, reason: null,
    nature: '胆小', gender: '母', distanceM: 26, bearingLabel: '东南', bearingArrow: '↘',
    voiceDb: 2, heightPct: 38.2, weightPct: 61.4, x: self.x + 1800, y: self.y + 1800,
  },
  {
    key: 'peng', name: '冰川企鹅', level: 38, kinds: ['big'], rare: false, alert: false, reason: null,
    nature: '开朗', gender: '母', distanceM: 46, bearingLabel: '东北', bearingArrow: '↗',
    voiceDb: 100, heightPct: 98, weightPct: 95.5, x: self.x + 3200, y: self.y - 3200,
  },
];
const mapPets = nearbyPets.map(({ key, kinds, rare, alert, x, y }) => ({ key, kinds, rare, alert, x, y }));

const battle = {
  guardName: '龙棋士',
  name: '龙棋士',
  level: 41,
  gender: '母',
  nature: '开朗',
  heightM: 0.65,
  weightKg: 27,
  heightPct: 2,
  weightPct: 3,
  voiceDb: 60,
  bodyKinds: ['small'],
  hitTarget: true,
  updatedAt: Date.now(),
};

const basePayload = {
  visible: true,
  capturing: true,
  hasKey: true,
  scene: 10003,
  self,
  selfHeading: 45,
  selfEstimated: false,
  selfSource: 'packet',
  pets: nearbyPets,
  mapPets,
  total: 5,
  matched: 5,
  rareTotal: 3,
  alertTotal: 1,
  paused: false,
  battle,
  showBattle: true,
  showNearby: true,
  updatedAt: Date.now(),
};

const shots = [
  { file: '1-战斗+跑图.png', payload: basePayload },
  {
    file: '2-只有跑图.png',
    payload: { ...basePayload, showBattle: false, showNearby: true },
  },
  {
    file: '3-未检测到守卫.png',
    payload: { ...basePayload, battle: null },
  },
];

/** 注入浏览器环境：假的窗口桥 + 地图标定 + 本地底图（file:// 下拿不到 /maps）。 */
async function preparePage(context, payload) {
  const page = await context.newPage();
  await page.addInitScript(({ data, calibrationJson, mapUrl }) => {
    window.rocoOverlay = {
      getPayload: async () => JSON.stringify(data),
      onPayload: (listener) => { window.__rocoPush = listener; },
      setClickThrough: async () => '',
      setTheme: async () => '',
      setCollapsed: async () => '',
      setContentHeight: async () => '',
      onClickThrough: (listener) => { window.__rocoClickThrough = listener; },
      hide: async () => '',
    };
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (String(input).includes('/maps/maps.json')) {
        return Promise.resolve(new Response(
          JSON.stringify({ schema_version: 1, maps: { 10003: calibrationJson } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ));
      }
      return realFetch(input, init);
    };
    // file:// 下 <img src="/maps/..."> 会指向盘符根目录：换成内联的本地底图
    const NativeImage = window.Image;
    function PatchedImage(...args) {
      const image = new NativeImage(...args);
      const proto = Object.getPrototypeOf(image);
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'src');
      Object.defineProperty(image, 'src', {
        configurable: true,
        get() { return descriptor.get.call(image); },
        set() { descriptor.set.call(image, mapUrl); },
      });
      return image;
    }
    window.Image = PatchedImage;
  }, { data: payload, calibrationJson: calibration, mapUrl: mapDataUrl });
  await page.goto(pathToFileURL(join(ROOT, 'desktop', 'overlay', 'index.html')).href);
  await page.waitForTimeout(350);
  return page;
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 460, height: 420 }, deviceScaleFactor: 2 });
  for (const shot of shots) {
    const page = await preparePage(context, shot.payload);
    await page.locator('body').screenshot({ path: join(OUT, shot.file) });
    console.log(`saved ${join(OUT, shot.file)}`);
    await page.close();
  }
  await context.close();

  if (APP_URL) {
    // 独立浏览器：file:// 那三张的图片解码会占不少资源，混在一起时 dev server 并发请求
    // 会报 ERR_INSUFFICIENT_RESOURCES（页面白屏）。
    const appBrowser = await chromium.launch();
    try {
      const appContext = await appBrowser.newContext({ viewport: { width: 480, height: 900 }, deviceScaleFactor: 2 });
      const page = await appContext.newPage();
      page.on('pageerror', (error) => console.error('APP_PAGEERROR', error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') console.error('APP_CONSOLE', message.text());
      });
      await page.addInitScript(() => {
        for (const segment of ['start', 'dashboard', 'collection', 'nearby', 'groups', 'home', 'profile']) {
          window.localStorage.setItem(`roco.tourSeen.${segment}`, '7');
        }
        window.localStorage.setItem('roco.changelogSeen', '2026-11-28');
        window.localStorage.setItem('roco.lastTab', 'profile');
        // dev 的标注工具只在开发态注入；截图里不需要它的提示条
        try {
          const style = document.createElement('style');
          style.textContent = '#roco-annotate-host{display:none!important}';
          (document.head || document.documentElement).append(style);
        } catch {
          /* document 还没建好：忽略，不影响后续注入 */
        }
        window.rocoDesktop = {
          platform: 'win32',
          version: '1',
          updateNearbyOverlay: async () => '',
          showOverlay: async () => '',
          hideOverlay: async () => '',
          getOverlayState: async () => '{}',
          setOverlayClickThrough: async () => '',
        };
      });
      await page.goto(APP_URL, { waitUntil: 'load' });
      await page.addStyleTag({ content: '#roco-annotate-host{display:none!important}' });
      await page.locator('[data-tour="tab-profile"]').click({ timeout: 30000 });
      await page.getByTestId('profile-nearby-more').click();
      await page.getByTestId('nearby-alert-card').waitFor();
      const cardText = await page.getByTestId('nearby-alert-card').innerText();
      if (!cardText.includes('悬浮窗显示')) throw new Error('桌面壳下强提醒卡标题不是「悬浮窗显示」');
      const pageText = await page.locator('body').innerText();
      if (pageText.includes('悬浮球显示') || pageText.includes('隐藏悬浮球')) {
        throw new Error('桌面壳下仍出现悬浮球相关文案');
      }
      await page.screenshot({
        path: join(OUT, '4-我的-桌面.png'),
        clip: { x: 0, y: 0, width: 480, height: 700 },
      });
      console.log(`saved ${join(OUT, '4-我的-桌面.png')}`);
      await appContext.close();
    } finally {
      await appBrowser.close();
    }
  }
} finally {
  await browser.close();
}
