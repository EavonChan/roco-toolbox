import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { OwnedPet } from '../domain/types';
import { SimulatedBackpackView } from './SimulatedBackpack';

/**
 * 仿真背包 × 整页轻量切换（百叶档，2026-12-27 轻量化）：
 * 翻页 / 切账号 / 切卡片样式时，只对 .blinds-content 播一次 220ms translate3d + opacity；
 * 不克隆 30 张卡片、不逐卡 getBoundingClientRect、不隐藏 live 卡片、无覆盖节点；
 * 页脚与网格结构保留；半途再切先提交上一轮；完成后清理；减少动态直接切换。
 */

interface ContentAnim {
  el: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  resolve: () => void;
  reject: (reason?: unknown) => void;
  cancel: ReturnType<typeof vi.fn>;
  finished: Promise<unknown>;
}

let contentAnims: ContentAnim[] = [];
let reducedMotion = false;

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
const originalMatchMedia = window.matchMedia;

function restoreProperty(target: object, key: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) {
    Object.defineProperty(target, key, descriptor);
  } else {
    delete (target as Record<string, unknown>)[key];
  }
}

beforeEach(() => {
  contentAnims = [];
  reducedMotion = false;
  document.documentElement.removeAttribute('data-motion');
  window.localStorage.removeItem('roco.scrollPageTurnOff');
  window.localStorage.setItem('roco.pageTurn', 'blinds');

  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      if (this instanceof HTMLElement && this.classList.contains('blinds-content')) {
        let resolve!: () => void;
        let reject!: (reason?: unknown) => void;
        const finished = new Promise<unknown>((res, rej) => {
          resolve = () => res(undefined);
          reject = rej;
        });
        const record: ContentAnim = {
          el: this,
          keyframes,
          options,
          resolve,
          reject,
          cancel: vi.fn(() => reject(new Error('AbortError'))),
          finished,
        };
        contentAnims.push(record);
        return record;
      }
      // 首屏 stagger 等其它 WAAPI 动画：立即完成，不干扰过渡断言
      return { cancel: () => {}, finished: Promise.resolve() };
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
  window.localStorage.removeItem('roco.pageTurn');
  window.localStorage.removeItem('roco.scrollPageTurnOff');
  restoreProperty(Element.prototype, 'animate', originalAnimate);
  if (originalMatchMedia) window.matchMedia = originalMatchMedia;
  else delete (window as unknown as Record<string, unknown>).matchMedia;
  vi.restoreAllMocks();
});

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

/** 与 SimulatedBackpack 内部 swapKey 口径一致：`账号|页key|card|standard`。 */
function swapKeyOf(
  account: string,
  label: string,
  part = 0,
  style: 'card' | 'standard' = 'card',
): string {
  return `${account}|${account}\u0000${label}\u0000${part}|${style}`;
}

const pets: OwnedPet[] = [
  pet({ name: '一盒精灵', account: '账号甲', boxGroup: '盒子01', boxNumber: 1, slotOrder: 1 }),
  pet({ name: '二盒精灵', account: '账号甲', boxGroup: '盒子02', boxNumber: 2, slotOrder: 1 }),
  pet({ name: '三盒精灵', account: '账号甲', boxGroup: '盒子03', boxNumber: 3, slotOrder: 1 }),
  pet({ name: '乙盒精灵', account: '账号乙', boxGroup: '盒子01', boxNumber: 1, slotOrder: 1 }),
];

function renderView(
  overrides: Partial<React.ComponentProps<typeof SimulatedBackpackView>> = {},
) {
  return render(
    <SimulatedBackpackView
      pets={pets}
      accounts={['账号甲']}
      excludedAccounts={new Set<string>()}
      hasAnyPets
      activeAccount="账号甲"
      {...overrides}
    />,
  );
}

async function resolveBlinds() {
  const batch = contentAnims.splice(0, contentAnims.length);
  await act(async () => {
    batch.forEach((anim) => anim.resolve());
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  return batch;
}

function stageOf(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-blinds-stage]') as HTMLElement;
}

function contentOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.blinds-content') as HTMLElement;
}

function overlayOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.blinds-overlay') as HTMLElement;
}

function gridOf(container: HTMLElement): HTMLElement {
  return (container.querySelector('.sim-page-grid') ??
    container.querySelector('.sim-standard-grid')) as HTMLElement;
}

function listen(container: HTMLElement): Array<{ from: string; to: string }> {
  const events: Array<{ from: string; to: string }> = [];
  stageOf(container).addEventListener('blindsswap', (event) => {
    events.push((event as CustomEvent<{ from: string; to: string }>).detail);
  });
  return events;
}

