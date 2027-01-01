import { useBattleTarget } from '../../../collector/battleTargetStore';
import { species } from '../../../data/catalog';
import { useNearbyFilter } from '../../../nearby/nearbyFilterStore';
import { useNearbyTargets } from '../../../nearby/nearbyTargetStore';
import { Button } from '../../primitives/Button';
import { Card, Row } from '../../kit';
import { PanelCollapseButton } from './PanelCollapseButton';

/**
 * 遇敌提醒筛选摘要（2026-11-29 起；2027-01-01 二期统一提醒目标）：
 *
 * 只读附近页已有的两份 store（名单 + 属性条件），**不在本页重做编辑器**：
 * 名称直白写出当前显示范围，并说明可随时在附近页修改。
 * - 范围不再用易与看板混淆的「目标档」称呼，改为「全部精灵（稀有优先）」/
 *   「仅看稀有」/「仅看指定精灵（N 只）」；只选 1–2 只时直接列精灵名；
 * - 属性条件只列值，不写维度标签；
 * - 「修改提醒筛选」回到附近页统一抽屉。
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
const SPECIES_NAME = new Map(species.map((entry) => [entry.gameId, entry.name]));

export function NearbyFilterSummary({
  targets,
  onGoNearby,
  onCollapse,
  testId = 'profile-nearby-summary',
}: NearbyFilterSummaryProps) {
  const range = useNearbyFilter();
  const target = useBattleTarget();
  const targetIds = useNearbyTargets();

  const targetNames = targetIds.map((gameId) => SPECIES_NAME.get(gameId) ?? `#${gameId}`);
  const rangeText =
    range === 'target'
      ? targets <= 0
        ? '仅看指定精灵'
        : targets <= 2 && targetNames.length === targets
          ? `仅看指定精灵（${targetNames.join('、')}）`
          : `仅看指定精灵（${targets} 只）`
      : range === 'rare'
        ? '仅看稀有'
        : '全部精灵（稀有优先）';

  const speciesText =
    targetNames.length > 0
      ? targetNames.length <= 3
        ? targetNames.join('、')
        : `${targetNames.slice(0, 3).join('、')} 等 ${targetNames.length} 只`
      : targets > 0
        ? `${targets} 只`
        : '未指定';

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
        <h3 className="text-body font-semibold text-ink-strong">遇敌提醒筛选</h3>
        {onCollapse ? <PanelCollapseButton onClick={onCollapse} /> : null}
      </div>
      <p className="mt-s1 text-caption text-ink-muted">可在附近页随时修改，命中提醒目标时统一强提醒。</p>
      <div className="mt-s1 divide-y divide-line">
        <Row testId="profile-nearby-range" primary="显示范围" value={rangeText} />
        <Row testId="profile-nearby-species" primary="精灵名单" value={speciesText} />
        <Row testId="profile-nearby-target" primary="属性条件" value={targetText} />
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
        修改提醒筛选
      </Button>
    </Card>
  );
}
