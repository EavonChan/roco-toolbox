import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { ImportAdditionCard } from './ImportAdditionCard';
import { getCollapsedResult, toggleCollapsedResult } from './additionCardStore';
import { resetLastImportForTest, setLastImportResult } from '../storage/lastImportStore';
import type { AccountImportResult } from '../domain/importDiff';

const results: AccountImportResult[] = [
  { accountName: '测试甲', accountKey: 'uid:1', isFirstImport: false, studs: [], mothers: [] },
];

afterEach(() => {
  cleanup();
  const collapsed = getCollapsedResult();
  if (collapsed) toggleCollapsedResult(collapsed);
  resetLastImportForTest();
});

test('本次新增折叠走 roco-collapse-body：常驻 DOM，data-open / aria-hidden 随开合切换', () => {
  setLastImportResult(results);
  render(<ImportAdditionCard />);
  const empty = screen.getByTestId('import-result-empty');
  const body = empty.parentElement!;
  expect(body).toHaveClass('roco-collapse-body');
  expect(body).toHaveAttribute('data-open', 'true');
  expect(body).toHaveAttribute('aria-hidden', 'false');
  const dismiss = screen.getByTestId('import-result-dismiss');
  expect(dismiss).toHaveAttribute('aria-expanded', 'true');

  fireEvent.click(dismiss);
  // 收起不是卸载：同一节点留着，由 clip-path / visibility 过渡表达收起
  expect(screen.getByTestId('import-result-empty')).toBe(empty);
  expect(body).toHaveAttribute('data-open', 'false');
  expect(body).toHaveAttribute('aria-hidden', 'true');
  expect(dismiss).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(dismiss);
  expect(body).toHaveAttribute('data-open', 'true');
  expect(body).toHaveAttribute('aria-hidden', 'false');
});
