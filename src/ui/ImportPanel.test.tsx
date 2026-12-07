import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { ImportPanel } from './ImportPanel';

/**
 * 2026-12-07 用户批注 3/4：导出不再收在「更多（导出）▼」里——
 * 去掉折叠外壳，二级卡片（导出按钮 + 备份说明）直接展示。
 */
afterEach(cleanup);

describe('导出与数据来源', () => {
  test('没有「更多（导出）」折叠按钮，导出按钮直接可见', () => {
    render(<ImportPanel />);

    expect(screen.queryByTestId('import-more-toggle')).toBeNull();
    expect(screen.queryByText(/更多（导出）/)).toBeNull();
    expect(screen.getByTestId('export-button')).toBeVisible();
  });

  test('导出按钮与备份说明在同一张二级卡片里（不再有外层折叠壳）', () => {
    render(<ImportPanel />);

    const card = screen.getByTestId('import-more');
    expect(card).toContainElement(screen.getByTestId('export-button'));
    expect(card).toHaveTextContent('导出只用于离线备份 / 排障');
  });
});
