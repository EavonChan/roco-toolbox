import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MotherGroup } from '../domain/petFilters';
import type { OwnedPet } from '../domain/types';
import { DEFAULT_MOTHER_CRITERIA } from '../domain/motherCriteria';
import { MotherView } from './MotherView';
import { setMotherCriteria } from './motherCriteriaStore';
import { setTargetMode } from './targetModeStore';
import { clearMotherPlan, getMotherPlan } from './motherPlanStore';
import { setTargetGrade } from './coverageFilterStore';
import { resetPersonalListViewsForTest } from './listViewStore';
import {
  MOTHER_OVERSCAN_ROWS,
  estimateAutoFitColumns,
  fallbackMotherRowMetrics,
  fallbackMotherSectionBounds,
  localMotherRowWindow,
  sectionWindowPadding,
} from './motherChainVirtual';

/**
 * 母本长列表虚拟化（2026-12-19 PERF3，按最新 test 的 RV-107 / RV-97 / RV-102 口径适配）。
 *
 * 真实备份口径：母本 209 条链 / 已收集 198 / 未收集 11；竖屏 390×844 下每组独立一行、
 * 卡片 `repeat(auto-fit, minmax(44px, 1fr))` 实际 7 列（不是好友旧分支固定 4 列）。
 * 这里锁：任意排序/筛选只挂视口附近的行；隐藏行用 ul 上下 padding 守恒每个分区总高；
 * 滚动平移、旧行回收；点计划只重渲染被点的一行；横屏内部滚动容器同样驱动窗口。
 */

const { petCardRenders } = vi.hoisted(() => ({ petCardRenders: [] as string[] }));

vi.mock('./PetCardLayout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./PetCardLayout')>();
  const Real = actual.PetCardLayout;
  return {
    ...actual,
    PetCardLayout: (props: Parameters<typeof actual.PetCardLayout>[0]) => {
      petCardRenders.push(String(props.name ?? '?'));
      return <Real {...props} />;
    },
  };
});

const WIDTH = 390;
const HEIGHT = 844;
/** 竖屏 390：分区宽 390，ul px-2 后 374，auto-fit minmax(44px,1fr) gap-1 → 7 列 */
const CARD_COLUMNS = estimateAutoFitColumns(WIDTH);
const originalInnerWidth = window.innerWidth;
const originalInnerHeight = window.innerHeight;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
}

/** 模拟真实备份：209 条链，前 198 条各有达标母本（已收集），后 11 条只有公的（未收集）。 */
function makeDataset(): { motherGroups: MotherGroup[]; owned: OwnedPet[]; eggGroupNames: Record<number, string> } {
  const total = 209;
  const owned: OwnedPet[] = Array.from({ length: total }, (_, i) => {
    const isMother = i < 198;
    return {
      gameId: 1000 + i,
      name: `精灵${i}`,
      gender: isMother ? '母' : '公',
      nature: '固执',
      voiceDb: 100,
      medalBody: '大块头',
      weightPercent: 100,
      isShiny: false,
      account: '账号甲',
    };
  });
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

/** 198 条全部未收集（用于点计划测试） */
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

function setScrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { value, configurable: true, writable: true });
}

function scrollWindowTo(value: number) {
  setScrollY(value);
  act(() => {
    fireEvent.scroll(window);
  });
}

async function settle(ms = 80) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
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

function rowTitles(): string[] {
  return screen
    .getAllByTestId('mother-chain-row')
    .map((row) => row.querySelector('article')?.getAttribute('title') ?? '');
}

