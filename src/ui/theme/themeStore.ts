/**
 * 全站画风 store（2026-12-02）。
 *
 * 只做一件事：把选中的档位写到 <html data-theme>，并记住选择。
 * 默认档 = native（用户 2026-12-02 拍板），未选过时回到原生观感。
 */
export type ThemeId =
  | 'native'
  | 'calm'
  | 'waylight'
  | 'hera'
  | 'studio'
  | 'pureai'
  | 'paper'
  | 'editorial'
  | 'gamify'
  | 'limeclub'
  | 'zhuaban'
  | 'doorline'
  | 'sugarnotes'
  | 'stillwave'
  | 'sproutswap';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  desc: string;
  /** 设置卡上的三色预览：页底 / 卡面 / 强调 */
  swatch: [string, string, string];
}

export const THEMES: ThemeOption[] = [
  { id: 'native', name: '原生', desc: '白卡 + 翠绿，App 默认', swatch: ['#f8fafc', '#ffffff', '#059669'] },
  { id: 'calm', name: '柔光治愈', desc: '薄荷光晕 · 浮空大圆角', swatch: ['#eef7f7', '#ffffff', '#189e72'] },
  { id: 'waylight', name: '雾蓝寻光', desc: '雾蓝画布 · 磨砂石板', swatch: ['#aebbc9', '#d7e1f4', '#536ca3'] },
  { id: 'hera', name: '纯净画廊', desc: '大留白 · 纯黑胶囊', swatch: ['#f2f2f2', '#ffffff', '#111111'] },
  { id: 'studio', name: '极简工作室', desc: '冷浅灰 · 黑承托卡', swatch: ['#f5f5f7', '#ffffff', '#111113'] },
  { id: 'pureai', name: '纯净轻灰', desc: '发丝描边 · 无阴影', swatch: ['#f5f5f4', '#ffffff', '#141414'] },
  { id: 'paper', name: '磨砂收纳', desc: '纸袋磨砂 · 内高光', swatch: ['#eef1f7', '#eef0f5', '#111318'] },
  { id: 'editorial', name: '暗黑刊物', desc: '暖黑纸面 · 衬线金字', swatch: ['#14120f', '#efe8dc', '#d9b98c'] },
  { id: 'gamify', name: '多巴胺闯关', desc: '厚底 3D 卡 · 高饱和撞色', swatch: ['#ff6b2c', '#ffb800', '#18b87e'] },
  { id: 'limeclub', name: '酸柠露营社', desc: '酸柠雾面 · 黑 GO 胶囊', swatch: ['#c8f36b', '#181a16', '#ff6b2c'] },
  { id: 'zhuaban', name: '爪伴宠护', desc: '奶粉渐变 · 软萌大圆角', swatch: ['#fdf8f9', '#ffffff', '#f27fa9'] },
  { id: 'doorline', name: '光门夜演', desc: '深蓝夜场 · 门缝青光', swatch: ['#060a18', '#0d1730', '#7fe3f6'] },
  { id: 'sugarnotes', name: '糖记墨绘', desc: '奶粉底 · 墨线手账', swatch: ['#f9c9ce', '#fdf4e7', '#171310'] },
  { id: 'stillwave', name: '静波声记', desc: '暖灰拟物 · 浮雕卡面', swatch: ['#d7d6d5', '#ebeae8', '#171717'] },
  { id: 'sproutswap', name: '绿芽交换', desc: '奶油纸底 · 柠檬绿块', swatch: ['#f7f3ea', '#fffdf8', '#d9f05c'] },
];

const KEY = 'roco.theme';
const DEFAULT: ThemeId = 'native';

/** 切档过渡时长（ms），与 themes.css 里的 360ms 保持一致。 */
export const THEME_MOTION_MS = 360;
const MOTION_ATTR = 'data-theme-motion';
let motionTimer: ReturnType<typeof setTimeout> | null = null;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** 只在真正换档时开过渡，首屏 applyTheme 不经过这里。 */
function beginThemeMotion(): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  const root = document.documentElement;
  if (motionTimer !== null) clearTimeout(motionTimer);
  root.setAttribute(MOTION_ATTR, '');
  // 先让旧档位样式落定，切变量时浏览器才会算出「变了」而触发过渡
  void root.offsetWidth;
  motionTimer = setTimeout(() => {
    motionTimer = null;
    root.removeAttribute(MOTION_ATTR);
  }, THEME_MOTION_MS + 60);
}
const VALID = new Set<string>(THEMES.map((t) => t.id));

function isThemeId(v: string | null): v is ThemeId {
  return v !== null && VALID.has(v);
}

let current: ThemeId = DEFAULT;
const listeners = new Set<() => void>();

