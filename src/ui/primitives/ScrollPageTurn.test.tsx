import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ScrollPageTurn, type ScrollPageTurnHandle, type ScrollPageTurnProps } from './ScrollPageTurn';

type MatchMediaListener = (event: MediaQueryListEvent) => void;

interface MatchMediaControl {
  setMatches: (next: boolean) => void;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  addListener: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
}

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

const originalMatchMedia = window.matchMedia;
const originalResizeObserver = globalThis.ResizeObserver;
const originalAnimate = Element.prototype.animate;

function setGlobalResizeObserver(value: unknown) {
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, writable: true, value });
}

function setMatchMedia(value: unknown) {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value });
}

function installMatchMedia(initial: boolean, mode: 'modern' | 'legacy' = 'modern'): MatchMediaControl {
  const listeners = new Set<MatchMediaListener>();
  let matches = initial;
  const addEventListener = vi.fn((type: string, listener: MatchMediaListener) => {
    if (type === 'change') listeners.add(listener);
  });
  const removeEventListener = vi.fn((type: string, listener: MatchMediaListener) => {
    if (type === 'change') listeners.delete(listener);
  });
  const addListener = vi.fn((listener: MatchMediaListener) => listeners.add(listener));
  const removeListener = vi.fn((listener: MatchMediaListener) => listeners.delete(listener));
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

function installScrollTo(
  el: HTMLElement,
  options: { throws?: boolean; dispatch?: boolean; setLeft?: boolean } = {},
) {
  const calls: Array<{ left?: number; behavior?: ScrollBehavior }> = [];
  const impl = vi.fn((arg: ScrollToOptions | number, x?: number) => {
    if (options.throws) throw new Error('scrollTo failed');
    const normalized: ScrollToOptions = typeof arg === 'number' ? { left: x ?? arg } : arg;
    calls.push(normalized);
    if (options.setLeft !== false && typeof normalized.left === 'number') el.scrollLeft = normalized.left;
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

interface AnimateRecord {
  target: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  cancel: ReturnType<typeof vi.fn>;
  resolve: () => void;
}

function installAnimateMock() {
  const records: AnimateRecord[] = [];
  const impl = vi.fn(function animate(
    this: Element,
    keyframes: Keyframe[] | PropertyIndexedKeyframes,
    options?: number | KeyframeAnimationOptions,
  ) {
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
      resolve: resolveFinished,
    });
    return { finished, cancel } as unknown as Animation;
  });
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: impl });
  return {
    records,
    impl,
    resolveAll: async () => {
      for (const record of records.splice(0)) record.resolve();
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
    },
  };
}

function pagesOf(scrollEl: HTMLElement): HTMLElement[] {
  return [...scrollEl.querySelectorAll<HTMLElement>('.scroll-page-turn__page')];
}

const DEFAULT_PAGES = [
  <div key="p0">第一页内容</div>,
  <div key="p1">第二页内容</div>,
  <div key="p2">第三页内容</div>,
];

function renderTurn(overrides: Partial<ScrollPageTurnProps> = {}) {
  const ref = createRef<ScrollPageTurnHandle>();
  const onIndexChange = vi.fn();
  const props: ScrollPageTurnProps = {
    pages: DEFAULT_PAGES,
    activeIndex: 0,
    onIndexChange,
    resetKey: 'A',
    className: 'test-scroll',
    ariaLabel: '测试翻页',
    ...overrides,
  };
  const utils = render(<ScrollPageTurn ref={ref} {...props} />);
  const scrollEl = utils.container.querySelector('.scroll-page-turn') as HTMLElement;
  return { ...utils, ref, onIndexChange, scrollEl, props };
}

function makeReady(scrollEl: HTMLElement, width = 300) {
  setElementWidth(scrollEl, width);
  act(() => {
    MockResizeObserver.triggerAll();
  });
}

beforeEach(() => {
  MockResizeObserver.reset();
  setGlobalResizeObserver(MockResizeObserver);
  installMatchMedia(false);
  document.documentElement.removeAttribute('data-motion');
});

afterEach(() => {
  cleanup();
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: originalAnimate,
  });
  document.documentElement.removeAttribute('data-motion');
  setGlobalResizeObserver(originalResizeObserver);
  setMatchMedia(originalMatchMedia);
  vi.restoreAllMocks();
});

