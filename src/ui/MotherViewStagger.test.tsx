import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { MotherGroup } from '../domain/petFilters';
import type { OwnedPet } from '../domain/types';
import { DEFAULT_MOTHER_CRITERIA } from '../domain/motherCriteria';
import { MotherView } from './MotherView';
import { setMotherCriteria } from './motherCriteriaStore';
import { setTargetMode } from './targetModeStore';
import { clearMotherPlan } from './motherPlanStore';
import { setTargetGrade } from './coverageFilterStore';
import { resetPersonalListViewsForTest } from './listViewStore';
import {
  estimateAutoFitColumns,
  fallbackMotherSectionBounds,
} from './motherChainVirtual';

/**
 * 母本整屏 stagger（2026-12-19 PERF3，适配最新 test 的 #118 `useFirstScreenStagger`）。
 *
 * 契约（2026-12-22 材质与动效方案 2.2 / 2.4、AC-MOT-10/11）：
 * - 换新屏（筛选 / 排序 / 数据）后，实际在视口内可见的母本卡按 DOM 顺序只取前 8 张各播一次，
 *   delay = 0,24,48,…（step 24ms）、单张 180ms、位移 6px；超过 8 张的可见卡不播；
 * - overscan / 屏外行不播；普通滚动平移窗口新挂出来的行不重播；
 * - 同一屏内只点计划（无关重渲染）不重播已经播过的节点。
 *
 * jsdom 没有真实布局：给行元素提供与虚拟化 fallback 几何一致的 getBoundingClientRect，
 * 让 useFirstScreenStagger 走「有真实布局」的可见范围分支；MotherView 自己的窗口仍走 fallback。
 */

interface AnimCall {
  el: Element;
  frames: Keyframe[];
  options: KeyframeAnimationOptions;
}
let animCalls: AnimCall[] = [];
const originalAnimate = Element.prototype.animate;
const originalRect = Element.prototype.getBoundingClientRect;
const originalInnerWidth = window.innerWidth;
const originalInnerHeight = window.innerHeight;

const WIDTH = 390;
const HEIGHT = 844;
const ROW_HEIGHT = 104;
const ROW_STRIDE = 108;
const ROW_GAP = 4;
/** 竖屏 390 的 auto-fit 实际列数（7）与每分组 33 条对应的 fallback 分区内容框 */
const COLUMNS = estimateAutoFitColumns(WIDTH);
const SECTION_BOUNDS = fallbackMotherSectionBounds([33, 33, 33, 33, 33, 33], COLUMNS, ROW_STRIDE, ROW_GAP, 1);

function mockRowRect(this: Element): DOMRect {
  const el = this as HTMLElement;
  if (el.dataset.testid !== 'mother-chain-row') return originalRect.call(this);
  const ul = el.closest('ul');
  if (!ul) return originalRect.call(this);
  const lists = Array.from(document.querySelectorAll('[data-testid^="mother-chain-group-list-"]'));
  const ulIndex = Math.max(0, lists.indexOf(ul));
  const padTop = parseFloat((ul as HTMLElement).style.paddingTop) || 0;
  const index = Array.from(ul.children).indexOf(el);
  const row = Math.floor(index / COLUMNS);
  const top = SECTION_BOUNDS[ulIndex].top + padTop + row * ROW_STRIDE;
  return {
    x: 0,
    y: top,
    top,
    bottom: top + ROW_HEIGHT,
    left: 0,
    right: 52,
    width: 52,
    height: ROW_HEIGHT,
    toJSON: () => ({}),
  } as DOMRect;
}

function rowCalls(): AnimCall[] {
  return animCalls.filter(
    (call) => (call.el as HTMLElement).dataset?.testid === 'mother-chain-row',
  );
}

function visibleRowEls(): HTMLElement[] {
  return screen.getAllByTestId('mother-chain-row').filter((row) => {
    const rect = mockRowRect.call(row);
    return rect.bottom > 0 && rect.top < HEIGHT;
  });
}

function makeDataset(): { motherGroups: MotherGroup[]; owned: OwnedPet[]; eggGroupNames: Record<number, string> } {
  const total = 209;
  const owned: OwnedPet[] = Array.from({ length: total }, (_, i) => ({
    gameId: 1000 + i,
    name: `精灵${i}`,
    gender: i < 198 ? '母' : '公',
    nature: '固执',
    voiceDb: 100,
    medalBody: '大块头',
    weightPercent: 100,
    isShiny: false,
    account: '账号甲',
  }));
  const motherGroups: MotherGroup[] = owned.map((pet, i) => {
    const isCollected = i < 198;
    return {
      chainKey: `egg:${pet.gameId}`,
      eggGameId: pet.gameId,
      collected: isCollected,
      quality: isCollected,
      motherClass: isCollected ? '大婉' : null,
      formLabel: `精灵${i}`,
      number: String(i + 1).padStart(3, '0'),
      // 6 个蛋组各 33 条已收集（+ 后 11 条未收集）
      eggGroups: [1 + (i % 6)],
      memberIndexes: [i],
    };
  });
  return {
    motherGroups,
    owned,
    eggGroupNames: { 1: '蛋组1', 2: '蛋组2', 3: '蛋组3', 4: '蛋组4', 5: '蛋组5', 6: '蛋组6' },
  };
}

function makeMissingDataset(count: number): { motherGroups: MotherGroup[]; owned: OwnedPet[] } {
  const owned: OwnedPet[] = Array.from({ length: count }, (_, i) => ({
    gameId: 2000 + i,
    name: `缺${i}`,
    gender: '公',
    nature: '固执',
    voiceDb: 100,
    medalBody: '大块头',
    weightPercent: 100,
    isShiny: false,
    account: '账号甲',
  }));
  const motherGroups: MotherGroup[] = owned.map((pet, i) => ({
    chainKey: `egg:${pet.gameId}`,
    eggGameId: pet.gameId,
    collected: false,
    quality: false,
    motherClass: null,
    formLabel: `缺${i}`,
    number: String(i + 1).padStart(3, '0'),
    eggGroups: [1],
    memberIndexes: [i],
  }));
  return { motherGroups, owned };
}

