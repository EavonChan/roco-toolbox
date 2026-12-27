import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { OwnedPet } from '../domain/types';
import { SimulatedBackpackView } from './SimulatedBackpack';
import { setMyPetsCardDetail } from './myPetsFilterStore';
import {
  readPageTurnMode,
  setPageTurnMode,
  setScrollPageTurnEnabled,
  type PageTurnMode,
} from './scrollPageTurnPreference';

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];

  targets: Element[] = [];
  disconnected = false;
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    MockResizeObserver.instances.push(this);
  }

  observe(target: Element) {
    this.targets.push(target);
  }

  unobserve(target: Element) {
    this.targets = this.targets.filter((item) => item !== target);
  }

  disconnect() {
    this.disconnected = true;
    this.targets = [];
  }

  trigger() {
    if (this.disconnected) return;
    this.callback([], this as unknown as ResizeObserver);
  }

  static triggerAll() {
    for (const instance of [...MockResizeObserver.instances]) instance.trigger();
  }

  static reset() {
    MockResizeObserver.instances = [];
  }
}

interface MatchMediaControl {
  setMatches: (next: boolean) => void;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  addListener: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
}

const originalMatchMedia = window.matchMedia;
const originalResizeObserver = globalThis.ResizeObserver;
const originalAnimate = Element.prototype.animate;
let restoreAnimate: (() => void) | null = null;

function setGlobalResizeObserver(value: unknown) {
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, writable: true, value });
}

function setMatchMedia(value: unknown) {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value });
}

function installMatchMedia(initial: boolean, mode: 'modern' | 'legacy' = 'modern'): MatchMediaControl {
  type Listener = (event: MediaQueryListEvent) => void;
  const listeners = new Set<Listener>();
  let matches = initial;
  const addEventListener = vi.fn((type: string, listener: Listener) => {
    if (type === 'change') listeners.add(listener);
  });
  const removeEventListener = vi.fn((type: string, listener: Listener) => {
    if (type === 'change') listeners.delete(listener);
  });
  const addListener = vi.fn((listener: Listener) => listeners.add(listener));
  const removeListener = vi.fn((listener: Listener) => listeners.delete(listener));
  const mql = {
    get matches() {
      return matches;
    },
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    ...(mode === 'modern' ? { addEventListener, removeEventListener } : { addListener, removeListener }),
    dispatchEvent: () => true,
  } as unknown as MediaQueryList;
  setMatchMedia(vi.fn(() => mql));
  return {
    addEventListener,
    removeEventListener,
    addListener,
    removeListener,
    setMatches(next: boolean) {
      matches = next;
      for (const listener of [...listeners]) listener({ matches: next } as MediaQueryListEvent);
    },
  };
}

function setElementWidth(el: HTMLElement, width: number) {
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
}

function installScrollTo(el: HTMLElement, options: { dispatch?: boolean } = {}) {
  const calls: Array<{ left?: number; behavior?: ScrollBehavior }> = [];
  const impl = vi.fn((arg: ScrollToOptions | number, x?: number) => {
    const normalized: ScrollToOptions = typeof arg === 'number' ? { left: x ?? arg } : arg;
    calls.push(normalized);
    if (typeof normalized.left === 'number') el.scrollLeft = normalized.left;
    if (options.dispatch !== false) el.dispatchEvent(new Event('scroll'));
  });
  Object.defineProperty(el, 'scrollTo', { configurable: true, writable: true, value: impl });
  return { calls, impl };
}

function scrollToLeft(el: HTMLElement, left: number) {
  act(() => {
    el.scrollLeft = left;
    el.dispatchEvent(new Event('scroll'));
  });
}

function pet(overrides: Partial<OwnedPet> & { name: string; account: string }): OwnedPet {
  return {
    gameId: 999999,
    gender: '母',
    nature: '开朗',
    voiceDb: 0,
    medalBody: '',
    isShiny: false,
    boxGroup: '盒子01',
    boxNumber: 1,
    slotOrder: 1,
    ...overrides,
  };
}

function boxPets(count: number, account = '账号甲'): OwnedPet[] {
  return Array.from({ length: count }, (_, index) =>
    pet({
      name: `精灵${index + 1}`,
      account,
      boxGroup: `盒子${String(index + 1).padStart(2, '0')}`,
      boxNumber: index + 1,
      slotOrder: 1,
    }),
  );
}

function viewProps(overrides: Partial<Parameters<typeof SimulatedBackpackView>[0]> = {}) {
  return {
    pets: boxPets(3),
    accounts: ['账号甲'],
    excludedAccounts: new Set<string>(),
    hasAnyPets: true,
    standardCards: false,
    ...overrides,
  };
}

function renderView(overrides: Partial<Parameters<typeof SimulatedBackpackView>[0]> = {}) {
  const view = render(<SimulatedBackpackView {...viewProps(overrides)} />);
  const scrollEl = view.container.querySelector('.sim-page-scroll') as HTMLElement;
  return { ...view, scrollEl };
}

function makeReady(scrollEl: HTMLElement, width = 300) {
  setElementWidth(scrollEl, width);
  act(() => {
    MockResizeObserver.triggerAll();
  });
}

interface AnimateRecord {
  target: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  cancel: ReturnType<typeof vi.fn>;
}

function installAnimateMock() {
  const records: AnimateRecord[] = [];
  const resolvers: Array<() => void> = [];
  const impl = vi.fn(function animate(
    this: Element,
    keyframes: Keyframe[] | PropertyIndexedKeyframes,
    options?: number | KeyframeAnimationOptions,
  ) {
    // 只记录卡片翻转动画；卡片错峰入场等其它动画返回已完成的假句柄，不干扰计数。
    if (!this.classList?.contains('scroll-card-flip__inner')) {
      return { finished: Promise.resolve(), cancel: vi.fn() } as unknown as Animation;
    }
    let resolveFinished!: () => void;
    const finished = new Promise<void>((res) => {
      resolveFinished = res;
    });
    const cancel = vi.fn();
    records.push({
      target: this,
      keyframes: keyframes as Keyframe[],
      options: (options ?? {}) as KeyframeAnimationOptions,
      cancel,
    });
    resolvers.push(() => resolveFinished());
    return { finished, cancel } as unknown as Animation;
  });
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: impl });
  const restore = () => {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: originalAnimate,
    });
  };
  restoreAnimate = restore;
  return {
    records,
    impl,
    resolveAll: async () => {
      for (const resolveFinished of resolvers.splice(0)) resolveFinished();
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
    },
    restore,
  };
}

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function mockRect(el: Element, left: number, top: number, width: number, height: number) {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => makeRect(left, top, width, height),
  });
}

