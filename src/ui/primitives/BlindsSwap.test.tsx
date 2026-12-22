import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import BlindsSwap, { BLINDS_SWAP_DEFAULTS } from './BlindsSwap';

/**
 * BlindsSwap 卡片级翻转验收（AC-BC-01..11 / R1..R5）：
 * 切换时只克隆每张 live 卡片，在**新卡槽位**做旧卡→新卡 3D 翻转（同列同步、列间错峰）；
 * 不生成竖条切片、不裁切整页、不隐藏 .blinds-content，只临时隐藏正在翻转槽位的新 live 卡；
 * 全部 finished / 兜底 timeout 后清层、恢复并派发一次；半途再切先提交上一轮；
 * 减少动态 / data-motion=off / 无 WAAPI / 尺寸为 0 / 无卡片 / animate 抛错均安全直切。
 */

interface FakeAnim {
  el: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  cancel: ReturnType<typeof vi.fn>;
  resolve: () => void;
  reject: (reason?: unknown) => void;
  finished: Promise<unknown>;
}

type AnimateMode =
  | { kind: 'ok' }
  | { kind: 'throwAt'; call: number }
  | { kind: 'noFinishedAt'; call: number };

type RectMode = 'normal' | 'zero-stage' | 'zero-cards' | 'zero-index-0' | 'zero-index-5';

let animCalls: FakeAnim[] = [];
let animateMode: AnimateMode = { kind: 'ok' };
let reducedMotion = false;
let rectMode: RectMode = 'normal';

const STAGE = { left: 10, top: 20, width: 390, height: 600 };
const GRID = { left: 15, top: 100, width: 360, height: 500 };
const COLS = 6;
const CARD_W = 54;
const CARD_H = 80;
const GAP_X = 6;
const GAP_Y = 10;
const COL_STEP = CARD_W + GAP_X;
const ROW_STEP = CARD_H + GAP_Y;

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
const originalMatchMedia = window.matchMedia;
const originalRect = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect');

function restoreProperty(target: object, key: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) {
    Object.defineProperty(target, key, descriptor);
  } else {
    delete (target as Record<string, unknown>)[key];
  }
}

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    x: left,
    y: top,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

/** jsdom 无布局：stage 390×600、网格 6 列×5 行、卡片 54×80、gap 6×10，同列 left 相同。 */
function geometryFor(el: HTMLElement): DOMRect | null {
  if (el.classList.contains('blinds-stage')) {
    if (rectMode === 'zero-stage') return makeRect(0, 0, 0, 0);
    return makeRect(STAGE.left, STAGE.top, STAGE.width, STAGE.height);
  }
  if (el.classList.contains('sim-page-grid') || el.classList.contains('sim-standard-grid')) {
    return makeRect(STAGE.left + GRID.left, STAGE.top + GRID.top, GRID.width, GRID.height);
  }
  const parent = el.parentElement;
  if (
    parent &&
    (parent.classList.contains('sim-page-grid') || parent.classList.contains('sim-standard-grid'))
  ) {
    const index = Array.prototype.indexOf.call(parent.children, el);
    if (rectMode === 'zero-cards') {
      return makeRect(STAGE.left + GRID.left, STAGE.top + GRID.top, 0, 0);
    }
    if (rectMode === 'zero-index-0' && index === 0) return makeRect(0, 0, 0, 0);
    if (rectMode === 'zero-index-5' && index === 5) return makeRect(0, 0, 0, 0);
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    return makeRect(
      STAGE.left + GRID.left + col * COL_STEP,
      STAGE.top + GRID.top + row * ROW_STEP,
      CARD_W,
      CARD_H,
    );
  }
  const overlayCard = el.closest?.('.blinds-card') as HTMLElement | null;
  if (overlayCard) {
    const num = (value: string) => Number.parseFloat(value) || 0;
    return makeRect(
      STAGE.left + num(overlayCard.style.left),
      STAGE.top + num(overlayCard.style.top),
      num(overlayCard.style.width),
      num(overlayCard.style.height),
    );
  }
  return null;
}

