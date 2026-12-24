import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { CoverageCellDetail } from '../domain/coverageDetail';
import type { StudCoverageResult } from '../domain/studCoverage';
import { CoverageMatrix } from './CoverageMatrix';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const stud: StudCoverageResult = {
  total: 2,
  covered: 1,
  cells: [
    { groupId: 2, natureId: 1, natureName: '固执', grade: '大婉', state: 'covered' },
    { groupId: 2, natureId: 2, natureName: '开朗', grade: '大婉', state: 'empty' },
  ],
  groupSummary: [{ groupId: 2, covered: 1, total: 2, state: 'covered' }],
  passedGroups: 0,
  groupCount: 1,
};

const details: CoverageCellDetail[] = [
  {
    groupId: 2,
    natureId: 1,
    natureName: '固执',
    grade: '大婉',
    state: 'covered',
    studs: [],
  },
  {
    groupId: 2,
    natureId: 2,
    natureName: '开朗',
    grade: '大婉',
    state: 'empty',
    studs: [],
  },
];

describe('CoverageMatrix 蛋组明细折叠（2026-12-22 AC-EXP）', () => {
  test('外层 div.roco-collapse-body 只做过渡，内层 ul.roco-collapse-inner 保留明细列表语义', () => {
    render(<CoverageMatrix stud={stud} eggGroupNames={{ 2: '怪兽' }} details={details} />);

    const toggle = screen.getByTestId('coverage-group-toggle');
    const cells = screen.getAllByTestId('coverage-nature-cell');
    expect(cells).toHaveLength(2);
    const inner = cells[0].parentElement!;
    expect(inner.tagName).toBe('UL');
    expect(inner).toHaveClass(
      'roco-collapse-inner',
      'space-y-1',
      'border-t',
      'border-slate-100',
      'p-3',
    );
    expect(inner.children).toHaveLength(2);
    const body = inner.parentElement!;
    expect(body.tagName).toBe('DIV');
    expect(body).toHaveClass('roco-collapse-body');
    expect(body).toHaveAttribute('data-open', 'false');
    expect(body).toHaveAttribute('aria-hidden', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // 展开：明细随外层 data-open=true / aria-hidden=false 可见，aria-expanded 同步
    fireEvent.click(toggle);
    expect(body).toHaveAttribute('data-open', 'true');
    expect(body).toHaveAttribute('aria-hidden', 'false');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(inner).toHaveTextContent('固执');
    expect(inner).toHaveTextContent('开朗');

    // 再点收起：回到 0fr 收起态（AC-EXP-02）
    fireEvent.click(toggle);
    expect(body).toHaveAttribute('data-open', 'false');
    expect(body).toHaveAttribute('aria-hidden', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