function mockBackpackRects(scrollEl: HTMLElement, pageWidth = 300) {
  const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
  pages.forEach((page) => {
    mockRect(page, 0, 0, pageWidth, 390);
    page.querySelectorAll('.sim-page-grid > *, .sim-standard-grid > *').forEach((item, k) => {
      const col = k % 6;
      const row = Math.floor(k / 6);
      mockRect(item, 4 + col * 64, 4 + row * 58, 60, 54);
    });
  });
}

beforeEach(() => {
  MockResizeObserver.reset();
  setGlobalResizeObserver(MockResizeObserver);
  installMatchMedia(false);
  document.documentElement.removeAttribute('data-motion');
  window.localStorage.removeItem('roco.scrollPageTurnOff');
  window.localStorage.removeItem('roco.pageTurn');
});

afterEach(() => {
  cleanup();
  restoreAnimate?.();
  restoreAnimate = null;
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: originalAnimate,
  });
  act(() => setMyPetsCardDetail('height'));
  setGlobalResizeObserver(originalResizeObserver);
  setMatchMedia(originalMatchMedia);
  document.documentElement.removeAttribute('data-motion');
  window.localStorage.removeItem('roco.scrollPageTurnOff');
  window.localStorage.removeItem('roco.pageTurn');
});

describe('SimulatedBackpackView 滚动翻页接管', () => {
  test('AC-SPT-01 未接管（clientWidth=0）：原 .sim-page-scroll 单页结构，按钮走原切页', () => {
    const { scrollEl } = renderView({ pets: boxPets(2) });
    expect(scrollEl).toHaveClass('sim-page-scroll');
    expect(scrollEl).not.toHaveClass('is-ready');
    expect(scrollEl.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/2');
    const grid = screen.getByTestId('sim-backpack-grid');
    expect(grid.children).toHaveLength(30);
    expect(grid).toHaveAttribute('data-stagger-grid');
    expect(grid).toHaveAttribute('data-page', '账号甲\u0000盒子01\u00000');
    expect(grid).toHaveAttribute('aria-label', '账号甲 盒子01 背包格子');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵1');
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');
  });

  test('AC-SPT-01 单页有数据不接管', () => {
    const { scrollEl } = renderView({ pets: boxPets(1) });
    makeReady(scrollEl);
    expect(scrollEl).not.toHaveClass('is-ready');
    expect(scrollEl.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/1');
  });

  test('AC-SPT-01 无数据仍渲染原 .sim-page-empty，不建 track', () => {
    renderView({ pets: [], hasAnyPets: false });
    expect(screen.getByText('还没有导入精灵数据')).toBeInTheDocument();
    expect(document.querySelector('.sim-page-empty')).not.toBeNull();
    expect(document.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(document.querySelector('.sim-page-scroll')).not.toHaveClass('is-ready');
  });

  test('AC-SPT-02/03/05/AC-CF-09 接管后：track+全部页保留 testid/data-page/aria-label/data-stagger-grid，仅当前页可读可聚焦', () => {
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    expect(scrollEl).toHaveClass('is-ready');
    expect(scrollEl).toHaveClass('sim-page-scroll');
    expect(scrollEl.style.getPropertyValue('--spt-pages')).toBe('3');
    expect(scrollEl.style.getPropertyValue('--spt-page-width')).toBe('300px');
    // AC-HP-08 仿真背包横向翻页 ariaLabel 文案
    expect(scrollEl).toHaveAttribute('role', 'region');
    expect(scrollEl).toHaveAttribute('aria-label', '仿真背包页面，按左右方向键或左右滑动翻页');
    expect(scrollEl.getAttribute('aria-label')).not.toContain('上下');
    const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    expect(pages).toHaveLength(3);
    const grids = screen.getAllByTestId('sim-backpack-grid');
    expect(grids).toHaveLength(3);
    grids.forEach((grid, index) => {
      expect(grid).toHaveAttribute('data-stagger-grid');
      expect(grid).toHaveAttribute('data-page', `账号甲\u0000盒子0${index + 1}\u00000`);
      expect(grid).toHaveAttribute('aria-label', `账号甲 盒子0${index + 1} 背包格子`);
      expect(grid.children).toHaveLength(30);
      expect(pages[index].contains(grid)).toBe(true);
      expect(pages[index].querySelector('.scroll-page-turn__back')).toBeNull();
      expect(pages[index].style.transform).toBe('');
      expect(pages[index].style.getPropertyValue('--spt-dim')).toBe('');
    });
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([false, true, true]);
    expect(pages.map((page) => page.getAttribute('aria-hidden'))).toEqual([null, 'true', 'true']);
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([true, false, false]);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');

    scrollToLeft(scrollEl, 300);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
    expect(screen.getByTestId('sim-backpack-page-1')).toHaveAttribute('aria-current', 'page');
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([true, false, true]);
    expect(pages.map((page) => page.getAttribute('aria-hidden'))).toEqual(['true', null, 'true']);
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([false, true, false]);

    scrollToLeft(scrollEl, 600);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(screen.getByTestId('sim-backpack-next')).toBeDisabled();
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([true, true, false]);
    expect(pages.map((page) => page.getAttribute('aria-hidden'))).toEqual(['true', 'true', null]);
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([false, false, true]);
  });

  test('AC-CF-01/04/06/08 过半切页、页容器无整页 transform/压暗，普通卡逐卡翻转且滚回可逆', async () => {
    const anim = installAnimateMock();
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    mockBackpackRects(scrollEl);
    const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    const assertNoWholePagePose = () => {
      expect(scrollEl.querySelectorAll('.scroll-page-turn__back')).toHaveLength(0);
      pages.forEach((page) => {
        expect(page.style.transform).toBe('');
        expect(page.style.getPropertyValue('--spt-dim')).toBe('');
        expect(page.classList.contains('is-turned')).toBe(false);
      });
    };

    scrollToLeft(scrollEl, 75);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(anim.records).toHaveLength(0);
    assertNoWholePagePose();

    scrollToLeft(scrollEl, 149);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(anim.records).toHaveLength(0);

    scrollToLeft(scrollEl, 150);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(pages[1]).toHaveClass('is-active');
    expect(pages[0]).toHaveAttribute('inert', '');
    assertNoWholePagePose();
    const layer = scrollEl.querySelector('.scroll-card-flip-layer') as HTMLElement;
    expect(layer).not.toBeNull();
    expect(pages[1].contains(layer)).toBe(true);
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    const flips = [...layer.querySelectorAll<HTMLElement>('.scroll-card-flip')];
    expect(flips).toHaveLength(30);
    expect(anim.records).toHaveLength(30);
    flips.forEach((flip, k) => {
      const col = k % 6;
      const row = Math.floor(k / 6);
      expect(flip.style.left).toBe(`${4 + col * 64}px`);
      expect(flip.style.top).toBe(`${4 + row * 58}px`);
      expect(flip.style.width).toBe('60px');
      expect(flip.style.height).toBe('54px');
      expect(flip.style.perspective).toBe('1000px');
      expect(flip.style.pointerEvents).toBe('none');
      expect(flip.querySelectorAll('[data-testid]')).toHaveLength(0);
      expect(flip.querySelectorAll('[id]')).toHaveLength(0);
      const front = flip.querySelector('.scroll-card-flip__face--front') as HTMLElement;
      const back = flip.querySelector('.scroll-card-flip__face--back') as HTMLElement;
      expect(front).toHaveAttribute('aria-hidden', 'true');
      expect(front).toHaveAttribute('inert');
      expect(back).toHaveAttribute('aria-hidden', 'true');
      expect(back).toHaveAttribute('inert');
      expect(front.style.backfaceVisibility).toBe('hidden');
      expect(back.style.backfaceVisibility).toBe('hidden');
      expect(back.style.transform).toBe('rotateY(180deg)');
      if (k === 0) {
        expect(front.textContent).toContain('精灵1');
        expect(back.textContent).toContain('精灵2');
      }
      expect(anim.records[k].options).toMatchObject({
        duration: 420,
        delay: k * 24,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'both',
      });
      expect(anim.records[k].keyframes).toEqual([
        { transform: 'perspective(1000px) rotateY(0deg)' },
        { transform: 'perspective(1000px) rotateY(-180deg)' },
      ]);
    });
    expect(pages[1].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');
    expect(pages[0].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');

    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(pages[1].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[1]).not.toHaveAttribute('inert');
    expect(pages[1].hasAttribute('aria-hidden')).toBe(false);
    expect(anim.records.every((record) => record.cancel.mock.calls.length > 0)).toBe(true);

    // 滚回上一页：反向逐卡翻转（front=旧页 2 的卡，back=新页 1 的卡）
    scrollToLeft(scrollEl, 0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(pages[0]).toHaveClass('is-active');
    expect(anim.records).toHaveLength(60);
    const backLayer = scrollEl.querySelector('.scroll-card-flip-layer') as HTMLElement;
    expect(backLayer).not.toBeNull();
    const backFlips = [...backLayer.querySelectorAll<HTMLElement>('.scroll-card-flip')];
    expect(backFlips).toHaveLength(30);
    expect(backFlips[0].querySelector('.scroll-card-flip__face--front')?.textContent).toContain('精灵2');
    expect(backFlips[0].querySelector('.scroll-card-flip__face--back')?.textContent).toContain('精灵1');
    expect(anim.records[30].options).toMatchObject({
      duration: 420,
      delay: 0,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      fill: 'both',
    });
    assertNoWholePagePose();
    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(pages[0].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[1]).toHaveAttribute('inert', '');
    expect(pages[0]).not.toHaveAttribute('inert');
  });

  test('AC-CF-04 标准卡模式切页：30 个槽位（含空槽）逐张翻转，布局与 testid 不变', async () => {
    const anim = installAnimateMock();
    const { scrollEl } = renderView({ pets: boxPets(3), standardCards: true });
    makeReady(scrollEl);
    mockBackpackRects(scrollEl);
    const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    scrollToLeft(scrollEl, 150);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    const layer = scrollEl.querySelector('.scroll-card-flip-layer') as HTMLElement;
    expect(layer).not.toBeNull();
    expect(pages[1].contains(layer)).toBe(true);
    const flips = [...layer.querySelectorAll<HTMLElement>('.scroll-card-flip')];
    expect(flips).toHaveLength(30);
    expect(anim.records).toHaveLength(30);
    const firstFront = flips[0].querySelector('.scroll-card-flip__face--front') as HTMLElement;
    const firstBack = flips[0].querySelector('.scroll-card-flip__face--back') as HTMLElement;
    expect(firstFront.textContent).toContain('精灵1');
    expect(firstBack.textContent).toContain('精灵2');
    expect(flips[1].querySelector('.sim-standard-empty')).not.toBeNull();
    expect(flips[0].querySelectorAll('[data-testid]')).toHaveLength(0);
    expect(flips[0].querySelectorAll('[id]')).toHaveLength(0);
    flips.forEach((flip, k) => {
      expect(flip.style.perspective).toBe('1000px');
      expect(flip.style.pointerEvents).toBe('none');
      expect(anim.records[k].options).toMatchObject({
        duration: 420,
        delay: k * 24,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'both',
      });
      expect(anim.records[k].keyframes[1]).toEqual({ transform: 'perspective(1000px) rotateY(-180deg)' });
    });
    expect(pages[1].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');
    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    const standardGrids = screen.getAllByTestId('sim-standard-cards');
    expect(standardGrids).toHaveLength(3);
    standardGrids.forEach((grid) => {
      expect(grid).toHaveClass('sim-standard-grid');
      expect(grid.children).toHaveLength(30);
    });
    expect(pages[1].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[1]).not.toHaveAttribute('inert');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
  });

  test('AC-CF-05 连续快速切页：上一轮立即取消清理，只留最后一轮且页码内容正确', async () => {
    const anim = installAnimateMock();
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    mockBackpackRects(scrollEl);
    installScrollTo(scrollEl);
    const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(anim.records).toHaveLength(30);
    const firstRound = anim.records.slice(0, 30);
    expect(scrollEl.querySelectorAll('.scroll-card-flip-layer')).toHaveLength(1);
    expect(pages[1].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');

    // 第一轮动画尚未结束就继续翻到第 3 页
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(firstRound.every((record) => record.cancel.mock.calls.length > 0)).toBe(true);
    expect(anim.records).toHaveLength(60);
    expect(scrollEl.querySelectorAll('.scroll-card-flip-layer')).toHaveLength(1);
    expect(pages[2]).toHaveClass('is-active');
    expect(pages[2]).not.toHaveAttribute('inert');
    expect(pages[1]).toHaveAttribute('inert', '');
    expect(pages[1]).not.toHaveClass('is-active');
    expect(pages[1].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[2].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');
    const layer = scrollEl.querySelector('.scroll-card-flip-layer') as HTMLElement;
    const flips = [...layer.querySelectorAll<HTMLElement>('.scroll-card-flip')];
    expect(flips).toHaveLength(30);
    expect(flips[0].querySelector('.scroll-card-flip__face--front')?.textContent).toContain('精灵2');
    expect(flips[0].querySelector('.scroll-card-flip__face--back')?.textContent).toContain('精灵3');
    expect(anim.records[30].options.delay).toBe(0);

    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(pages[2].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[2]).not.toHaveAttribute('inert');
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
  });

  test('AC-SPT-07 按钮/页码/±10 统一走 goTo：smooth 滚动，滚动事件后页脚与页码窗口同步', () => {
    const { scrollEl } = renderView({ pets: boxPets(12) });
    makeReady(scrollEl);
    const { calls } = installScrollTo(scrollEl);
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(calls[calls.length - 1]).toEqual({ left: 300, behavior: 'smooth' });
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/12');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
    expect(screen.getByTestId('sim-backpack-page-1')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByTestId('sim-backpack-page-5'));
    expect(calls[calls.length - 1]).toEqual({ left: 1500, behavior: 'smooth' });
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('6/12');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子06 · 1/30');

    fireEvent.click(screen.getByTestId('sim-backpack-forward10'));
    expect(calls[calls.length - 1]).toEqual({ left: 3300, behavior: 'smooth' });
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('12/12');
    expect(screen.queryByTestId('sim-backpack-page-0')).toBeNull();
    expect(screen.getByTestId('sim-backpack-page-11')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('sim-backpack-forward10')).toBeDisabled();

    fireEvent.click(screen.getByTestId('sim-backpack-back10'));
    expect(calls[calls.length - 1]).toEqual({ left: 300, behavior: 'smooth' });
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/12');
    expect(screen.getByTestId('sim-backpack-page-1')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('sim-backpack-page-11')).toBeNull();
    expect(screen.getByTestId('sim-backpack-page-10')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('sim-backpack-prev'));
    expect(calls[calls.length - 1]).toEqual({ left: 0, behavior: 'smooth' });
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/12');
    expect(screen.getByTestId('sim-backpack-page-0')).toHaveAttribute('aria-current', 'page');
  });

  test('AC-SPT-08/AC-CF-06 减少动态：按钮 auto 立即换页，不建翻转层不调 animate，过半切页、滚回恢复', () => {
    const anim = installAnimateMock();
    installMatchMedia(true);
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    mockBackpackRects(scrollEl);
    const { calls } = installScrollTo(scrollEl, { dispatch: false });
    const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(calls[0]).toEqual({ left: 300, behavior: 'auto' });
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(anim.records).toHaveLength(0);
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([false, true, false]);
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([true, false, true]);
    pages.forEach((page) => {
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
      expect(page.querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    });
    // 过半阈值：149（round(0.4967)=0）切回第 1 页；150（round(0.5)=1）又回到第 2 页
    scrollToLeft(scrollEl, 149);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([true, false, false]);
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([false, true, true]);
    scrollToLeft(scrollEl, 150);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([false, true, false]);
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([true, false, true]);
    scrollToLeft(scrollEl, 0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(anim.records).toHaveLength(0);
  });

  test('AC-CF-05/06 翻转中切到减少动态或 data-motion=off 立即收尾清理；关回后恢复卡片翻转', async () => {
    const anim = installAnimateMock();
    const mm = installMatchMedia(false);
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    mockBackpackRects(scrollEl);
    const pages = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    scrollToLeft(scrollEl, 150);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(anim.records).toHaveLength(30);
    expect(scrollEl.querySelectorAll('.scroll-card-flip-layer')).toHaveLength(1);
    expect(pages[1].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');

    act(() => mm.setMatches(true));
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(anim.records.every((record) => record.cancel.mock.calls.length > 0)).toBe(true);
    expect(pages[1].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[1]).toHaveClass('is-active');
    expect(pages[1]).not.toHaveAttribute('inert');
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');

    // 关回普通动态后，下次切页继续卡片翻转
    act(() => mm.setMatches(false));
    scrollToLeft(scrollEl, 450);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(anim.records).toHaveLength(60);
    expect(scrollEl.querySelectorAll('.scroll-card-flip-layer')).toHaveLength(1);
    expect(pages[2].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');

    // html[data-motion='off'] 同样立即收尾，不再播动画
    document.documentElement.setAttribute('data-motion', 'off');
    scrollToLeft(scrollEl, 0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(pages[2].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
    expect(pages[0]).toHaveClass('is-active');
    expect(pages[0]).not.toHaveAttribute('inert');
    expect(anim.records).toHaveLength(60);
    expect(anim.records.slice(30).every((record) => record.cancel.mock.calls.length > 0)).toBe(true);
  });

  test('AC-CF-10 翻转进行中切账号：立即取消动画、移除覆盖层、恢复页面状态并停在 1/n', async () => {
    const anim = installAnimateMock();
    const pets = [...boxPets(3, '账号甲'), ...boxPets(2, '账号乙')];
    const accounts = ['账号甲', '账号乙'];
    const view = renderView({ pets, accounts, activeAccount: '账号甲' });
    const { scrollEl } = view;
    makeReady(scrollEl);
    mockBackpackRects(scrollEl);
    scrollToLeft(scrollEl, 150);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(anim.records).toHaveLength(30);
    expect(scrollEl.querySelectorAll('.scroll-card-flip-layer')).toHaveLength(1);
    const pagesBefore = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    expect(pagesBefore[1].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-flipping', 'true');

    view.rerender(<SimulatedBackpackView {...viewProps({ pets, accounts, activeAccount: '账号乙' })} />);
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(anim.records.every((record) => record.cancel.mock.calls.length > 0)).toBe(true);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/2');
    const pagesAfter = [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
    expect(pagesAfter).toHaveLength(2);
    expect(pagesAfter.map((page) => page.classList.contains('is-active'))).toEqual([true, false]);
    expect(pagesAfter.map((page) => page.hasAttribute('inert'))).toEqual([false, true]);
    pagesAfter.forEach((page) => {
      expect(page.querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-flipping');
      expect(page.style.transform).toBe('');
    });
    expect(anim.records).toHaveLength(30);
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子01 · 1/30');
  });

  test('AC-SPT-09 切账号：scrollLeft=0、页码回 1/n、chip 窗口重置', () => {
    const pets = [...boxPets(12, '账号甲'), ...boxPets(2, '账号乙')];
    const accounts = ['账号甲', '账号乙'];
    const view = renderView({ pets, accounts, activeAccount: '账号甲' });
    const { scrollEl } = view;
    makeReady(scrollEl);
    installScrollTo(scrollEl);
    fireEvent.click(screen.getByTestId('sim-backpack-forward10'));
    fireEvent.click(screen.getByTestId('sim-backpack-forward10'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('12/12');
    expect(scrollEl.scrollLeft).toBe(3300);
    expect(screen.queryByTestId('sim-backpack-page-0')).toBeNull();

    view.rerender(<SimulatedBackpackView {...viewProps({ pets, accounts, activeAccount: '账号乙' })} />);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/2');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子01 · 1/30');
    expect(screen.getByTestId('sim-backpack-page-0')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('sim-backpack-page-1')).toBeInTheDocument();
    expect(screen.queryByTestId('sim-backpack-back10')).toBeNull();

    view.rerender(<SimulatedBackpackView {...viewProps({ pets, accounts, activeAccount: '账号甲' })} />);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/12');
    expect(screen.getByTestId('sim-backpack-page-0')).toBeInTheDocument();
    expect(screen.getByTestId('sim-backpack-page-9')).toBeInTheDocument();
    expect(screen.queryByTestId('sim-backpack-page-10')).toBeNull();
  });

  test('AC-SPT-09 切标准卡：全部页换标准卡网格、保留结构与无奖牌样式、仍可滚动翻页', () => {
    const pets = [
      pet({ name: '无牌精灵', account: '账号甲', boxGroup: '盒子01', boxNumber: 1, slotOrder: 1, voiceDb: 10, medalBody: '' }),
      pet({ name: '二盒精灵', account: '账号甲', boxGroup: '盒子02', boxNumber: 2, slotOrder: 2 }),
      pet({ name: '三盒精灵', account: '账号甲', boxGroup: '盒子03', boxNumber: 3, slotOrder: 3 }),
    ];
    const view = renderView({ pets });
    const { scrollEl } = view;
    makeReady(scrollEl);
    installScrollTo(scrollEl);
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(scrollEl.scrollLeft).toBe(600);

    view.rerender(<SimulatedBackpackView {...viewProps({ pets, standardCards: true })} />);
    expect(scrollEl).toHaveClass('sim-page-scroll-standard');
    expect(screen.queryAllByTestId('sim-backpack-grid')).toHaveLength(0);
    const standardGrids = screen.getAllByTestId('sim-standard-cards');
    expect(standardGrids).toHaveLength(3);
    standardGrids.forEach((grid) => {
      expect(grid).toHaveClass('sim-standard-grid');
      expect(grid.children).toHaveLength(30);
      expect(grid).toHaveAttribute('data-stagger-grid');
    });
    expect(scrollEl.scrollLeft).toBe(600);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    const firstGrid = standardGrids[0];
    expect(firstGrid.querySelector('.sim-std-card')?.className).toContain('sim-std-no-medal');
    scrollToLeft(scrollEl, 0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子01 · 1/30');
  });

  test('AC-SPT-09 页数减少时 scrollLeft 夹到有效范围（最后页），页脚同步', () => {
    const pets3 = boxPets(3);
    const view = renderView({ pets: pets3 });
    makeReady(view.scrollEl);
    scrollToLeft(view.scrollEl, 600);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    view.rerender(<SimulatedBackpackView {...viewProps({ pets: pets3.slice(0, 2) })} />);
    expect(view.scrollEl.scrollLeft).toBe(300);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
  });

  test('AC-SPT-09 翻页不触发 stagger 重播：任意页卡片无入场动画；切账号/切卡片样式仍重挂重播', () => {
    const originalAnimate = Element.prototype.animate;
    const calls: Element[] = [];
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: function animate(this: Element) {
        calls.push(this);
        return { cancel: () => {}, finished: Promise.resolve() };
      },
    });
    try {
      const pets = [...boxPets(3, '账号甲'), ...boxPets(2, '账号乙')];
      const accounts = ['账号甲', '账号乙'];
      const view = renderView({ pets, accounts, activeAccount: '账号甲' });
      const { scrollEl } = view;
      // 初次挂载：首屏 stagger 只给固定位置的第 0 页
      const initialGrids = screen.getAllByTestId('sim-backpack-grid');
      expect(initialGrids).toHaveLength(1);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.length).toBeLessThanOrEqual(20);
      expect(calls.every((el) => initialGrids[0].contains(el))).toBe(true);
      // 接管后的首次布局：只给固定第 0 页播首屏 stagger，其余页不参与
      calls.length = 0;
      makeReady(scrollEl);
      expect(scrollEl).toHaveClass('is-ready');
      const grids = screen.getAllByTestId('sim-backpack-grid');
      expect(grids).toHaveLength(3);
      grids.forEach((grid) => expect(grid.children).toHaveLength(30));
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.length).toBeLessThanOrEqual(20);
      expect(calls.every((el) => grids[0].contains(el))).toBe(true);
      expect(calls.every((el) => !grids[1].contains(el) && !grids[2].contains(el))).toBe(true);

      // 滚到第 2 页 / 第 3 页 / 再滚回第 1 页：都不触发 stagger，所有卡片立即可见（无入场动画）
      calls.length = 0;
      scrollToLeft(scrollEl, 300);
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
      expect(calls).toHaveLength(0);
      scrollToLeft(scrollEl, 600);
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
      expect(calls).toHaveLength(0);
      scrollToLeft(scrollEl, 0);
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
      expect(calls).toHaveLength(0);
      // 再滚回第 2 页（上一页）仍不重播
      scrollToLeft(scrollEl, 300);
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
      expect(calls).toHaveLength(0);
      expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(3);

      // 切账号：stagger 宿主 key 含账号 → 重挂，仅第 0 页首屏重播
      calls.length = 0;
      view.rerender(
        <SimulatedBackpackView {...viewProps({ pets, accounts, activeAccount: '账号乙' })} />,
      );
      const accountBGrids = screen.getAllByTestId('sim-backpack-grid');
      expect(accountBGrids).toHaveLength(2);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.length).toBeLessThanOrEqual(20);
      expect(calls.every((el) => accountBGrids[0].contains(el))).toBe(true);
      expect(calls.every((el) => !accountBGrids[1].contains(el))).toBe(true);

      // 切卡片样式：key 含 standard → 重挂，标准卡网格重播，普通网格不再播
      calls.length = 0;
      view.rerender(
        <SimulatedBackpackView
          {...viewProps({ pets, accounts, activeAccount: '账号乙', standardCards: true })}
        />,
      );
      const standardGrids = screen.getAllByTestId('sim-standard-cards');
      expect(standardGrids).toHaveLength(2);
      expect(screen.queryAllByTestId('sim-backpack-grid')).toHaveLength(0);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.length).toBeLessThanOrEqual(20);
      expect(calls.every((el) => standardGrids[0].contains(el))).toBe(true);
      expect(calls.every((el) => !standardGrids[1].contains(el))).toBe(true);
    } finally {
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: originalAnimate,
      });
    }
  });

  test('AC-SPT-09 翻离第 1 页时收尾首屏入场动画，滚回不重播；切账号复位不误收尾新首屏', () => {
    const originalAnimate = Element.prototype.animate;
    const originalGetAnimations = (Element.prototype as { getAnimations?: unknown }).getAnimations;
    const calls: Element[] = [];
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: function animate(this: Element) {
        calls.push(this);
        return { cancel: () => {}, finished: Promise.resolve() };
      },
    });
    try {
      const pets = [...boxPets(3, '账号甲'), ...boxPets(2, '账号乙')];
      const accounts = ['账号甲', '账号乙'];
      const view = renderView({ pets, accounts, activeAccount: '账号甲' });
      const { scrollEl } = view;
      makeReady(scrollEl);
      const grids = screen.getAllByTestId('sim-backpack-grid');
      const animations = [
        { playState: 'running', finish: vi.fn() },
        { playState: 'pending', finish: vi.fn() },
        { playState: 'finished', finish: vi.fn() },
      ];
      animations.forEach((animation) => {
        animation.finish.mockImplementation(() => {
          animation.playState = 'finished';
        });
      });
      Object.defineProperty(grids[0], 'getAnimations', {
        configurable: true,
        value: () => animations,
      });
      calls.length = 0;
      scrollToLeft(scrollEl, 300);
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
      // 只收尾 running / pending 的入场动画；已结束的不动
      expect(animations[0].finish).toHaveBeenCalledTimes(1);
      expect(animations[1].finish).toHaveBeenCalledTimes(1);
      expect(animations[2].finish).not.toHaveBeenCalled();
      calls.length = 0;
      scrollToLeft(scrollEl, 0);
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
      expect(calls).toHaveLength(0);
      expect(animations[0].finish).toHaveBeenCalledTimes(1);

      // 切账号复位触发的 onIndexChange(0) 不得收尾新账号刚启动的首屏 stagger
      const switchFinish = vi.fn();
      Object.defineProperty(Element.prototype, 'getAnimations', {
        configurable: true,
        writable: true,
        value: () => [{ playState: 'running', finish: switchFinish }],
      });
      view.rerender(
        <SimulatedBackpackView {...viewProps({ pets, accounts, activeAccount: '账号乙' })} />,
      );
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/2');
      expect(switchFinish).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: originalAnimate,
      });
      Object.defineProperty(Element.prototype, 'getAnimations', {
        configurable: true,
        writable: true,
        value: originalGetAnimations,
      });
    }
  });

  test('AC-SPT-10 scrollTo 缺失/抛错：按钮仍翻页，回退设 scrollLeft 并同步页脚', () => {
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    Object.defineProperty(scrollEl, 'scrollTo', { configurable: true, writable: true, value: undefined });
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(scrollEl.scrollLeft).toBe(300);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    Object.defineProperty(scrollEl, 'scrollTo', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('boom');
      },
    });
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(scrollEl.scrollLeft).toBe(600);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
  });

  test('AC-SPT-10 ResizeObserver 缺失退回 window resize；键盘 End/Home 翻页', () => {
    setGlobalResizeObserver(undefined);
    const { scrollEl } = renderView({ pets: boxPets(3) });
    expect(scrollEl).not.toHaveClass('is-ready');
    setElementWidth(scrollEl, 300);
    act(() => {
      fireEvent(window, new Event('resize'));
    });
    expect(scrollEl).toHaveClass('is-ready');
    scrollEl.focus();
    fireEvent.keyDown(scrollEl, { key: 'End' });
    expect(scrollEl.scrollLeft).toBe(600);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    fireEvent.keyDown(scrollEl, { key: 'Home' });
    expect(scrollEl.scrollLeft).toBe(0);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
  });

  test('AC-SPT-12 关闭偏好：不渲染 ScrollPageTurn，按原单页渲染当前页，按钮/页码直接切页且不滚动', () => {
    setScrollPageTurnEnabled(false);
    const { scrollEl } = renderView({ pets: boxPets(3) });
    makeReady(scrollEl);
    expect(scrollEl).toHaveClass('sim-page-scroll');
    expect(scrollEl).not.toHaveClass('scroll-page-turn');
    expect(scrollEl).not.toHaveClass('is-ready');
    expect(document.querySelector('.scroll-page-turn')).toBeNull();
    expect(document.querySelector('.is-ready')).toBeNull();
    expect(document.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(screen.getByTestId('sim-backpack-grid').children).toHaveLength(30);
    expect(screen.getByTestId('sim-backpack-grid')).toHaveAttribute('data-stagger-grid');

    const scrollSpy = vi.fn();
    Object.defineProperty(scrollEl, 'scrollTo', { configurable: true, writable: true, value: scrollSpy });
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');
    expect(scrollEl.scrollLeft).toBe(0);
    expect(scrollSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('sim-backpack-prev'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    fireEvent.click(screen.getByTestId('sim-backpack-page-2'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵3');
    expect(scrollEl.scrollLeft).toBe(0);
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  test('AC-SPT-12 关闭偏好：翻页保留原首屏 stagger（新页重播、旧页卸载）', () => {
    setScrollPageTurnEnabled(false);
    const originalAnimate = Element.prototype.animate;
    const calls: Element[] = [];
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: function animate(this: Element) {
        calls.push(this);
        return { cancel: () => {}, finished: Promise.resolve() };
      },
    });
    try {
      renderView({ pets: boxPets(3) });
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.length).toBeLessThanOrEqual(20);
      calls.length = 0;
      fireEvent.click(screen.getByTestId('sim-backpack-next'));
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
      expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
      const grid = screen.getByTestId('sim-backpack-grid');
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.length).toBeLessThanOrEqual(20);
      expect(calls.every((el) => grid.contains(el))).toBe(true);
    } finally {
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: originalAnimate,
      });
    }
  });

  test('AC-SPT-12 已挂载背包即时响应切换：关闭回单页并保持当前页，重新开启恢复滚动翻页并停在当前页', () => {
    const view = renderView({ pets: boxPets(3) });
    const { scrollEl } = view;
    makeReady(scrollEl);
    expect(scrollEl).toHaveClass('scroll-page-turn');
    expect(scrollEl).toHaveClass('is-ready');
    scrollToLeft(scrollEl, 300);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');

    act(() => setScrollPageTurnEnabled(false));
    const legacyEl = screen.getByTestId('sim-backpack').querySelector('.sim-page-scroll') as HTMLElement;
    expect(legacyEl).not.toBeNull();
    expect(legacyEl).not.toBe(scrollEl);
    expect(legacyEl).not.toHaveClass('scroll-page-turn');
    expect(legacyEl).not.toHaveClass('is-ready');
    expect(document.querySelector('.scroll-page-turn')).toBeNull();
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');

    // 关闭状态下按钮直接切页，保持单页结构
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵3');
    expect(document.querySelector('.scroll-page-turn')).toBeNull();

    // 重新开启：ScrollPageTurn 重新挂载并按 activeIndex 对齐 scrollLeft，停在当前页
    act(() => setScrollPageTurnEnabled(true));
    const revived = screen.getByTestId('sim-backpack').querySelector('.sim-page-scroll') as HTMLElement;
    expect(revived).not.toBe(legacyEl);
    expect(revived).toHaveClass('scroll-page-turn');
    makeReady(revived, 300);
    expect(revived).toHaveClass('is-ready');
    expect(revived.scrollLeft).toBe(600);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(3);
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子03 · 1/30');
    expect(screen.getAllByTestId('sim-backpack-pet')[2]).toHaveTextContent('精灵3');
  });
});

describe('SimulatedBackpackView 翻页效果三选一（T-20261222-07）', () => {
  test('AC-PT-04 默认 scroll：main[data-page-turn="scroll"]，渲染 ScrollPageTurn，无百叶节点', () => {
    const view = renderView({ pets: boxPets(3) });
    const main = screen.getByTestId('sim-backpack');
    expect(main).toHaveAttribute('data-page-turn', 'scroll');
    makeReady(view.scrollEl);
    expect(view.scrollEl).toHaveClass('scroll-page-turn');
    expect(view.scrollEl).toHaveClass('is-ready');
    expect(view.container.querySelector('.scroll-page-turn__track')).not.toBeNull();
    expect(view.container.querySelector('.blinds-stage')).toBeNull();
    expect(view.container.querySelector('.blinds-overlay')).toBeNull();
    expect(view.container.querySelectorAll('.blinds-blind')).toHaveLength(0);
  });

  test('AC-PT-05 偏好 blinds：main[data-page-turn="blinds"]，无 ScrollPageTurn，当前页内容在 .blinds-stage 内，按钮直接切页', () => {
    window.localStorage.setItem('roco.pageTurn', 'blinds');
    const view = renderView({ pets: boxPets(3) });
    const main = screen.getByTestId('sim-backpack');
    expect(main).toHaveAttribute('data-page-turn', 'blinds');
    expect(readPageTurnMode()).toBe('blinds');

    const scrollEl = view.container.querySelector('.sim-page-scroll') as HTMLElement;
    expect(scrollEl).not.toBeNull();
    expect(scrollEl).not.toHaveClass('scroll-page-turn');
    expect(view.container.querySelector('.scroll-page-turn')).toBeNull();
    expect(view.container.querySelector('.scroll-page-turn__track')).toBeNull();

    const stage = view.container.querySelector('.blinds-stage') as HTMLElement;
    expect(stage).not.toBeNull();
    expect(stage.closest('.sim-page-scroll')).not.toBeNull();
    expect(stage.contains(screen.getByTestId('sim-backpack-footer'))).toBe(false);
    const content = stage.querySelector('.blinds-content') as HTMLElement;
    const grid = screen.getByTestId('sim-backpack-grid');
    expect(grid.parentElement).toBe(content);
    expect(grid.children).toHaveLength(30);
    expect(stage.getAttribute('data-blinds-key')).toBe(`账号甲|账号甲\u0000盒子01\u00000|card`);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/3');
    expect(view.container.querySelector('.blinds-overlay')?.childElementCount ?? 0).toBe(0);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(stage.getAttribute('data-blinds-key')).toBe(`账号甲|账号甲\u0000盒子02\u00000|card`);
  });

  test('AC-PT-07 偏好 off：main[data-page-turn="off"]，单页直切，不建任何翻页效果节点，按钮/页码/±10 正常', () => {
    window.localStorage.setItem('roco.pageTurn', 'off');
    const view = renderView({ pets: boxPets(12) });
    const main = screen.getByTestId('sim-backpack');
    expect(main).toHaveAttribute('data-page-turn', 'off');
    const scrollEl = view.scrollEl;
    expect(scrollEl).not.toBeNull();
    expect(scrollEl).not.toHaveClass('scroll-page-turn');
    expect(view.container.querySelector('.scroll-page-turn')).toBeNull();
    expect(view.container.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(view.container.querySelector('.blinds-stage')).toBeNull();
    expect(view.container.querySelector('.blinds-overlay')).toBeNull();
    expect(view.container.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-grid').children).toHaveLength(30);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/12');

    const scrollSpy = vi.fn();
    Object.defineProperty(scrollEl, 'scrollTo', { configurable: true, writable: true, value: scrollSpy });
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/12');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);

    fireEvent.click(screen.getByTestId('sim-backpack-prev'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/12');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵1');

    fireEvent.click(screen.getByTestId('sim-backpack-forward10'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('11/12');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵11');
    fireEvent.click(screen.getByTestId('sim-backpack-back10'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/12');

    fireEvent.click(screen.getByTestId('sim-backpack-page-2'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/12');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵3');
    expect(scrollSpy).not.toHaveBeenCalled();
    expect(scrollEl.scrollLeft).toBe(0);
    expect(view.container.querySelector('.blinds-stage')).toBeNull();
    expect(view.container.querySelector('.scroll-card-flip-layer')).toBeNull();
  });

  test('AC-PT-08 已挂载切换 滚动→百叶→关闭→滚动：即时生效、保留当前页、越界 clamp、切回滚动对齐位置、无残留无重复网格', () => {
    const view = renderView({ pets: boxPets(3) });
    const main = screen.getByTestId('sim-backpack');
    const originalScrollEl = view.scrollEl;
    makeReady(originalScrollEl);
    mockBackpackRects(originalScrollEl);
    scrollToLeft(originalScrollEl, 300);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');

    // 滚动 → 百叶：保留第 2 页，旧滚动结构完全卸载
    act(() => setPageTurnMode('blinds'));
    expect(main).toHaveAttribute('data-page-turn', 'blinds');
    expect(view.container.querySelector('.scroll-page-turn')).toBeNull();
    expect(view.container.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(view.container.querySelectorAll('.sim-page-scroll')).toHaveLength(1);
    expect(view.container.querySelectorAll('.blinds-stage')).toHaveLength(1);
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
    expect(view.container.querySelector('.blinds-overlay')?.childElementCount ?? 0).toBe(0);

    // 百叶模式下直接切到第 3 页
    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵3');

    // 页数减少：页码越界夹到最后一页（2/2），不丢当前账号
    view.rerender(<SimulatedBackpackView {...viewProps({ pets: boxPets(2) })} />);
    expect(main).toHaveAttribute('data-page-turn', 'blinds');
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');
    expect(view.container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(view.container.querySelector('.blinds-overlay')?.childElementCount ?? 0).toBe(0);

    // 百叶 → 关闭：保留第 2 页，无任何效果节点
    act(() => setPageTurnMode('off'));
    expect(main).toHaveAttribute('data-page-turn', 'off');
    expect(view.container.querySelector('.blinds-stage')).toBeNull();
    expect(view.container.querySelector('.blinds-overlay')).toBeNull();
    expect(view.container.querySelector('.scroll-page-turn')).toBeNull();
    expect(view.container.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(view.container.querySelectorAll('.sim-page-scroll')).toHaveLength(1);
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('精灵2');

    // 关闭 → 滚动：重新挂载 ScrollPageTurn 并按当前页（index=1）对齐滚动位置
    act(() => setPageTurnMode('scroll'));
    expect(main).toHaveAttribute('data-page-turn', 'scroll');
    expect(view.container.querySelector('.blinds-stage')).toBeNull();
    const revived = view.container.querySelector('.sim-page-scroll') as HTMLElement;
    expect(revived).not.toBeNull();
    expect(revived).not.toBe(originalScrollEl);
    expect(revived).toHaveClass('scroll-page-turn');
    makeReady(revived, 300);
    expect(revived).toHaveClass('is-ready');
    expect(revived.scrollLeft).toBe(300);
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(2);
    expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
    expect(screen.getAllByTestId('sim-backpack-pet')[1]).toHaveTextContent('精灵2');
  });

  test('AC-PT-09 减少动态与偏好相互独立：三模式仍可切页，偏好不被改写', () => {
    installMatchMedia(true);
    const modes: PageTurnMode[] = ['scroll', 'blinds', 'off'];
    for (const mode of modes) {
      window.localStorage.setItem('roco.pageTurn', mode);
      const view = renderView({ pets: boxPets(3) });
      expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', mode);
      expect(readPageTurnMode()).toBe(mode);
      if (mode === 'scroll') {
        makeReady(view.scrollEl);
        mockBackpackRects(view.scrollEl);
        installScrollTo(view.scrollEl, { dispatch: false });
      }
      fireEvent.click(screen.getByTestId('sim-backpack-next'));
      expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
      expect(screen.getByTestId('sim-backpack-box')).toHaveTextContent('盒子02 · 1/30');
      expect(view.container.querySelector('.blinds-blind')).toBeNull();
      expect(view.container.querySelector('.scroll-card-flip-layer')).toBeNull();
      expect(window.localStorage.getItem('roco.pageTurn')).toBe(mode);
      expect(readPageTurnMode()).toBe(mode);
      cleanup();
    }
  });

  test('AC-PT-10 无数据：三模式都渲染 .sim-page-empty，不建 track/翻转层/页片', () => {
    const modes: PageTurnMode[] = ['scroll', 'blinds', 'off'];
    for (const mode of modes) {
      window.localStorage.setItem('roco.pageTurn', mode);
      const view = renderView({ pets: [], hasAnyPets: false });
      expect(screen.getByTestId('sim-backpack')).toHaveAttribute('data-page-turn', mode);
      expect(screen.getByText('还没有导入精灵数据')).toBeInTheDocument();
      expect(view.container.querySelector('.sim-page-empty')).not.toBeNull();
      expect(view.container.querySelector('.scroll-page-turn')).toBeNull();
      expect(view.container.querySelector('.scroll-page-turn__track')).toBeNull();
      expect(view.container.querySelector('.scroll-card-flip-layer')).toBeNull();
      expect(view.container.querySelectorAll('.blinds-blind')).toHaveLength(0);
      expect(view.container.querySelector('.blinds-overlay')?.childElementCount ?? 0).toBe(0);
      if (mode === 'blinds') {
        const stage = view.container.querySelector('.blinds-stage') as HTMLElement;
        expect(stage).not.toBeNull();
        expect(stage.querySelector('.sim-page-empty')).not.toBeNull();
      } else {
        expect(view.container.querySelector('.blinds-stage')).toBeNull();
      }
      expect(screen.queryByTestId('sim-backpack-grid')).toBeNull();
      // 空态沿用原页脚：不显示页码/翻页按钮
      expect(screen.queryByTestId('sim-backpack-page-count')).toBeNull();
      expect(screen.queryByTestId('sim-backpack-next')).toBeNull();
      cleanup();
    }
  });
});
