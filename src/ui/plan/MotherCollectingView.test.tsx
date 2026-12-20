import { render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MotherCollectingView } from './MotherCollectingView';

vi.mock('../motherPlanStore', () => ({
  useMotherPlan: () => ['egg:3227'],
}));

const groups = [{
  chainKey: 'egg:3227',
  eggGameId: 3227,
  collected: false,
  quality: false,
  motherClass: null,
  formLabel: '菊花梨',
  number: '027',
  eggGroups: [2],
  memberIndexes: [],
}];

const renderView = (onNavigate = vi.fn()) =>
  render(
    <MotherCollectingView
      motherGroups={groups}
      missingNaturesByEgg={new Map([[3227, ['固执']]])}
      eggGroupNames={{ 2: '植物组' }}
      targetBody="大块头"
      targetVoice="+100"
      mode="perfect"
      onNavigate={onNavigate}
    />,
  );

test('收集中使用四列母本卡，不按蛋组聚合；小组下线后没有「小组求蛋」弹层', () => {
  renderView();
  const list = screen.getByTestId('mother-collecting-cards');
  expect(list).toHaveClass('grid-cols-4');
  expect(list).toHaveAttribute('data-stagger-grid');
  expect(screen.queryByTestId('mother-chain-group-2')).toBeNull();
  // 本机计划状态，不再有按小组的需求状态
  expect(screen.getByText('已计划')).toBeTruthy();
  // 点卡片不再弹「小组求蛋」
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('heading', { name: '小组求蛋' })).toBeNull();
  expect(document.body.textContent).not.toContain('小组');
});

test('收集中卡整卡白底，底条按状态上色（不再一律天蓝）', () => {
  renderView();
  const card = screen.getByTestId('mother-collecting-card');
  // testId 落在卡片本体（article）上
  expect(card.tagName).toBe('ARTICLE');
  expect(card.className).toContain('bg-white');
  expect(card.className).not.toContain('bg-sky-50');
  // 本机计划 = 灰底条（底条颜色是状态通道，整卡底色不再是）
  const footer = within(card).getByTestId('pet-card-footer');
  expect(footer.firstElementChild!.className).toContain('bg-slate-100');
});

test('状态快速筛选只剩状态条，带数字；小组筛选条已删除', () => {
  renderView();
  expect(screen.queryByTestId('mother-collecting-groups')).toBeNull();
  const statusBar = screen.getByTestId('mother-collecting-status');
  expect(within(statusBar).getByTestId('collecting-status-all')).toHaveTextContent('全部 1');
  expect(within(statusBar).getByTestId('collecting-status-planned')).toHaveTextContent('已计划 1');
});