beforeEach(() => {
  animCalls = [];
  animateMode = { kind: 'ok' };
  reducedMotion = false;
  rectMode = 'normal';
  document.documentElement.removeAttribute('data-motion');

  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const callNumber = animCalls.length + 1;
      if (animateMode.kind === 'throwAt' && callNumber >= animateMode.call) {
        throw new Error('animate failed');
      }
      if (animateMode.kind === 'noFinishedAt' && callNumber >= animateMode.call) {
        return { cancel: vi.fn() } as unknown as Animation;
      }
      let resolve!: () => void;
      let reject!: (reason?: unknown) => void;
      const finished = new Promise<unknown>((res, rej) => {
        resolve = () => res(undefined);
        reject = rej;
      });
      const record: FakeAnim = {
        el: this,
        keyframes,
        options,
        cancel: vi.fn(() => reject(new Error('AbortError'))),
        resolve,
        reject,
        finished,
      };
      animCalls.push(record);
      return record as unknown as Animation;
    },
  });

  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: function getBoundingClientRect(this: HTMLElement) {
      return geometryFor(this) ?? makeRect(0, 0, 0, 0);
    },
  });

  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  document.documentElement.removeAttribute('data-motion');
  restoreProperty(Element.prototype, 'animate', originalAnimate);
  restoreProperty(HTMLElement.prototype, 'getBoundingClientRect', originalRect);
  if (originalMatchMedia) window.matchMedia = originalMatchMedia;
  else delete (window as unknown as Record<string, unknown>).matchMedia;
});

/** 被切换的页面：网格内 count 张卡（带 id / data-testid / autofocus 子按钮），网格外有筛选栏与页脚。 */
function Page({
  label,
  count = 30,
  standard = false,
  emptyIndices = [],
}: {
  label: string;
  count?: number;
  standard?: boolean;
  emptyIndices?: number[];
}) {
  const empty = new Set(emptyIndices);
  return (
    <div className="mock-page">
      <div className="sim-filter-bar">筛选栏 {label}</div>
      <div
        className={standard ? 'sim-standard-grid' : 'sim-page-grid'}
        id={`grid-${label}`}
        data-testid="sim-backpack-grid"
      >
        {Array.from({ length: count }, (_, i) => {
          if (empty.has(i)) {
            return (
              <div
                key={i}
                id={`empty-${label}-${i}`}
                className={
                  standard
                    ? 'sim-standard-card sim-standard-empty'
                    : 'sim-card sim-card-empty'
                }
                data-testid="sim-backpack-empty-slot"
              >
                空格 {label} #{i + 1}
              </div>
            );
          }
          return (
            <article
              key={i}
              id={`card-${label}-${i}`}
              data-testid="sim-backpack-pet"
              data-index={i}
            >
              <span>
                卡片 {label} #{i + 1}
              </span>
              <button
                type="button"
                id={`card-btn-${label}-${i}`}
                data-testid="sim-card-action"
                ref={(node) => {
                  node?.setAttribute('autofocus', '');
                }}
              >
                操作
              </button>
            </article>
          );
        })}
      </div>
      <div className="sim-page-footer-mock">页脚 {label}</div>
    </div>
  );
}

function contentOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.blinds-content') as HTMLElement;
}

function overlayOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.blinds-overlay') as HTMLElement;
}

function cardsOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.blinds-card')];
}

function liveCardsOf(container: HTMLElement): HTMLElement[] {
  return [
    ...container.querySelectorAll<HTMLElement>(
      '.blinds-content .sim-page-grid > *, .blinds-content .sim-standard-grid > *',
    ),
  ];
}

function listenerOf(container: HTMLElement): Array<{ from: string; to: string }> {
  const events: Array<{ from: string; to: string }> = [];
  const stage = container.querySelector('[data-blinds-stage]') as HTMLElement;
  stage.addEventListener('blindsswap', (event) => {
    events.push((event as CustomEvent<{ from: string; to: string }>).detail);
  });
  return events;
}