describe('ScrollPageTurn 原语（横向，轻量整页过渡）', () => {
  test('AC-SPT-01 未接管（clientWidth=0）只渲染当前页：不加 is-ready、不建 track', () => {
    const { scrollEl, queryByText } = renderTurn({ activeIndex: 1 });
    expect(scrollEl).toHaveClass('scroll-page-turn', 'test-scroll');
    expect(scrollEl).not.toHaveClass('is-ready');
    expect(scrollEl.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(scrollEl.querySelectorAll('.scroll-page-turn__page')).toHaveLength(0);
    expect(queryByText('第二页内容')).not.toBeNull();
    expect(queryByText('第一页内容')).toBeNull();
    expect(queryByText('第三页内容')).toBeNull();
    expect(scrollEl).toHaveAttribute('role', 'region');
    expect(scrollEl).toHaveAttribute('tabindex', '0');
    expect(scrollEl).toHaveAttribute('aria-label', '测试翻页');
    expect(scrollEl.querySelectorAll('[inert]')).toHaveLength(0);
    expect(scrollEl.style.getPropertyValue('--spt-pages')).toBe('');
  });

  test('AC-SPT-01 单页（pages<2）即使测得宽度也不接管', () => {
    const { scrollEl, queryByText } = renderTurn({ pages: [<div key="only">唯一页</div>] });
    setElementWidth(scrollEl, 300);
    act(() => {
      MockResizeObserver.triggerAll();
    });
    expect(scrollEl).not.toHaveClass('is-ready');
    expect(scrollEl.querySelector('.scroll-page-turn__track')).toBeNull();
    expect(queryByText('唯一页')).not.toBeNull();
  });

  test('AC-SPT-02/AC-CF-01 测得宽度后加 is-ready：CSS 变量、track、全部页、仅当前页可读、无整页纸背', () => {
    const { scrollEl, getByText } = renderTurn();
    makeReady(scrollEl, 300);
    expect(scrollEl).toHaveClass('is-ready');
    expect(scrollEl.style.getPropertyValue('--spt-pages')).toBe('3');
    expect(scrollEl.style.getPropertyValue('--spt-page-width')).toBe('300px');
    expect(scrollEl.style.getPropertyValue('--spt-page-height')).toBe('');
    expect(scrollEl.querySelector('.scroll-page-turn__track')).not.toBeNull();
    const pages = pagesOf(scrollEl);
    expect(pages).toHaveLength(3);
    expect(pages.map((page) => page.style.zIndex)).toEqual(['3', '2', '1']);
    expect(scrollEl.querySelectorAll('.scroll-page-turn__back')).toHaveLength(0);
    pages.forEach((page, index) => {
      const front = page.querySelector('.scroll-page-turn__front');
      expect(front).not.toBeNull();
      expect(front?.textContent).toContain(`第${['一', '二', '三'][index]}页内容`);
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
      expect(page.classList.contains('is-turned')).toBe(false);
      expect(page.classList.contains('is-active')).toBe(index === 0);
    });
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([false, true, true]);
    expect(pages.map((page) => page.getAttribute('aria-hidden'))).toEqual([null, 'true', 'true']);
    expect(getByText('第一页内容')).toBeInTheDocument();
    expect(getByText('第三页内容')).toBeInTheDocument();
  });

  test('AC-SPT-02/AC-CF-01/08 CSS 守卫：滚动轨道、sticky 页、轻量整页过渡，无逐卡翻转/透视规则', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const start = css.indexOf('.scroll-page-turn {');
    expect(start).toBeGreaterThanOrEqual(0);
    const block = css.slice(start);
    const rule = (selector: string) => {
      const index = block.indexOf(`${selector} {`);
      expect(index, `missing rule ${selector}`).toBeGreaterThanOrEqual(0);
      return block.slice(index, block.indexOf('}', index) + 1);
    };
    const base = rule('.scroll-page-turn');
    expect(base).not.toMatch(/visibility\s*:\s*hidden|opacity\s*:\s*0|display\s*:\s*none/);
    const ready = rule('.scroll-page-turn.is-ready');
    expect(ready).toMatch(/overflow-x\s*:\s*auto/);
    expect(ready).toMatch(/overflow-y\s*:\s*hidden/);
    expect(ready).toMatch(/overscroll-behavior-x\s*:\s*contain/);
    expect(ready).toMatch(/touch-action\s*:\s*pan-x/);
    expect(ready).not.toMatch(/overflow-y\s*:\s*auto|pan-y/);
    const track = rule('.scroll-page-turn__track');
    expect(track).toMatch(/display\s*:\s*flex/);
    expect(track).toMatch(/flex-direction\s*:\s*row/);
    expect(track).toMatch(/width\s*:\s*calc\(var\(--spt-pages[^)]*\)\s*\*\s*var\(--spt-page-width/);
    expect(track).toMatch(/height\s*:\s*100%/);
    expect(track).not.toMatch(/--spt-page-height/);
    const page = rule('.scroll-page-turn__page');
    expect(page).toMatch(/position\s*:\s*sticky/);
    expect(page).toMatch(/left\s*:\s*0/);
    expect(page).toMatch(/top\s*:\s*auto/);
    expect(page).toMatch(/flex\s*:\s*0\s+0\s+auto/);
    expect(page).toMatch(/width\s*:\s*var\(--spt-page-width/);
    expect(page).toMatch(/height\s*:\s*100%/);
    expect(page).not.toMatch(/rotateY|perspective|--spt-dim|backface-visibility|transform-origin|will-change\s*:\s*transform/);
    expect(block).not.toContain('--spt-dim');
    expect(block).not.toContain('.scroll-page-turn__back');
    const hideInactive = rule('.scroll-page-turn.is-ready .scroll-page-turn__page');
    expect(hideInactive).toMatch(/visibility\s*:\s*hidden/);
    const showActive = rule('.scroll-page-turn.is-ready .scroll-page-turn__page.is-active');
    expect(showActive).toMatch(/visibility\s*:\s*visible/);
    const front = rule('.scroll-page-turn__front');
    expect(front).toMatch(/position\s*:\s*absolute/);
    const turning = rule(".scroll-page-turn__front[data-turning='true']");
    expect(turning).toMatch(/will-change\s*:\s*transform/);
    expect(rule('.scroll-page-turn:focus-visible')).toMatch(/outline/);

    const blindsStart = block.indexOf('.blinds-stage {');
    const pageTurnCss = blindsStart > 0 ? block.slice(0, blindsStart) : block;
    expect(pageTurnCss).not.toContain('.scroll-card-flip');
    expect(pageTurnCss).not.toContain('spt-card-flip');
    expect(pageTurnCss).not.toMatch(/rotateY|perspective\s*:\s*1000px|preserve-3d/);
  });

  test('AC-CF-02 前进切页只播一次整页轻量过渡：不克隆 DOM、不测量卡片 rect、220ms translate3d+opacity', async () => {
    const anim = installAnimateMock();
    const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode');
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const pages = [
      <div key="p0" className="sim-page-grid"><div id="card-0">旧卡0</div></div>,
      <div key="p1" className="sim-page-grid"><div id="card-1">新卡1</div></div>,
      <div key="p2" className="sim-page-grid"><div id="card-2">新卡2</div></div>,
    ];
    const { scrollEl } = renderTurn({ pages });
    makeReady(scrollEl, 300);
    const pageEls = pagesOf(scrollEl);
    scrollToLeft(scrollEl, 150);

    expect(pageEls[1]).toHaveClass('is-active');
    expect(pageEls[1]).not.toHaveAttribute('inert');
    expect(pageEls[0]).toHaveAttribute('inert', '');
    expect(pageEls[0]).toHaveAttribute('aria-hidden', 'true');
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
    expect(scrollEl.querySelectorAll('.scroll-card-flip')).toHaveLength(0);
    expect(cloneSpy).not.toHaveBeenCalled();
    expect(rectSpy).not.toHaveBeenCalled();

    expect(anim.records).toHaveLength(1);
    const rec = anim.records[0];
    const front = pageEls[1].querySelector('.scroll-page-turn__front') as HTMLElement;
    expect(rec.target).toBe(front);
    expect(rec.keyframes).toEqual([
      { opacity: 0, transform: 'translate3d(24px, 0px, 0px)' },
      { opacity: 1, transform: 'translate3d(0px, 0px, 0px)' },
    ]);
    expect(rec.options).toMatchObject({
      duration: 220,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'both',
    });
    expect(front).toHaveAttribute('data-turning', 'true');
    expect(pageEls[0].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-turning');
    expect(pageEls.map((page) => page.style.transform)).toEqual(['', '', '']);
    expect(pageEls.map((page) => page.style.getPropertyValue('--spt-dim'))).toEqual(['', '', '']);

    await act(async () => {
      await anim.resolveAll();
    });
    expect(front).not.toHaveAttribute('data-turning');
    expect(rec.cancel).toHaveBeenCalled();
    expect(pageEls[1]).toHaveClass('is-active');
    expect(pageEls[1]).not.toHaveAttribute('inert');
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
  });

  test('AC-CF-06/AC-HP-07 反向滚回：从左侧滑入（-24px→0），方向感知且收尾干净', async () => {
    const anim = installAnimateMock();
    const { scrollEl } = renderTurn();
    makeReady(scrollEl, 300);
    scrollToLeft(scrollEl, 150);
    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelector('[data-turning]')).toBeNull();

    scrollToLeft(scrollEl, 0);
    expect(anim.records).toHaveLength(1);
    const rec = anim.records[0];
    expect(rec.target).toBe(pagesOf(scrollEl)[0].querySelector('.scroll-page-turn__front'));
    expect(rec.keyframes).toEqual([
      { opacity: 0, transform: 'translate3d(-24px, 0px, 0px)' },
      { opacity: 1, transform: 'translate3d(0px, 0px, 0px)' },
    ]);
    expect(rec.options.duration).toBe(220);
    expect(pagesOf(scrollEl)[0]).toHaveClass('is-active');
    expect(pagesOf(scrollEl)[1]).toHaveAttribute('inert', '');
    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelector('[data-turning]')).toBeNull();
  });

  test('AC-CF-05 快速连续切页：上一轮立即取消、只保留最后一轮过渡', async () => {
    const anim = installAnimateMock();
    const { scrollEl } = renderTurn();
    makeReady(scrollEl, 300);

    scrollToLeft(scrollEl, 150);
    expect(anim.records).toHaveLength(1);
    const first = anim.records[0];
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(1);

    scrollToLeft(scrollEl, 450);
    expect(first.cancel).toHaveBeenCalled();
    expect(anim.records).toHaveLength(2);
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(1);
    const pages = pagesOf(scrollEl);
    expect(pages[2]).toHaveClass('is-active');
    expect(pages[2]).not.toHaveAttribute('inert');
    expect(pages[1]).toHaveAttribute('inert', '');
    expect(pages[1]).not.toHaveClass('is-active');
    expect(pages[1].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-turning');
    expect(pages[2].querySelector('.scroll-page-turn__front')).toHaveAttribute('data-turning', 'true');
    expect(anim.records[1].target).toBe(pages[2].querySelector('.scroll-page-turn__front'));
    expect(anim.records[1].keyframes[0]).toEqual({ opacity: 0, transform: 'translate3d(24px, 0px, 0px)' });

    await act(async () => {
      await anim.resolveAll();
    });
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(pages[2]).toHaveClass('is-active');
  });

  test('AC-CF-07 reduce 与 data-motion=off 跳过过渡动画，立即提交页面', () => {
    const anim = installAnimateMock();
    installMatchMedia(true);
    const first = renderTurn();
    makeReady(first.scrollEl, 300);
    scrollToLeft(first.scrollEl, 150);
    expect(anim.records).toHaveLength(0);
    expect(first.scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(pagesOf(first.scrollEl)[1]).toHaveClass('is-active');
    first.unmount();

    installMatchMedia(false);
    document.documentElement.setAttribute('data-motion', 'off');
    try {
      const second = renderTurn();
      makeReady(second.scrollEl, 300);
      scrollToLeft(second.scrollEl, 150);
      expect(anim.records).toHaveLength(0);
      expect(pagesOf(second.scrollEl)[1]).toHaveClass('is-active');
      expect(pagesOf(second.scrollEl)[0]).toHaveAttribute('inert', '');
      expect(second.scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    } finally {
      document.documentElement.removeAttribute('data-motion');
    }
  });

  test('AC-CF-01/03 无 WAAPI / animate 抛错 / 缺 finished 时立即收尾：不加标记、不抛错、页面照常切换', () => {
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: undefined });
    const first = renderTurn();
    makeReady(first.scrollEl, 300);
    scrollToLeft(first.scrollEl, 150);
    expect(first.scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(pagesOf(first.scrollEl)[1]).toHaveClass('is-active');
    first.unmount();

    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('animate failed');
      },
    });
    const second = renderTurn();
    makeReady(second.scrollEl, 300);
    scrollToLeft(second.scrollEl, 150);
    expect(second.scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(pagesOf(second.scrollEl)[1]).toHaveClass('is-active');
    second.unmount();

    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: () => ({}),
    });
    const third = renderTurn();
    makeReady(third.scrollEl, 300);
    scrollToLeft(third.scrollEl, 150);
    expect(third.scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(pagesOf(third.scrollEl)[1]).toHaveClass('is-active');
  });

  test('AC-CF-10 resetKey 变化：清理过渡动画并恢复页面状态', async () => {
    const anim = installAnimateMock();
    const { scrollEl, rerender, ref, props, onIndexChange } = renderTurn({ resetKey: 'A' });
    makeReady(scrollEl, 300);
    scrollToLeft(scrollEl, 150);
    expect(anim.records).toHaveLength(1);
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(1);

    rerender(<ScrollPageTurn ref={ref} {...props} pages={DEFAULT_PAGES} resetKey="B" />);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(anim.records[0].cancel).toHaveBeenCalled();
    const pages = pagesOf(scrollEl);
    expect(pages[0]).toHaveClass('is-active');
    expect(pages[0]).not.toHaveAttribute('inert');
    expect(pages[1]).toHaveAttribute('inert', '');
    expect(pages[1]).not.toHaveClass('is-active');
    expect(ref.current?.index()).toBe(0);
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
  });

  test('AC-CF-01/09 键盘与 goTo 切页同样只触发一次整页轻量过渡', () => {
    const anim = installAnimateMock();
    const { scrollEl, ref } = renderTurn();
    makeReady(scrollEl, 300);
    installScrollTo(scrollEl);
    fireEvent.keyDown(scrollEl, { key: 'ArrowRight' });
    expect(ref.current?.index()).toBe(1);
    expect(anim.records).toHaveLength(1);
    expect(pagesOf(scrollEl)[1]).toHaveClass('is-active');
  });

  test('过半页阈值：Math.round(scrollLeft / pageWidth)，过半触发一次，滚回可逆', () => {
    const { scrollEl, ref, onIndexChange } = renderTurn();
    makeReady(scrollEl, 300);
    const pages = pagesOf(scrollEl);
    const states = () =>
      pages.map((page) => ({
        active: page.classList.contains('is-active'),
        inert: page.hasAttribute('inert'),
        hidden: page.getAttribute('aria-hidden'),
      }));
    const readable = (activeIndex: number) =>
      [0, 1, 2].map((index) => ({
        active: index === activeIndex,
        inert: index !== activeIndex,
        hidden: index === activeIndex ? null : 'true',
      }));

    scrollToLeft(scrollEl, 0);
    expect(ref.current?.index()).toBe(0);
    expect(states()).toEqual(readable(0));
    scrollToLeft(scrollEl, 149);
    expect(ref.current?.index()).toBe(0);
    expect(onIndexChange).not.toHaveBeenCalled();
    expect(states()).toEqual(readable(0));
    scrollToLeft(scrollEl, 150);
    expect(ref.current?.index()).toBe(1);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    expect(onIndexChange).toHaveBeenLastCalledWith(1);
    expect(states()).toEqual(readable(1));
    scrollToLeft(scrollEl, 299);
    expect(ref.current?.index()).toBe(1);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    scrollToLeft(scrollEl, 449);
    expect(ref.current?.index()).toBe(1);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    scrollToLeft(scrollEl, 450);
    expect(ref.current?.index()).toBe(2);
    expect(onIndexChange).toHaveBeenCalledTimes(2);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    expect(states()).toEqual(readable(2));
    scrollToLeft(scrollEl, 1500);
    expect(ref.current?.index()).toBe(2);
    scrollToLeft(scrollEl, 0);
    expect(ref.current?.index()).toBe(0);
    expect(onIndexChange).toHaveBeenCalledTimes(3);
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
    pages.forEach((page) => {
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
      expect(page.classList.contains('is-turned')).toBe(false);
    });
  });

  test('AC-CF-08 页容器任意滚动位置都无整页 transform/压暗，仅当前页 is-active', () => {
    const { scrollEl } = renderTurn();
    makeReady(scrollEl, 300);
    const pages = pagesOf(scrollEl);
    for (const left of [0, 75, 149, 150, 225, 300, 450, 600]) {
      scrollToLeft(scrollEl, left);
      pages.forEach((page) => {
        expect(page.style.transform).toBe('');
        expect(page.style.getPropertyValue('--spt-dim')).toBe('');
        expect(page.style.transition).toBe('');
        expect(page.classList.contains('is-turned')).toBe(false);
        expect(page.getAttribute('style')).not.toMatch(/rotateY|perspective|--spt-dim/);
      });
      const activeIndex = pages.findIndex((page) => page.classList.contains('is-active'));
      expect(activeIndex).toBe(Math.max(0, Math.min(2, Math.round(left / 300))));
    }
  });

  test('AC-SPT-06/AC-HP-04 键盘一次翻一页：左右方向/Page/空格/Home/End，preventDefault 后 goTo', () => {
    const { scrollEl, ref } = renderTurn();
    makeReady(scrollEl, 300);
    const { calls } = installScrollTo(scrollEl);
    expect(scrollEl).toHaveAttribute('tabindex', '0');
    expect(scrollEl).toHaveAttribute('role', 'region');
    expect(scrollEl).toHaveAttribute('aria-label', '测试翻页');
    expect(fireEvent.keyDown(scrollEl, { key: 'ArrowRight' })).toBe(false);
    expect(calls[calls.length - 1]).toEqual({ left: 300, behavior: 'smooth' });
    expect(scrollEl.scrollLeft).toBe(300);
    expect(ref.current?.index()).toBe(1);
    fireEvent.keyDown(scrollEl, { key: 'PageDown' });
    expect(scrollEl.scrollLeft).toBe(600);
    fireEvent.keyDown(scrollEl, { key: ' ' });
    expect(scrollEl.scrollLeft).toBe(600);
    fireEvent.keyDown(scrollEl, { key: 'ArrowLeft' });
    expect(scrollEl.scrollLeft).toBe(300);
    fireEvent.keyDown(scrollEl, { key: 'PageUp' });
    expect(scrollEl.scrollLeft).toBe(0);
    fireEvent.keyDown(scrollEl, { key: ' ', shiftKey: true });
    expect(scrollEl.scrollLeft).toBe(0);
    fireEvent.keyDown(scrollEl, { key: 'End' });
    expect(scrollEl.scrollLeft).toBe(600);
    fireEvent.keyDown(scrollEl, { key: 'Home' });
    expect(scrollEl.scrollLeft).toBe(0);
  });

  test('AC-HP-04 上下方向键不再抢：ArrowDown/ArrowUp 不 preventDefault、不滚动、不翻页', () => {
    const { scrollEl, ref } = renderTurn();
    makeReady(scrollEl, 300);
    const { impl, calls } = installScrollTo(scrollEl);
    expect(fireEvent.keyDown(scrollEl, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(scrollEl, { key: 'ArrowUp' })).toBe(true);
    expect(impl).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(ref.current?.index()).toBe(0);

    scrollToLeft(scrollEl, 300);
    expect(ref.current?.index()).toBe(1);
    expect(fireEvent.keyDown(scrollEl, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(scrollEl, { key: 'ArrowUp' })).toBe(true);
    expect(impl).not.toHaveBeenCalled();
    expect(scrollEl.scrollLeft).toBe(300);
    expect(ref.current?.index()).toBe(1);
  });

  test('AC-SPT-06 修饰键与已 preventDefault 的按键不抢', () => {
    const { scrollEl } = renderTurn();
    makeReady(scrollEl, 300);
    const { impl } = installScrollTo(scrollEl);
    fireEvent.keyDown(scrollEl, { key: 'ArrowRight', altKey: true });
    fireEvent.keyDown(scrollEl, { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(scrollEl, { key: 'ArrowRight', metaKey: true });
    const prevented = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    prevented.preventDefault();
    fireEvent(scrollEl, prevented);
    expect(impl).not.toHaveBeenCalled();
    expect(scrollEl.scrollLeft).toBe(0);
  });

  test('AC-SPT-06 页内 a/button/input/textarea/select/[contenteditable] 上按键不抢', () => {
    const pages = [
      <div key="p0">
        <a href="#x">链接</a>
        <button type="button">按钮</button>
        <input aria-label="输入" />
        <textarea aria-label="多行" />
        <select aria-label="选择">
          <option>一</option>
        </select>
        <div contentEditable suppressContentEditableWarning>
          编辑
        </div>
      </div>,
      <div key="p1">第二页</div>,
    ];
    const { scrollEl } = renderTurn({ pages });
    makeReady(scrollEl, 300);
    const { impl } = installScrollTo(scrollEl);
    const controls = [
      scrollEl.querySelector('a'),
      scrollEl.querySelector('button'),
      scrollEl.querySelector('input'),
      scrollEl.querySelector('textarea'),
      scrollEl.querySelector('select'),
      scrollEl.querySelector('[contenteditable]'),
    ];
    expect(controls.every((node) => node !== null)).toBe(true);
    for (const control of controls) {
      expect(fireEvent.keyDown(control as Element, { key: 'ArrowRight' })).toBe(true);
    }
    expect(impl).not.toHaveBeenCalled();
    expect(scrollEl.scrollLeft).toBe(0);
  });

  test('AC-SPT-07 goTo：未接管/单页返回 false；接管后 smooth、clamp', () => {
    const first = renderTurn();
    expect(first.ref.current?.goTo(1)).toBe(false);
    first.unmount();

    const single = renderTurn({ pages: [<div key="only">唯一页</div>] });
    makeReady(single.scrollEl, 300);
    expect(single.ref.current?.goTo(0)).toBe(false);
    single.unmount();

    const { scrollEl, ref, onIndexChange } = renderTurn();
    makeReady(scrollEl, 300);
    const { calls } = installScrollTo(scrollEl);
    expect(ref.current?.goTo(5)).toBe(true);
    expect(calls[0]).toEqual({ left: 600, behavior: 'smooth' });
    expect(scrollEl.scrollLeft).toBe(600);
    expect(ref.current?.index()).toBe(2);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    expect(ref.current?.goTo(-3)).toBe(true);
    expect(calls[1]).toEqual({ left: 0, behavior: 'smooth' });
    expect(scrollEl.scrollLeft).toBe(0);
  });

  test('AC-SPT-07/08/AC-CF-07 减少动态 goTo：behavior auto，未派发滚动事件也立即 update，不播过渡', () => {
    const anim = installAnimateMock();
    installMatchMedia(true);
    const { scrollEl, ref, onIndexChange } = renderTurn();
    makeReady(scrollEl, 300);
    const { calls } = installScrollTo(scrollEl, { dispatch: false });
    expect(ref.current?.goTo(2)).toBe(true);
    expect(calls[0]).toEqual({ left: 600, behavior: 'auto' });
    expect(scrollEl.scrollLeft).toBe(600);
    expect(ref.current?.index()).toBe(2);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    expect(anim.records).toHaveLength(0);
    const pages = pagesOf(scrollEl);
    expect(pages.map((page) => page.classList.contains('is-active'))).toEqual([false, false, true]);
    pages.forEach((page) => {
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
    });
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([true, true, false]);
    expect(pages.map((page) => page.getAttribute('aria-hidden'))).toEqual(['true', 'true', null]);
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
  });

  test('AC-SPT-07 onIndexChange 只在页码变化时回调；resetKey 变化 scrollLeft=0 并强制从 0 同步', () => {
    const { scrollEl, rerender, ref, onIndexChange, props } = renderTurn({ resetKey: '账号A' });
    makeReady(scrollEl, 300);
    expect(onIndexChange).not.toHaveBeenCalled();
    scrollToLeft(scrollEl, 100);
    expect(onIndexChange).not.toHaveBeenCalled();
    scrollToLeft(scrollEl, 300);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    expect(onIndexChange).toHaveBeenLastCalledWith(1);
    scrollToLeft(scrollEl, 449);
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    scrollToLeft(scrollEl, 450);
    expect(onIndexChange).toHaveBeenCalledTimes(2);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    scrollToLeft(scrollEl, 600);
    expect(onIndexChange).toHaveBeenCalledTimes(2);
    scrollToLeft(scrollEl, 0);
    expect(onIndexChange).toHaveBeenCalledTimes(3);
    expect(onIndexChange).toHaveBeenLastCalledWith(0);

    rerender(<ScrollPageTurn ref={ref} {...props} resetKey="账号B" />);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(ref.current?.index()).toBe(0);
    expect(onIndexChange).toHaveBeenCalledTimes(4);
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
  });

  test('AC-SPT-08/AC-CF-07 减少动态：不写 transform/--spt-dim、无过渡标记，仅当前页可读，滚回恢复', () => {
    installMatchMedia(true);
    const { scrollEl } = renderTurn();
    makeReady(scrollEl, 300);
    const pages = pagesOf(scrollEl);
    const active = () => pages.map((page) => page.classList.contains('is-active'));
    const assertStatic = () => {
      pages.forEach((page) => {
        expect(page.style.transform).toBe('');
        expect(page.style.getPropertyValue('--spt-dim')).toBe('');
        expect(page.classList.contains('is-turned')).toBe(false);
      });
      expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    };
    assertStatic();
    scrollToLeft(scrollEl, 149);
    expect(active()).toEqual([true, false, false]);
    scrollToLeft(scrollEl, 150);
    expect(active()).toEqual([false, true, false]);
    expect(pages.map((page) => page.hasAttribute('inert'))).toEqual([true, false, true]);
    assertStatic();
    scrollToLeft(scrollEl, 300);
    expect(active()).toEqual([false, true, false]);
    scrollToLeft(scrollEl, 450);
    expect(active()).toEqual([false, false, true]);
    scrollToLeft(scrollEl, 0);
    expect(active()).toEqual([true, false, false]);
    assertStatic();
    const { calls } = installScrollTo(scrollEl, { dispatch: false });
    fireEvent.keyDown(scrollEl, { key: 'ArrowRight' });
    expect(calls[0]).toEqual({ left: 300, behavior: 'auto' });
    expect(active()).toEqual([false, true, false]);
    assertStatic();
  });

  test('AC-SPT-08/AC-CF-07 matchMedia 缺失/抛错按普通动态处理不崩；无尺寸时立即收尾', () => {
    setMatchMedia(undefined);
    const first = renderTurn();
    makeReady(first.scrollEl, 300);
    scrollToLeft(first.scrollEl, 150);
    const firstPages = pagesOf(first.scrollEl);
    expect(firstPages[1]).toHaveClass('is-active');
    firstPages.forEach((page) => {
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
      expect(page.classList.contains('is-turned')).toBe(false);
    });
    first.unmount();

    setMatchMedia(() => {
      throw new Error('matchMedia failed');
    });
    const second = renderTurn();
    makeReady(second.scrollEl, 300);
    scrollToLeft(second.scrollEl, 150);
    const secondPages = pagesOf(second.scrollEl);
    expect(secondPages[1]).toHaveClass('is-active');
    secondPages.forEach((page) => {
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
      expect(page.classList.contains('is-turned')).toBe(false);
    });
  });

  test('AC-SPT-08 每次 update 读 matchMedia，并监听 change（现代 addEventListener）：切 reduce 立即清理过渡', () => {
    const anim = installAnimateMock();
    const mm = installMatchMedia(false, 'modern');
    const { scrollEl, unmount } = renderTurn();
    makeReady(scrollEl, 300);
    expect(mm.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    scrollToLeft(scrollEl, 150);
    const pages = pagesOf(scrollEl);
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(1);
    expect(anim.records).toHaveLength(1);
    act(() => mm.setMatches(true));
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(anim.records[0].cancel).toHaveBeenCalled();
    expect(pages[1]).toHaveClass('is-active');
    expect(pages[1].querySelector('.scroll-page-turn__front')).not.toHaveAttribute('data-turning');
    act(() => mm.setMatches(false));
    scrollToLeft(scrollEl, 0);
    expect(anim.records).toHaveLength(2);
    expect(anim.records[1].keyframes[0]).toEqual({ opacity: 0, transform: 'translate3d(-24px, 0px, 0px)' });
    unmount();
    expect(mm.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  test('AC-SPT-08 旧版 matchMedia 只有 addListener 时兼容', () => {
    const anim = installAnimateMock();
    const mm = installMatchMedia(false, 'legacy');
    const { scrollEl, unmount } = renderTurn();
    makeReady(scrollEl, 300);
    expect(mm.addListener).toHaveBeenCalledWith(expect.any(Function));
    scrollToLeft(scrollEl, 150);
    expect(anim.records).toHaveLength(1);
    act(() => mm.setMatches(true));
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(anim.records[0].cancel).toHaveBeenCalled();
    unmount();
    expect(mm.removeListener).toHaveBeenCalledWith(expect.any(Function));
  });

  test('AC-SPT-10 scrollTo 缺失/抛错回退设 scrollLeft 并 update', () => {
    const { scrollEl, ref } = renderTurn();
    makeReady(scrollEl, 300);
    const pages = pagesOf(scrollEl);
    Object.defineProperty(scrollEl, 'scrollTo', { configurable: true, writable: true, value: undefined });
    expect(ref.current?.goTo(1)).toBe(true);
    expect(scrollEl.scrollLeft).toBe(300);
    expect(ref.current?.index()).toBe(1);
    expect(pages[1]).toHaveClass('is-active');
    expect(pages[0].style.transform).toBe('');
    expect(pages[0].style.getPropertyValue('--spt-dim')).toBe('');
    expect(pages[0].hasAttribute('inert')).toBe(true);

    Object.defineProperty(scrollEl, 'scrollTo', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('boom');
      },
    });
    expect(ref.current?.goTo(2)).toBe(true);
    expect(scrollEl.scrollLeft).toBe(600);
    expect(ref.current?.index()).toBe(2);
    expect(pages[2].hasAttribute('inert')).toBe(false);
    expect(pages[0].hasAttribute('inert')).toBe(true);
  });

  test('AC-SPT-10 ResizeObserver 缺失退回 window resize；宽度变化更新变量', () => {
    setGlobalResizeObserver(undefined);
    const { scrollEl } = renderTurn();
    expect(scrollEl).not.toHaveClass('is-ready');
    setElementWidth(scrollEl, 300);
    act(() => {
      fireEvent(window, new Event('resize'));
    });
    expect(scrollEl).toHaveClass('is-ready');
    expect(scrollEl.style.getPropertyValue('--spt-page-width')).toBe('300px');
    setElementWidth(scrollEl, 240);
    act(() => {
      fireEvent(window, new Event('resize'));
    });
    expect(scrollEl.style.getPropertyValue('--spt-page-width')).toBe('240px');
    scrollToLeft(scrollEl, 240);
    const pages = pagesOf(scrollEl);
    expect(pages[1]).toHaveClass('is-active');
    expect(pages[0].style.transform).toBe('');
    expect(pages[0].style.getPropertyValue('--spt-dim')).toBe('');
  });

  test('AC-SPT-10 ResizeObserver 可用时监听宽度变化，卸载 disconnect', () => {
    const { scrollEl, unmount } = renderTurn();
    makeReady(scrollEl, 300);
    expect(MockResizeObserver.instances.length).toBeGreaterThan(0);
    setElementWidth(scrollEl, 200);
    act(() => {
      MockResizeObserver.triggerAll();
    });
    expect(scrollEl.style.getPropertyValue('--spt-page-width')).toBe('200px');
    unmount();
    expect(MockResizeObserver.instances.every((observer) => observer.disconnected)).toBe(true);
  });

  test('RV-149 宽度变化按当前页重定位 scrollLeft，保持页码且不误触发 onIndexChange', () => {
    const { scrollEl, ref, onIndexChange } = renderTurn();
    makeReady(scrollEl, 390);
    scrollToLeft(scrollEl, 780);
    expect(ref.current?.index()).toBe(2);
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    onIndexChange.mockClear();

    setElementWidth(scrollEl, 844);
    act(() => {
      MockResizeObserver.triggerAll();
    });

    expect(scrollEl.style.getPropertyValue('--spt-page-width')).toBe('844px');
    expect(scrollEl.scrollLeft).toBe(2 * 844);
    expect(ref.current?.index()).toBe(2);
    expect(onIndexChange).not.toHaveBeenCalled();
    expect(pagesOf(scrollEl)[2]).toHaveClass('is-active');
    expect(pagesOf(scrollEl)[1]).not.toHaveClass('is-active');
  });

  test('旧 turn/perspective/shade 不再写整页公式；pageTestId 透传', () => {
    const { scrollEl } = renderTurn({ turn: 120, perspective: 900, shade: 60, pageTestId: 'spt-page' });
    makeReady(scrollEl, 300);
    scrollToLeft(scrollEl, 150);
    const pages = pagesOf(scrollEl);
    pages.forEach((page) => {
      expect(page.style.transform).toBe('');
      expect(page.style.getPropertyValue('--spt-dim')).toBe('');
    });
    expect(pages[1]).toHaveClass('is-active');
    expect(scrollEl.querySelectorAll('[data-testid="spt-page"]')).toHaveLength(3);
    expect(scrollEl.querySelector('.scroll-card-flip-layer')).toBeNull();
  });

  test('页数减少时 scrollLeft 夹回有效范围，最后一页可读', () => {
    const { scrollEl, rerender, ref, props } = renderTurn();
    makeReady(scrollEl, 300);
    scrollToLeft(scrollEl, 600);
    expect(ref.current?.index()).toBe(2);
    rerender(<ScrollPageTurn ref={ref} {...props} pages={DEFAULT_PAGES.slice(0, 2)} />);
    expect(scrollEl.scrollLeft).toBe(300);
    expect(ref.current?.index()).toBe(1);
    const pages = pagesOf(scrollEl);
    expect(pages).toHaveLength(2);
    expect(pages[1].hasAttribute('inert')).toBe(false);
    expect(pages[1]).toHaveClass('is-active');
    expect(pages[0]).toHaveAttribute('inert', '');
  });

  test('未接管时 goTo 返回 false 且不触碰 scrollLeft', () => {
    const { scrollEl, ref } = renderTurn();
    scrollEl.scrollLeft = 0;
    expect(ref.current?.goTo(2)).toBe(false);
    expect(scrollEl.scrollLeft).toBe(0);
    expect(scrollEl).not.toHaveClass('is-ready');
  });

  test('同页内滚动不创建动画、不测量 rect，避免滚动监听高频重排', () => {
    const anim = installAnimateMock();
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const { scrollEl } = renderTurn();
    makeReady(scrollEl, 300);
    rectSpy.mockClear();
    scrollToLeft(scrollEl, 10);
    scrollToLeft(scrollEl, 60);
    scrollToLeft(scrollEl, 120);
    expect(anim.records).toHaveLength(0);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(scrollEl.querySelectorAll('[data-turning]')).toHaveLength(0);
    expect(pagesOf(scrollEl)[0]).toHaveClass('is-active');
  });
});
