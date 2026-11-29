/**
 * 展开面板标题行右侧的「收起」小号 ghost 按钮（AC-50，2026-11-29 用户反馈）。
 *
 * 用户原话：单次采集点开后，下面的采集历史「收起」是单独的一张卡，不合理，
 * 应该放进采集历史卡片自己的右上角。四个展开面板（采集历史 / 附近筛选摘要 /
 * 单次采集进度 / 持续采集实时）共用这个按钮：同一时间只展开一个面板，
 * 所以四个面板用同一个 `data-testid="profile-inline-collapse"`。
 *
 * 样式对齐原型 `.btn.sm.ghost`：24px 高、11px 字、细边框、弱化文字色。
 */

export const PANEL_COLLAPSE_TESTID = 'profile-inline-collapse';

export interface PanelCollapseButtonProps {
  onClick: () => void;
  /** 额外样式；默认已经是最小 ghost 按钮 */
  className?: string;
}

export function PanelCollapseButton({ onClick, className = '' }: PanelCollapseButtonProps) {
  return (
    <button
      type="button"
      data-testid={PANEL_COLLAPSE_TESTID}
      onClick={onClick}
      className={`inline-flex min-h-6 shrink-0 items-center justify-center rounded-chip border border-line bg-surface px-2 text-caption font-medium text-ink-muted transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      收起
    </button>
  );
}
