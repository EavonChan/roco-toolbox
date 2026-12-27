import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import BlindsSwap, { BLINDS_SWAP_DEFAULTS } from './BlindsSwap';

/**
 * BlindsSwap 整页轻量切换验收（2026-12-27）：
 * swapKey 变化时只对 .blinds-content 播一次 220ms translate3d + opacity；
 * 不克隆卡片 DOM、不逐卡测量 rect、不隐藏 live 卡片、不生成覆盖节点；
 * 全部 finished / 兜底 timeout 后清理并派发一次；半途再切先提交上一轮；
 * 减少动态 / data-motion=off / 无 WAAPI / animate 异常均安全直切。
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

let animCalls: FakeAnim[] = [];
let reducedMotion = false;
let animateMode: 'ok' | 'throw' | 'noFinished' = 'ok';

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
const originalMatchMedia = window.matchMedia;

function restoreProperty(target: object, key: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) {
    Object.defineProperty(target, key, descriptor);
  } else {
    delete (target as Record<string, unknown>)[key];
  }
}

function installAnimate() {
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      if (animateMode === 'throw') throw new Error('animate failed');
      if (animateMode === 'noFinished') {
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
}

beforeEach(() => {
  animCalls = [];
  reducedMotion = false;
  animateMode = 'ok';
  document.documentElement.removeAttribute('data-motion');
  installAnimate();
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
  if (originalMatchMedia) window.matchMedia = originalMatchMedia;
  else delete (window as unknown as Record<string, unknown>).matchMedia;
  vi.restoreAllMocks();
});

/** 被切换的页面：网格内 count 张卡（带 id / data-testid / autofocus 子按钮），网格外有筛选栏与页脚。 */
function Page({
  label,
  count = 30,
  standard = false,
}: {
  label: string;
  count?: number;
  standard?: boolean;
}) {
  return (
    <div className="mock-page">
      <div className="sim-filter-bar">筛选栏 {label}</div>
      <div
        className={standard ? 'sim-standard-grid' : 'sim-page-grid'}
        id={`grid-${label}`}
        data-testid="sim-backpack-grid"
      >
        {Array.from({ length: count }, (_, i) => (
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
        ))}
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

describe('BlindsSwap 整页轻量切换原语', () => {
  test('AC-BC-01 初始渲染：默认可见、无覆盖节点、无 clone/动画、新默认参数导出（220ms）', () => {
    expect(BLINDS_SWAP_DEFAULTS).toEqual({
      duration: 220,
      stagger: 0,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    });

    const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode');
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
    expect(animCalls).toHaveLength(0);
    expect(cloneSpy).not.toHaveBeenCalled();
    expect(liveCardsOf(container)).toHaveLength(30);
    liveCardsOf(container).forEach((card) => {
      expect(card.style.visibility).toBe('');
    });
  });

  test('AC-BC-02/03/05 切换只播一次整页轻量过渡：单条 WAAPI、220ms、translate3d+opacity、不克隆不测量不隐藏 live', async () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const content = contentOf(container);
    const overlay = overlayOf(container);
    const events = listenerOf(container);

    const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode');
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );

    expect(animCalls).toHaveLength(1);
    const call = animCalls[0];
    expect(call.el).toBe(content);
    expect(call.keyframes).toEqual([
      { opacity: 0, transform: 'translate3d(14px, 0px, 0px)' },
      { opacity: 1, transform: 'translate3d(0px, 0px, 0px)' },
    ]);
    expect(call.options).toMatchObject({
      duration: 220,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      fill: 'both',
    });
    expect(content).toHaveAttribute('data-blinds-turning', 'true');
    expect(overlay.children).toHaveLength(0);
    expect(container.querySelectorAll('.blinds-card')).toHaveLength(0);
    expect(container.querySelectorAll('.blinds-blind, .blinds-clone')).toHaveLength(0);
    expect(cloneSpy).not.toHaveBeenCalled();
    expect(rectSpy).not.toHaveBeenCalled();

    // 新页已直接可见（不隐藏 live 卡片、不隐藏 .blinds-content）
    expect(content.style.opacity).toBe('');
    expect(content.style.visibility).toBe('');
    liveCardsOf(container).forEach((card) => {
      expect(card.style.visibility).toBe('');
      expect(card.getAttribute('data-blinds-flipping')).toBeNull();
    });
    expect(container.querySelectorAll('[data-testid="sim-backpack-grid"]')).toHaveLength(1);
    expect(container.querySelector('[data-testid="sim-backpack-grid"]')?.textContent).toContain(
      '卡片 B #1',
    );
    expect(container.querySelectorAll('[data-testid="sim-backpack-pet"]')).toHaveLength(30);
    expect(events).toHaveLength(0);

    await resolveAnims([call]);
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(onSwap).toHaveBeenCalledWith({ from: 'A', to: 'B' });
    expect(content).not.toHaveAttribute('data-blinds-turning');
    expect(call.cancel).toHaveBeenCalled();
    expect(overlay.children).toHaveLength(0);
  });

  test('AC-BC-07 半途再切：先提交上一轮并派发，再起新一轮；上一轮迟到 finished 不影响新轮', async () => {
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
    expect(firstRound).toHaveLength(1);
    expect(events).toHaveLength(0);

    rerender(
      <BlindsSwap swapKey="C" onSwap={onSwap}>
        <Page label="C" />
      </BlindsSwap>,
    );
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(firstRound[0].cancel).toHaveBeenCalled();
    expect(animCalls).toHaveLength(2);
    const secondRound = animCalls.slice(1);
    expect(secondRound).toHaveLength(1);
    expect(contentOf(container)).toHaveAttribute('data-blinds-turning', 'true');

    // 上一轮迟到的 finished 不得重复提交或清掉新一轮动画
    await resolveAnims(firstRound);
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(contentOf(container)).toHaveAttribute('data-blinds-turning', 'true');

    await resolveAnims(secondRound);
    expect(events).toEqual([
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
    ]);
    expect(onSwap).toHaveBeenLastCalledWith({ from: 'B', to: 'C' });
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 C #1');
  });

  test('AC-BC-06 全部 finished 后提交：清理标记、取消动画、事件与 onSwap 各一次', async () => {
    const onSwap = vi.fn();
    const { container, rerender } = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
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
    const round = [...animCalls];
    expect(round).toHaveLength(1);
    expect(events).toHaveLength(0);
    await resolveAnims(round);
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(bubbled).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(overlayOf(container).children).toHaveLength(0);
    round.forEach((call) => expect(call.cancel).toHaveBeenCalled());
  });

  test('AC-BC-09 prefers-reduced-motion 每次现读：命中直切，取消后恢复动画', () => {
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
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');

    reducedMotion = false;
    rerender(
      <BlindsSwap swapKey="C" onSwap={onSwap}>
        <Page label="C" />
      </BlindsSwap>,
    );
    expect(animCalls).toHaveLength(1);
    expect(contentOf(container)).toHaveAttribute('data-blinds-turning', 'true');
  });

  test("AC-BC-09 html[data-motion='off'] 每次现读：命中直切，移除后恢复动画", () => {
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
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);

    document.documentElement.removeAttribute('data-motion');
    rerender(
      <BlindsSwap swapKey="C" onSwap={onSwap}>
        <Page label="C" />
      </BlindsSwap>,
    );
    expect(animCalls).toHaveLength(1);
    expect(contentOf(container)).toHaveAttribute('data-blinds-turning', 'true');
  });

  test('AC-BC-10 无 WAAPI：直接切换并派发一次，不建动画不标记', () => {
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
    expect(animCalls).toHaveLength(0);
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');
  });

  test('AC-BC-10 animate 抛错：清理标记、直接显示新页并派发一次', () => {
    animateMode = 'throw';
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
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.sim-page-grid')?.textContent).toContain('卡片 B #1');
  });

  test('AC-BC-10 animate 返回缺少 finished：按异常兜底，清标记并派发一次', () => {
    animateMode = 'noFinished';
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
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  test('AC-BC-10 finished 被拒绝：仍提交一次、清理，不残留未处理拒绝', async () => {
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
    await act(async () => {
      round.forEach((call) => call.reject(new Error('boom')));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(events).toEqual([{ from: 'A', to: 'B' }]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(overlayOf(container).children).toHaveLength(0);
  });

  test('AC-BC-10 兜底 timeout：finished 永不落地也会清标记并派发一次', () => {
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
      expect(round).toHaveLength(1);
      expect(contentOf(container)).toHaveAttribute('data-blinds-turning', 'true');

      act(() => {
        vi.advanceTimersByTime(700);
      });

      expect(events).toEqual([{ from: 'A', to: 'B' }]);
      expect(onSwap).toHaveBeenCalledTimes(1);
      expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
      expect(round[0].cancel).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('AC-BC-11 duration / easing 合法覆盖生效，stagger / strip 兼容不再参与', () => {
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
    expect(animCalls).toHaveLength(1);
    expect(animCalls[0].options.duration).toBe(300);
    expect(animCalls[0].options.easing).toBe('linear');
    expect(animCalls[0].options.fill).toBe('both');
    expect(contentOf(container)).toHaveAttribute('data-blinds-turning', 'true');
  });

  test('AC-BC-11 duration / easing 非法值按 220 / cubic-bezier 兜底', () => {
    const cases: Array<{ duration?: number; easing?: string }> = [
      { duration: 0 },
      { duration: -1 },
      { duration: Number.NaN },
      { duration: Number.POSITIVE_INFINITY },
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
      expect(animCalls).toHaveLength(1);
      expect(animCalls[0].options.duration).toBe(220);
      expect(animCalls[0].options.easing).toBe('cubic-bezier(0.4, 0, 0.2, 1)');
      view.unmount();
    }
  });

  test('AC-BC-08 普通网格 → 标准卡网格：切换仍只播一次整页过渡并显示标准卡', () => {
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
    expect(animCalls).toHaveLength(1);
    expect(contentOf(container).querySelector('.sim-standard-grid')).not.toBeNull();
    expect(animCalls[0].el).toBe(contentOf(container));
  });

  test('swapKey 不变的重渲染不触发过渡、不派发事件', () => {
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
    expect(contentOf(container)).not.toHaveAttribute('data-blinds-turning');
    expect(onSwap).not.toHaveBeenCalled();
    expect(container.textContent).toContain('卡片 A-2 #1');
  });

  test('卸载清理：取消动画、移除标记、不派发事件', async () => {
    const onSwap = vi.fn();
    const view = render(
      <BlindsSwap swapKey="A" onSwap={onSwap}>
        <Page label="A" />
      </BlindsSwap>,
    );
    const stage = view.container.querySelector('[data-blinds-stage]') as HTMLElement;
    const content = contentOf(view.container);
    const events: unknown[] = [];
    stage.addEventListener('blindsswap', (event) => events.push((event as CustomEvent).detail));

    view.rerender(
      <BlindsSwap swapKey="B" onSwap={onSwap}>
        <Page label="B" />
      </BlindsSwap>,
    );
    const firstRound = [...animCalls];
    expect(firstRound).toHaveLength(1);
    view.unmount();
    firstRound.forEach((call) => expect(call.cancel).toHaveBeenCalled());
    expect(content).not.toHaveAttribute('data-blinds-turning');
    await resolveAnims(firstRound);
    expect(events).toHaveLength(0);
    expect(onSwap).not.toHaveBeenCalled();
  });

  test('AC-BC-02/03/04 CSS 守卫：只保留 stage/content/overlay 轻量结构，无逐卡翻转/透视/隐藏规则', () => {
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
    expect(rule('.blinds-content[data-blinds-turning=\'true\']')).toContain('will-change: transform');

    const overlayRule = rule('.blinds-overlay');
    expect(overlayRule).toContain('position: absolute');
    expect(overlayRule).toContain('inset: 0');
    expect(overlayRule).toContain('z-index: 60');
    expect(overlayRule).toContain('pointer-events: none');

    const blindsStart = css.indexOf('.blinds-stage {');
    const blindsEnd = css.indexOf('/* ===', blindsStart);
    const blindsCss = css.slice(blindsStart, blindsEnd > blindsStart ? blindsEnd : undefined);
    expect(blindsCss).not.toContain('.blinds-card');
    expect(blindsCss).not.toContain('.blinds-blind');
    expect(blindsCss).not.toContain('.blinds-clone');
    expect(blindsCss).not.toMatch(/rotateY|perspective|transform-style|backface-visibility/);
    expect(blindsCss).not.toContain('data-blinds-flipping');
  });
});
