import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { ProfileHome } from './ProfileHome';
import { makeCtx, sampleSnapshot } from './testContext';
import type { ProfilePageContext } from './types';

/**
 * AC-50（2026-11-29 用户反馈；A=审核方写）
 *
 * 用户原话：「单次采集点击后，下面的采集历史的收起键是单独的一个卡片，不太合理，
 * 放入采集历史卡片的右上角」
 *
 * 期望：任一面板展开后，「收起」必须在**该面板卡片内部**（标题行右侧），
 * 不许单独占一张卡。
 */
afterEach(cleanup);

function s1(): ProfilePageContext {
  return makeCtx({
    loaded: true,
    snapshots: [sampleSnapshot({ accountName: '大号' })],
    accountId: 'acc-1',
    accountName: '测试甲',
    avatar: null,
    avatarNotice: null,
    todos: { loaded: true, known: true, nearbyTargets: 0 },
  });
}

describe('AC-50 收起键在展开面板内部', () => {
  test('AC-50 [S1] 展开采集历史后，收起键在历史面板内部', () => {
    render(<ProfileHome ctx={s1()} />);
    fireEvent.click(screen.getByTestId('profile-collect-history'));

    const panel = screen.getByTestId('profile-collect-inline-panel');
    const collapse = screen.getByTestId('profile-inline-collapse');
    expect(panel.contains(collapse)).toBe(true);
  });

  test('AC-50 [S1] 展开单次采集后，收起键在采集面板内部', () => {
    render(<ProfileHome ctx={s1()} />);
    fireEvent.click(screen.getByTestId('profile-collect-single'));

    const panel = screen.getByTestId('profile-collect-inline-panel');
    const collapse = screen.getByTestId('profile-inline-collapse');
    expect(panel.contains(collapse)).toBe(true);
  });
});
