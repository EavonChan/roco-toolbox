import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { CollectSection } from './CollectSection';
import { makeCtx } from '../testContext';

afterEach(cleanup);

describe('本机采集面板（收在采集卡下）', () => {
  test('展开后有采集面板；文件导入入口不再出现', async () => {
    render(<CollectSection ctx={makeCtx()} />);

    expect(screen.getByTestId('profile-collect')).toBeTruthy();
    expect(screen.getByTestId('profile-collect-complete-card')).toBeTruthy();
    // 网页没有采集桥：边界直接可见（不藏在 ? 里）
    const fallback = await screen.findByTestId('native-collector-fallback');
    expect(fallback).toHaveTextContent('没有内置采集');
    // 文件导入 / 合并导入 / 导入历史入口已删除
    expect(screen.queryByTestId('import-button')).toBeNull();
    expect(screen.queryByTestId('import-input')).toBeNull();
    expect(screen.queryByTestId('import-more')).toBeNull();
  });

  test('断数据不炸：没有精灵/账号时仍渲染采集面板', async () => {
    render(<CollectSection ctx={makeCtx({ snapshots: [] })} />);
    expect(await screen.findByTestId('native-collector-fallback')).toBeTruthy();
  });
});
