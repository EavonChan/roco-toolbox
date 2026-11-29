import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EggGroupSection } from './EggGroupSection';
import { makeCtx, sampleTodos } from '../testContext';

/**
 * 蛋仓 / 小组（2026-11-29，我的页 Phase 1）：一行两个小组件卡，常驻不折叠。
 * 角标是「待处理」数字：>0 写数量，0 写「暂无待处理」，不知道（null）不写。
 */
afterEach(cleanup);

describe('蛋仓 / 小组成卡', () => {
  test('两张卡标题、角标、副文案都在，且带蛋形 / 双人图标', () => {
    render(<EggGroupSection ctx={makeCtx()} />);

    const egg = screen.getByTestId('profile-egg-card');
    expect(egg).toHaveTextContent('我的蛋仓');
    expect(egg).toHaveTextContent('2 待认领');
    expect(egg).toHaveTextContent('换蛋 · 蛋仓');
    expect(egg.querySelector('svg')).toBeTruthy();

    const group = screen.getByTestId('profile-group-card');
    expect(group).toHaveTextContent('我的小组');
    expect(group).toHaveTextContent('1 待确认');
    expect(group).toHaveTextContent('换蛋与共享');
    expect(group.querySelector('svg')).toBeTruthy();
  });

  test('点卡进蛋仓 / 小组（沿用现有回调）', () => {
    const onGoEggStock = vi.fn();
    const onGoGroups = vi.fn();
    render(<EggGroupSection ctx={makeCtx({ onGoEggStock, onGoGroups })} />);

    fireEvent.click(screen.getByTestId('profile-entry-egg-stock'));
    expect(onGoEggStock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('profile-section-groups'));
    expect(onGoGroups).toHaveBeenCalledTimes(1);
  });

  test('0 待处理写「暂无待处理」，不知道（null）不写角标', () => {
    const { rerender } = render(
      <EggGroupSection ctx={makeCtx({ todos: { ...sampleTodos, claims: 0, confirm: 0 } })} />,
    );
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('暂无待处理');
    expect(screen.getByTestId('profile-group-card')).toHaveTextContent('暂无待处理');
    expect(screen.queryByText('0 待认领')).toBeNull();

    rerender(
      <EggGroupSection ctx={makeCtx({ todos: { ...sampleTodos, claims: null, confirm: null } })} />,
    );
    expect(screen.getByTestId('profile-egg-card')).not.toHaveTextContent('待认领');
    expect(screen.getByTestId('profile-group-card')).not.toHaveTextContent('待确认');
  });

  test('未登录也写清去哪（不再写「需登录」）', () => {
    render(<EggGroupSection ctx={makeCtx({ accountId: null, accountName: null })} />);
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('换蛋 · 蛋仓');
  });
});
