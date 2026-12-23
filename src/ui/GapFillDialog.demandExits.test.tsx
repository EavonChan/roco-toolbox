import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { GapFillDialog, type GapTargetView } from './GapFillDialog';

/** M3（T-20261223-03）：缺口卡片两个出口「去集市看这只」/「发布想收」。 */

const target: GapTargetView = {
  kind: 'mother',
  name: '布是石',
  number: '027',
  gameId: 3103,
  natures: ['固执'],
  eggGroupLabels: ['动物组'],
  tag: '未收集',
  targetLabel: '目标 满分大婉',
  bodyMedal: '大块头',
  voiceTarget: '+100',
  voiceDb: 100,
  weightPercent: 100,
};

const emptyFill = { self: null, transfer: null, helpChance: null };

describe('GapFillDialog · 去集市看这只 / 发布想收', () => {
  test('有缺口卡片：两个出口都在，点击各自触发一次回调', () => {
    const onGoMarket = vi.fn();
    const onPublishDemand = vi.fn();
    render(
      <GapFillDialog
        target={target}
        fill={emptyFill}
        onClose={() => {}}
        onAddToPlan={vi.fn()}
        onGoMarket={onGoMarket}
        onPublishDemand={onPublishDemand}
      />,
    );
    const card = screen.getByTestId('gap-help-card');
    expect(card).toHaveTextContent('去集市看这只');
    expect(card).toHaveTextContent('发布想收');
    expect(screen.getByTestId('gap-go-market')).toHaveTextContent('去集市看这只');
    expect(screen.getByTestId('gap-publish-demand')).toHaveTextContent('发布想收');
    fireEvent.click(screen.getByTestId('gap-go-market'));
    fireEvent.click(screen.getByTestId('gap-publish-demand'));
    expect(onGoMarket).toHaveBeenCalledTimes(1);
    expect(onPublishDemand).toHaveBeenCalledTimes(1);
  });

  test('没有具体物种（种公缺口格）不传 onPublishDemand 就不出现「发布想收」；去集市仍可用', () => {
    render(
      <GapFillDialog
        target={{ ...target, kind: 'stud', name: '动物组 · 固执', gameId: null, natures: ['固执'] }}
        fill={emptyFill}
        onClose={() => {}}
        onGoMarket={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('gap-publish-demand')).toBeNull();
    expect(screen.getByTestId('gap-go-market')).toHaveTextContent('去集市看这只');
  });

  test('无缺口（target=null）不渲染任何假入口；不传回调时也不显示出口', () => {
    const { container } = render(<GapFillDialog target={null} fill={null} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('去集市看这只')).toBeNull();
    expect(screen.queryByText('发布想收')).toBeNull();

    const view = render(<GapFillDialog target={target} fill={emptyFill} onClose={() => {}} />);
    expect(view.queryByTestId('gap-help-card')).toBeNull();
    expect(view.queryByText('去集市看这只')).toBeNull();
    expect(view.queryByText('发布想收')).toBeNull();
  });
});
