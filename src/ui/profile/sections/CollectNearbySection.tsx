import { useEffect, useState, type KeyboardEvent } from 'react';
import type { AccountSnapshot } from '../../../domain/parseBackup';
import type { CapturePhase } from '../../../collector/nativeCollector';
import { readCollectorState } from '../../../collector/nativeCollector';
import { useNearbySnapshot } from '../../../collector/nearbyStore';
import { Button } from '../../primitives/Button';
import { Card } from '../../kit';
import { useImportOutcome } from '../../importOutcomeStore';
import {
  captureResultText,
  formatCaptureStamp,
  removeCaptureHistory,
  useCaptureHistory,
} from '../../../collector/captureHistoryStore';
import type { SectionProps } from '../types';
import { CaptureHistoryPanel } from './CaptureHistoryPanel';
import { NearbyFilterSummary } from './NearbyFilterSummary';

/**
 * 采集 / 附近（2026-11-29，「我的」页 Phase 1 首屏第三块）。
 *
 * 一行两个组件卡：
 * - 采集：状态 chip + 上次时间 + 最近一次结果 + 「单次采集」（沿用现有 onCollect）；
 * - 附近：附近只数 + 稀有/目标数 + 只看哪类的分段（只做视觉与本地态）+ 「持续采集」。
 *
 * 点卡片正文（按钮 / 分段除外）在这一整行下方展开：采集 → 采集历史，附近 → 附近筛选摘要。
 * 两块互斥、同一位置，避免两张长列表同时铺开。
 */
const CARD =
  'min-h-[116px] cursor-pointer text-left transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const CHIP = 'inline-flex shrink-0 items-center rounded-chip px-s1 py-0.5 text-caption font-semibold';
const CHIP_ON = `${CHIP} bg-accent-soft text-accent-strong`;
const CHIP_OFF = `${CHIP} border border-line bg-surface text-ink-muted`;

const SEG_BASE =
  'flex-1 rounded-sm py-1 text-caption transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const SEG_ON = `${SEG_BASE} bg-surface font-semibold text-accent-strong shadow-card`;
const SEG_OFF = `${SEG_BASE} text-ink-muted`;

/** 整卡可点时补键盘：只认落在卡片本身上的 Enter / 空格（内部按钮自己处理）。 */
const activateOnKey = (action: () => void) => (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.target !== event.currentTarget) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
};

