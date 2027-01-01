import { useMemo, useState } from 'react';
import { track } from '../api/analytics';
import {
  isBattleTargetEmpty,
  setBattleTarget,
  useBattleTarget,
  type BattleTarget,
} from '../collector/battleTargetStore';
import { useCaptureFocus } from '../collector/captureFocusStore';
import { isDesktopOverlaySupported } from '../collector/desktopOverlay';
import { isDesktopShell } from '../collector/nativeCollector';
import { toggleRareAlert, useRareAlert } from '../collector/rareAlertStore';
import { eggGroupNames, species } from '../data/catalog';
import { setNearbyFilter, useNearbyFilter, type NearbyFilter } from '../nearby/nearbyFilterStore';
import {
  clearNearbyTargets,
  toggleNearbyTarget,
  useNearbyTargets,
} from '../nearby/nearbyTargetStore';
import { hasNearbyOverlayShell } from '../nearby/overlayBridge';
import { resolveDesktopOverlayPanels, resolveOverlayPanels } from '../nearby/overlayMode';
import {
  isLastEnabledNearbyOverlayPanel,
  setNearbyOverlayPanel,
  useNearbyOverlayPanelsManual,
} from '../nearby/overlayPanels';
import { InlineMultiSelect } from './primitives/InlineMultiSelect';
import { InlineSelect } from './primitives/InlineSelect';
import { ModalSurface } from './primitives/ModalSurface';
import { NatureMultiSelect } from './primitives/NatureMultiSelect';
import { SearchField } from './primitives/SearchField';
import { SegmentedControl } from './primitives/SegmentedControl';

const SPECIES_NAME = new Map(species.map((entry) => [entry.gameId, entry.name]));
const TARGET_SEARCH_LIMIT = 60;

export interface NearbySettingsSheetProps {
  open: boolean;
  onClose: () => void;
  /** 桌面小窗高级项：点击穿透 */
  desktopOverlayVisible?: boolean;
  overlayClickThrough?: boolean;
  onToggleClickThrough?: () => void;
}

/**
 * 统一「筛选与提醒」抽屉：
 * 把所有强提醒开关、跑图范围与蹲守名单、赛季奇遇战斗筛选条件、悬浮球/小窗展开设置
 * 全部收口到这一个抽屉内，主界面彻底清爽。
 */
