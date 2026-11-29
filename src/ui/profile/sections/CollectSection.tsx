import type { MouseEvent } from 'react';
import { Card } from '../../kit';
import { NativeCollectorPanel } from '../../NativeCollectorPanel';
import { useCollectCompletion } from '../useCollectCompletion';
import type { SectionProps } from '../types';

/** 成功 / 失败时盖住面板自带标题行与状态行，卡头由本区块统一画（chip 与标题同一行）。 */
const HIDE_PANEL_HEADER =
  '[&_h2]:hidden [&_[data-testid=native-collector-status]]:hidden [&_[data-testid=native-collector-help]]:hidden';

/**
 * 本机采集面板（2026-11-28 UX1 方案 A；2026-11-29 Phase 1.5 收进采集卡）。
 *
 * Phase 1.5 起：它不再是一张独立的「本机采集」卡（原型里没有），而是采集卡
 * 「单次采集」就地展开的内容（采集能力留在采集卡）。卡面只留状态 + 一条动作 + 一行文件数；
 * 说明与设置收进 `?`；边界与错误（没有采集桥 / 系统过低 / 桥报错）由
 * NativeCollectorPanel 自己始终展示，不藏在 `?` 里。
 *
 * 追加一次性完成态（AV2）：自动导入结束后卡头 chip 变「已导入」，卡内一条 `role="status"`
 * 成功条；点 × / 再点开始采集 / 离开「我的」后不再出现。失败换成琥珀条 + 重试，
 * 手动停止（没有 completion）不显示任何完成条。
 */
export function CollectSection({ ctx }: SectionProps) {
  const completion = useCollectCompletion();
  const suffix = [completion.at, completion.detail].filter(Boolean).join(' · ');

  /** 完成态还挂着时点面板里的「采集并导入」：先消费掉这次的完成条，再让面板起采集。 */
  const consumeOnStart = (event: MouseEvent<HTMLDivElement>) => {
    if (!completion.show) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-testid="native-collector-start"]')) completion.consume();
  };

  const panel = <NativeCollectorPanel />;

  const bars = (
    <>
      {completion.success ? (
        <div
          role="status"
          data-testid="profile-collect-complete"
          className="flex flex-wrap items-center gap-x-s2 gap-y-s1 rounded-tile border border-accent-line bg-accent-soft px-s3 py-s2"
        >
          <span className="min-w-0 flex-1 whitespace-nowrap text-caption font-semibold text-accent-strong">
            {'✓ 已采集并导入'}
            {suffix ? ` · ${suffix}` : ''}
          </span>
          <button
            type="button"
            onClick={ctx.onGoDashboard}
            data-testid="profile-collect-complete-dashboard"
            className="min-h-8 shrink-0 rounded-tile px-s2 text-meta font-medium text-accent-strong transition-colors active:bg-surface-sunken"
          >
            看看板
          </button>
          <button
            type="button"
            aria-label="关闭完成提示"
            onClick={completion.dismiss}
            data-testid="profile-collect-complete-dismiss"
            className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full text-meta text-ink-muted transition-colors active:bg-surface-sunken"
          >
            ×
          </button>
        </div>
      ) : null}
      {completion.failed ? (
        <div
          role="status"
          data-testid="profile-collect-import-failed"
          className="flex flex-wrap items-center gap-x-s2 gap-y-s1 rounded-tile border border-warn-line bg-warn-soft px-s3 py-s2"
        >
          <span className="min-w-0 flex-1 text-caption font-medium text-warn">
            {'已停止，但导入失败'}
            {completion.error ? ` · ${completion.error}` : ''}
          </span>
          <button
            type="button"
            onClick={completion.retry}
            data-testid="profile-collect-retry"
            className="min-h-8 shrink-0 rounded-tile px-s2 text-meta font-medium text-warn transition-colors active:bg-surface-sunken"
          >
            重试
          </button>
          <button
            type="button"
            aria-label="关闭导入失败提示"
            onClick={completion.dismiss}
            data-testid="profile-collect-failed-dismiss"
            className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full text-meta text-warn transition-colors active:bg-surface-sunken"
          >
            ×
          </button>
        </div>
      ) : null}
    </>
  );

  return (
    <div data-section="collect" data-testid="profile-collect" data-tour="profile-sync">
      {completion.show ? (
        <Card
          testId="profile-collect-complete-card"
          title="本机采集"
          action={
            <span
              data-testid="profile-collect-state"
              className={
                completion.success
                  ? 'rounded-chip border border-accent-line bg-accent-soft px-s2 py-s1 text-meta font-medium text-accent-strong'
                  : 'rounded-chip border border-warn-line bg-warn-soft px-s2 py-s1 text-meta font-medium text-warn'
              }
            >
              {completion.success ? '已导入' : '导入失败'}
            </span>
          }
        >
          <div onClickCapture={consumeOnStart} className={HIDE_PANEL_HEADER}>
            {bars}
            {panel}
          </div>
        </Card>
      ) : (
        // 没有完成态时不套第二层卡：采集面板自己就是一张卡，避免卡里套卡
        <div data-testid="profile-collect-complete-card" onClickCapture={consumeOnStart}>
          {bars}
          {panel}
        </div>
      )}
    </div>
  );
}