/** 读存储；隐私模式 / 配额异常时回默认档。 */
export function readTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT;
  try {
    const raw = window.localStorage.getItem(KEY);
    return isThemeId(raw) ? raw : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

/** 写 <html data-theme>。首屏前调一次，避免闪白 / 闪错色。 */
export function applyTheme(id: ThemeId): void {
  current = id;
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', id);
  }
  for (const fn of listeners) fn();
}

/** 设置并记住。切到不同档位时带一次过渡。 */
export function setTheme(id: ThemeId): void {
  const changed = id !== current;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(KEY, id);
    } catch {
      // 存不下只影响下次打开，本次照样生效
    }
  }
  if (changed) beginThemeMotion();
  applyTheme(id);
}

export function getTheme(): ThemeId {
  return current;
}

export function subscribeTheme(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function themeName(id: ThemeId): string {
  return THEMES.find((t) => t.id === id)?.name ?? id;
}

/** 选档卡片的取色：卡底用该档页底色，文字与描边按底色亮度自动取深 / 浅。 */
export interface ThemeSurface {
  dark: boolean;
  fg: string;
  fgMuted: string;
  edge: string;
}

/** WCAG 相对亮度：只用来决定卡面文字是黑还是白。 */
function relativeLuminance(hex: string): number {
  const h = hex.replace('#', '');
  const channel = (index: number) => {
    const v = parseInt(h.slice(index, index + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** 2026-12-02 用户口径「每个卡片按自己的画风显示」：底色亮度 < 0.4 视为深色档。 */
export function themeSurface(pageColor: string): ThemeSurface {
  const dark = relativeLuminance(pageColor) < 0.4;
  return dark
    ? { dark, fg: '#f8fafc', fgMuted: 'rgba(248,250,252,0.68)', edge: 'rgba(255,255,255,0.18)' }
    : { dark, fg: '#0f172a', fgMuted: 'rgba(15,23,42,0.56)', edge: 'rgba(0,0,0,0.09)' };
}

/* ============================================================================
 * 材质与动效（2026-12-22 材质与动效方案）
 * ----------------------------------------------------------------------------
 * 材质：无 / 高斯模糊 / 液态玻璃 / 亚克力 / 哑光纸感，默认液态玻璃；
 * 动效：完整 / 轻柔 / 关闭，默认完整；系统 prefers-reduced-motion: reduce 时
 * 「完整」自动按「轻柔」生效（写进 <html data-motion> 的是有效档，组件无需
 * 自己再判断系统偏好），用户选「关闭」则保持关闭。
 * 两者各自持久化、各自订阅，不触发主题切换过渡（data-theme-motion）。
 * ========================================================================== */

export type MaterialId = 'none' | 'blur' | 'glass' | 'acrylic' | 'matte';

export interface MaterialOption {
  id: MaterialId;
  name: string;
  desc: string;
}

export const MATERIALS: MaterialOption[] = [
  { id: 'none', name: '无', desc: '纯色实底，无模糊无渐变' },
  { id: 'blur', name: '高斯模糊', desc: '背景透出并柔化' },
  { id: 'glass', name: '液态玻璃', desc: '斜向高光 + 强饱和 + 亮边' },
  { id: 'acrylic', name: '亚克力', desc: '磨砂颗粒 + 冷灰底' },
  { id: 'matte', name: '哑光纸感', desc: '暖纸底 + 细纸纹，不透明' },
];

const MATERIAL_KEY = 'roco.material';
const MATERIAL_ATTR = 'data-material';
const DEFAULT_MATERIAL: MaterialId = 'glass';
const VALID_MATERIAL = new Set<string>(MATERIALS.map((m) => m.id));
let currentMaterial: MaterialId = DEFAULT_MATERIAL;
const materialListeners = new Set<() => void>();

function isMaterialId(v: string | null): v is MaterialId {
  return v !== null && VALID_MATERIAL.has(v);
}

/** 读已存的材质；没有或读不到时回默认「液态玻璃」。 */
export function readMaterial(): MaterialId {
  try {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem(MATERIAL_KEY);
      if (isMaterialId(stored)) return stored;
    }
  } catch {
    // 隐私模式 / 禁用存储：回默认
  }
  return DEFAULT_MATERIAL;
}

/** 写 <html data-material>。首屏前调一次，避免闪错材质。 */
export function applyMaterial(id: MaterialId): void {
  currentMaterial = id;
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute(MATERIAL_ATTR, id);
  }
  for (const fn of materialListeners) fn();
}

/** 设置并记住材质。材质切换不带主题过渡标记。 */
export function setMaterial(id: MaterialId): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MATERIAL_KEY, id);
    } catch {
      // 存不下只影响下次打开，本次照样生效
    }
  }
  applyMaterial(id);
}

export function getMaterial(): MaterialId {
  return currentMaterial;
}