function parsePx(value: string): number {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 单个分区 ul 的总高守恒：paddingTop + 渲染行内容高 + paddingBottom = 全量行高 + 行距。 */
function expectSectionConservation(listTestId: string, totalGroups: number) {
  const list = screen.getByTestId(listTestId);
  const metrics = fallbackMotherRowMetrics();
  const totalRows = Math.ceil(totalGroups / CARD_COLUMNS);
  const liCount = list.querySelectorAll('[data-testid="mother-chain-row"]').length;
  const renderedRows = liCount > 0 ? Math.ceil(liCount / CARD_COLUMNS) : 0;
  const top = parsePx(list.style.paddingTop);
  const bottom = parsePx(list.style.paddingBottom);
  const windowHeight = renderedRows > 0
    ? renderedRows * metrics.height + (renderedRows - 1) * metrics.gap
    : 0;
  const fullHeight = totalRows * metrics.height + (totalRows - 1) * metrics.gap;
  expect(top + windowHeight + bottom).toBe(fullHeight);
  // 现行 RV-97/102：ul 仍是 auto-fit，不是固定列数模板；fillers 只补最后一行宽度
  expect(list.style.gridTemplateColumns).toBe('repeat(auto-fit, minmax(44px, 1fr))');
  return { liCount, top, bottom, renderedRows };
}

beforeEach(() => {
  clearMotherPlan();
  setMotherCriteria({ ...DEFAULT_MOTHER_CRITERIA });
  setTargetMode('perfect');
  setTargetGrade('大婉');
  resetPersonalListViewsForTest();
  setViewport(WIDTH, HEIGHT);
  setScrollY(0);
  petCardRenders.length = 0;
});

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true });
  delete (window as unknown as { scrollY?: number }).scrollY;
});

describe('母本长列表虚拟化（竖屏 390×844，已收集 198 条）', () => {
  test('首帧与静置后都只挂视口窗口行（有界、无骨架），6 个分区标题与全量摘要齐全', async () => {
    expect(CARD_COLUMNS).toBeGreaterThan(4);
    const data = makeDataset();
    renderView(data, 'collected');
    await settle();

    const initial = screen.getAllByTestId('mother-chain-row').length;
    // 可见约 8~9 行 + overscan 1 行，每行 7 列（含末行不足 7 列）
    expect(initial).toBeGreaterThan(0);
    expect(initial).toBeLessThanOrEqual(80);
    expect(initial).toBeLessThan(198 / 2);

    await settle(160);
    expect(screen.getAllByTestId('mother-chain-row')).toHaveLength(initial);
    expect(screen.queryAllByTestId('mother-chain-skeleton')).toHaveLength(0);
    expect(screen.queryByTestId('mother-chain-show-more')).toBeNull();
    expect(screen.getAllByTestId('mother-chain-group-title')).toHaveLength(6);
    expect(screen.getByTestId('mother-chain-summary').textContent).toContain('已收集 198');

    // 每个分区都是现行「独立一行 + auto-fit」结构；隐藏分区零真卡但占位撑满
    const countsByGroup = new Map<number, number>();
    for (const group of data.motherGroups.filter((item) => item.collected)) {
      countsByGroup.set(group.eggGroups[0], (countsByGroup.get(group.eggGroups[0]) ?? 0) + 1);
    }
    for (let groupId = 1; groupId <= 6; groupId += 1) {
      expect(screen.getByTestId(`mother-group-title-${groupId}`)).toBeTruthy();
      const info = expectSectionConservation(
        `mother-chain-group-list-${groupId}`,
        countsByGroup.get(groupId) ?? 0,
      );
      if (groupId >= 4) {
        // 视口下方尚未滚到的分区不挂真卡，整段高度用底部 padding 撑住
        expect(info.liCount).toBe(0);
        expect(info.top).toBe(0);
        expect(info.bottom).toBeGreaterThan(0);
      }
    }
  });

  test('按图鉴号同样只挂窗口行；滚到底部窗口平移、旧行回收、单区总高守恒', async () => {
    const data = makeDataset();
    renderView(data, 'collected');
    await settle();

    act(() => {
      fireEvent.click(screen.getByTestId('mother-sort-number'));
    });
    await settle();

    const list = screen.getByTestId('mother-chain-group-list-all');
    const rows = within(list).getAllByTestId('mother-chain-row');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(80);
    expect(rows.length).toBeLessThan(198 / 2);
    expect(screen.getByTestId('mother-group-title-all').textContent).toContain('全部（按图鉴号）');
    expect(rows[0].querySelector('article')?.getAttribute('title')).toBe('精灵0');
    expect(screen.getAllByTestId('mother-chain-row')).toHaveLength(rows.length);

    const firstRow = rows[0];
    scrollWindowTo(999999);
    await settle(100);
    const bottomRows = screen.getAllByTestId('mother-chain-row');
    expect(bottomRows.length).toBeGreaterThan(0);
    expect(bottomRows.length).toBeLessThanOrEqual(80);
    expect(rowTitles()).toContain('精灵197');
    expect(rowTitles()).not.toContain('精灵0');
    expect(firstRow.isConnected).toBe(false);
    expectSectionConservation('mother-chain-group-list-all', 198);
    // 按图鉴号也是单个分区 auto-fit，不是固定 4 列
    expect(screen.getByTestId('mother-chain-group-list-all').style.gridTemplateColumns).toBe(
      'repeat(auto-fit, minmax(44px, 1fr))',
    );
  });

  test('按蛋组滚动到中部：旧行回收、分区上下占位守恒（上方整段占位在顶、下方在底）', async () => {
    const data = makeDataset();
    renderView(data, 'collected');
    await settle();
    const firstRow = screen.getAllByTestId('mother-chain-row')[0];
    expect(firstRow.querySelector('article')?.getAttribute('title')).toBe('精灵0');

    scrollWindowTo(3000);
    await settle(100);
    const titles = rowTitles();
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.length).toBeLessThanOrEqual(80);
    expect(titles).not.toContain('精灵0');
    expect(firstRow.isConnected).toBe(false);
    // 底部区组已进入窗口（含最后一条已收集精灵 197）
    expect(titles).toContain('精灵197');

    const counts = [33, 33, 33, 33, 33, 33];
    for (let groupId = 1; groupId <= 6; groupId += 1) {
      expectSectionConservation(`mother-chain-group-list-${groupId}`, counts[groupId - 1]);
    }
    const first = screen.getByTestId('mother-chain-group-list-1');
    expect(first.querySelectorAll('[data-testid="mother-chain-row"]')).toHaveLength(0);
    expect(parsePx(first.style.paddingTop)).toBeGreaterThan(0);
    expect(parsePx(first.style.paddingBottom)).toBe(0);
  });

  test('切到收集中不再挂链清单行；切回已收集恢复有界窗口', async () => {
    const data = makeDataset();
    renderView(data, 'collected');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: '收集中' }));
    expect(screen.queryByTestId('mother-chain-list')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '已收集' }));
    await settle();
    expect(screen.getByTestId('mother-chain-list')).toBeTruthy();
    const rows = screen.getAllByTestId('mother-chain-row');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(80);
  });
});

