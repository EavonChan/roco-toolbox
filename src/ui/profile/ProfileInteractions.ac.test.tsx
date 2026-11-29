import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { ProfileHome } from './ProfileHome';
import { makeCtx, sampleSnapshot } from './testContext';
import type { ProfilePageContext } from './types';

/**
 * AC-39 ~ AC-45（2026-11-29 第三轮，用户实测反馈；A=审核方写）
 *
 * 期望**全部来自**：
 * - `docs/验收/我的页-复刻清单-2026-11-29.md`（逐条清单）
 * - `docs/preview/我的页-仿真v2-可标注-2026-11-29.html`（原型：`FORMS.sync` / `FORMS.switch` /
 *   `FORMS.roles` / `startSingle` / `startLive` / `liveHTML`）
 *
 * 不看实现。实现方不得修改本文件。
 */
afterEach(cleanup);

function s1(): ProfilePageContext {
  return makeCtx({
    loaded: true,
    snapshots: [sampleSnapshot({ accountName: '大号' }), sampleSnapshot({ accountName: '小号' })],
    accountId: 'acc-1',
    accountName: '测试甲',
    avatar: null,
    avatarNotice: null,
    todos: { loaded: true, known: true, nearbyTargets: 2 },
  });
}

/** 身份卡动作面板内可见文本行 */
function panelLines(action: '同步' | '切换账号' | RegExp): string[] {
  const btn = screen.getByRole('button', { name: action });
  fireEvent.click(btn);
  const panel = document.querySelector('[data-section="identity"]') as HTMLElement;
  return (panel?.innerText ?? panel?.textContent ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

describe('AC-39 同步面板 = 原型 FORMS.sync（四行清单）', () => {
  test('AC-39 [S1] 同步面板有四行清单：账号与角色 / 目标与筛选 / 悬浮窗设置 / 本机快照', () => {
    render(<ProfileHome ctx={s1()} />);
    const text = panelLines('同步').join(' | ');
    expect(text).toContain('同步');
    expect(text).toContain('账号与角色');
    expect(text).toContain('目标与筛选');
    expect(text).toContain('悬浮窗设置');
    expect(text).toContain('本机快照');
    // 原型里每一行都有已同步/待同步 chip
    expect(/已同步|待同步/.test(text)).toBe(true);
    // 原型没有「已登录 · 云端版本 …」这类独立行
    expect(text).not.toContain('云端版本');
  });
});

describe('AC-43 切换账号面板 = 原型 FORMS.switch', () => {
  test('AC-43 [S1] 切换账号面板是账号列表 + 退出登录，不是三行摘要', () => {
    render(<ProfileHome ctx={s1()} />);
    const lines = panelLines('切换账号');
    const text = lines.join(' | ');
    expect(text).toContain('切换账号');
    expect(text).toContain('退出登录');
    // 每个账号一行，带角色数
    expect(/个角色/.test(text)).toBe(true);
  });
});

describe('AC-44 两个面板结构同构（行高一致的前提）', () => {
  test('AC-44 [S1] 同步与切换都不是「三行摘要卡」，都不含云端版本行', () => {
    render(<ProfileHome ctx={s1()} />);
    const sync = panelLines('同步').join(' | ');
    cleanup();
    render(<ProfileHome ctx={s1()} />);
    const sw = panelLines('切换账号').join(' | ');
    for (const t of [sync, sw]) {
      expect(t).not.toContain('已登录 · 云端版本');
    }
  });
});

describe('AC-40 点角色 chip → 我的角色面板（含 UID / Lv / 备注 / 删除）', () => {
  test('AC-40 [S1] 点角色 chip 展开角色面板，能看到 UID 与备注/删除', () => {
    render(<ProfileHome ctx={s1()} />);
    const chips = screen.getAllByTestId('profile-role-chip');
    expect(chips.length).toBeGreaterThan(0);
    fireEvent.click(chips[0]);
    const identity = document.querySelector('[data-section="identity"]')?.textContent ?? '';
    expect(identity).toContain('我的角色');
    expect(identity).toContain('UID');
    expect(identity).toContain('删除');
  });
});

describe('AC-41 单次采集 = 原型 startSingle（进度面板，不跳页）', () => {
  test('AC-41 [S1] 点「单次采集」后按钮变「采集中…」并出现进度/阶段检查', () => {
    const onNavigate = viFn();
    const ctx = { ...s1(), onNavigate };
    render(<ProfileHome ctx={ctx} />);

    fireEvent.click(screen.getByTestId('profile-collect-single'));

    const text = document.body.textContent ?? '';
    expect(text).toContain('采集中');
    // 原型四阶段之一
    expect(/采集数据|保存到本机|导入解析|私有同步/.test(text)).toBe(true);
    expect(onNavigate).not.toHaveBeenCalled();
  });
});

describe('AC-42 持续采集 = 原型 startLive（就地实时面板，不跳页）', () => {
  test('AC-42 [S1] 点「持续采集」后出现「持续采集中」与 MiB，且不跳页', () => {
    const onNavigate = viFn();
    const ctx = { ...s1(), onNavigate };
    render(<ProfileHome ctx={ctx} />);

    fireEvent.click(screen.getByTestId('profile-collect-live'));

    const text = document.body.textContent ?? '';
    expect(text).toContain('持续采集中');
    expect(text).toContain('MiB');
    expect(text).toContain('停止');
    expect(onNavigate).not.toHaveBeenCalled();
  });
});

/** 极简 vi.fn 替身，避免为了一个断言引入额外 import 语法 */
function viFn() {
  const fn = (...args: unknown[]) => {
    (fn as unknown as { calls: unknown[][] }).calls.push(args);
    return undefined;
  };
  (fn as unknown as { calls: unknown[][] }).calls = [];
  return fn as unknown as (...args: unknown[]) => never;
}
