import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EggGroupSection } from './EggGroupSection';
import { makeCtx, sampleTodos } from '../testContext';

/**
 * 蛋仓 / 小组（2026-11-29，我的页 Phase 1.5）：一行两个小组件卡，**无数据也常驻**。
 * 角标是「待处理」数字：有就写数量，没有（0 / 未取到）写 `0 待认领` / `0 待确认`——
 * 卡片不再因为「没数据」被藏起来（原型恒显示）。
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

  test('没有数据也是 0（不是藏卡、不写「暂无待处理」）', () => {
    render(
      <EggGroupSection
        ctx={makeCtx({ snapshots: [], todos: { ...sampleTodos, claims: 0, confirm: 0 } })}
      />,
    );
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('0 待认领');
    expect(screen.getByTestId('profile-group-card')).toHaveTextContent('0 待确认');
    expect(screen.queryByText('暂无待处理')).toBeNull();
  });

  test('两项取不到（null）时也不藏卡，写 0', () => {
    render(
      <EggGroupSection
        ctx={makeCtx({ todos: { ...sampleTodos, claims: null, confirm: null } })}
      />,
    );
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('0 待认领');
    expect(screen.getByTestId('profile-group-card')).toHaveTextContent('0 待确认');
  });

  test('未登录也写清去哪（不再写「需登录」）', () => {
    render(<EggGroupSection ctx={makeCtx({ accountId: null, accountName: null })} />);
    expect(screen.getByTestId('profile-egg-card')).toHaveTextContent('换蛋 · 蛋仓');
  });
});
