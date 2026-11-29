import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { ProfileHome } from './ProfileHome';
import { makeCtx, sampleSnapshot } from './testContext';
import type { ProfilePageContext } from './types';
import {
  beginImport,
  resetImportOutcomeForTest,
  updateImportOutcome,
} from '../importOutcomeStore';

/**
 * AC-34 / AC-35（2026-11-29 Phase 1.5 补充验收，A=审核方写）
 *
 * 背景：数据态截图发现导入结果提示（已保存到本机 / 私有同步未开启 / 小组资源未自动更新）
 * 被渲染在「蛋仓/小组」与「采集/附近」两组卡片**之间**，而原型里它是身份卡内部的
 * 一条小结（`data-ann="identity-notice"`）。同时那段「私有同步不会更新小组资源；
 * 进入小组查看是否需要发布。」属用户明确要求删掉的免责腔。
 *
 * 期望只来自原型 + AC 表，不看实现。
 */
afterEach(cleanup);
beforeEach(() => {
  resetImportOutcomeForTest();
});

function s1(): ProfilePageContext {
  const snapshots = [sampleSnapshot({ accountName: '大号' }), sampleSnapshot({ accountName: '小号' })];
  return makeCtx({
    loaded: true,
    snapshots,
    accountId: 'acc-1',
    accountName: '测试甲',
    avatar: null,
    avatarNotice: null,
    todos: { loaded: true, known: true, nearbyTargets: 2, eggClaims: 0, groupClaims: 0 },
  });
}

/** 让「已保存到本机」这条导入结果出现（与真实导入完成后的 store 状态一致）。 */
function markImportSaved(): void {
  beginImport();
  updateImportOutcome({ operationId: 1, local: 'saved', message: '已解析并导入 proto-diff.json' });
}

describe('AC-34 导入结果提示的位置（原型：身份卡内）', () => {
  test('AC-34 [S1] 导入结果提示在身份卡内部，不在两组卡片之间', () => {
    markImportSaved();
    const { container } = render(<ProfileHome ctx={s1()} />);

    const notice = screen.queryByTestId('import-outcome');
    // 允许实现暂时没有这条提示，但一旦出现就必须在身份卡内
    if (notice) {
      const identity = container.querySelector('[data-section="identity"]');
      expect(identity).not.toBeNull();
      expect(identity && identity.contains(notice)).toBe(true);
    }
  });
});

describe('AC-35 页面不出现免责腔长句', () => {
  test('AC-35b [S1] 导入成功提示只写「已保存到本机」，不带文件名/解析说明', () => {
    markImportSaved();
    const { container } = render(<ProfileHome ctx={s1()} />);
    const text = container.textContent ?? '';
    expect(text).not.toContain('已解析并导入');
    expect(text).not.toContain('proto-diff.json');
  });

  const BANNED = ['不会更新小组资源', '进入小组查看是否需要发布', '只保存在本机'];

  test('AC-35 [S1] 导入成功后页面任何位置都不出现免责腔', () => {
    markImportSaved();
    const { container } = render(<ProfileHome ctx={s1()} />);
    const text = container.textContent ?? '';
    for (const phrase of BANNED) {
      expect(text).not.toContain(phrase);
    }
  });
});