export function subscribeMaterial(fn: () => void): () => void {
  materialListeners.add(fn);
  return () => materialListeners.delete(fn);
}

export function materialName(id: MaterialId): string {
  return MATERIALS.find((m) => m.id === id)?.name ?? id;
}

/* ------------------------------ 动效 ------------------------------ */

export type MotionId = 'full' | 'soft' | 'off';

export interface MotionOption {
  id: MotionId;
  name: string;
  desc: string;
}

export const MOTIONS: MotionOption[] = [
  { id: 'full', name: '完整', desc: '保留全部动效与错峰' },
  { id: 'soft', name: '轻柔', desc: '时长约 0.8 倍，取消错峰' },
  { id: 'off', name: '关闭', desc: '全部 ≤ 1ms，无动画无过渡' },
];

const MOTION_KEY = 'roco.motion';
const MOTION_PREF_ATTR = 'data-motion';
const DEFAULT_MOTION: MotionId = 'full';
const VALID_MOTION = new Set<string>(MOTIONS.map((m) => m.id));
let currentMotion: MotionId = DEFAULT_MOTION;
const motionListeners = new Set<() => void>();
let reduceQuery: MediaQueryList | null = null;
let reduceBound = false;

function isMotionId(v: string | null): v is MotionId {
  return v !== null && VALID_MOTION.has(v);
}

/** 读已存的动效档（用户选择，不是有效档）；没有或读不到时回默认「完整」。 */
export function readMotion(): MotionId {
  try {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem(MOTION_KEY);
      if (isMotionId(stored)) return stored;
    }
  } catch {
    // 隐私模式 / 禁用存储：回默认
  }
  return DEFAULT_MOTION;
}

/** 当前档在系统「减少动态效果」下的有效档：off 保持 off；full 降为 soft。 */
export function effectiveMotion(motion: MotionId = currentMotion): MotionId {
  if (motion === 'off') return 'off';
  if (motion === 'full' && prefersReducedMotion()) return 'soft';
  return motion;
}

/** 写 <html data-motion>（写的是有效档）。系统偏好变化时自动重写。 */
export function applyMotion(id: MotionId): void {
  currentMotion = id;
  const effective = effectiveMotion(id);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute(MOTION_PREF_ATTR, effective);
  }
  bindReduceListener();
  for (const fn of motionListeners) fn();
}

/** 系统「减少动态效果」开关变化时重写 data-motion 并通知订阅者，让页面立即降级 / 恢复。 */
function bindReduceListener(): void {
  if (reduceBound || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  try {
    reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (typeof reduceQuery.addEventListener === 'function') {
      reduceQuery.addEventListener('change', () => {
        // 等价于「写有效档属性 + 遍历 motionListeners」：applyMotion 内再次调 bindReduceListener 时
        // reduceBound 已为 true，不会重复挂监听。用户偏好 currentMotion 不变（full 仍记 full，off 保持 off）。
        applyMotion(currentMotion);
      });
      reduceBound = true;
    }
  } catch {
    // 环境不支持 matchMedia 事件：保持首屏读到的值
  }
}

/** 设置并记住动效档。 */
export function setMotion(id: MotionId): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MOTION_KEY, id);
    } catch {
      // 存不下只影响下次打开，本次照样生效
    }
  }
  applyMotion(id);
}

export function getMotion(): MotionId {
  return currentMotion;
}

export function subscribeMotion(fn: () => void): () => void {
  motionListeners.add(fn);
  return () => motionListeners.delete(fn);
}

export function motionName(id: MotionId): string {
  return MOTIONS.find((m) => m.id === id)?.name ?? id;
}

export type MotionKind = 'press' | 'regular' | 'expand' | 'tab' | 'segment' | 'stack' | 'staggerStep' | 'staggerDur';

export interface MotionScale {
  press: number;
  regular: number;
  expand: number;
  tab: number;
  segment: number;
  stack: number;
  staggerStep: number;
  staggerDur: number;
}

/** 三档动效时长（ms），与 index.css 的 --mo-* 变量表一致。 */
export const MOTION_MS: Record<MotionId, MotionScale> = {
  full: { press: 110, regular: 200, expand: 230, tab: 200, segment: 180, stack: 220, staggerStep: 24, staggerDur: 180 },
  soft: { press: 90, regular: 160, expand: 184, tab: 160, segment: 144, stack: 176, staggerStep: 0, staggerDur: 120 },
  off: { press: 1, regular: 1, expand: 1, tab: 1, segment: 1, stack: 1, staggerStep: 0, staggerDur: 1 },
};

/** 当前有效档下某一类动效的毫秒数（off 全 1ms，含系统 reduce 降档）。 */
export function motionMs(kind: MotionKind, motion: MotionId = currentMotion): number {
  return MOTION_MS[effectiveMotion(motion)][kind];
}
