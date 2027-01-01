export interface SubpageHeaderProps {
  title: string;
  onBack: () => void;
  backLabel?: string;
  backTestId?: string;
  testId?: string;
  maxWidthClass?: string;
}

/**
 * 独立全屏二级页的唯一清爽返回顶栏（方案 A）：
 * 用 `<header data-mat="appbar">` 而非 `div.sticky.top-0`，避免横屏主导航的左栏 CSS 规则误命中；
 * 仅保留左侧返回与页标题，确保每页有且只有 1 层返回栏。
 */
export function SubpageHeader({
  title,
  onBack,
  backLabel = '← 返回首页',
  backTestId,
  testId = 'subpage-header',
  maxWidthClass = 'max-w-2xl',
}: SubpageHeaderProps) {
  return (
    <header
      data-mat="appbar"
      data-testid={testId}
      // 独立二级页不再盖住「小布助手」通栏：返回栏吸附在 47px 通栏正下方。
      className="sticky top-[47px] z-30 border-b border-line-soft bg-surface/95 backdrop-blur-md"
    >
      <div className={`mx-auto flex ${maxWidthClass} items-center gap-2 px-3 py-1.5`}>
        <button
          type="button"
          onClick={onBack}
          data-testid={backTestId}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl px-2 text-body font-medium text-accent-strong transition-colors active:bg-surface-sunken"
        >
          {backLabel}
        </button>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-strong">
          {title}
        </h2>
      </div>
    </header>
  );
}
