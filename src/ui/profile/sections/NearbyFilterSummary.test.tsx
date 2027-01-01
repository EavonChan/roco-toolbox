import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { NearbyFilterSummary } from './NearbyFilterSummary';
import { resetNearbyFilterForTest, setNearbyFilter } from '../../../nearby/nearbyFilterStore';
import { resetBattleTargetForTest, setBattleTarget } from '../../../collector/battleTargetStore';
import { resetNearbyTargetsForTest, setNearbyTargets } from '../../../nearby/nearbyTargetStore';

/**
 * 遇敌提醒筛选摘要（2027-01-01 二期）：
 * - 只读现有 store，不重做编辑器；
 * - 标题「遇敌提醒筛选」+ 可随时修改的克制提示 + 「修改提醒筛选」按钮；
 * - 范围文案去掉「目标档」：全部精灵（稀有优先）/ 仅看稀有 / 仅看指定精灵（N 只），
 *   选 1–2 只时直接列精灵名；属性条件只列值，不带「性格：」「体型：」这类标签。
 */
afterEach(() => {
  cleanup();
  resetNearbyFilterForTest();
  resetBattleTargetForTest();
  resetNearbyTargetsForTest();
});

const renderSummary = (targets = 3) =>
  render(<NearbyFilterSummary targets={targets} onGoNearby={vi.fn()} />);

describe('遇敌提醒筛选摘要', () => {
  test('指定精灵：范围写「仅看指定精灵（N 只）」，不出现目标档', () => {
    setNearbyFilter('target');
    renderSummary(3);
    const summary = screen.getByTestId('profile-nearby-summary');
    expect(summary).toHaveTextContent('仅看指定精灵（3 只）');
    expect(summary).not.toHaveTextContent('目标档');
  });

  test('选 1–2 只时直接列精灵名', () => {
    setNearbyFilter('target');
    setNearbyTargets([3001]);
    renderSummary(1);
    const summary = screen.getByTestId('profile-nearby-summary');
    expect(summary).toHaveTextContent('仅看指定精灵（喵喵）');
    expect(screen.getByTestId('profile-nearby-species')).toHaveTextContent('喵喵');
  });

  test('全部档写「全部精灵（稀有优先）」', () => {
    setNearbyFilter('all');
    renderSummary();
    expect(screen.getByTestId('profile-nearby-summary')).toHaveTextContent('全部精灵（稀有优先）');
  });

  test('仅稀有写「仅看稀有」', () => {
    setNearbyFilter('rare');
    renderSummary();
    expect(screen.getByTestId('profile-nearby-summary')).toHaveTextContent('仅看稀有');
  });

  test('标题与提示：遇敌提醒筛选 + 可随时修改 + 修改提醒筛选按钮', () => {
    renderSummary();
    const summary = screen.getByTestId('profile-nearby-summary');
    expect(summary).toHaveTextContent('遇敌提醒筛选');
    expect(summary).toHaveTextContent('可在附近页随时修改');
    expect(screen.getByTestId('profile-nearby-summary-goto')).toHaveTextContent('修改提醒筛选');
    expect(summary).not.toHaveTextContent('附近筛选（来自附近页）');
    expect(summary).not.toHaveTextContent('去附近页调整');
  });

  test('属性条件只列值，用「 · 」连接，不带性格 / 体型这类标签', () => {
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

  test('「修改提醒筛选」走 onGoNearby；页面里没有「蹲守」', () => {
    const onGoNearby = vi.fn();
    const { container } = render(<NearbyFilterSummary targets={3} onGoNearby={onGoNearby} />);

    fireEvent.click(screen.getByTestId('profile-nearby-summary-goto'));
    expect(onGoNearby).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain('蹲守');
  });
});