describe('SimulatedBackpackView × BlindsSwap（整页轻量切换）', () => {
  test('初始：stage 包裹网格、无覆盖节点、无动画、内容可见且结构不变', () => {
    const view = renderView();
    const stage = stageOf(view.container);
    expect(stage).not.toBeNull();
    expect(stage.className).toContain('blinds-stage');
    expect(stage.getAttribute('data-blinds-key')).toBe(swapKeyOf('账号甲', '盒子01'));
    expect(stage.closest('.sim-page-scroll')).not.toBeNull();
    expect(stage.contains(screen.getByTestId('sim-backpack-footer'))).toBe(false);

    expect(contentAnims).toHaveLength(0);
    expect(contentOf(view.container)).not.toHaveAttribute('data-blinds-turning');
    expect(overlayOf(view.container).children).toHaveLength(0);
    expect(view.container.querySelectorAll('.blinds-card, .blinds-blind, .blinds-clone')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');

    const grid = screen.getByTestId('sim-backpack-grid');
    expect(grid.parentElement).toBe(contentOf(view.container));
    expect(grid.children).toHaveLength(30);
    expect(grid).toHaveAttribute('data-stagger-grid');
    expect(grid).toHaveAttribute('data-page', '账号甲\u0000盒子01\u00000');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('一盒精灵');
  });

  test('点下一页：只播一次整页轻量过渡，不克隆卡片、不测量 rect、不隐藏 live；播完清理并派发事件', async () => {
    const view = renderView();
    const stage = stageOf(view.container);
    const content = contentOf(view.container);
    const events = listen(view.container);

    const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode');
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(stage.getAttribute('data-blinds-key')).toBe(swapKeyOf('账号甲', '盒子02'));
    expect(contentAnims).toHaveLength(1);
    const anim = contentAnims[0];
    expect(anim.el).toBe(content);
    expect(anim.keyframes).toEqual([
      { opacity: 0, transform: 'translate3d(14px, 0px, 0px)' },
      { opacity: 1, transform: 'translate3d(0px, 0px, 0px)' },
    ]);
    expect(anim.options).toMatchObject({
      duration: 220,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      fill: 'both',
    });
    expect(content).toHaveAttribute('data-blinds-turning', 'true');
    expect(cloneSpy).not.toHaveBeenCalled();
    expect(rectSpy).not.toHaveBeenCalled();
    expect(view.container.querySelectorAll('.blinds-card')).toHaveLength(0);
    expect(overlayOf(view.container).children).toHaveLength(0);
    expect(events).toHaveLength(0);

    // 新页直接可见（不隐藏 live 卡片、不隐藏 .blinds-content），既有查询不重复
    expect(content.style.opacity).toBe('');
    expect(content.style.visibility).toBe('');
    expect(gridOf(view.container).children).toHaveLength(30);
    [...gridOf(view.container).children].forEach((child) => {
      expect((child as HTMLElement).style.visibility).toBe('');
    });
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getAllByTestId('sim-backpack-pet')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('二盒精灵');
    expect(screen.getByTestId('sim-backpack-footer').style.visibility).toBe('');

    await resolveBlinds();
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(content).not.toHaveAttribute('data-blinds-turning');
    expect(anim.cancel).toHaveBeenCalled();
    const gridAfter = screen.getByTestId('sim-backpack-grid');
    expect(gridAfter.parentElement).toBe(content);
    expect(gridAfter.children).toHaveLength(30);
    expect(gridAfter).toHaveAttribute('data-page', '账号甲\u0000盒子02\u00000');
    expect(screen.queryByText('一盒精灵')).toBeNull();
  });

  test('最后一页 5 卡 + 25 空格往返回翻：同样只播一次整页过渡，不按卡片数克隆', async () => {
    const fullPagePets: OwnedPet[] = Array.from({ length: 30 }, (_, i) =>
      pet({
        name: `满页精灵${i + 1}`,
        account: '账号甲',
        boxGroup: '盒子01',
        boxNumber: 1,
        slotOrder: i + 1,
      }),
    );
    const tailPets: OwnedPet[] = Array.from({ length: 5 }, (_, i) =>
      pet({
        name: `末页精灵${i + 1}`,
        account: '账号甲',
        boxGroup: '盒子02',
        boxNumber: 2,
        slotOrder: i + 1,
      }),
    );
    const view = renderView({ pets: [...fullPagePets, ...tailPets] });
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(contentAnims).toHaveLength(1);
    expect(contentAnims[0].el).toBe(contentOf(view.container));
    expect(contentOf(view.container)).toHaveAttribute('data-blinds-turning', 'true');
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    await resolveBlinds();
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(screen.getAllByTestId('sim-backpack-pet')).toHaveLength(5);

    fireEvent.click(screen.getByTestId('sim-backpack-prev'));
    expect(contentAnims).toHaveLength(1);
    expect(contentOf(view.container)).toHaveAttribute('data-blinds-turning', 'true');
    await resolveBlinds();
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号甲', '盒子01') },
    ]);
    expect(screen.getAllByTestId('sim-backpack-pet')).toHaveLength(30);
  });

  test('切账号：同步回到第一页、只播一次整页过渡', async () => {
    const view = renderView({ accounts: ['账号甲', '账号乙'] });
    const stage = stageOf(view.container);
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    await resolveBlinds();
    expect(events).toHaveLength(1);
    events.length = 0;

    view.rerender(
      <SimulatedBackpackView
        pets={pets}
        accounts={['账号甲', '账号乙']}
        excludedAccounts={new Set<string>()}
        hasAnyPets
        activeAccount="账号乙"
      />,
    );

    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/1');
    expect(stage.getAttribute('data-blinds-key')).toBe(swapKeyOf('账号乙', '盒子01'));
    expect(contentAnims).toHaveLength(1);
    expect(contentOf(view.container)).toHaveAttribute('data-blinds-turning', 'true');
    expect(events).toHaveLength(0);
    await resolveBlinds();
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号乙', '盒子01') },
    ]);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('乙盒精灵');
    expect(contentOf(view.container)).not.toHaveAttribute('data-blinds-turning');
  });

  test('切卡片样式：标准卡网格在 stage 内，播完派发 card→standard 事件且仍为 30 格', async () => {
    const view = renderView();
    const events = listen(view.container);

    view.rerender(
      <SimulatedBackpackView
        pets={pets}
        accounts={['账号甲']}
        excludedAccounts={new Set<string>()}
        hasAnyPets
        activeAccount="账号甲"
        standardCards
      />,
    );

    expect(stageOf(view.container).getAttribute('data-blinds-key')).toBe(
      swapKeyOf('账号甲', '盒子01', 0, 'standard'),
    );
    expect(contentAnims).toHaveLength(1);
    await resolveBlinds();
    expect(events).toEqual([
      {
        from: swapKeyOf('账号甲', '盒子01', 0, 'card'),
        to: swapKeyOf('账号甲', '盒子01', 0, 'standard'),
      },
    ]);
    const standard = screen.getByTestId('sim-standard-cards');
    expect(standard.parentElement).toBe(contentOf(view.container));
    expect(standard.children).toHaveLength(30);
    expect(contentOf(view.container)).not.toHaveAttribute('data-blinds-turning');
  });

  test('快速连点：第一轮未结束再点下一页，先提交上一轮取消动画，再起新一轮；旧轮迟到 finished 不干扰', async () => {
    const view = renderView();
    const stage = stageOf(view.container);
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    const firstRound = contentAnims.splice(0, contentAnims.length);
    expect(firstRound).toHaveLength(1);
    expect(events).toHaveLength(0);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(firstRound[0].cancel).toHaveBeenCalled();
    expect(contentAnims).toHaveLength(1);
    expect(contentOf(view.container)).toHaveAttribute('data-blinds-turning', 'true');
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');

    // 上一轮迟到的 finished 不得重复提交或清掉新一轮
    await act(async () => {
      firstRound[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(events).toHaveLength(1);
    expect(contentOf(view.container)).toHaveAttribute('data-blinds-turning', 'true');

    await resolveBlinds();
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号甲', '盒子03') },
    ]);
    expect(contentOf(view.container)).not.toHaveAttribute('data-blinds-turning');
    expect(stage.querySelector('.blinds-overlay')?.children).toHaveLength(0);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('三盒精灵');
  });

  test('减少动态：不播整页过渡，翻页直接派发事件', () => {
    reducedMotion = true;
    const view = renderView();
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    expect(contentAnims).toHaveLength(0);
    expect(contentOf(view.container)).not.toHaveAttribute('data-blinds-turning');
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('二盒精灵');
  });

  test('半途切减少动态：先提交上一轮，再直切到新页并派发第二条事件', async () => {
    const view = renderView();
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    const firstRound = contentAnims.splice(0, contentAnims.length);
    expect(firstRound).toHaveLength(1);
    expect(events).toHaveLength(0);

    reducedMotion = true;
    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号甲', '盒子03') },
    ]);
    expect(firstRound[0].cancel).toHaveBeenCalled();
    expect(contentAnims).toHaveLength(0);
    expect(contentOf(view.container)).not.toHaveAttribute('data-blinds-turning');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('三盒精灵');

    await act(async () => {
      firstRound[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(events).toHaveLength(2);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('三盒精灵');
  });
});
