import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { createDemand } from '../../shared/eggMatching';
import { EggDemandCard } from './EggDemandCard';

const demand = createDemand({ id: 'd1', groupId: 'g1', demanderAccountId: 'me',
  eggGameId: 3227, natures: ['固执', '保守'], body: '大块头', voice: '婉转声', quantity: 2 });

test('demand card shows species name, all natures, project medals and one primary click', () => {
  const open = vi.fn();
  render(<EggDemandCard demand={demand} name="菊花梨" statusLabel="有匹配" onOpen={open} />);
  const card = screen.getByRole('button');
  expect(screen.getByText('菊花梨')).toBeTruthy();
  expect(screen.queryByText('菊花梨蛋')).toBeNull();
  expect(screen.getByText('固执 / 保守')).toBeTruthy();
  // 2026-12-08 标注：卡面只保留底部一处状态（真实页面传「已收 x/y」），详情行不再重复
  expect(screen.getAllByText('有匹配')).toHaveLength(1);
  expect(screen.queryByText(/已收/)).toBeNull();
  expect(screen.getByAltText('大块头')).toHaveAttribute('src', expect.stringContaining('1001'));
  expect(screen.getByAltText('婉转声')).toHaveAttribute('src', expect.stringContaining('1026'));
  fireEvent.click(card);
  expect(open).toHaveBeenCalledWith(demand);
  expect(card.querySelector('button')).toBeNull();
});

test('group card names its owner; omitted criteria leave no duplicate explanations', () => {
  render(<EggDemandCard demand={{ ...demand, body: '', voice: '' }} name="菊花梨" ownerLabel="小满" statusLabel="我能提供" onOpen={() => {}} />);
  expect(screen.getByText('小满')).toBeTruthy();
  expect(screen.queryByText('小满 · 已收 0/2')).toBeNull();
  expect(screen.getAllByText('我能提供')).toHaveLength(1);
  expect(screen.queryByText(/已收/)).toBeNull();
  expect(screen.queryByText(/性别|不作为条件|不挑体型/)).toBeNull();
});

test('与竖屏精灵卡同款排布：性格与奖牌在通栏头部、头像居中、状态条在最底（2026-12-08 标注）', () => {
  render(<EggDemandCard demand={demand} name="菊花梨" statusLabel="有匹配" onOpen={() => {}} />);
  const card = screen.getByRole('button');
  const header = card.querySelector('header');
  expect(header).toBeTruthy();
  expect(within(header as HTMLElement).getByText('固执 / 保守')).toBeTruthy();
  expect(within(header as HTMLElement).getByAltText('大块头')).toBeTruthy();
  expect(within(header as HTMLElement).getByAltText('婉转声')).toBeTruthy();
  // 头像 58（与背包竖屏卡同尺寸）
  const avatar = card.querySelector('[data-testid="pet-avatar"], img');
  expect(avatar).toBeTruthy();
  // 状态条是最后一块，卡高由内容撑开，不写死高度
  expect(card.lastElementChild).toHaveTextContent('有匹配');
  expect(card.className).not.toMatch(/\bh-\[?\d/);
});