describe('母本行 memo 化（点计划不重渲染整个窗口）', () => {
  test('198 条未收集：点计划 / 取消只重渲染对应一行，计划状态正确', async () => {
    const data = makeMissingDataset(198);
    renderView(data, 'missing');
    await settle();
    const mounted = screen.getAllByTestId('mother-chain-row');
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThanOrEqual(80);
    petCardRenders.length = 0;

    const firstRow = mounted[0];
    const firstTitle = firstRow.querySelector('article')?.getAttribute('title') ?? '';
    expect(firstTitle).toBe('缺0');
    act(() => {
      fireEvent.click(within(firstRow).getByTestId('mother-plan-toggle'));
    });
    expect(getMotherPlan()).toEqual(['egg:2000']);
    expect(firstRow).toHaveAttribute('data-mother-status', 'planned');
    expect(within(firstRow).getByTestId('mother-plan-toggle')).toHaveAttribute('aria-pressed', 'true');
    expect(within(firstRow).getByTestId('mother-plan-toggle')).toHaveTextContent('已计划');
    expect(within(firstRow).getByTestId('mother-plan-toggle')).toBeTruthy();
    const pressed = screen.getAllByTestId('mother-plan-toggle').filter(
      (button) => button.getAttribute('aria-pressed') === 'true',
    );
    expect(pressed).toHaveLength(1);
    for (const row of screen.getAllByTestId('mother-chain-row').slice(1)) {
      expect(row).toHaveAttribute('data-mother-status', 'uncollected');
    }
    // 只有被点的那一行重渲染了卡片（不是整个窗口）
    expect(petCardRenders).toEqual([firstTitle]);

    petCardRenders.length = 0;
    act(() => {
      fireEvent.click(within(firstRow).getByTestId('mother-plan-toggle'));
    });
    expect(getMotherPlan()).toEqual([]);
    expect(firstRow).toHaveAttribute('data-mother-status', 'uncollected');
    expect(within(firstRow).getByTestId('mother-plan-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect(petCardRenders).toEqual([firstTitle]);
  });
});

describe('横屏内部滚动容器（.collection-main）', () => {
  test('document 捕获阶段收到内部滚动后窗口平移且分区总高守恒', async () => {
    const data = makeDataset();
    renderView(data, 'collected');
    await settle();
    const main = document.querySelector('.collection-main') as HTMLElement;
    expect(main).toBeTruthy();
    expect(screen.getAllByTestId('mother-chain-row')[0].querySelector('article')?.getAttribute('title')).toBe('精灵0');

    // jsdom 没有布局：把 .collection-main 伪装成可滚容器（其余仍走确定性 fallback 几何）
    main.style.overflowY = 'auto';
    let scrollTopValue = 0;
    Object.defineProperty(main, 'scrollTop', {
      configurable: true,
      get: () => scrollTopValue,
      set: (value: number) => {
        scrollTopValue = value;
      },
    });
    Object.defineProperty(main, 'clientHeight', { configurable: true, value: 390 });
    Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 100000 });
    const first = screen.getAllByTestId('mother-chain-row')[0];

    scrollTopValue = 2360;
    await act(async () => {
      main.dispatchEvent(new Event('scroll', { bubbles: false }));
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    const titles = rowTitles();
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.length).toBeLessThanOrEqual(80);
    expect(titles).not.toContain('精灵0');
    // 内部视口 390 高：滚到 2360 时第 5 组（精灵 4..196）进入窗口，最后一组仍在视口下方
    expect(titles).toContain('精灵196');
    expect(first.isConnected).toBe(false);
    for (let groupId = 1; groupId <= 6; groupId += 1) {
      expectSectionConservation(`mother-chain-group-list-${groupId}`, 33);
    }
  });
});

describe('母本局部行虚拟化纯函数', () => {
  const metrics = fallbackMotherRowMetrics();

  test('estimateAutoFitColumns：390 竖屏分区实际 7 列，横屏半宽 332px 为 6 列', () => {
    expect(metrics).toEqual({ height: 104, gap: 4, stride: 108 });
    expect(estimateAutoFitColumns(390)).toBe(7);
    expect(estimateAutoFitColumns(332)).toBe(6);
    expect(estimateAutoFitColumns(150)).toBe(2);
  });

  test('fallbackMotherSectionBounds：横屏两列分区网格同一行并肩、下一行 y 递增', () => {
    const bounds = fallbackMotherSectionBounds([30, 30, 30, 30], 6, metrics.stride, metrics.gap, 2);
    expect(bounds[0].top).toBe(bounds[1].top);
    expect(bounds[0].bottom).toBe(bounds[1].bottom);
    expect(bounds[2].top).toBeGreaterThan(bounds[0].bottom);
    expect(bounds[2].top).toBe(bounds[3].top);
  });

  test('localMotherRowWindow：可见含 overscan、下方空窗口 0..0、上方空窗口 rows..rows， padding 守恒', () => {
    const top = 28;
    const rows = 5;
    const bottom = top + rows * metrics.stride - metrics.gap;
    expect(localMotherRowWindow(top, bottom, 0, 844, rows, metrics.stride, metrics.gap)).toEqual({
      startRow: 0,
      endRow: 5,
    });
    const below = localMotherRowWindow(3000, 3536, 0, 844, rows, metrics.stride, metrics.gap);
    expect(below).toEqual({ startRow: 0, endRow: 0 });
    expect(sectionWindowPadding({ startRow: 0, rows }, below, metrics.stride, metrics.gap)).toEqual({
      top: 0,
      bottom: rows * metrics.stride - metrics.gap,
    });
    const above = localMotherRowWindow(top, bottom, 2084, 2852, rows, metrics.stride, metrics.gap);
    expect(above).toEqual({ startRow: rows, endRow: rows });
    expect(sectionWindowPadding({ startRow: 0, rows }, above, metrics.stride, metrics.gap)).toEqual({
      top: rows * metrics.stride - metrics.gap,
      bottom: 0,
    });
    const middle = localMotherRowWindow(top, bottom, 320, 500, rows, metrics.stride, metrics.gap);
    expect(middle.startRow).toBe(1);
    expect(middle.endRow).toBeGreaterThanOrEqual(3);
    expect(MOTHER_OVERSCAN_ROWS).toBe(1);
  });
});
