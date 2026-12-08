import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { emptyEggWorkflow } from '../../shared/eggWorkflow';
import { EggMatchingHub } from './EggMatchingHub';

/**
 * 蛋仓屏的离场方式（2026-12-09 恢复角色切换后）。
 * 竖屏标题行恢复「‹ 返回 + 我的蛋仓 + 角色切换器」。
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

test('蛋仓屏有「‹ 返回」、标题和角色切换槽位', () => {
  render(<EggMatchingHub {...props} />);
  openStock();
  expect(screen.getByRole('button', { name: '‹ 返回' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: '我的蛋仓' })).toBeTruthy();
  expect(screen.getByTestId('egg-stock-character-slot')).toBeTruthy();
});

test('从「我的」进蛋仓：点返回走 onStockBack', () => {
  const onStockBack = vi.fn();
  render(<EggMatchingHub {...props} onStockBack={onStockBack} stockBackLabel="返回我的" />);
  openStock();
  fireEvent.click(screen.getByRole('button', { name: '‹ 返回' }));
  expect(onStockBack).toHaveBeenCalledTimes(1);
});
