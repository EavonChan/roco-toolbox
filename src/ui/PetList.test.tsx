import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { OwnedPet, SpeciesEntry } from '../domain/types';
import { PetCard } from './PetCard';
import { PetList } from './PetList';
import {
  resetMyPetsFiltersForTest,
  setMyPetsCardDetail,
  setMyPetsCardLabelMetric,
  setMyPetsShowEggGroups,
  setMyPetsSizeUnit,
} from './myPetsFilterStore';

// 全量并行跑时 jsdom 的 setTimeout(0) 会被拖慢，waitFor 默认 1s 偶发超时；
// 这里把等待上限抬到 3s —— 只放宽等待，不放宽任何断言（2026-11-28）。
configure({ asyncUtilTimeout: 3000 });

// 分批追加拿的是 requestIdleCallback（没有就退回 setTimeout(0)）：全量并行时两者都可能被
// 拖到几百毫秒，500 只 × 20 一批就会把 waitFor 顶掉。测试里让 rIC **同步**执行，
// 追加变成确定性的，测的还是「触底会不会继续加载」这件事本身（2026-11-28）。
beforeEach(() => {
  vi.stubGlobal('requestIdleCallback', (cb: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void) => {
    cb({ didTimeout: false, timeRemaining: () => 50 });
    return 1;
  });
  vi.stubGlobal('cancelIdleCallback', () => {});
});

const originalMatchMedia = window.matchMedia;

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  vi.unstubAllGlobals();
});

