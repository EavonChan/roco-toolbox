import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  MOTION_CATEGORIES,
  MOTION_COMPONENTS,
  applyMotion,
  applyMotionComponents,
  componentMotionMs,
  getMotionComponents,
  isMotionComponentOn,
  motionMs,
  readMotionComponents,
  setMotionComponent,
  subscribeMotion,
  type MotionComponentId,
} from './themeStore';

const COMPONENTS_KEY = 'roco.motion.components';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-motion');
  document.documentElement.removeAttribute('data-motion-off');
  applyMotion('full');
  applyMotionComponents(readMotionComponents());
});

afterEach(() => {
  window.localStorage.clear();
  applyMotion('full');
  applyMotionComponents(readMotionComponents());
});

describe('组件级动效开关（可选可关）', () => {
  test('按动廊分类补齐：共二十一类组件（极光背景已移除），每类都有分类归属', () => {
    expect(MOTION_COMPONENTS.map((c) => c.id)).toEqual([
      'modal',
      'dropdown',
      'stagger',
      'blurIn',
      'skeleton',
      'progressSmooth',
      'hoverLift',
      'underline',
      'textShimmer',
      'stack',
      'hideHeader',
      'button',
      'search',
      'slider',
      'pageTab',
      'ripple',
      'shake',
      'navbar',
      'collapse',
      'pageTurn',
      'flip',
    ]);
    expect(MOTION_COMPONENTS.map((c) => c.name)).toEqual([
      '弹窗',
      '下拉框',
      '卡片错峰',
      '模糊到清晰',
      '加载流光',
      '平滑进度条',
      '悬停上浮',
      '下划线展开',
      '文字扫光',
      '滚动堆叠',
      '下滑隐藏顶栏',
      '按钮',
      '搜索框',
      '滑块',
      '页面页签',
      '点击涟漪',
      '抖动提示',
      '导航栏',
      '展开收起',
      '翻页',
      '平滑重排',
    ]);
    expect(MOTION_CATEGORIES.map((c) => c.name)).toEqual([
      '入场与退场',
      '加载与状态',
      '悬停与指针',
      '文字',
      '滚动',
      '点击与反馈',
      '背景与装饰',
      '页面与布局',
    ]);
    const categoryIds = new Set(MOTION_CATEGORIES.map((c) => c.id));
    for (const c of MOTION_COMPONENTS) expect(categoryIds.has(c.category)).toBe(true);
    // 极光背景移除后「背景与装饰」分类为空；空分类在设置页不渲染分组
    expect(MOTION_COMPONENTS.filter((c) => c.category === 'decor')).toHaveLength(0);
  });

  test('默认全开：不写 data-motion-off，所有组件动效生效', () => {
    const expected = Object.fromEntries(MOTION_COMPONENTS.map((c) => [c.id, true]));
    expect(getMotionComponents()).toEqual(expected);
    expect(document.documentElement.hasAttribute('data-motion-off')).toBe(false);
    for (const c of MOTION_COMPONENTS) expect(isMotionComponentOn(c.id)).toBe(true);
    expect(componentMotionMs('dropdown', 'regular')).toBe(motionMs('regular'));
  });

  test('关掉一个只停这一类：data-motion-off 只含该 id，其余组件时长不变，并持久化', () => {
    // 完整档一律全开；逐项关闭发生在「自定义」档
    applyMotion('custom');
    const listener = vi.fn();
    const off = subscribeMotion(listener);
    setMotionComponent('dropdown', false);
    off();

    expect(document.documentElement.getAttribute('data-motion-off')).toBe('dropdown');
    expect(isMotionComponentOn('dropdown')).toBe(false);
    expect(componentMotionMs('dropdown', 'regular')).toBe(1);
    // 其余照常
    expect(isMotionComponentOn('button')).toBe(true);
    expect(componentMotionMs('button', 'press')).toBe(motionMs('press'));
    expect(componentMotionMs('slider', 'segment')).toBe(motionMs('segment'));
    // 持久化
    expect(JSON.parse(window.localStorage.getItem(COMPONENTS_KEY) ?? '{}')).toMatchObject({ dropdown: false });
    expect(readMotionComponents().dropdown).toBe(false);
    expect(listener).toHaveBeenCalled();
  });

  test('多个关闭按空格分隔；全部打开后移除属性', () => {
    applyMotion('custom');
    for (const c of MOTION_COMPONENTS) setMotionComponent(c.id, false);
    expect(document.documentElement.getAttribute('data-motion-off')).toBe(
      MOTION_COMPONENTS.map((c) => c.id).join(' '),
    );
    for (const c of MOTION_COMPONENTS) expect(isMotionComponentOn(c.id)).toBe(false);

    applyMotionComponents(
      Object.fromEntries(MOTION_COMPONENTS.map((c) => [c.id, true])) as Record<MotionComponentId, boolean>,
    );
    expect(document.documentElement.hasAttribute('data-motion-off')).toBe(false);
    expect(isMotionComponentOn('dropdown')).toBe(true);
  });

  test('自定义档：关掉的项停用（含新增六项），其余照常；完整档一律全开', () => {
    applyMotion('custom');
    setMotionComponent('stack', false);
    setMotionComponent('flip', false);
    expect(document.documentElement.getAttribute('data-motion-off')).toBe('stack flip');
    expect(isMotionComponentOn('stack')).toBe(false);
    expect(isMotionComponentOn('flip')).toBe(false);
    expect(componentMotionMs('flip', 'regular')).toBe(1);
    expect(isMotionComponentOn('stagger')).toBe(true);
    expect(isMotionComponentOn('pageTurn')).toBe(true);
    // 完整档：全部开启
    applyMotion('full');
    for (const c of MOTION_COMPONENTS) expect(isMotionComponentOn(c.id)).toBe(true);
  });

  test('总档「关闭」时组件开关一律视为关（即使单独开着）；切回完整恢复', () => {
    applyMotion('off');
    for (const c of MOTION_COMPONENTS) {
      expect(isMotionComponentOn(c.id)).toBe(false);
      expect(componentMotionMs(c.id, 'regular')).toBe(1);
    }
    expect(componentMotionMs('button', 'staggerStep')).toBe(0);
    applyMotion('full');
    expect(isMotionComponentOn('dropdown')).toBe(true);
    expect(componentMotionMs('dropdown', 'regular')).toBe(motionMs('regular'));
  });

  test('脏数据 / 缺字段按「开」处理', () => {
    window.localStorage.setItem(COMPONENTS_KEY, '{not-json');
    expect(readMotionComponents().button).toBe(true);
    window.localStorage.setItem(COMPONENTS_KEY, JSON.stringify({ button: false, modal: 'nope' }));
    const read = readMotionComponents();
    expect(read.button).toBe(false);
    expect(read.modal).toBe(true);
    expect(read.dropdown).toBe(true);
  });

  test('getMotionComponents 返回拷贝，改返回值不影响内部状态', () => {
    const snap = getMotionComponents();
    snap.button = false;
    expect(getMotionComponents().button).toBe(true);
  });
});
