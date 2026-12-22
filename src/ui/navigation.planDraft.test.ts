import { describe, expect, test } from 'vitest';
import {
  initialNavigation,
  planOpenPending,
  resolveNavigation,
  type AppNavigation,
} from './navigation';

/** M3（T-20261223-03）：「发布想收」→ 换蛋 · 计划收集的导航意图（一次性消费）。 */

const fromProfile = (): AppNavigation => initialNavigation('profile', null);

describe('open-plan-draft：切到换蛋页并请求打开计划收集的新需求编辑器', () => {
  test('open-plan-draft 切到 groups、清 marketView、递增 planOpenRevision；待消费=true', () => {
    const nav = resolveNavigation(fromProfile(), { type: 'open-plan-draft' });
    expect(nav.page).toBe('groups');
    expect(nav.marketView).toBeNull();
    expect(nav.planOpenRevision).toBe(1);
    expect(planOpenPending(nav)).toBe(true);
  });

  test('消费后不再 pending；重复点击再递增；晚到的旧消费不清掉新请求', () => {
    const first = resolveNavigation(fromProfile(), { type: 'open-plan-draft' });
    const consumed = resolveNavigation(first, { type: 'consume-plan-open', revision: first.planOpenRevision });
    expect(planOpenPending(consumed)).toBe(false);
    const second = resolveNavigation(consumed, { type: 'open-plan-draft' });
    expect(second.planOpenRevision).toBe(2);
    expect(planOpenPending(second)).toBe(true);
    const stale = resolveNavigation(second, { type: 'consume-plan-open', revision: 1 });
    expect(planOpenPending(stale)).toBe(true);
    expect(resolveNavigation(stale, { type: 'consume-plan-open', revision: 2 }).consumedPlanOpenRevision).toBe(2);
  });

  test('普通切页签不打开计划收集编辑器（planOpenPending 保持 false）', () => {
    const nav = resolveNavigation(fromProfile(), { type: 'tab', page: 'groups' });
    expect(planOpenPending(nav)).toBe(false);
    expect(nav.planOpenRevision).toBe(0);
  });
});