/** 让 useLandscape 读到指定横竖屏；jsdom 默认没有 matchMedia（= 竖屏）。 */
function stubLandscape(matches: boolean) {
  window.matchMedia = ((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}


const pets: OwnedPet[] = Array.from({ length: 21 }, (_, index): OwnedPet => ({
  gameId: index + 1,
  name: `精灵${index + 1}`,
  gender: '母',
  nature: '开朗',
  voiceDb: 100,
  medalBody: '大块头',
  isShiny: false,
  account: '账号甲',
}));

const props = {
  pets,
  speciesByGameId: new Map<number, SpeciesEntry>(),
  eggGroupNames: {},
};

const manyPets: OwnedPet[] = Array.from({ length: 500 }, (_, index): OwnedPet => ({
  gameId: index + 1,
  name: `精灵${index + 1}`,
  gender: '母',
  nature: '开朗',
  voiceDb: 100,
  medalBody: '大块头',
  isShiny: false,
  account: '账号甲',
}));

/** 可手动触发的 IntersectionObserver mock（模拟横屏内部容器滚动场景） */
function stubIntersectionObserver() {
  type Pending = { target: Element; notify: (entry: Partial<IntersectionObserverEntry>) => void };
  const pending: Pending[] = [];
  class MockIntersectionObserver {
    private readonly callback: IntersectionObserverCallback;
    constructor(callback: IntersectionObserverCallback) { this.callback = callback; }
    observe(target: Element) {
      pending.push({
        target,
        notify: (entry) => this.callback(
          [{ ...entry, target } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        ),
      });
    }
    unobserve() {}
    disconnect() {}
    takeRecords() { return []; }
    root = null;
    rootMargin = '';
    thresholds = [];
  }
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  return pending;
}

describe('PetList（全部展示，不分页）', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage');

  beforeEach(() => {
    // 部分安卓 WebView（隐私模式 / 关存储）访问 window.localStorage 直接抛 SecurityError
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('SecurityError: storage is disabled');
      },
      configurable: true,
    });
    resetMyPetsFiltersForTest();
  });

  afterEach(() => {
    if (original) Object.defineProperty(window, 'localStorage', original);
    vi.unstubAllGlobals();
  });

  test('不访问 localStorage，首屏展示首批精灵，其余等空闲追加', () => {
    render(<PetList {...props} />);
    expect(screen.getByTestId('pet-count')).toHaveTextContent('共 21 只');
    expect(screen.getAllByRole('article')).toHaveLength(20);
    expect(screen.queryByText('上一页')).toBeNull();
    expect(screen.queryByText('下一页')).toBeNull();
    expect(screen.queryByText(/每页/)).toBeNull();
  });

  test('收起筛选后可以排到六列以上（卡片宽度不变，只多排几张）', () => {
    render(<PetList {...props} columns={9} />);
    const list = screen.getByTestId('pet-list-items');
    expect(list).toHaveAttribute('data-columns', '9');
    expect(list.style.gridTemplateColumns).toBe('repeat(9, minmax(0, 1fr))');
    expect(screen.getAllByRole('article')).toHaveLength(20);
  });

  test('少于首屏阈值的精灵一次全部展示，不显示「继续加载」', () => {
    const few: OwnedPet[] = pets.slice(0, 10);
    render(<PetList {...props} pets={few} />);
    expect(screen.getAllByRole('article')).toHaveLength(10);
    expect(screen.queryByTestId('pet-list-more')).toBeNull();
  });

  test('500 只：window scroll 兜底路径（无 IntersectionObserver 时）仍可加载更多', async () => {
    // jsdom 默认没有 IntersectionObserver，走 window scroll 兜底
    render(<PetList {...props} pets={manyPets} />);

    expect(screen.getAllByRole('article')).toHaveLength(20);
    expect(screen.getByTestId('pet-list-more')).toHaveTextContent('已显示 20 / 500 只');

    fireEvent.scroll(window);
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(40);
    });
    expect(screen.getByTestId('pet-list-more')).toHaveTextContent('已显示 40 / 500 只');

    fireEvent.scroll(window);
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(60);
    });
    expect(screen.getByTestId('pet-list-more')).toHaveTextContent('已显示 60 / 500 只');
    expect(screen.queryByText('上一页')).toBeNull();
  });

  test('500 只：IntersectionObserver 哨兵触底（横屏内部容器滚动）也能加载更多', async () => {
    const pending = stubIntersectionObserver();
    render(<PetList {...props} pets={manyPets} />);

    expect(screen.getAllByRole('article')).toHaveLength(20);
    expect(screen.getByTestId('pet-list-more')).toHaveTextContent('已显示 20 / 500 只');
    // PetAvatar 也用 IntersectionObserver，哨兵是唯一的 div（aria-hidden），头像都是 img
    const sentinel = pending.find((p) => p.target instanceof HTMLDivElement);
    expect(sentinel).toBeDefined();

    // 模拟横屏：window 不滚，但内部容器滚动让哨兵进入视口
    act(() => sentinel!.notify({ isIntersecting: true }));
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(40);
    });
    expect(screen.getByTestId('pet-list-more')).toHaveTextContent('已显示 40 / 500 只');

    act(() => sentinel!.notify({ isIntersecting: true }));
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(60);
    });
  });

  test('竖屏四列用竖屏卡（2026-11-27 原型），网格间距 4px', () => {
    stubLandscape(false);
    const { container } = render(<PetList {...props} />);
    expect(container.querySelectorAll('.pet-card-portrait')).toHaveLength(20);
    expect(container.querySelector('.pet-card-inventory')).toBeNull();
    const list = screen.getByTestId('pet-list-items');
    expect(list).toHaveAttribute('data-card-mode', 'portrait');
    expect(list.className).toContain('gap-1');
  });

  test('横屏保持原来的精灵背包标准卡', () => {
    stubLandscape(true);
    const { container } = render(<PetList {...props} />);
    expect(container.querySelector('.pet-card-portrait')).toBeNull();
    expect(container.querySelectorAll('.pet-card-inventory')).toHaveLength(20);
    expect(screen.getByTestId('pet-list-items')).toHaveAttribute('data-card-mode', 'standard');
  });

  test('竖屏三列（手动放大档）不切竖屏卡', () => {
    stubLandscape(false);
    const { container } = render(<PetList {...props} columns={3} />);
    expect(container.querySelector('.pet-card-portrait')).toBeNull();
    expect(container.querySelectorAll('.pet-card-inventory')).toHaveLength(20);
  });

  test('竖屏卡默认显示身高，切到体重显示「重…」', () => {
    stubLandscape(false);
    const { rerender } = render(<PetList {...props} />);
    expect(screen.getAllByTestId('pet-card-sizes')[0]).toHaveTextContent(/^高/);
    setMyPetsCardDetail('weight');
    rerender(<PetList {...props} />);
    expect(screen.getAllByTestId('pet-card-sizes')[0]).toHaveTextContent(/^重/);
  });

  test('竖屏卡蛋组默认隐藏，打开开关后显示', () => {
    stubLandscape(false);
    const withEggs = {
      ...props,
      speciesByGameId: new Map<number, SpeciesEntry>([
        [1, { gameId: 1, eggGroups: [6, 9] } as unknown as SpeciesEntry],
      ]),
      eggGroupNames: { 6: '动物组', 9: '植物组' },
    };
    const { container, rerender } = render(<PetList {...withEggs} />);
    expect(container.querySelector('.pc-egg')).toBeNull();
    setMyPetsShowEggGroups(true);
    rerender(<PetList {...withEggs} />);
    expect(container.querySelector('.pc-egg')).not.toBeNull();
  });

  test('竖屏卡身高有数据时显示百分比', () => {
    stubLandscape(false);
    setMyPetsCardDetail('height');
    render(<PetList {...props} pets={[{ ...pets[0], heightPercent: 97.2 }]} />);
    expect(screen.getByTestId('pet-card-sizes')).toHaveTextContent('高97.2%');
  });
});

/**
 * 2026-12-14 用户口径：横屏收集页（?tab=myPets）首行「编号 / 蛋组」滑块换成「身高 | 体重」，
 * 横屏卡左列显示所选成长数据，详情行只留另一项；竖屏卡完全不变。
 * 验收用例：docs/验收/收集页横屏卡标签身高体重-验收用例-2026-12-14.md
 */
