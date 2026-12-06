import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { TabNav } from './TabNav';
import { publishPlanAlertBadge } from './plan/planAlertsStore';

afterEach(() => {
  publishPlanAlertBadge(0);
  cleanup();
});

test('底部恢复 5 个页签：看板 / 家园 / 收集 / 换蛋 / 我的', () => {
  render(<TabNav active="groups" onChange={() => undefined} />);
  const nav = screen.getByRole('navigation');
  expect(within(nav).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
    '看板',
    '家园',
    '收集',
    '换蛋',
    '我的',
  ]);
  expect(screen.queryByRole('button', { name: '集市' })).toBeNull();
});

test('换蛋的红点与标签同一行：按钮不换行、徽标不压缩', () => {
  publishPlanAlertBadge(3);
  render(<TabNav active="groups" onChange={() => undefined} />);
  const button = screen.getByRole('button', { name: /换蛋/ });
  expect(button).toHaveClass('whitespace-nowrap');
  const badge = within(button).getByTestId('tab-badge-groups');
  expect(badge).toHaveTextContent('3');
  expect(badge).toHaveClass('shrink-0');
  // 标签与徽标在同一个 flex 行里（不是被挤到第二行的块级兄弟）
  const row = button.querySelector('span.flex');
  expect(row).not.toBeNull();
  expect(row).toContainElement(badge);
  expect(row).toHaveTextContent(/换蛋\s*3/);
});
