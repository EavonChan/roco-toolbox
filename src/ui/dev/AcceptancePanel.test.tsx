import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import rawChecklist from '../../data/acceptanceChecklist.json';
import AcceptancePanel, {
  acceptanceStorageKey,
  buildAcceptanceReport,
  type AcceptanceChecklistItem,
} from './AcceptancePanel';

const items = rawChecklist.items as AcceptanceChecklistItem[];

beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('AcceptancePanel', () => {
  test('默认收起为右下角胶囊，点击展开后再点收起', () => {
    render(<AcceptancePanel />);

    const capsule = screen.getByTestId('acceptance-capsule');
    expect(capsule).toHaveTextContent('✓ 验收 0/9');
    expect(screen.queryByTestId('acceptance-panel')).toBeNull();

    fireEvent.click(capsule);

    expect(screen.getByTestId('acceptance-panel')).toBeInTheDocument();
    expect(screen.getByTestId('acceptance-progress')).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('通过 0 / 问题 0 / 共 9')).toBeInTheDocument();
    expect(screen.getByText('全新功能')).toBeInTheDocument();
    expect(screen.getByText('集市交易')).toBeInTheDocument();
    expect(screen.getByText('蛋仓与家园')).toBeInTheDocument();
    expect(screen.getByText('母本与背包')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('acceptance-collapse'));

    expect(screen.queryByTestId('acceptance-panel')).toBeNull();
    expect(screen.getByTestId('acceptance-capsule')).toHaveTextContent('✓ 验收 0/9');
  });

  test('标记通过/问题与备注会持久化，重新打开后恢复', () => {
    const view = render(<AcceptancePanel />);
    fireEvent.click(screen.getByTestId('acceptance-capsule'));

    fireEvent.click(screen.getByTestId('acceptance-pass-pokedex'));
    expect(screen.getByTestId('acceptance-pass-pokedex')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('acceptance-issue-rare-calendar'));
    const note = screen.getByTestId('acceptance-note-rare-calendar');
    fireEvent.change(note, { target: { value: '翻月后色卡缺失' } });

    expect(screen.getByText('通过 1 / 问题 1 / 共 9')).toBeInTheDocument();
    expect(screen.getByTestId('acceptance-progress')).toHaveAttribute('aria-valuenow', '2');

    const stored = JSON.parse(window.localStorage.getItem(acceptanceStorageKey()) ?? '{}') as Record<
      string,
      { status: string; note?: string }
    >;
    expect(stored.pokedex).toEqual({ status: 'pass' });
    expect(stored['rare-calendar']).toEqual({ status: 'issue', note: '翻月后色卡缺失' });

    view.unmount();
    render(<AcceptancePanel />);

    expect(screen.getByTestId('acceptance-capsule')).toHaveTextContent('✓ 验收 2/9');
    fireEvent.click(screen.getByTestId('acceptance-capsule'));
    expect(screen.getByTestId('acceptance-pass-pokedex')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('acceptance-issue-rare-calendar')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('acceptance-note-rare-calendar')).toHaveValue('翻月后色卡缺失');
  });

  test('重置清空标记与备注', () => {
    render(<AcceptancePanel />);
    fireEvent.click(screen.getByTestId('acceptance-capsule'));
    fireEvent.click(screen.getByTestId('acceptance-pass-pokedex'));
    fireEvent.click(screen.getByTestId('acceptance-issue-rare-calendar'));
    fireEvent.change(screen.getByTestId('acceptance-note-rare-calendar'), {
      target: { value: '待修' },
    });

    fireEvent.click(screen.getByTestId('acceptance-reset'));

    expect(screen.getByText('通过 0 / 问题 0 / 共 9')).toBeInTheDocument();
    expect(screen.queryByTestId('acceptance-note-rare-calendar')).toBeNull();
    expect(window.localStorage.getItem(acceptanceStorageKey())).toBe('{}');
  });

  test('点击直达按条目的 nav 触发 onNavigate', () => {
    const onNavigate = vi.fn();
    render(<AcceptancePanel onNavigate={onNavigate} />);
    fireEvent.click(screen.getByTestId('acceptance-capsule'));

    const expected: Array<[string, AcceptanceChecklistItem['nav']]> = [
      ['rare-calendar', { page: 'profile' }],
      ['pokedex', { page: 'collection', collectionTab: 'pokedex' }],
      ['theme-motion', { page: 'profile' }],
      ['market-free-dispute', { page: 'groups', groupsView: 'market' }],
      ['market-watch-shelf', { page: 'groups', groupsView: 'shelf' }],
      ['egg-store', { page: 'groups', groupsView: 'eggs' }],
      ['home-remote', { page: 'home' }],
      ['mother-gap', { page: 'dashboard' }],
      ['pets-responsive', { page: 'collection', collectionTab: 'pets' }],
    ];

    for (const [id, nav] of expected) {
      fireEvent.click(screen.getByTestId(`acceptance-go-${id}`));
      expect(onNavigate).toHaveBeenLastCalledWith(nav);
    }
    expect(onNavigate).toHaveBeenCalledTimes(9);
  });

  test('复制报告写入剪贴板并显示已复制', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    render(<AcceptancePanel />);
    fireEvent.click(screen.getByTestId('acceptance-capsule'));
    fireEvent.click(screen.getByTestId('acceptance-issue-rare-calendar'));
    fireEvent.change(screen.getByTestId('acceptance-note-rare-calendar'), {
      target: { value: '色卡缺失' },
    });

    fireEvent.click(screen.getByTestId('acceptance-copy'));

    await waitFor(() => {
      expect(screen.getByTestId('acceptance-copy')).toHaveTextContent('已复制');
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const report = writeText.mock.calls[0]?.[0] as string;
    expect(report).toContain('# 验收清单 2026-12-27');
    expect(report).toContain('通过 0 / 问题 1 / 共 9');
    expect(report).toContain('- [ ] 我的页 → 珍稀刷新日历 — 有问题：色卡缺失');
  });
});

describe('buildAcceptanceReport', () => {
  test('按分组输出清爽 Markdown 与状态标记', () => {
    const report = buildAcceptanceReport(items, {
      pokedex: { status: 'pass' },
      'rare-calendar': { status: 'issue', note: '色卡缺失' },
    });

    const lines = report.split('\n');
    expect(lines.slice(0, 3)).toEqual([
      '# 验收清单 2026-12-27',
      '',
      '通过 1 / 问题 1 / 共 9',
    ]);
    expect(report).toContain('## 全新功能');
    expect(report).toContain('- [ ] 我的页 → 珍稀刷新日历 — 有问题：色卡缺失');
    expect(report).toContain('- [x] 收集页 → 全新精灵图鉴');
    expect(report).toContain('- [ ] 外观材质三档 / 仿真背包翻页 / 动效开关 — 待验收');
    expect(report.indexOf('## 全新功能')).toBeLessThan(report.indexOf('## 集市交易'));
    expect(report.indexOf('## 集市交易')).toBeLessThan(report.indexOf('## 蛋仓与家园'));
    expect(report.indexOf('## 蛋仓与家园')).toBeLessThan(report.indexOf('## 母本与背包'));
  });

  test('全部未标记时显示 0/0/9 与待验收', () => {
    const report = buildAcceptanceReport(items, {});
    expect(report).toContain('通过 0 / 问题 0 / 共 9');
    expect(report.match(/— 待验收/g)).toHaveLength(9);
    expect(report).not.toContain('[x]');
  });
});
