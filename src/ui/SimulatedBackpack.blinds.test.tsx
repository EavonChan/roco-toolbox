import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { OwnedPet } from '../domain/types';
import { SimulatedBackpackView } from './SimulatedBackpack';

/**
 * 仿真背包 × 卡片级翻转集成验收（T-20261222-08 / AC-BC-01..11）：
 * 翻页 / 切账号 / 切卡片样式时，新槽位上的旧卡→新卡做 3D 翻转；只克隆每张 live 卡片，
 * 不生成竖条切片、不隐藏 .blinds-content；新槽位是空格子时一律跳过不翻转（旧空→新卡仍翻转）；
 * 基础数据每页仅 1 张宠物卡在 slot 1；最后一页 5 卡 + 25 空格的场景见「最后一页」用例；
 * 页脚不参与；既有网格结构、data-testid 保留；半途再切先提交上一轮；完成后无覆盖节点残留；减少动态直接切换。
 */

interface CardAnim {
  el: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  resolve: () => void;
  reject: (reason?: unknown) => void;
  cancel: ReturnType<typeof vi.fn>;
  finished: Promise<unknown>;
}

let blindAnims: CardAnim[] = [];
let reducedMotion = false;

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
const originalRect = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect');
const originalMatchMedia = window.matchMedia;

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