describe('横屏卡标签改成身高 / 体重（AC-2/AC-3/AC-4/AC-5/AC-6/R-1/R-2/R-4）', () => {
  beforeEach(() => {
    // 每个用例从默认态开始（默认身高 / 百分比），避免上一例写入的体重串到下一例
    resetMyPetsFiltersForTest();
  });

  const withSizes = {
    ...props,
    speciesByGameId: new Map<number, SpeciesEntry>([
      [
        1,
        {
          gameId: 1,
          number: '002',
          eggGroups: [6, 9],
          heightSize: { min: 0.38, max: 0.65 },
          bodySize: { small: 9.12, big: 14.88 },
        } as unknown as SpeciesEntry,
      ],
    ]),
    eggGroupNames: { 6: '动物组', 9: '植物组' },
    pets: [{ ...pets[0], heightPercent: 100, weightPercent: 0 }],
  };

  test('AC-2 横屏卡左列默认显示身高，不是编号、不是蛋组', () => {
    stubLandscape(true);
    const { container } = render(<PetList {...withSizes} />);
    expect(screen.getByTestId('pet-card-label-metric')).toHaveTextContent(/^高/);
    expect(screen.getByTestId('pet-card-header')).not.toHaveTextContent('No.');
    expect(container.querySelector('.pc-egg')).toBeNull();
  });

  test('AC-4 横屏选中身高时，详情行只显示体重（不再含「高」）', () => {
    stubLandscape(true);
    render(<PetList {...withSizes} />);
    const sizes = screen.getByTestId('pet-card-sizes');
    expect(sizes).toHaveTextContent(/^重/);
    expect(sizes).not.toHaveTextContent('高');
  });

  test('AC-5 横屏选中体重时，详情行只显示身高（不再含「重」）', () => {
    stubLandscape(true);
    setMyPetsCardLabelMetric('weight');
    render(<PetList {...withSizes} />);
    expect(screen.getByTestId('pet-card-label-metric')).toHaveTextContent(/^重/);
    const sizes = screen.getByTestId('pet-card-sizes');
    expect(sizes).toHaveTextContent(/^高/);
    expect(sizes).not.toHaveTextContent('重');
  });

  test('AC-6 百分比/数值开关同时作用于左列与详情行，单位一致', () => {
    stubLandscape(true);
    setMyPetsSizeUnit('value');
    render(<PetList {...withSizes} />);
    expect(screen.getByTestId('pet-card-label-metric')).toHaveTextContent('高0.65m');
    expect(screen.getByTestId('pet-card-sizes')).toHaveTextContent('重9.1kg');
    setMyPetsSizeUnit('percent');
  });

  test('AC-8 竖屏卡完全不变：不传身高/体重标签，仍按详情开关显示一项', () => {
    stubLandscape(false);
    setMyPetsCardLabelMetric('weight');
    const { container } = render(<PetList {...withSizes} />);
    expect(container.querySelector('.pet-card-portrait')).not.toBeNull();
    expect(screen.queryByTestId('pet-card-label-metric')).toBeNull();
    expect(screen.getByTestId('pet-card-sizes')).toHaveTextContent(/^高/);
  });

  test('R-1 横屏任意状态卡上不出现蛋组 chip', () => {
    stubLandscape(true);
    setMyPetsShowEggGroups(true);
    const { container } = render(<PetList {...withSizes} />);
    expect(screen.queryByTestId('pet-card-egg-groups')).toBeNull();
    expect(container.querySelector('.pc-egg')).toBeNull();
    expect(screen.queryByText('动物组')).toBeNull();
  });

  test('R-2 横屏卡上不出现「No.」图鉴编号', () => {
    stubLandscape(true);
    render(<PetList {...withSizes} />);
    expect(screen.getByTestId('pet-card-header')).not.toHaveTextContent('No.');
  });

  test('R-4 同一张卡不出现两处相同数据', () => {
    stubLandscape(true);
    render(<PetList {...withSizes} />);
    const label = screen.getByTestId('pet-card-label-metric').textContent ?? '';
    const sizes = screen.getByTestId('pet-card-sizes').textContent ?? '';
    expect(label.startsWith('高')).toBe(true);
    expect(sizes.startsWith('重')).toBe(true);
    expect(label).not.toBe(sizes);
  });

  test('不传 labelMetric 时保持旧的编号写法（老调用路径不变）', () => {
    render(
      <PetCard
        pet={withSizes.pets[0]}
        species={withSizes.speciesByGameId.get(1)}
        eggGroupNames={{}}
      />,
    );
    expect(screen.getByTestId('pet-card-header')).toHaveTextContent('No.002');
    expect(screen.queryByTestId('pet-card-label-metric')).toBeNull();
  });
});
