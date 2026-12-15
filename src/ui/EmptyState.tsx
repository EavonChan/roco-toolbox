/**
 * 无数据时的统一空态。
 *
 * 2026-11-28 CLEAN2：文件导入删除后，空态只指向「采集 / 登录同步」这两条真实路径，
 * 不再让用户去找不存在的「导入数据」按钮。
 */
import { Button } from './primitives/Button';
import { StateNotice } from './primitives/StateNotice';

export interface EmptyStateProps {
  /** 跳到「我的 · 采集与同步」；不给时只显示文案（用于无法导航的场景） */
  onGoImport?: () => void;
  /** 按钮文案；默认「去采集 / 同步」，其它页面可覆盖（EC1d：种公页 / 换蛋页） */
  actionLabel?: string;
}

export function EmptyState({ onGoImport, actionLabel = '去采集 / 同步' }: EmptyStateProps = {}) {
  // EC1c（2026-12-15）：按用户「移除文案和标题」只留按钮；testId 锚点保留供页面测试定位。
  return (
    <StateNotice
      kind="empty-data"
      layout="stacked-center"
      testId="empty-state"
      action={
        onGoImport ? (
          <Button
            onClick={onGoImport}
            data-testid="empty-go-import"
            className="min-h-[44px] min-w-[44px]"
            style={{ backgroundColor: 'var(--color-accent-strong)' }}
          >
            {actionLabel}
          </Button>
        ) : undefined
      }
    />
  );
}
