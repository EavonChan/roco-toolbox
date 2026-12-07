import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { emptyEggWorkflow } from '../../shared/eggWorkflow';
import { EggMatchingHub } from './EggMatchingHub';

/**
 * 蛋仓屏的离场方式（2026-12-08 用户标注）。
 *
 * 旧口径（2026-11-25 U3）：蛋仓屏有「‹ 返回」，从「我的」进来时回「我的」。
 * 新口径：竖屏蛋仓屏不再有返回按钮和「我的蛋仓」标题，离场靠顶部一行入口
 * （我的收集 / 集市 / 蛋仓 / 我的货架 / 我的订单）。横屏 railBack 仍保留。
 */
const mutate = vi.fn().mockResolvedValue(undefined);
const state = emptyEggWorkflow();
vi.mock('./useEggMatching', () => ({
  useEggMatching: () => ({ data: { version: 0, state }, loading: false, busy: false, error: null, refresh: vi.fn(), mutate }),
}));
const props = {
  groupId: 'g', viewerAccountId: 'a',
  species: [{ gameId: 3227, eggGameId: 3227, name: '菊花梨', key: '3227', number: '1', eggGroups: [2] }],
  members: [{ accountId: 'a', displayName: '我' }], snapshots: [],
};

const openStock = () => fireEvent.click(screen.getByTestId('egg-hub-entry-stock'));

test('蛋仓屏不再有「‹ 返回」和「我的蛋仓」标题，顶部是一行入口', () => {
  render(<EggMatchingHub {...props} />);
  openStock();
  expect(screen.queryByRole('button', { name: '‹ 返回' })).toBeNull();
  expect(screen.queryByRole('heading', { name: '我的蛋仓' })).toBeNull();
  expect(screen.getByTestId('egg-hub-nav')).toBeTruthy();
});

test('从「我的」进蛋仓：点「我的收集」回到换蛋页（不再走 onStockBack）', () => {
  const onStockBack = vi.fn();
  render(<EggMatchingHub {...props} onStockBack={onStockBack} stockBackLabel="返回我的" />);
  openStock();
  expect(screen.getByTestId('egg-hub-nav')).toBeTruthy();
  fireEvent.click(screen.getByTestId('egg-hub-tab-mine'));
  expect(onStockBack).not.toHaveBeenCalled();
  expect(screen.getByText('还没有想收的精灵')).toBeTruthy();
});