/** jsdom 无布局：stage 390×600、网格 6 列×5 行、卡片 54×80、gap 6×10。 */
function geometryFor(el: HTMLElement): DOMRect | null {
  if (el.classList.contains('blinds-stage')) {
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
  blindAnims = [];
  reducedMotion = false;
  document.documentElement.removeAttribute('data-motion');
  // 三选一（T-20261222-07）：本文件只验收「百叶切换」档位（现为卡片级翻转）
  window.localStorage.removeItem('roco.scrollPageTurnOff');
  window.localStorage.setItem('roco.pageTurn', 'blinds');

  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      if (this instanceof HTMLElement && this.classList.contains('blinds-card__inner')) {
        let resolve!: () => void;
        let reject!: (reason?: unknown) => void;
        const finished = new Promise<unknown>((res, rej) => {
          resolve = () => res(undefined);
          reject = rej;
        });
        const record: CardAnim = {
          el: this,
          keyframes,
          options,
          resolve,
          reject,
          cancel: vi.fn(() => reject(new Error('AbortError'))),
          finished,
        };
        blindAnims.push(record);
        return record;
      }
      // 首屏 stagger 等其它 WAAPI 动画：立即完成，不干扰翻转断言
      return { cancel: () => {}, finished: Promise.resolve() };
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
  window.localStorage.removeItem('roco.pageTurn');
  window.localStorage.removeItem('roco.scrollPageTurnOff');
  restoreProperty(Element.prototype, 'animate', originalAnimate);
  restoreProperty(HTMLElement.prototype, 'getBoundingClientRect', originalRect);
  if (originalMatchMedia) window.matchMedia = originalMatchMedia;
  else delete (window as unknown as Record<string, unknown>).matchMedia;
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
  const batch = blindAnims.splice(0, blindAnims.length);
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

function cardsOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.blinds-card')];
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

describe('SimulatedBackpackView × BlindsSwap（卡片级翻转）', () => {
  test('初始：stage 包裹网格、无覆盖卡、无翻转动画、内容可见且结构不变', () => {
    const view = renderView();
    const stage = stageOf(view.container);
    expect(stage).not.toBeNull();
    expect(stage.className).toContain('blinds-stage');
    expect(stage.getAttribute('data-blinds-key')).toBe(swapKeyOf('账号甲', '盒子01'));
    expect(stage.closest('.sim-page-scroll')).not.toBeNull();
    // 页脚在 stage 外，不参与翻转
    expect(stage.contains(screen.getByTestId('sim-backpack-footer'))).toBe(false);

    expect(cardsOf(view.container)).toHaveLength(0);
    expect(view.container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(view.container.querySelectorAll('.blinds-clone')).toHaveLength(0);
    expect(blindAnims).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);

    const grid = screen.getByTestId('sim-backpack-grid');
    expect(grid.parentElement).toBe(contentOf(view.container));
    expect(grid.children).toHaveLength(30);
    expect(grid).toHaveAttribute('data-stagger-grid');
    expect(grid).toHaveAttribute('data-page', '账号甲\u0000盒子01\u00000');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('一盒精灵');
  });

  test('点下一页：新槽位逐卡翻转（只翻新页实际卡片，空槽跳过），旧页在正面、新页在背面；播完后提交、清理、派发事件且结构保留', async () => {
    const view = renderView();
    const stage = stageOf(view.container);
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    // 页脚页码即时更新
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/3');
    expect(stage.getAttribute('data-blinds-key')).toBe(swapKeyOf('账号甲', '盒子02'));
    // 每页 30 槽仅 slot 1（index 0）是宠物，其余 29 槽旧/新都是空格子 → 只翻 1 张
    expect(blindAnims).toHaveLength(1);
    const cards = cardsOf(view.container);
    expect(cards).toHaveLength(1);
    expect(view.container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(view.container.querySelectorAll('.blinds-clone')).toHaveLength(0);
    // 绝不隐藏 .blinds-content
    expect(contentOf(view.container).style.opacity).toBe('');
    expect(contentOf(view.container).style.visibility).toBe('');
    expect(events).toHaveLength(0);

    const card = cards[0];
    expect(card.style.left).toBe(`${GRID.left}px`);
    expect(card.style.top).toBe(`${GRID.top}px`);
    expect(card.style.width).toBe(`${CARD_W}px`);
    expect(card.style.height).toBe(`${CARD_H}px`);
    const frontClone = card.querySelector('.blinds-card__face--front')?.firstElementChild as HTMLElement;
    const backClone = card.querySelector('.blinds-card__face--back')?.firstElementChild as HTMLElement;
    expect(frontClone.textContent).toContain('一盒精灵');
    expect(backClone.textContent).toContain('二盒精灵');
    expect(frontClone.getAttribute('aria-hidden')).toBe('true');
    expect(backClone.getAttribute('aria-hidden')).toBe('true');

    // 只隐藏正在翻转槽位的新 live 卡；其余 29 个空格子与网格外页脚不隐藏
    const grid = gridOf(view.container);
    const liveChildren = [...grid.children] as HTMLElement[];
    expect(liveChildren).toHaveLength(30);
    expect(liveChildren[0].getAttribute('data-blinds-flipping')).toBe('true');
    expect(liveChildren[0].style.visibility).toBe('hidden');
    for (let i = 1; i < 30; i += 1) {
      expect(liveChildren[i].hasAttribute('data-blinds-flipping')).toBe(false);
      expect(liveChildren[i].style.visibility).toBe('');
    }
    expect(screen.getByTestId('sim-backpack-footer').style.visibility).toBe('');
    expect(overlayOf(view.container).contains(screen.getByTestId('sim-backpack-footer'))).toBe(false);

    // 克隆去掉 testid 后，既有查询不重复、live 网格已切到新页
    expect(screen.getAllByTestId('sim-backpack-grid')).toHaveLength(1);
    expect(screen.getAllByTestId('sim-backpack-pet')).toHaveLength(1);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('二盒精灵');
    expect(screen.getByTestId('sim-backpack-grid').parentElement).toBe(contentOf(view.container));
    expect(stage.querySelectorAll('.sim-page-grid')).toHaveLength(1);

    // WAAPI 动画挂在 inner 上
    expect(blindAnims[0].el).toBe(card.querySelector('.blinds-card__inner'));
    expect(blindAnims[0].keyframes).toEqual([
      { transform: 'perspective(1000px) rotateY(0deg)' },
      { transform: 'perspective(1000px) rotateY(-180deg)' },
    ]);
    expect(blindAnims[0].options.fill).toBe('both');

    await resolveBlinds();

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(overlayOf(view.container).children).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
    expect(contentOf(view.container).style.visibility).toBe('');
    liveChildren.forEach((child) => {
      expect(child.hasAttribute('data-blinds-flipping')).toBe(false);
      expect(child.style.visibility).toBe('');
    });

    const gridAfter = screen.getByTestId('sim-backpack-grid');
    expect(gridAfter.parentElement).toBe(contentOf(view.container));
    expect(gridAfter.children).toHaveLength(30);
    expect(gridAfter).toHaveAttribute('data-stagger-grid');
    expect(gridAfter).toHaveAttribute('data-page', '账号甲\u0000盒子02\u00000');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('二盒精灵');
    expect(screen.queryByText('一盒精灵')).toBeNull();
  });

  test('最后一页：上一页满卡 → 新页 5 卡 + 25 空格，只翻新页 5 张实际卡片；返回上一页时旧空槽→新卡 30 槽全翻', async () => {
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
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/2');

    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    // 新页 5 卡 + 25 空格：只有 5 个新卡槽翻转，25 个新空格不生成翻转卡也不被隐藏
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('2/2');
    const tailCards = cardsOf(view.container);
    expect(tailCards).toHaveLength(5);
    expect(blindAnims).toHaveLength(5);
    tailCards.forEach((card, i) => {
      expect(card.style.left).toBe(`${GRID.left + (i % COLS) * COL_STEP}px`);
      expect(card.style.top).toBe(`${GRID.top + Math.floor(i / COLS) * ROW_STEP}px`);
      expect(card.querySelector('.blinds-card__face--front')?.textContent).toContain(`满页精灵${i + 1}`);
      expect(card.querySelector('.blinds-card__face--back')?.textContent).toContain(`末页精灵${i + 1}`);
    });
    const tailLive = [...gridOf(view.container).children] as HTMLElement[];
    expect(tailLive).toHaveLength(30);
    for (let i = 0; i < 30; i += 1) {
      if (i < 5) {
        expect(tailLive[i].getAttribute('data-blinds-flipping')).toBe('true');
        expect(tailLive[i].style.visibility).toBe('hidden');
      } else {
        expect(tailLive[i].classList.contains('sim-card-empty')).toBe(true);
        expect(tailLive[i].hasAttribute('data-blinds-flipping')).toBe(false);
        expect(tailLive[i].style.visibility).toBe('');
      }
    }
    expect(contentOf(view.container).style.opacity).toBe('');

    await resolveBlinds();

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(overlayOf(view.container).children).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(screen.getAllByTestId('sim-backpack-pet')).toHaveLength(5);

    // 返回上一页：旧页 5 卡 + 25 空格 → 新页 30 卡；旧空槽→新卡仍按同序号翻转，30 槽全翻
    events.length = 0;
    fireEvent.click(screen.getByTestId('sim-backpack-prev'));

    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('1/2');
    const backCards = cardsOf(view.container);
    expect(backCards).toHaveLength(30);
    expect(blindAnims).toHaveLength(30);
    for (let i = 5; i < 30; i += 1) {
      const front = backCards[i].querySelector('.blinds-card__face--front')
        ?.firstElementChild as HTMLElement;
      expect(front.classList.contains('sim-card-empty')).toBe(true);
      expect(backCards[i].querySelector('.blinds-card__face--back')?.textContent).toContain(
        `满页精灵${i + 1}`,
      );
    }
    const backLive = [...gridOf(view.container).children] as HTMLElement[];
    backLive.forEach((child) => {
      expect(child.getAttribute('data-blinds-flipping')).toBe('true');
      expect(child.style.visibility).toBe('hidden');
    });
    expect(contentOf(view.container).style.opacity).toBe('');

    await resolveBlinds();

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号甲', '盒子01') },
    ]);
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(screen.getAllByTestId('sim-backpack-pet')).toHaveLength(30);
  });

  test('切账号：同步回到第一页、只播一次翻转（不先闪旧页再翻回）', async () => {
    const view = renderView({ accounts: ['账号甲', '账号乙'] });
    const stage = stageOf(view.container);
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    await resolveBlinds();
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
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
    expect(blindAnims).toHaveLength(1);
    const card = cardsOf(view.container)[0];
    expect(card.querySelector('.blinds-card__face--front')?.textContent).toContain('二盒精灵');
    expect(card.querySelector('.blinds-card__face--back')?.textContent).toContain('乙盒精灵');
    expect(events).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');

    await resolveBlinds();

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号乙', '盒子01') },
    ]);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('乙盒精灵');
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(overlayOf(view.container).children).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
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
    expect(blindAnims).toHaveLength(1);
    expect(cardsOf(view.container)).toHaveLength(1);
    expect(view.container.querySelector('.blinds-card__face--front')?.textContent).toContain('一盒精灵');
    expect(view.container.querySelector('.blinds-card__face--back')?.textContent).toContain('一盒精灵');
    expect(contentOf(view.container).style.opacity).toBe('');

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
    expect(standard).toHaveAttribute('data-stagger-grid');
    expect(screen.queryByTestId('sim-backpack-grid')).toBeNull();
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(overlayOf(view.container).children).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
  });

  test('快速连点：第一轮未结束再点下一页，先提交上一轮，再以旧目标为正面起新一轮', async () => {
    const view = renderView();
    const stage = stageOf(view.container);
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    const firstRound = blindAnims.splice(0, blindAnims.length);
    expect(firstRound).toHaveLength(1);
    expect(events).toHaveLength(0);

    // 第一轮还没翻完就再点下一页
    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    firstRound.forEach((anim) => expect(anim.cancel).toHaveBeenCalled());
    const cards = cardsOf(view.container);
    expect(cards).toHaveLength(1);
    expect(blindAnims).toHaveLength(1);
    expect(cards[0].querySelector('.blinds-card__face--front')?.textContent).toContain('二盒精灵');
    expect(cards[0].querySelector('.blinds-card__face--back')?.textContent).toContain('三盒精灵');
    expect(screen.getByTestId('sim-backpack-page-count')).toHaveTextContent('3/3');
    expect(contentOf(view.container).style.opacity).toBe('');
    // 新一轮只隐藏当前翻转槽位，旧轮残留的隐藏标记已清掉再重标
    const grid = gridOf(view.container);
    expect(grid.children[0].getAttribute('data-blinds-flipping')).toBe('true');
    expect((grid.children[0] as HTMLElement).style.visibility).toBe('hidden');
    for (let i = 1; i < 30; i += 1) {
      expect((grid.children[i] as HTMLElement).hasAttribute('data-blinds-flipping')).toBe(false);
    }

    // 上一轮迟到的 finished 不得重复提交或清掉新一轮覆盖卡
    await act(async () => {
      firstRound.forEach((anim) => anim.resolve());
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(events).toHaveLength(1);
    expect(cardsOf(view.container)).toHaveLength(1);
    expect(overlayOf(view.container).children).toHaveLength(1);

    await resolveBlinds();

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号甲', '盒子03') },
    ]);
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('三盒精灵');
    expect(stage.querySelector('.blinds-overlay')?.children).toHaveLength(0);
  });

  test('减少动态：不建覆盖卡、不隐藏内容，翻页直接派发事件', () => {
    reducedMotion = true;
    const view = renderView();
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    expect(blindAnims).toHaveLength(0);
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(view.container.querySelectorAll('.blinds-blind')).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
    ]);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('二盒精灵');
    gridOf(view.container).querySelectorAll<HTMLElement>(':scope > *').forEach((child) => {
      expect(child.style.visibility).toBe('');
    });
  });

  test('半途切减少动态：先提交上一轮，再直切到新页并派发第二条事件', async () => {
    const view = renderView();
    const events = listen(view.container);

    fireEvent.click(screen.getByTestId('sim-backpack-next'));
    const firstRound = blindAnims.splice(0, blindAnims.length);
    expect(firstRound).toHaveLength(1);
    expect(events).toHaveLength(0);

    reducedMotion = true;
    fireEvent.click(screen.getByTestId('sim-backpack-next'));

    expect(events).toEqual([
      { from: swapKeyOf('账号甲', '盒子01'), to: swapKeyOf('账号甲', '盒子02') },
      { from: swapKeyOf('账号甲', '盒子02'), to: swapKeyOf('账号甲', '盒子03') },
    ]);
    firstRound.forEach((anim) => expect(anim.cancel).toHaveBeenCalled());
    expect(blindAnims).toHaveLength(0);
    expect(cardsOf(view.container)).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-blinds-flipping]')).toHaveLength(0);
    expect(contentOf(view.container).style.opacity).toBe('');
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('三盒精灵');
    gridOf(view.container).querySelectorAll<HTMLElement>(':scope > *').forEach((child) => {
      expect(child.style.visibility).toBe('');
    });

    await act(async () => {
      firstRound.forEach((anim) => anim.resolve());
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(events).toHaveLength(2);
    expect(screen.getByTestId('sim-backpack-pet')).toHaveTextContent('三盒精灵');
  });
});
