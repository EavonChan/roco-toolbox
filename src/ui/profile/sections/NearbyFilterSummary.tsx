import { useBattleTarget } from '../../../collector/battleTargetStore';
import { useNearbyFilter } from '../../../nearby/nearbyFilterStore';
import { Button } from '../../primitives/Button';
import { Card, Row } from '../../kit';
import { PanelCollapseButton } from './PanelCollapseButton';

/**
 * 附近筛选摘要（2026-11-29，「我的」页 Phase 1）。
 *
 * 只读附近页已有的两份 store（范围 + 战斗目标），**不在本页重做编辑器**：
 * 三行事实 + 一个「去附近页调整」的出口。目标只列值，不写维度标签；
 * 页面用「目标」，不出现「蹲守」。
 */
export interface NearbyFilterSummaryProps {
  /** 附近目标名单里的数量（= 本机目标数） */
  targets: number;
  onGoNearby: () => void;
  /** 标题行右侧的「收起」；不传就不画（组件单测直接渲染时用） */
  onCollapse?: () => void;
  testId?: string;
}

const BODY_LABEL: Record<'big' | 'small', string> = { big: '大块头', small: '小不点' };

export function NearbyFilterSummary({
  targets,
  onGoNearby,
  onCollapse,
  testId = 'profile-nearby-summary',
}: NearbyFilterSummaryProps) {
  const range = useNearbyFilter();
  const target = useBattleTarget();

  const rangeText =
    range === 'target'
      ? `目标档 · 目标 ${targets} 只`
      : range === 'rare'
        ? '稀有 · 稀有优先'
        : '全部 · 稀有优先';

  const targetValues = [
    ...target.natures,
    ...target.bodies.map((body) => BODY_LABEL[body]),
    ...target.voices,
    target.gender,
  ].filter((value) => value !== '');
  const targetText = targetValues.length > 0 ? targetValues.join(' · ') : '未设置';

  return (
    <Card testId={testId}>
      <div className="flex items-center justify-between gap-s2">
        <h3 className="text-body font-semibold text-ink-strong">附近筛选（来自附近页）</h3>
        {onCollapse ? <PanelCollapseButton onClick={onCollapse} /> : null}
      </div>
      <div className="mt-s1 divide-y divide-line">
        <Row testId="profile-nearby-range" primary="范围" value={rangeText} />
        <Row testId="profile-nearby-target" primary="目标" value={targetText} />
        <Row
          testId="profile-nearby-mode"
          primary="满足方式"
          value={target.mode === 'all' ? '全部满足' : '满足任一'}
        />
      </div>
      <Button
        size="sm"
        variant="secondary"
        className="mt-s2 w-full"
        data-testid="profile-nearby-summary-goto"
        onClick={onGoNearby}
      >
        去附近页调整
      </Button>
    </Card>
  );
}
