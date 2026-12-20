import { act, fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { MotherGroup } from '../domain/petFilters';
import { DEFAULT_MOTHER_CRITERIA } from '../domain/motherCriteria';
import { MotherView } from './MotherView';
import { setMotherCriteria } from './motherCriteriaStore';
import { setTargetMode } from './targetModeStore';
import { clearMotherPlan } from './motherPlanStore';
import {
  MOTHER_OVERSCAN_ROWS,
  estimateAutoFitColumns,
  fallbackMotherRowMetrics,
  fallbackMotherSectionBounds,
} from './motherChainVirtual';

/**
 * 母本长列表虚拟化（2026-12-19 PERF3，替代 2026-11-25 的渐进挂载）。
 *
 * 旧契约「首帧 2 组 + 骨架，空闲补齐到全部」已由好友 #129 正向增量替代：
 * - 所有分区外壳 / 标题照旧渲染（10 个蛋组标题齐全、无骨架、无「显示更多」）；
 * - 每个分区内部只挂视口窗口行，隐藏行用 ul 的上下 padding 等高占位；
 * - 静置不再爬升到全量；滚动时窗口平移、旧行回收、总高守恒；
 * - 筛选 / 搜索 / 排序变化后的第一次提交就已有界，不先整屏挂一遍再塌。
 */

/** 模拟宽横屏（≥1000px 横屏 → 分区网格两列；useWideLandscape 读 min-width:1120 也返回 true） */
function stubWideLandscape(): () => void {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('landscape'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

/** 10 个蛋组、每组 30 条 = 300 行（超过一屏很多的长列表） */
const GROUPS: MotherGroup[] = Array.from({ length: 10 }).flatMap((_, groupIndex) => {
  const groupId = groupIndex + 1;
  return Array.from({ length: 30 }, (_, i) => {
    const id = groupId * 100 + i;
    return {
      chainKey: `egg:${id}`,
      eggGameId: id,
      collected: false,
      quality: false,
      motherClass: null,
      formLabel: `测试精灵${id}`,
      number: String(id).padStart(3, '0'),
      eggGroups: [groupId],
      memberIndexes: [],
    };
  });
});

const eggGroupNames = Object.fromEntries(
  Array.from({ length: 10 }, (_, index) => [index + 1, `蛋组${index + 1}`]),
);

const sectionSelector = () => screen.queryAllByTestId(/^mother-chain-group-\d+$/);
const rowCount = () => screen.queryAllByTestId('mother-chain-row').length;

let restoreMatchMedia: () => void;

beforeEach(() => {
  clearMotherPlan();
  setMotherCriteria({ ...DEFAULT_MOTHER_CRITERIA });
  setTargetMode('perfect');
  restoreMatchMedia = stubWideLandscape();
});

afterEach(() => {
  restoreMatchMedia();
  delete (window as unknown as { scrollY?: number }).scrollY;
});

function renderView(rows: MotherGroup[] = GROUPS) {
  return render(
    <MotherView
      owned={[]}
      searchIndex={new Map()}
      eggGroupNames={eggGroupNames}
      motherGroups={rows}
      mode="perfect"
      status="missing"
    />,
  );
}

/** 带 Profiler 渲染：每次提交记录当时屏上的卡片行数，用来抓中间整屏提交 */
function renderViewProfiled(commits: number[], rows: MotherGroup[] = GROUPS) {
  return render(
    <Profiler
      id="mothers"
      onRender={() => {
        commits.push(rowCount());
      }}
    >
      <MotherView
        owned={[]}
        searchIndex={new Map()}
        eggGroupNames={eggGroupNames}
        motherGroups={rows}
        mode="perfect"
        status="missing"
      />
    </Profiler>,
  );
}

function setScrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { value, configurable: true, writable: true });
}

async function settle(ms = 60) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

function scrollWindowTo(value: number) {
  setScrollY(value);
  act(() => {
    fireEvent.scroll(window);
  });
}

function parsePx(value: string): number {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 宽横屏 1024：两列分区、每列可用约 332px → auto-fit 6 列；每分区 5 行 */
const WIDE_SECTION_COLS = 2;
const WIDE_CARD_COLS = estimateAutoFitColumns((1024 - 352 - 8) / 2);

describe('母本列表行级虚拟化（宽横屏 300 条）', () => {
  test('只挂窗口行（无骨架、无显示更多），10 个分区标题与全量摘要齐全，静置不爬升', async () => {
    renderView();

    expect(sectionSelector()).toHaveLength(10);
    expect(screen.queryAllByTestId('mother-chain-skeleton')).toHaveLength(0);
    expect(screen.queryByTestId('mother-chain-show-more')).toBeNull();
    expect(screen.getByTestId('mother-chain-summary')).toHaveTextContent('共 300 条链');

    const initial = rowCount();
    expect(initial).toBeGreaterThan(0);
    expect(initial).toBeLessThan(300);
    expect(initial).toBeLessThanOrEqual(150);

    await settle(140);
    expect(rowCount()).toBe(initial);
    expect(screen.getAllByTestId('mother-chain-group-title')).toHaveLength(10);
  });

  test('滚到底部：窗口平移、旧行回收、首尾分区占位守恒总高（分区仍各自独立一行网格）', async () => {
    renderView();
    const initialRows = screen.getAllByTestId('mother-chain-row');
    const firstRow = initialRows[0];
    expect(firstRow).toBeTruthy();
    const initialTitles = initialRows.map((row) => row.querySelector('article')?.getAttribute('title'));
    expect(initialTitles).toContain('测试精灵100');

    scrollWindowTo(999999);
    await settle(80);
    const bottomRows = screen.getAllByTestId('mother-chain-row');
    const bottomTitles = bottomRows.map((row) => row.querySelector('article')?.getAttribute('title'));
    expect(bottomTitles).toContain('测试精灵1009');
    expect(bottomTitles).not.toContain('测试精灵100');
    expect(firstRow.isConnected).toBe(false);
    expect(bottomRows.length).toBeLessThan(300);

    // 现行 RV-107 / RV-97 / RV-102：每组独立一行、inline auto-fit 模板不变
    const metrics = fallbackMotherRowMetrics();
    for (let groupId = 1; groupId <= 10; groupId += 1) {
      const list = screen.getByTestId(`mother-chain-group-list-${groupId}`);
      expect(list.style.gridTemplateColumns).toBe('repeat(auto-fit, minmax(44px, 1fr))');
      expect(screen.getAllByTestId('mother-chain-group-title')[groupId - 1].style.gridTemplateColumns).toBe('');
      const totalRows = Math.ceil(30 / WIDE_CARD_COLS);
      const renderedRows = list.querySelectorAll('li:not([data-virtual-filler])').length;
      // 重新数该分区自己的真实卡片行数（各分区窗口不同）
      const ownCards = list.querySelectorAll('[data-testid="mother-chain-row"]').length;
      const ownRows = ownCards > 0 ? Math.ceil(ownCards / WIDE_CARD_COLS) : 0;
      const top = parsePx(list.style.paddingTop);
      const bottom = parsePx(list.style.paddingBottom);
      const windowHeight = ownRows > 0
        ? ownRows * metrics.height + (ownRows - 1) * metrics.gap
        : 0;
      const fullHeight = totalRows * metrics.height + (totalRows - 1) * metrics.gap;
      expect(top + windowHeight + bottom).toBe(fullHeight);
      expect(renderedRows).toBeGreaterThanOrEqual(ownRows);
    }
    // 上面的滚动把最后一个分区滚进视口：它有可见真卡；第 1 分区整段在视口上方 → 零卡 + 顶部占满
    const last = screen.getByTestId('mother-chain-group-list-10');
    expect(last.querySelectorAll('[data-testid="mother-chain-row"]').length).toBeGreaterThan(0);
    const first = screen.getByTestId('mother-chain-group-list-1');
    expect(first.querySelectorAll('[data-testid="mother-chain-row"]')).toHaveLength(0);
    expect(parsePx(first.style.paddingTop)).toBeGreaterThan(0);
  });

  test('换搜索词后的第一次提交就已有界，不先整屏挂出；结果与空态恢复正确', async () => {
    const commits: number[] = [];
    renderViewProfiled(commits);
    await settle();

    commits.length = 0;
    fireEvent.change(screen.getByTestId('mother-search'), { target: { value: '测试精灵1009' } });
    // 只有第 10 组最后一条命中 → 1 张卡，且有界
    expect(rowCount()).toBe(1);
    expect(screen.getAllByTestId('mother-chain-row')[0]).toHaveTextContent('测试精灵1009');
    expect(Math.max(...commits)).toBeLessThanOrEqual(150);
    expect(screen.queryAllByTestId('mother-chain-skeleton')).toHaveLength(0);

    commits.length = 0;
    fireEvent.change(screen.getByTestId('mother-search'), { target: { value: '' } });
    // 清空后回全量：第一次提交（含 layout 扩展）有界，绝不回到 300 行整屏
    expect(rowCount()).toBeGreaterThan(0);
    expect(rowCount()).toBeLessThan(300);
    expect(Math.max(...commits)).toBeLessThanOrEqual(150);
  });

  test('几何回退与实际窗口口径一致：两列分区网格下 fallback 边界不重叠、分区行数按 auto-fit 列数算', () => {
    const metrics = fallbackMotherRowMetrics();
    const bounds = fallbackMotherSectionBounds(
      GROUPS.map(() => 30).slice(0, 4),
      WIDE_CARD_COLS,
      metrics.stride,
      metrics.gap,
      WIDE_SECTION_COLS,
    );
    expect(bounds).toHaveLength(4);
    // 前两个分区并排在网格第一行，后两个在第二行
    expect(bounds[0].top).toBe(bounds[1].top);
    expect(bounds[0].bottom).toBe(bounds[1].bottom);
    expect(bounds[2].top).toBeGreaterThan(bounds[0].bottom);
    expect(bounds[2].top).toBe(bounds[3].top);
    // overscan 行数口径导出保持（避免断言为空实现）
    expect(MOTHER_OVERSCAN_ROWS).toBeGreaterThanOrEqual(1);
  });
});
