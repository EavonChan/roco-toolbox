import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { NearbyFilterSummary } from './NearbyFilterSummary';
import { resetNearbyFilterForTest, setNearbyFilter } from '../../../nearby/nearbyFilterStore';
import { resetBattleTargetForTest, setBattleTarget } from '../../../collector/battleTargetStore';

/**
 * 附近筛选摘要（2026-11-29，我的页 Phase 1）：只读现有 store，不再造一套编辑器。
 * 「目标」只列值；页面里不出现「蹲守」。
 */
afterEach(() => {
  cleanup();
  resetNearbyFilterForTest();
  resetBattleTargetForTest();
});

const renderSummary = (targets = 3) =>
  render(<NearbyFilterSummary targets={targets} onGoNearby={vi.fn()} />);

describe('附近筛选摘要', () => {
  test('目标档：范围写目标档 + 目标只数', () => {
    setNearbyFilter('target');
    renderSummary(3);
    expect(screen.getByTestId('profile-nearby-summary')).toHaveTextContent('目标档 · 目标 3 只');
  });

  test('全部档写「全部 · 稀有优先」', () => {
    setNearbyFilter('all');
    renderSummary();
    expect(screen.getByTestId('profile-nearby-summary')).toHaveTextContent('全部 · 稀有优先');
  });

  test('目标只列值，用「 · 」连接，不带性格 / 体型这类标签', () => {
    setNearbyFilter('target');
    setBattleTarget({
      natures: ['固执'],
      bodies: ['big'],
      voices: ['+100'],
      gender: '公',
      mode: 'any',
    });
    setNearbyFilter('target');
    renderSummary();

    const summary = screen.getByTestId('profile-nearby-summary');
    expect(summary).toHaveTextContent('固执 · 大块头 · +100 · 公');
    expect(summary).not.toHaveTextContent('性格：');
    expect(summary).not.toHaveTextContent('体型：');
  });

  test('没设目标写「未设置」', () => {
    renderSummary();
    expect(screen.getByTestId('profile-nearby-target')).toHaveTextContent('未设置');
  });

  test('满足方式跟随 mode', () => {
    setBattleTarget({ mode: 'all' });
    renderSummary();
    expect(screen.getByTestId('profile-nearby-mode')).toHaveTextContent('全部满足');
    cleanup();
    setBattleTarget({ mode: 'any' });
    renderSummary();
    expect(screen.getByTestId('profile-nearby-mode')).toHaveTextContent('满足任一');
  });

  test('「去附近页调整」走 onGoNearby；页面里没有「蹲守」', () => {
    const onGoNearby = vi.fn();
    const { container } = render(<NearbyFilterSummary targets={3} onGoNearby={onGoNearby} />);

    fireEvent.click(screen.getByTestId('profile-nearby-summary-goto'));
    expect(onGoNearby).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain('蹲守');
  });
});