export function NearbySettingsSheet({
  open,
  onClose,
  desktopOverlayVisible = false,
  overlayClickThrough = false,
  onToggleClickThrough,
}: NearbySettingsSheetProps) {
  const [targetQuery, setTargetQuery] = useState('');
  const rareAlert = useRareAlert();
  const filter = useNearbyFilter();
  const targets = useNearbyTargets();
  const battleTarget = useBattleTarget();
  const captureFocus = useCaptureFocus();
  const manualPanels = useNearbyOverlayPanelsManual();

  const desktop = isDesktopShell();
  const panels = desktop
    ? resolveDesktopOverlayPanels(manualPanels)
    : resolveOverlayPanels(captureFocus, manualPanels);
  const shellSupported = hasNearbyOverlayShell() || (desktop && isDesktopOverlaySupported());
  const battleSet = !isBattleTargetEmpty(battleTarget);

  const targetMatches = useMemo(() => {
    const keyword = targetQuery.trim();
    if (!keyword) return [];
    return species
      .filter((entry) => entry.name.includes(keyword) || (entry.officialName ?? '').includes(keyword))
      .slice(0, TARGET_SEARCH_LIMIT);
  }, [targetQuery]);

  return (
    <ModalSurface
      open={open}
      title="筛选与提醒"
      placement="sheet"
      size="lg"
      onClose={onClose}
      testId="nearby-settings-sheet"
      closeTestId="nearby-settings-close"
      footer={(
        <button
          type="button"
          onClick={onClose}
          data-testid="nearby-settings-done"
          className="min-h-[40px] w-full rounded-xl bg-accent text-sm font-semibold text-on-accent transition-opacity active:opacity-85"
        >
          完成
        </button>
      )}
    >
      <div className="space-y-4 px-4 py-3">
        {/* 1. 强提醒开关 */}
        <section className="rounded-2xl border border-line-soft bg-surface-sunken/60 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-body font-semibold text-ink-strong">稀有强提醒</h3>
              <p className="text-caption text-ink-muted">出现 ±100dB 或双牌稀有精灵时弹通知并震动</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={rareAlert}
              aria-label="稀有提醒"
              data-testid="nearby-alert-rare"
              onClick={() => toggleRareAlert()}
              className={`min-h-8 shrink-0 rounded-full border px-3 text-caption font-semibold transition-colors ${
                rareAlert
                  ? 'border-accent-line bg-accent-soft text-accent-strong'
                  : 'border-line bg-surface text-ink-muted'
              }`}
            >
              {rareAlert ? '已开启' : '已关闭'}
            </button>
          </div>
        </section>

        {/* 2. 跑图范围与蹲守名单 */}
        <section
          className="space-y-2.5 rounded-2xl border border-line-soft bg-surface-sunken/60 p-3"
          data-tour="nearby-filters"
          data-testid="nearby-settings-radar"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-body font-semibold text-ink-strong">跑图范围与蹲守名单</h3>
            {targets.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  clearNearbyTargets();
                  if (filter === 'target') setNearbyFilter('all');
                }}
                data-testid="nearby-target-clear-all"
                className="text-caption font-medium text-ink-muted transition-colors active:text-ink"
              >
                清空名单
              </button>
            ) : null}
          </div>

          <SegmentedControl
            label="筛选附近精灵"
            value={filter}
            options={[
              { value: 'all', label: '全部' },
              { value: 'rare', label: '仅稀有' },
              { value: 'target', label: targets.length > 0 ? `蹲守 · ${targets.length}` : '蹲守目标' },
            ]}
            onValueChange={(value) => {
              if (value === 'target' && targets.length === 0) return;
              setNearbyFilter(value as NearbyFilter);
            }}
            optionTestId={(value) => `nearby-filter-${value}`}
          />

          <SearchField
            label="搜索蹲守精灵"
            value={targetQuery}
            onValueChange={setTargetQuery}
            placeholder="输入精灵名添加到蹲守名单…"
            testId="nearby-target-search"
          />

          {targets.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="nearby-target-selected">
              {targets.map((gameId) => (
                <button
                  key={gameId}
                  type="button"
                  onClick={() => toggleNearbyTarget(gameId)}
                  aria-label={`移除 ${SPECIES_NAME.get(gameId) ?? gameId}`}
                  className="inline-flex items-center gap-1 rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-caption font-medium text-accent-strong"
                >
                  <span>{SPECIES_NAME.get(gameId) ?? `#${gameId}`}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          ) : null}

          {targetQuery.trim() !== '' ? (
            <div className="max-h-44 divide-y divide-line-soft overflow-y-auto rounded-xl border border-line-soft bg-surface px-2.5">
              {targetMatches.length === 0 ? (
                <p className="py-4 text-center text-caption text-ink-muted">没有匹配的精灵，换个关键词试试</p>
              ) : (
                targetMatches.map((entry) => {
                  const on = targets.includes(entry.gameId);
                  return (
                    <button
                      key={entry.gameId}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        track('nearby_alert_action', { action: 'manage_targets' });
                        toggleNearbyTarget(entry.gameId);
                        if (!on && targets.length === 0) setNearbyFilter('target');
                      }}
                      data-testid={`nearby-target-option-${entry.gameId}`}
                      className="flex min-h-[40px] w-full items-center gap-2.5 py-1.5 text-left"
                    >
                      <span
                        aria-hidden="true"
                        className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border text-[11px] leading-none ${
                          on
                            ? 'border-accent bg-accent text-on-accent'
                            : 'border-line-strong text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                      <span className="text-body font-medium text-ink-strong">{entry.name}</span>
                      <span className="text-caption text-ink-muted">
                        {entry.eggGroups.length > 0 ? eggGroupNames[entry.eggGroups[0]!] ?? '' : ''}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </section>

        {/* 3. 赛季奇遇战斗目标筛选 */}
        <section
          className="space-y-2.5 rounded-2xl border border-line-soft bg-surface-sunken/60 p-3"
          data-testid="battle-target-editor"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-body font-semibold text-ink-strong">赛季奇遇筛选目标</h3>
            {battleSet ? (
              <button
                type="button"
                data-testid="battle-target-reset"
                onClick={() => setBattleTarget({ natures: [], gender: '', voices: [], bodies: [], mode: 'any' })}
                className="text-caption font-medium text-ink-muted transition-colors active:text-ink"
              >
                重置条件
              </button>
            ) : null}
          </div>
          <p className="text-caption text-ink-muted">
            {desktop
              ? '命中设定条件时，主角卡与桌面悬浮窗自动高亮提醒。'
              : '命中设定条件时，主角卡高亮且悬浮球自动变色提醒。'}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <NatureMultiSelect
              label="目标性格"
              values={battleTarget.natures}
              onValuesChange={(natures) => {
                track('nearby_alert_action', { action: 'battle_settings' });
                setBattleTarget({ natures });
              }}
              allLabel="性格不限"
              testId="battle-target-nature"
              menuTestId="battle-target-nature-menu"
              optionTestId={(value) => `battle-target-nature-${value || 'any'}`}
            />
            <InlineSelect
              label="目标性别"
              value={battleTarget.gender}
              options={[
                { value: '', label: '性别不限' },
                { value: '公', label: '公' },
                { value: '母', label: '母' },
              ]}
              onValueChange={(gender) => setBattleTarget({ gender: gender as '' | '公' | '母' })}
              testId="battle-target-gender"
              optionTestId={(value) => `battle-target-gender-${value || 'any'}`}
            />
            <InlineMultiSelect
              label="目标声音"
              values={battleTarget.voices}
              options={[
                { value: '+100', label: '+100' },
                { value: '-100', label: '-100' },
                { value: '婉转声', label: '婉转声' },
                { value: '粗嗓门', label: '粗嗓门' },
              ]}
              onValuesChange={(voices) => setBattleTarget({ voices: voices as BattleTarget['voices'] })}
              allLabel="声音不限"
              unit="项"
              testId="battle-target-voice"
              menuTestId="battle-target-voice-menu"
              optionTestId={(value) => `battle-target-voice-${value || 'any'}`}
            />
            <InlineMultiSelect
              label="目标体型"
              values={battleTarget.bodies}
              options={[
                { value: 'big', label: '大块头' },
                { value: 'small', label: '小不点' },
              ]}
              onValuesChange={(bodies) => setBattleTarget({ bodies: bodies as BattleTarget['bodies'] })}
              allLabel="体型不限"
              unit="项"
              testId="battle-target-body"
              menuTestId="battle-target-body-menu"
              optionTestId={(value) => `battle-target-body-${value || 'any'}`}
            />
          </div>
          <SegmentedControl
            label="目标匹配方式"
            value={battleTarget.mode}
            options={[
              { value: 'any', label: '满足其一' },
              { value: 'all', label: '全部满足' },
            ]}
            onValueChange={(mode) => setBattleTarget({ mode: mode as 'any' | 'all' })}
            optionTestId={(value) => `battle-target-mode-${value}`}
          />
        </section>

        {/* 4. 悬浮球 / 悬浮窗选项 */}
        {shellSupported ? (
          <section className="space-y-2.5 rounded-2xl border border-line-soft bg-surface-sunken/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-body font-semibold text-ink-strong">
                  {desktop ? '悬浮窗显示模块' : '悬浮球展开模块'}
                </h3>
                <p className="text-caption text-ink-muted">至少保留一项展示</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5" data-testid="nearby-alert-panels">
                {(['battle', 'nearby'] as const).map((key) => {
                  const on = panels[key];
                  const locked = isLastEnabledNearbyOverlayPanel(panels, key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      disabled={locked}
                      data-testid={`nearby-alert-panel-${key}`}
                      onClick={() => setNearbyOverlayPanel(key, !on)}
                      className={`min-h-8 rounded-full border px-3 text-caption font-semibold transition-colors ${
                        on
                          ? 'border-accent-line bg-accent-soft text-accent-strong'
                          : 'border-line bg-surface text-ink-muted'
                      } disabled:opacity-60`}
                    >
                      {key === 'battle' ? '战斗' : '跑图'}
                    </button>
                  );
                })}
              </div>
            </div>

            {desktop && desktopOverlayVisible && onToggleClickThrough ? (
              <div className="flex items-center justify-between gap-2 border-t border-line-soft pt-2.5">
                <div className="min-w-0">
                  <p className="text-body font-medium text-ink">小窗鼠标穿透</p>
                  <p className="text-caption text-ink-muted">点击直接落入游戏，按 Ctrl+Alt+O 恢复</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={overlayClickThrough}
                  onClick={onToggleClickThrough}
                  className={`min-h-8 shrink-0 rounded-full border px-3 text-caption font-semibold ${
                    overlayClickThrough
                      ? 'border-warn-line bg-warn-soft text-warn'
                      : 'border-line bg-surface text-ink-muted'
                  }`}
                >
                  {overlayClickThrough ? '已开启' : '已关闭'}
                </button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </ModalSurface>
  );
}