/** 采集状态：壳的采集桥读得到就用它；读不到按「已停止」显示。 */
function useCollectorPhase(): CapturePhase {
  const [phase, setPhase] = useState<CapturePhase>('idle');

  useEffect(() => {
    if (typeof window === 'undefined' || !window.RocoCapture) return;
    let alive = true;
    const tick = async () => {
      try {
        const state = await readCollectorState();
        if (alive && state) setPhase(state.phase);
      } catch {
        // 读不到就保持上一次，不把临时错误画成「采集失败」
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      if (!document.hidden) void tick();
    }, 2000);
    const onVisible = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return phase;
}

const stampOf = (value: string): string => {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '时间未知';
  return new Date(time).toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const latestSnapshot = (snapshots: readonly AccountSnapshot[]): AccountSnapshot | null =>
  snapshots.reduce<AccountSnapshot | null>(
    (latest, snapshot) =>
      latest == null || snapshot.importedAt > latest.importedAt ? snapshot : latest,
    null,
  );

export function CollectNearbySection({ ctx }: SectionProps) {
  const history = useCaptureHistory();
  const outcome = useImportOutcome();
  const phase = useCollectorPhase();
  const nearby = useNearbySnapshot();
  const [open, setOpen] = useState<'history' | 'summary' | null>(null);
  // 「只看哪类」只做本页视觉与本地态，不接采集业务（Phase 1 明确不做）
  const [nearbyMode, setNearbyMode] = useState<'battle' | 'nearby'>('nearby');

  const toggle = (next: 'history' | 'summary') =>
    setOpen((current) => (current === next ? null : next));

  const latest = history[0] ?? null;
  const busy = phase === 'starting' || phase === 'capturing' || phase === 'stopping';
  // P1-2：状态看 status，不看展示文案（`已导入` 这类字符串不能当状态机）
  const imported = latest ? latest.status === 'ok' : outcome.local === 'saved';
  const status = busy ? '采集中' : imported ? '已导入' : '已停止';
  const statusChip = status === '已停止' ? CHIP_OFF : CHIP_ON;

  const snapshot = latestSnapshot(ctx.snapshots);
  const lastText = latest
    ? `上次 ${formatCaptureStamp(latest.at)}`
    : snapshot
      ? `上次 ${stampOf(snapshot.importedAt)}`
      : '上次 还没采集';
  const resultText = latest
    ? captureResultText(latest)
    : outcome.local === 'saved'
      ? `已导入${outcome.message ? ` · ${outcome.message}` : ''}`
      : '还没有采集记录';

  const pets = nearby?.pets ?? [];
  const nearbyCount = pets.length;
  const rareCount = pets.filter((pet) => pet.rare).length;
  const targets = ctx.todos.nearbyTargets;

  return (
    <div data-section="collect-nearby">
      <div className="grid grid-cols-2 gap-s2">
        <Card
          testId="profile-collect-card"
          dense
          role="button"
          tabIndex={0}
          aria-label="采集"
          aria-expanded={open === 'history'}
          onClick={() => toggle('history')}
          onKeyDown={activateOnKey(() => toggle('history'))}
          className={CARD}
        >
          <div className="flex min-h-[100px] flex-col">
            <div className="flex items-center justify-between gap-s1">
              <span className="text-body font-semibold text-ink-strong">采集</span>
              <span data-testid="profile-collect-status" className={statusChip}>
                {status}
              </span>
            </div>
            <p className="mt-s1 truncate text-caption text-ink-muted" data-testid="profile-collect-last">
              {lastText}
            </p>
            <p
              className="mt-0.5 truncate text-caption text-ink-muted"
              title={resultText}
              data-testid="profile-collect-result"
            >
              {resultText}
            </p>
            <div className="mt-auto pt-s2">
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                data-testid="profile-entry-collect"
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.onCollect();
                }}
              >
                单次采集
              </Button>
            </div>
          </div>
        </Card>

        <Card
          testId="profile-nearby-card"
          dense
          role="button"
          tabIndex={0}
          aria-label="附近精灵"
          aria-expanded={open === 'summary'}
          onClick={() => toggle('summary')}
          onKeyDown={activateOnKey(() => toggle('summary'))}
          className={CARD}
        >
          <div className="flex min-h-[100px] flex-col">
            <div className="flex items-center justify-between gap-s1">
              <span className="text-body font-semibold text-ink-strong">附近精灵</span>
              <button
                type="button"
                data-testid="profile-nearby-more"
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.onGoNearby();
                }}
                className="shrink-0 rounded-sm text-caption text-ink-muted transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                完整列表 ›
              </button>
            </div>
            <p className="mt-s1 flex items-baseline gap-0.5 text-hero font-semibold leading-none text-ink-strong">
              <span data-testid="profile-nearby-count">{nearbyCount}</span>
              <span className="text-caption font-medium text-ink-muted">只</span>
            </p>
            <p className="mt-s1 truncate text-caption text-ink-muted">
              稀有 {rareCount} · 目标 {targets} 只
            </p>
            <div className="mt-auto pt-s2">
              <div className="flex gap-s1 rounded-tile bg-surface-sunken p-0.5" role="group" aria-label="看哪类">
                <button
                  type="button"
                  data-testid="profile-nearby-mode-battle"
                  aria-pressed={nearbyMode === 'battle'}
                  onClick={(event) => {
                    event.stopPropagation();
                    setNearbyMode('battle');
                  }}
                  className={nearbyMode === 'battle' ? SEG_ON : SEG_OFF}
                >
                  战斗
                </button>
                <button
                  type="button"
                  data-testid="profile-nearby-mode-nearby"
                  aria-pressed={nearbyMode === 'nearby'}
                  onClick={(event) => {
                    event.stopPropagation();
                    setNearbyMode('nearby');
                  }}
                  className={nearbyMode === 'nearby' ? SEG_ON : SEG_OFF}
                >
                  跑图
                </button>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="mt-s1 w-full"
                data-testid="profile-nearby-live"
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.onGoNearby();
                }}
              >
                持续采集
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {open === 'history' ? (
        <CaptureHistoryPanel
          entries={history}
          snapshot={snapshot}
          onDelete={removeCaptureHistory}
          onReimport={ctx.onReimportCapture}
          onGoDashboard={ctx.onGoDashboard}
        />
      ) : null}

      {open === 'summary' ? (
        <NearbyFilterSummary targets={targets} onGoNearby={ctx.onGoNearby} />
      ) : null}
    </div>
  );
}
