import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
  test('默认收起为左下角胶囊，点击展开后再点收起', () => {
    render(<AcceptancePanel />);

    const capsule = screen.getByTestId('acceptance-capsule');
    expect(capsule).toHaveTextContent('✓ 验收 0/10');
    expect(screen.queryByTestId('acceptance-panel')).toBeNull();

    fireEvent.click(capsule);

    expect(screen.getByTestId('acceptance-panel')).toBeInTheDocument();
    expect(screen.getByTestId('acceptance-progress')).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('通过 0 / 问题 0 / 共 10')).toBeInTheDocument();
    expect(screen.getByText('全新功能')).toBeInTheDocument();
    expect(screen.getByText('集市交易')).toBeInTheDocument();
    expect(screen.getByText('蛋仓与家园')).toBeInTheDocument();
    expect(screen.getByText('母本与背包')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('acceptance-collapse'));

    expect(screen.queryByTestId('acceptance-panel')).toBeNull();
    expect(screen.getByTestId('acceptance-capsule')).toHaveTextContent('✓ 验收 0/10');
  });

  test('标记通过/问题与备注会持久化，重新打开后恢复', () => {
    const view = render(<AcceptancePanel />);
    fireEvent.click(screen.getByTestId('acceptance-capsule'));

    fireEvent.click(screen.getByTestId('acceptance-pass-pokedex'));
    expect(screen.getByTestId('acceptance-pass-pokedex')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('acceptance-issue-rare-calendar'));
    const note = screen.getByTestId('acceptance-note-rare-calendar');
    fireEvent.change(note, { target: { value: '翻月后色卡缺失' } });

    expect(screen.getByText('通过 1 / 问题 1 / 共 10')).toBeInTheDocument();
    expect(screen.getByTestId('acceptance-progress')).toHaveAttribute('aria-valuenow', '2');

    const stored = JSON.parse(window.localStorage.getItem(acceptanceStorageKey()) ?? '{}') as Record<
      string,
      { status: string; note?: string }
    >;
    expect(stored.pokedex).toEqual({ status: 'pass' });
    expect(stored['rare-calendar']).toEqual({ status: 'issue', note: '翻月后色卡缺失' });

    view.unmount();
    render(<AcceptancePanel />);

    expect(screen.getByTestId('acceptance-capsule')).toHaveTextContent('✓ 验收 2/10');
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

    expect(screen.getByText('通过 0 / 问题 0 / 共 10')).toBeInTheDocument();
    expect(screen.queryByTestId('acceptance-note-rare-calendar')).toBeNull();
    expect(window.localStorage.getItem(acceptanceStorageKey())).toBe('{}');
  });

  test('点击直达按条目的 nav 触发 onNavigate', () => {
    const onNavigate = vi.fn();
    render(<AcceptancePanel onNavigate={onNavigate} />);
    fireEvent.click(screen.getByTestId('acceptance-capsule'));

    const expected: Array<[string, AcceptanceChecklistItem['nav']]> = [
      ['rare-calendar', { page: 'profile' }],
      ['bot-points', { page: 'profile' }],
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
    expect(onNavigate).toHaveBeenCalledTimes(10);
  });

  test('胶囊在左下角避让右下角标注按钮，面板 z-index 提顶不被遮住', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/ui/dev/AcceptancePanel.css'), 'utf8');
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0);
      return css.slice(start, css.indexOf('}', start) + 1);
    };
    const capsule = rule('.acceptance-capsule');
    expect(capsule).toContain('left: 12px');
    expect(capsule).toContain('right: auto');
    expect(capsule).toContain('bottom: calc(74px + env(safe-area-inset-bottom))');
    expect(capsule).toContain('z-index: 2147483001');
    expect(capsule).not.toMatch(/right\s*:\s*12px/);
    const panel = rule('.acceptance-panel');
    expect(panel).toContain('z-index: 2147483002');
  });

  test('验收清单写清入口与具体看点：求购 / 蛋仓 / 母本', () => {
    const byId = new Map(items.map((item) => [item.id, item]));
    const market = byId.get('market-watch-shelf');
    expect(market?.lookFor).toContain('换蛋 → 计划收集（想收/求购）');

    const eggs = byId.get('egg-store');
    expect(eggs?.lookFor).toContain('蛋仓');
    expect(eggs?.lookFor).toContain('满体重/零体重蛋看标注保留');
    expect(eggs?.lookFor).toContain('珍贵蛋列表看奖牌');
    expect(eggs?.lookFor).toContain('活动蛋看未误标普通蛋');

    const mother = byId.get('mother-gap');
    expect(mother?.lookFor).toContain('收集 → 母本');
    expect(mother?.lookFor).toContain('顶部搜索框旁看蛋组多选下拉');
    expect(mother?.lookFor).toContain('看板 / 换蛋 → 计划收集');
    expect(mother?.lookFor).toContain('发布想收');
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
    expect(report).toContain(`# 验收清单 ${rawChecklist.version}`);
    expect(report).toContain('通过 0 / 问题 1 / 共 10');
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
      `# 验收清单 ${rawChecklist.version}`,
      '',
      '通过 1 / 问题 1 / 共 10',
    ]);
    expect(report).toContain('## 全新功能');
    expect(report).toContain('- [ ] 我的页 → 珍稀刷新日历 — 有问题：色卡缺失');
    expect(report).toContain('- [x] 收集页 → 全新精灵图鉴');
    expect(report).toContain('- [ ] 外观材质三档 / 仿真背包翻页 / 动效开关 — 待验收');
    expect(report.indexOf('## 全新功能')).toBeLessThan(report.indexOf('## 集市交易'));
    expect(report.indexOf('## 集市交易')).toBeLessThan(report.indexOf('## 蛋仓与家园'));
    expect(report.indexOf('## 蛋仓与家园')).toBeLessThan(report.indexOf('## 母本与背包'));
  });

  test('全部未标记时显示 0/0/10 与待验收', () => {
    const report = buildAcceptanceReport(items, {});
    expect(report).toContain('通过 0 / 问题 0 / 共 10');
    expect(report.match(/— 待验收/g)).toHaveLength(10);
    expect(report).not.toContain('[x]');
  });
});
