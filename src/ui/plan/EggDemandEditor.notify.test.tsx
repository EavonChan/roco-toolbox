import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createDemand } from '../../shared/eggMatching';
import { EggDemandEditor } from './EggDemandEditor';

/**
 * M3（T-20261223-03）：需求编辑器的预算上限 / 到货提醒开关；「发布想收」物种预填。
 */

const demandOf = (over: Record<string, unknown> = {}) =>
  createDemand({
    id: 'd',
    groupId: 'g',
    demanderAccountId: 'me',
    eggGameId: 3103,
    natures: ['固执'],
    body: '大块头',
    voice: '婉转声',
    quantity: 1,
    ...over,
  });

afterEach(cleanup);

describe('EggDemandEditor · 预算 / 到货提醒', () => {
  test('旧需求没新字段：预算空、提醒默认不勾；保存显式发 null/false（不误开）', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<EggDemandEditor inline demand={demandOf()} busy={false} onSave={save} onClose={() => {}} />);
    expect(screen.getByTestId('demand-budget-input')).toHaveValue(null);
    expect(screen.getByTestId('demand-notify-toggle')).not.toBeChecked();
    expect(screen.getByTestId('demand-notify-hint')).toHaveTextContent('每日最多 20 条');
    fireEvent.click(screen.getByRole('button', { name: '保存调整' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0][0]).toMatchObject({ budgetPoints: null, notifyEnabled: false });
  });

  test('已有预算 100 + 已开提醒：回显；改成 80 并关掉提醒后保存正确', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <EggDemandEditor
        inline
        demand={demandOf({ budgetPoints: 100, notifyEnabled: true })}
        busy={false}
        onSave={save}
        onClose={() => {}}
      />,
    );
    const budget = screen.getByTestId('demand-budget-input');
    const toggle = screen.getByTestId('demand-notify-toggle');
    expect(budget).toHaveValue(100);
    expect(toggle).toBeChecked();
    fireEvent.change(budget, { target: { value: '80' } });
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '保存调整' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0][0]).toMatchObject({ budgetPoints: 80, notifyEnabled: false });
  });

  test('预算非法（1000 / 负数 / 小数）：原位报错、保存禁用；0 显示只接受免费赠送', async () => {
    const save = vi.fn();
    render(<EggDemandEditor inline demand={demandOf()} busy={false} onSave={save} onClose={() => {}} />);
    const budget = screen.getByTestId('demand-budget-input');
    fireEvent.change(budget, { target: { value: '1000' } });
    expect(screen.getByTestId('demand-budget-error')).toHaveTextContent('0–999');
    expect(screen.getByRole('button', { name: '保存调整' })).toBeDisabled();
    fireEvent.change(budget, { target: { value: '-1' } });
    expect(screen.getByTestId('demand-budget-error')).toBeTruthy();
    fireEvent.change(budget, { target: { value: '1.5' } });
    expect(screen.getByRole('button', { name: '保存调整' })).toBeDisabled();
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(budget, { target: { value: '0' } });
    expect(screen.queryByTestId('demand-budget-error')).toBeNull();
    expect(screen.getByTestId('demand-budget-zero-hint')).toHaveTextContent('只接受免费赠送');
    expect(screen.getByRole('button', { name: '保存调整' })).toBeEnabled();
    fireEvent.click(screen.getByTestId('demand-notify-toggle'));
    fireEvent.click(screen.getByRole('button', { name: '保存调整' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0][0]).toMatchObject({ budgetPoints: 0, notifyEnabled: true });
  });

  test('不是进行中的需求（已满）：提醒开关禁用、不显示说明，不能开启提醒', () => {
    render(
      <EggDemandEditor
        inline
        demand={demandOf({ fulfilled: 1, quantity: 1 })}
        busy={false}
        onSave={vi.fn()}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('demand-notify-toggle')).toBeDisabled();
    expect(screen.queryByTestId('demand-notify-hint')).toBeNull();
  });
});

describe('EggDemandEditor · 发布想收预填物种（新建）', () => {
  test('预填物种显示为已选卡片；未选性格不能发布；搜索改选物种保留已选性格并带新 eggGameId', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <EggDemandEditor
        demand={null}
        busy={false}
        initialEggGameId={3103}
        speciesOptions={[
          { gameId: 3103, name: '布是石' },
          { gameId: 3104, name: '布是岩' },
        ]}
        onSave={save}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('demand-species-selected')).toHaveTextContent('布是石');
    expect(screen.getByTestId('demand-species-picker')).toHaveAttribute('data-selected-game-id', '3103');
    const publish = screen.getByRole('button', { name: /发布需求/ });
    expect(publish).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '固执' }));
    expect(publish).toBeEnabled();
    fireEvent.change(screen.getByTestId('demand-species-select'), { target: { value: '布是岩' } });
    fireEvent.click(screen.getByTestId('demand-species-option-3104'));
    expect(screen.getByTestId('demand-species-selected')).toHaveTextContent('布是岩');
    expect(screen.getByTestId('demand-species-picker')).toHaveAttribute('data-selected-game-id', '3104');
    fireEvent.click(publish);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toHaveLength(1);
    expect(save.mock.calls[0][0][0]).toMatchObject({
      eggGameId: 3104,
      natures: ['固执'],
      budgetPoints: null,
      notifyEnabled: false,
    });
  });

  test('没有 speciesOptions 时只读显示预填物种 id，不出现物种下拉', () => {
    render(
      <EggDemandEditor
        demand={null}
        busy={false}
        initialEggGameId={3103}
        onSave={vi.fn()}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('demand-species-select')).toBeNull();
    expect(screen.getByTestId('demand-editor-species')).toHaveTextContent('3103');
  });
});