async function resolveAnims(calls: FakeAnim[]) {
  await act(async () => {
    calls.forEach((call) => call.resolve());
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('BlindsSwap 卡片级翻转原语', () => {
  test('AC-BC-01 初始渲染：默认可见、无覆盖节点、新默认参数导出', () => {
    expect(BLINDS_SWAP_DEFAULTS).toEqual({
      duration: 420,
      stagger: 36,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    });

    const { container } = render(
      <BlindsSwap swapKey="A" className="sim-grid-swap">
        <Page label="A" />
      </BlindsSwap>,
    );

    const stage = container.querySelector('[data-blinds-stage]') as HTMLElement;
    expect(stage).not.toBeNull();
    expect(stage.className).toContain('blinds-stage');
    expect(stage.className).toContain('sim-grid-swap');
    expect(stage.getAttribute('data-blinds-key')).toBe('A');

    const content = contentOf(container);
    const overlay = overlayOf(container);
    expect(content.classList.contains('blinds-content')).toBe(true);
    expect(content.contains(container.querySelector('.sim-page-grid'))).toBe(true);
    expect(content.style.opacity).toBe('');
    expect(content.style.visibility).toBe('');
    expect(overlay.classList.contains('blinds-overlay')).toBe(true);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.parentElement).toBe(stage);
    expect(overlay.children).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(container.querySelectorAll('.blinds-clone')).toHaveLength(0);
    expect(animCalls).toHaveLength(0);
    expect(liveCardsOf(container)).toHaveLength(30);
    liveCardsOf(container).forEach((card) => {
      expect(card.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(card.style.visibility).toBe('');
    });
  });

  test('AC-BC-02/03/05 切换生成 30 个逐卡翻转节点：新槽位几何、克隆隔离、列错峰、新页可见', () => {
    const { container, rerender } = render(
      <BlindsSwap swapKey="A">
        <Page label="A" />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="B">
        <Page label="B" />
      </BlindsSwap>,
    );

    const stage = container.querySelector('[data-blinds-stage]') as HTMLElement;
    const content = contentOf(container);
    const overlay = overlayOf(container);
    const cards = cardsOf(container);

    expect(cards).toHaveLength(30);
    expect(animCalls).toHaveLength(30);
    expect(container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(container.querySelectorAll('.blinds-clone')).toHaveLength(0);
    expect(overlay.children).toHaveLength(30);
    expect(overlay.parentElement).toBe(stage);
    expect(content.contains(overlay)).toBe(false);
    expect(overlay.style.pointerEvents).toBe('none');
    expect(overlay.style.zIndex).toBe('60');

    // 绝不隐藏 .blinds-content（不写内联 opacity 0）
    expect(content.style.opacity).toBe('');
    expect(content.style.visibility).toBe('');

    // 只隐藏正在翻转槽位的新 live 卡片
    const live = liveCardsOf(container);
    expect(live).toHaveLength(30);
    live.forEach((card) => {
      expect(card.getAttribute('data-blinds-flipping')).toBe('true');
      expect(card.style.visibility).toBe('hidden');
    });

    // 网格外筛选栏/页脚不被隐藏、不在覆盖层里
    const filter = container.querySelector('.sim-filter-bar') as HTMLElement;
    const footer = container.querySelector('.sim-page-footer-mock') as HTMLElement;
    for (const outside of [filter, footer]) {
      expect(outside.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(outside.style.visibility).toBe('');
      expect(overlay.contains(outside)).toBe(false);
      expect(content.contains(outside)).toBe(true);
    }

    cards.forEach((card, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      // 定位到新卡槽位（相对 stage，已减去 stage.left/top）
      expect(card.style.left).toBe(`${GRID.left + col * COL_STEP}px`);
      expect(card.style.top).toBe(`${GRID.top + row * ROW_STEP}px`);
      expect(card.style.width).toBe(`${CARD_W}px`);
      expect(card.style.height).toBe(`${CARD_H}px`);
      expect(card.style.perspective).toBe('1000px');
      expect(card.style.pointerEvents).toBe('none');

      const inner = card.querySelector<HTMLElement>('.blinds-card__inner');
      expect(inner).not.toBeNull();
      expect(inner!.style.transformStyle).toBe('preserve-3d');
      expect(inner!.style.width).toBe('100%');
      expect(inner!.style.height).toBe('100%');

      const front = card.querySelector<HTMLElement>('.blinds-card__face--front');
      const back = card.querySelector<HTMLElement>('.blinds-card__face--back');
      expect(front).not.toBeNull();
      expect(back).not.toBeNull();
      expect(front!.style.backfaceVisibility).toBe('hidden');
      expect(back!.style.backfaceVisibility).toBe('hidden');
      expect(back!.style.transform).toBe('rotateY(180deg)');
      expect(front!.children).toHaveLength(1);
      expect(back!.children).toHaveLength(1);

      const frontClone = front!.firstElementChild as HTMLElement;
      const backClone = back!.firstElementChild as HTMLElement;
      expect(frontClone.textContent).toContain(`卡片 A #${i + 1}`);
      expect(backClone.textContent).toContain(`卡片 B #${i + 1}`);

      for (const clone of [frontClone, backClone]) {
        expect(clone.getAttribute('aria-hidden')).toBe('true');
        expect(clone.hasAttribute('inert')).toBe(true);
        expect(clone.getAttribute('id')).toBeNull();
        expect(clone.querySelectorAll('[id]')).toHaveLength(0);
        expect(clone.getAttribute('data-testid')).toBeNull();
        expect(clone.querySelectorAll('[data-testid]')).toHaveLength(0);
        expect(clone.querySelectorAll('[autofocus]')).toHaveLength(0);
        expect(clone.hasAttribute('data-blinds-flipping')).toBe(false);
        expect(clone.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
        expect(clone.style.visibility).toBe('');
        expect(clone.style.position).toBe('absolute');
        // 完整卡片铺满槽位：left/top 为 0、宽高 100%，没有 left:-k*w 裁切
        expect(clone.style.left).toBe('0px');
        expect(clone.style.top).toBe('0px');
        expect(clone.style.width).toBe('100%');
        expect(clone.style.height).toBe('100%');
        expect(clone.style.margin).toMatch(/^0(px)?$/);
        expect(clone.style.maxWidth).toBe('none');
        expect(clone.style.pointerEvents).toBe('none');
      }

      // WAAPI：inner 上 perspective(1000px) rotateY 0→-180，420ms / 列 delay 36ms / fill both
      const call = animCalls[i];
      expect(call.el).toBe(inner);
      expect(call.keyframes).toEqual([
        { transform: 'perspective(1000px) rotateY(0deg)' },
        { transform: 'perspective(1000px) rotateY(-180deg)' },
      ]);
      expect(call.options.duration).toBe(420);
      expect(call.options.delay).toBe(col * 36);
      expect(call.options.easing).toBe('cubic-bezier(0.4, 0, 0.2, 1)');
      expect(call.options.fill).toBe('both');
    });

    // 同列同 delay，从左到右递增 stagger
    const colDelays = Array.from({ length: COLS }, (_, c) => Number(animCalls[c].options.delay));
    expect(colDelays).toEqual([0, 36, 72, 108, 144, 180]);
    for (let c = 1; c < COLS; c += 1) expect(colDelays[c]).toBeGreaterThan(colDelays[c - 1]);
    for (let i = COLS; i < 30; i += 1) {
      expect(animCalls[i].options.delay).toBe(animCalls[i % COLS].options.delay);
    }

    // live DOM 只剩新页，克隆已去 testid/id
    expect(container.querySelectorAll('[data-testid="sim-backpack-grid"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-testid="sim-backpack-pet"]')).toHaveLength(30);
    expect(container.querySelectorAll('[data-testid="sim-card-action"]')).toHaveLength(30);
    expect(container.querySelector('[data-testid="sim-backpack-grid"]')?.textContent).toContain(
      '卡片 B #1',
    );
  });

  test('AC-BC-02/03/04/R1/R2/R3 样式表：逐卡覆盖层与隐藏规则，无竖条/整页裁切规则', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      expect(start, `缺少 ${selector} 规则`).toBeGreaterThanOrEqual(0);
      const end = css.indexOf('}', start);
      return css.slice(start, end);
    };

    expect(rule('.blinds-stage')).toContain('position: relative');
    expect(rule('.blinds-stage')).toContain('width: 100%');
    expect(rule('.blinds-stage')).toContain('height: 100%');
    const contentRule = rule('.blinds-content');
    expect(contentRule).toContain('position: relative');
    expect(contentRule).toContain('width: 100%');
    expect(contentRule).toContain('height: 100%');
    expect(contentRule).not.toContain('opacity');
    expect(contentRule).not.toContain('visibility');

    const overlayRule = rule('.blinds-overlay');
    expect(overlayRule).toContain('position: absolute');
    expect(overlayRule).toContain('inset: 0');
    expect(overlayRule).toContain('z-index: 60');
    expect(overlayRule).toContain('pointer-events: none');

    const cardRule = rule('.blinds-card');
    expect(cardRule).toContain('position: absolute');
    expect(cardRule).toContain('perspective: 1000px');
    expect(cardRule).toContain('pointer-events: none');

    const innerRule = rule('.blinds-card__inner');
    expect(innerRule).toContain('width: 100%');
    expect(innerRule).toContain('height: 100%');
    expect(innerRule).toContain('transform-style: preserve-3d');

    const faceRule = rule('.blinds-card__face');
    expect(faceRule).toContain('position: absolute');
    expect(faceRule).toContain('inset: 0');
    expect(faceRule).toContain('width: 100%');
    expect(faceRule).toContain('height: 100%');
    expect(faceRule).toContain('backface-visibility: hidden');
    expect(faceRule).toContain('pointer-events: none');
    expect(rule('.blinds-card__face--back')).toContain('rotateY(180deg)');

    const hiddenRule = rule('.blinds-content [data-blinds-flipping="true"]');
    expect(hiddenRule).toContain('visibility: hidden');
    expect(hiddenRule).toContain('opacity: 0');

    // R1：旧竖条/整页裁切规则与类名不再出现
    // 只取百叶段：其后的动效分类/材质规则不属于本测试范围（2026-12-22）。
    const blindsStart = css.indexOf('.blinds-stage {');
    const blindsEnd = css.indexOf('/* ===', blindsStart);
    const blindsCss = css.slice(blindsStart, blindsEnd > blindsStart ? blindsEnd : undefined);
    expect(blindsCss).not.toContain('.blinds-blind');
    expect(blindsCss).not.toContain('.blinds-clone');
    expect(blindsCss).not.toMatch(/left:\s*-/);
  });

  test('AC-BC-06 全部 finished 后提交：清层、恢复 live 卡片、事件与 onSwap 各一次', async () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const stage = container.querySelector('[data-blinds-stage]') as HTMLElement;
    const events = listenerOf(container);
    const bubbled: Array<{ from: string; to: string }> = [];
    container.addEventListener('blindsswap', (event) => {
      bubbled.push((event as CustomEvent<{ from: string; to: string }>).detail);
    });

    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    expect(events).toHaveLength(0);
    expect(onSwap).not.toHaveBeenCalled();
    const round = [...animCalls];
    expect(round).toHaveLength(30);
    expect(cardsOf(container)).toHaveLength(30);

    await resolveAnims(round);

    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(bubbled).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(onSwap).toHaveBeenCalledWith({ from: 'A', to: 'B' });
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    round.forEach((call) => expect(call.cancel).toHaveBeenCalled());
    expect(contentOf(container).style.opacity).toBe('');
    liveCardsOf(container).forEach((card) => {
      expect(card.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(card.style.visibility).toBe('');
    });
    expect(stage.getAttribute('data-blinds-key')).toBe('B');
    const grid = container.querySelector('.sim-page-grid') as HTMLElement;
    expect(grid.children).toHaveLength(30);
    expect(grid.textContent).toContain('卡片 B #1');
    expect(container.querySelectorAll('[data-testid="sim-backpack-grid"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-testid="sim-backpack-pet"]')).toHaveLength(30);
  });

  test('AC-BC-07 半途再切：先提交上一轮并派发，再用快照的旧目标卡片作新正面', async () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);

    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    const firstRound = [...animCalls];
    expect(firstRound).toHaveLength(30);
    expect(events).toHaveLength(0);

    // 第一轮未完成就切到 C
    rerender(
      <BlindsSwap swapKey="C" onSwap={onSwap}>
        <Page label="C" />
      </BlindsSwap>,
    );

    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(onSwap).toHaveBeenLastCalledWith({ from: 'A', to: 'B' });
    firstRound.forEach((call) => expect(call.cancel).toHaveBeenCalled());

    const secondRound = animCalls.slice(30);
    expect(animCalls).toHaveLength(60);
    expect(secondRound).toHaveLength(30);
    const cards = cardsOf(container);
    expect(cards).toHaveLength(30);
    expect(overlayOf(container).children).toHaveLength(30);
    expect(contentOf(container).style.opacity).toBe('');

    cards.forEach((card, i) => {
      const frontClone = card.querySelector('.blinds-card__face--front')?.firstElementChild as HTMLElement;
      const backClone = card.querySelector('.blinds-card__face--back')?.firstElementChild as HTMLElement;
      expect(frontClone.textContent).toContain(`卡片 B #${i + 1}`);
      expect(backClone.textContent).toContain(`卡片 C #${i + 1}`);
      // 快照抓到的旧目标卡片带 data-blinds-flipping / 内联 visibility，克隆时必须清掉
      expect(frontClone.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(frontClone.style.visibility).toBe('');
    });
    liveCardsOf(container).forEach((card) => {
      expect(card.getAttribute('data-blinds-flipping')).toBe('true');
      expect(card.style.visibility).toBe('hidden');
    });

    // 上一轮迟到的 finished 不得重复提交或清掉新一轮覆盖层
    await resolveAnims(firstRound);
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(cardsOf(container)).toHaveLength(30);
    expect(overlayOf(container).children).toHaveLength(30);

    await resolveAnims(secondRound);
    expect(events).toEqual([
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
    ]);
    expect(onSwap).toHaveBeenCalledTimes(2);
    expect(onSwap).toHaveBeenLastCalledWith({ from: 'B', to: 'C' });
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(container).style.opacity).toBe('');
    liveCardsOf(container).forEach((card) => {
      expect(card.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(card.style.visibility).toBe('');
    });
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 C #1');
  });

  test('AC-BC-02/04 只翻转旧/新同序号的有效槽位：旧少新多时多出的新卡保持可见', () => {
    const { container, rerender } = render(
      <BlindsSwap swapKey="A">
        <Page label="A" count={6} />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="B">
        <Page label="B" count={12} />
      </BlindsSwap>,
    );

    expect(cardsOf(container)).toHaveLength(6);
    expect(animCalls).toHaveLength(6);
    const live = liveCardsOf(container);
    expect(live).toHaveLength(12);
    live.forEach((card, i) => {
      if (i < 6) {
        expect(card.getAttribute('data-blinds-flipping')).toBe('true');
        expect(card.style.visibility).toBe('hidden');
      } else {
        expect(card.hasAttribute('data-blinds-flipping')).toBe(false);
        expect(card.style.visibility).toBe('');
      }
    });
    // 覆盖层不包含未翻转卡片
    cardsOf(container).forEach((card) => {
      expect(card.querySelector('.blinds-card__face--back')?.textContent).not.toContain('#7');
    });
    expect(contentOf(container).style.opacity).toBe('');
  });

  test('AC-BC-02/08 新槽位是空格子时一律跳过（旧卡→新空不翻）；旧空→新卡仍按同序号对齐翻转，不过滤错位', () => {
    // 旧：0 卡、1 空、2 卡、3 空、4 空；新：0 卡、1 卡、2 空、3 空、4 卡
    const { container, rerender } = render(
      <BlindsSwap swapKey="A">
        <Page label="A" count={5} emptyIndices={[1, 3, 4]} />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="B">
        <Page label="B" count={5} emptyIndices={[2, 3]} />
      </BlindsSwap>,
    );

    // 新槽位为空的 index 2、3 一律跳过（2 是旧卡→新空也不翻）；0/1/4 翻转（1、4 是旧空→新卡）
    const cards = cardsOf(container);
    expect(cards).toHaveLength(3);
    expect(animCalls).toHaveLength(3);
    const live = liveCardsOf(container);
    expect(live).toHaveLength(5);
    for (const i of [2, 3]) {
      expect(live[i].hasAttribute('data-blinds-flipping')).toBe(false);
      expect(live[i].style.visibility).toBe('');
    }
    for (const i of [0, 1, 4]) {
      expect(live[i].getAttribute('data-blinds-flipping')).toBe('true');
      expect(live[i].style.visibility).toBe('hidden');
    }

    // 槽位几何仍按新网格 DOM 序号，不因跳过空槽而错位
    expect(cards[0].style.left).toBe(`${GRID.left + 0 * COL_STEP}px`);
    expect(cards[1].style.left).toBe(`${GRID.left + 1 * COL_STEP}px`);
    expect(cards[2].style.left).toBe(`${GRID.left + 4 * COL_STEP}px`);
    expect(cards[0].querySelector('.blinds-card__face--front')?.textContent).toContain('卡片 A #1');
    expect(cards[0].querySelector('.blinds-card__face--back')?.textContent).toContain('卡片 B #1');
    expect(cards[1].querySelector('.blinds-card__face--front')?.textContent).toContain('空格 A #2');
    expect(cards[1].querySelector('.blinds-card__face--back')?.textContent).toContain('卡片 B #2');
    expect(cards[2].querySelector('.blinds-card__face--front')?.textContent).toContain('空格 A #5');
    expect(cards[2].querySelector('.blinds-card__face--back')?.textContent).toContain('卡片 B #5');
  });

  test('AC-BC-02/08 新页整页都是空槽（旧页满卡）：不生成任何翻转卡，直切并派发一次', () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" count={5} />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" count={5} emptyIndices={[0, 1, 2, 3, 4]} />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(liveCardsOf(container).every((el) => el.style.visibility === '')).toBe(true);
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(onSwap).toHaveBeenCalledWith({ from: 'A', to: 'B' });
  });

  test('AC-BC-10 单张卡片尺寸为 0：跳过该槽位，其余卡片照常翻转且该新卡不被隐藏', () => {
    rectMode = 'zero-index-5';
    const { container, rerender } = render(
      <BlindsSwap swapKey="A">
        <Page label="A" />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="B">
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(cardsOf(container)).toHaveLength(29);
    expect(animCalls).toHaveLength(29);
    const live = liveCardsOf(container);
    expect(live[5].hasAttribute('data-blinds-flipping')).toBe(false);
    expect(live[5].style.visibility).toBe('');
    expect(live[4].getAttribute('data-blinds-flipping')).toBe('true');
    expect(live[6].getAttribute('data-blinds-flipping')).toBe('true');
    // 跳过第 5 张后，剩余槽位仍按各自列 left 归列
    expect(animCalls[5].options.delay).toBe(0); // 第 6 张（index 6）在 col 0
    expect(animCalls[4].options.delay).toBe(4 * 36); // index 4 在 col 4
  });

  test('AC-BC-10 容器或全部卡片尺寸为 0：安全直切，不建层不隐藏并派发一次', () => {
    for (const mode of ['zero-stage', 'zero-cards'] as const) {
      animCalls = [];
      rectMode = mode;
      const onSwap = vi.fn();
      const view = render(
        <BlindsSwap swapKey="A" onSwap={onSwap}>
          <Page label="A" />
        </BlindsSwap>,
      );
      const events = listenerOf(view.container);
      view.rerender(
        <BlindsSwap swapKey="B" onSwap={onSwap}>
          <Page label="B" />
        </BlindsSwap>,
      );

      expect(animCalls).toHaveLength(0);
      expect(cardsOf(view.container)).toHaveLength(0);
      expect(overlayOf(view.container).children).toHaveLength(0);
      expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
      liveCardsOf(view.container).forEach((card) => {
        expect(card.hasAttribute('data-blinds-flipping')).toBe(false);
        expect(card.style.visibility).toBe('');
      });
      expect(contentOf(view.container).style.opacity).toBe('');
      expect(events).toEqual([{ from: 'A', to: 'B' }]);
      expect(onSwap).toHaveBeenCalledTimes(1);
      expect(onSwap).toHaveBeenCalledWith({ from: 'A', to: 'B' });
      expect(view.container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');
      view.unmount();
    }
  });

  test('AC-BC-10 无卡片（空网格）：安全直切并派发一次', () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" count={0} />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" count={0} />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  test('AC-BC-09 prefers-reduced-motion 每次现读：命中直切，取消后恢复翻转', () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);

    reducedMotion = true;
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    expect(animCalls).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');

    reducedMotion = false;
    rerender(
      <BlindsSwap swapKey="C" onSwap={onSwap}>
        <Page label="C" />
      </BlindsSwap>,
    );
    expect(cardsOf(container)).toHaveLength(30);
    expect(animCalls).toHaveLength(30);
  });

  test("AC-BC-09 html[data-motion='off'] 每次现读：命中直切，移除后恢复翻转", () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);

    document.documentElement.setAttribute('data-motion', 'off');
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    expect(animCalls).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);

    document.documentElement.removeAttribute('data-motion');
    rerender(
      <BlindsSwap swapKey="C" onSwap={onSwap}>
        <Page label="C" />
      </BlindsSwap>,
    );
    expect(cardsOf(container)).toHaveLength(30);
    expect(animCalls).toHaveLength(30);
  });

  test('AC-BC-10 无 WAAPI：直接切换并派发一次，不建层不隐藏', () => {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');
  });

  test('AC-BC-10 animate 首条就抛错：不建层不隐藏，直接显示新页并派发一次', () => {
    animateMode = { kind: 'throwAt', call: 1 };
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    liveCardsOf(container).forEach((card) => expect(card.style.visibility).toBe(''));
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');
  });

  test('AC-BC-10 animate 中途抛错：取消已建动画、清层、恢复 live 卡片并派发一次', () => {
    animateMode = { kind: 'throwAt', call: 3 };
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(2);
    animCalls.forEach((call) => expect(call.cancel).toHaveBeenCalled());
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    liveCardsOf(container).forEach((card) => {
      expect(card.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(card.style.visibility).toBe('');
    });
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');
  });

  test('AC-BC-10 animate 返回缺少 finished：按异常兜底，取消已建动画并派发一次', () => {
    animateMode = { kind: 'noFinishedAt', call: 3 };
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(2);
    animCalls.forEach((call) => expect(call.cancel).toHaveBeenCalled());
    expect(cardsOf(container)).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    liveCardsOf(container).forEach((card) => expect(card.style.visibility).toBe(''));
    expect(contentOf(container).style.opacity).toBe('');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  test('AC-BC-10 finished 被拒绝：仍提交一次、清理并恢复，不残留未处理拒绝', async () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const events = listenerOf(container);
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    const round = [...animCalls];
    expect(round).toHaveLength(30);

    await act(async () => {
      round.forEach((call, i) => (i % 2 === 0 ? call.reject(new Error('boom')) : call.resolve()));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(cardsOf(container)).toHaveLength(0);
    expect(overlayOf(container).children).toHaveLength(0);
    expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    liveCardsOf(container).forEach((card) => expect(card.style.visibility).toBe(''));
    expect(contentOf(container).style.opacity).toBe('');
  });

  test('AC-BC-10 兜底 timeout：finished 永不落地也会清层、恢复并派发一次', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const onSwap = vi.fn();
      const { container, rerender } = render(
        <BlindsSwap swapKey="A" onSwap={onSwap}>
          <Page label="A" />
        </BlindsSwap>,
      );
      const events = listenerOf(container);
      rerender(
        <BlindsSwap swapKey="B" onSwap={onSwap}>
          <Page label="B" />
        </BlindsSwap>,
      );
      const round = [...animCalls];
      expect(round).toHaveLength(30);
      expect(cardsOf(container)).toHaveLength(30);

      act(() => {
        vi.advanceTimersByTime(900);
      });

      expect(events).toEqual([{ from: 'A', to: 'B' }]);
      expect(onSwap).toHaveBeenCalledTimes(1);
      expect(cardsOf(container)).toHaveLength(0);
      expect(overlayOf(container).children).toHaveLength(0);
      expect(container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
      liveCardsOf(container).forEach((card) => expect(card.style.visibility).toBe(''));
      expect(contentOf(container).style.opacity).toBe('');
      round.forEach((call) => expect(call.cancel).toHaveBeenCalled());
    } finally {
      vi.useRealTimers();
    }
  });

  test('AC-BC-11 duration / stagger / easing 合法覆盖生效，strip 不参与切片', () => {
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" duration={300} stagger={20} easing="linear" strip={100}>
        <Page label="A" />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="B" duration={300} stagger={20} easing="linear" strip={100}>
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(cardsOf(container)).toHaveLength(30);
    expect(container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(animCalls).toHaveLength(30);
    animCalls.forEach((call, i) => {
      expect(call.options.duration).toBe(300);
      expect(call.options.delay).toBe((i % COLS) * 20);
      expect(call.options.easing).toBe('linear');
      expect(call.options.fill).toBe('both');
    });
  });

  test('AC-BC-11 duration / stagger / easing 非法值按 420 / 36 / cubic-bezier 兜底', () => {
    const cases: Array<{ duration?: number; stagger?: number; easing?: string }> = [
      { duration: 0 },
      { duration: -1 },
      { duration: Number.NaN },
      { duration: Number.POSITIVE_INFINITY },
      { stagger: -1 },
      { stagger: Number.NaN },
      { stagger: Number.POSITIVE_INFINITY },
      { easing: '' },
      { easing: '   ' },
      { easing: 123 as unknown as string },
    ];

    for (const props of cases) {
      animCalls = [];
      const view = render(
        <BlindsSwap swapKey="A" {...props}>
          <Page label="A" />
        </BlindsSwap>,
      );
      view.rerender(
        <BlindsSwap swapKey="B" {...props}>
          <Page label="B" />
        </BlindsSwap>,
      );
      expect(animCalls).toHaveLength(30);
      expect(animCalls[0].options.duration).toBe(420);
      expect(animCalls[0].options.delay).toBe(0);
      expect(animCalls[1].options.delay).toBe(36);
      expect(animCalls[0].options.easing).toBe('cubic-bezier(0.4, 0, 0.2, 1)');
      view.unmount();
    }
  });

  test('AC-BC-08 普通网格 → 标准卡网格：两类网格选择器都逐卡翻转', () => {
    const { container, rerender } = render(
      <BlindsSwap swapKey="A">
        <Page label="A" />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="B">
        <Page label="B" standard />
      </BlindsSwap>,
    );

    const cards = cardsOf(container);
    expect(cards).toHaveLength(30);
    expect(animCalls).toHaveLength(30);
    expect(cards[0].querySelector('.blinds-card__face--front')?.textContent).toContain('卡片 A #1');
    expect(cards[0].querySelector('.blinds-card__face--back')?.textContent).toContain('卡片 B #1');
    expect(contentOf(container).querySelector('.sim-standard-grid')).not.toBeNull();
  });

  test('swapKey 不变的重渲染不触发翻转、不派发事件', () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    rerender(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A-2" />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(0);
    expect(cardsOf(container)).toHaveLength(0);
    expect(contentOf(container).style.opacity).toBe('');
    expect(onSwap).not.toHaveBeenCalled();
    expect(container.textContent).toContain('卡片 A-2 #1');
  });

  test('卸载清理：取消动画、清空覆盖层、不派发事件', async () => {
    const onSwap = vi.fn();
    const view = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const stage = view.container.querySelector('[data-blinds-stage]') as HTMLElement;
    const events: unknown[] = [];
    stage.addEventListener('blindsswap', (event) => events.push((event as CustomEvent).detail));

    view.rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    const firstRound = [...animCalls];
    expect(firstRound).toHaveLength(30);
    expect(stage.querySelectorAll('.blinds-card')).toHaveLength(30);

    view.unmount();

    firstRound.forEach((call) => expect(call.cancel).toHaveBeenCalled());
    expect(stage.querySelectorAll('.blinds-card')).toHaveLength(0);
    expect(stage.querySelector('.blinds-overlay')?.children).toHaveLength(0);

    await resolveAnims(firstRound);
    expect(events).toHaveLength(0);
    expect(onSwap).not.toHaveBeenCalled();
  });
});