function renderView(
  data: { motherGroups: MotherGroup[]; owned: OwnedPet[]; eggGroupNames?: Record<number, string> },
  status: 'missing' | 'collecting' | 'collected',
) {
  return render(
    <MotherView
      owned={data.owned}
      searchIndex={new Map()}
      eggGroupNames={data.eggGroupNames ?? { 1: '蛋组1' }}
      motherGroups={data.motherGroups}
      mode="perfect"
      status={status}
    />,
  );
}

function setScrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { value, configurable: true, writable: true });
}

async function settle(ms = 80) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

beforeEach(() => {
  clearMotherPlan();
  setMotherCriteria({ ...DEFAULT_MOTHER_CRITERIA });
  setTargetMode('perfect');
  setTargetGrade('大婉');
  resetPersonalListViewsForTest();
  Object.defineProperty(window, 'innerWidth', { value: WIDTH, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: HEIGHT, configurable: true });
  setScrollY(0);
  animCalls = [];
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function animate(this: Element, frames: Keyframe[], options?: KeyframeAnimationOptions) {
      animCalls.push({ el: this, frames, options: options ?? {} });
      return { cancel: () => {}, finished: Promise.resolve() };
    },
  });
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: mockRowRect,
  });
});

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true });
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: originalRect,
  });
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: originalAnimate,
  });
  delete (window as unknown as { scrollY?: number }).scrollY;
});

describe('MotherView 整屏 stagger（虚拟化窗口 + #118 动效底座）', () => {
  test('整屏可见卡按 DOM 顺序只取前 8 张错峰（step 24ms / 180ms）；屏外 overscan 行不播', async () => {
    expect(COLUMNS).toBe(7);
    const data = makeDataset();
    renderView(data, 'missing');
    await settle(120);
    // 初始 transient（status=missing 的未收集屏）的清空，只观察切到「已收集」后的这一整屏
    animCalls = [];
    act(() => {
      fireEvent.click(screen.getByTestId('mother-chain-filter-collected'));
    });
    await settle(120);

    const calls = rowCalls();
    const visible = visibleRowEls();
    const allRendered = screen.getAllByTestId('mother-chain-row');
    // 首屏确实有「已挂载但在视口下方」的 overscan 行，否则本用例不能证明不播屏外
    expect(allRendered.length).toBeGreaterThan(visible.length);
    expect(visible.length).toBeGreaterThan(0);
    // 可见屏跨多个分区（第 1 组整组 + 第 2 组部分行），且包含底部只露出一部分的半行
    expect(new Set(visible.map((row) => row.closest('ul'))).size).toBeGreaterThanOrEqual(2);
    expect(visible.some((row) => mockRowRect.call(row).bottom > HEIGHT)).toBe(true);
    expect(visible.length).toBeGreaterThan(8);
    // 只给前 8 张可见卡错峰；调用顺序 = 可见卡的 DOM 顺序；delay 0,24,48,…；时长 180ms
    const expected = visible.slice(0, 8);
    expect(calls).toHaveLength(8);
    expect(Array.from(new Set(calls.map((call) => call.el)))).toHaveLength(8);
    expect(calls.map((call) => call.el)).toEqual(expected);
    expect(calls.map((call) => Number(call.options.delay))).toEqual(
      expected.map((_, index) => index * 24),
    );
    expect(calls.every((call) => Number(call.options.duration) === 180)).toBe(true);
    // 位移仅 6px（AC-MOT-11），无过冲
    expect(calls.every((call) => call.frames[0]?.translate === '0 6px')).toBe(true);
    expect(calls.every((call) => call.frames[1]?.translate === '0 0')).toBe(true);
    // 第 9 张及以后的可见卡、已挂载的屏外 overscan 卡都不播
    for (const row of allRendered) {
      if (!expected.includes(row)) {
        expect(calls.some((call) => call.el === row)).toBe(false);
      }
    }
  });

  test('普通滚动导致窗口平移：新挂出的行不播 stagger（已播节点集合不被重用/重播）', async () => {
    const data = makeDataset();
    renderView(data, 'collected');
    await settle(120);
    const initialCalls = rowCalls().length;
    expect(initialCalls).toBeGreaterThan(0);

    const firstRow = screen.getAllByTestId('mother-chain-row')[0];
    setScrollY(1200);
    act(() => {
      fireEvent.scroll(window);
    });
    await settle(120);
    expect(firstRow.isConnected).toBe(false);
    expect(screen.getAllByTestId('mother-chain-row').length).toBeGreaterThan(0);
    // 滚动后没有任何新的卡片动画
    expect(rowCalls()).toHaveLength(initialCalls);
  });

  test('同一屏内点计划（无关重渲染）不重播已播节点，状态与计划结果正确', async () => {
    const data = makeMissingDataset(198);
    renderView(data, 'missing');
    await settle(120);
    const before = rowCalls().length;
    expect(before).toBeGreaterThan(0);

    const firstRow = screen.getAllByTestId('mother-chain-row')[0];
    act(() => {
      fireEvent.click(within(firstRow).getByTestId('mother-plan-toggle'));
    });
    await settle(60);
    expect(firstRow).toHaveAttribute('data-mother-status', 'planned');
    expect(within(firstRow).getByTestId('mother-plan-toggle')).toHaveAttribute('aria-pressed', 'true');
    expect(rowCalls()).toHaveLength(before);
  });
});
