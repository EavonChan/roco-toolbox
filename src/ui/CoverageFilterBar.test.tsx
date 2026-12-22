import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ALL_EGG_GROUP_IDS, type CoverageFilter } from '../domain/coverageTargets';
import { CoverageFilterBar } from './CoverageFilterBar';
import { resetCoverageFilter, setTargetGrade } from './coverageFilterStore';
import { setTargetMode } from './targetModeStore';

const allGroups = (): CoverageFilter => ({
  groupIds: [...ALL_EGG_GROUP_IDS],
  naturesByGroup: {},
  grades: ['大婉'],
  natureMode: 'recommended',
  customNatures: [],
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetCoverageFilter();
});

describe('CoverageFilterBar 蛋组明细折叠（2026-12-22 AC-EXP）', () => {
  test('蛋组明细由 roco-collapse-body > roco-collapse-inner 两层包裹，data-open / aria-hidden / aria-expanded 同步', () => {
    window.localStorage.clear();
    setTargetMode('perfect');
    resetCoverageFilter();
    setTargetGrade('大婉');
    const onToggleGroup = vi.fn();
    render(<CoverageFilterBar filter={allGroups()} onToggleGroup={onToggleGroup} />);

    const toggle = screen.getByTestId('coverage-groups-toggle');
    const firstChip = screen.getByTestId(`coverage-group-${ALL_EGG_GROUP_IDS[0]}`);
    const inner = firstChip.parentElement!;
    expect(inner).toHaveClass('roco-collapse-inner', 'flex', 'flex-wrap', 'gap-1.5');
    expect(inner.children).toHaveLength(ALL_EGG_GROUP_IDS.length);
    const body = inner.parentElement!;
    expect(body).toHaveClass('roco-collapse-body', 'mt-1');
    // 布局/视觉类挪到内层，外层只留 grid 过渡与间距
    expect(body).not.toHaveClass('flex');
    expect(body).not.toHaveClass('flex-wrap');
    expect(body).toHaveAttribute('data-open', 'false');
    expect(body).toHaveAttribute('aria-hidden', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(body).toHaveAttribute('data-open', 'true');
    expect(body).toHaveAttribute('aria-hidden', 'false');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // 展开态点蛋组按钮仍按原回调工作
    fireEvent.click(firstChip);
    expect(onToggleGroup).toHaveBeenCalledWith(ALL_EGG_GROUP_IDS[0]);

    fireEvent.click(toggle);
    expect(body).toHaveAttribute('data-open', 'false');
    expect(body).toHaveAttribute('aria-hidden', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
