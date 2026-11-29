import { useEffect, useState, type KeyboardEvent } from 'react';
import type { AccountSnapshot } from '../../../domain/parseBackup';
import type { CapturePhase } from '../../../collector/nativeCollector';
import { readCollectorState } from '../../../collector/nativeCollector';
import { useNearbySnapshot } from '../../../collector/nearbyStore';
import { ImportOutcomeNotice } from '../../ImportOutcomeNotice';
import {
  captureResultText,
  formatCaptureStamp,
  removeCaptureHistory,
  useCaptureHistory,
} from '../../../collector/captureHistoryStore';
import type { SectionProps } from '../types';
import { CaptureHistoryPanel } from './CaptureHistoryPanel';
import { CollectSection } from './CollectSection';
import { NearbyFilterSummary } from './NearbyFilterSummary';

/**
 * 采集 / 附近（2026-11-29，「我的」页 Phase 1.5，原型 v2 修订版）。
 *
 * 一行两个组件卡，两张卡**无数据也常驻**（数字 0 / 「暂无」），底部按钮同一排同一高度
 * （原型 `.pair{align-items:stretch}` + `.widget{height:100%}` + `.w-foot{margin-top:auto}`）：
 * - 采集：状态 chip + 上次时间 + 最近一次结果 + 「历史 N 条 ›」+「单次采集」；
 * - 附近：附近只数 + 稀有/目标数 + 战斗/跑图分段 + 「持续采集」。
 *
 * 「单次采集」在下方就地展开本机采集面板（采集能力留在采集卡）；点「历史 N 条 ›」
 * 或卡片正文展开采集历史；点附近卡正文展开附近筛选摘要。三块互斥、同一位置。
 */
const CARD =
  'h-full min-h-[104px] cursor-pointer text-left transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const CHIP = 'inline-flex min-h-5 shrink-0 items-center rounded-chip px-1.5 text-caption font-semibold';
const CHIP_ON = `${CHIP} border border-accent-line bg-accent-soft text-accent-strong`;
const CHIP_OFF = `${CHIP} border border-line bg-surface text-ink-muted`;

/** 原型 `.btn.wide`：两张卡底部按钮同一规格（白底绿字，32px 高，整宽）。 */
const BTN_WIDE =
  'inline-flex min-h-touch w-full items-center justify-center rounded-tile border border-accent-line bg-surface px-s2 text-meta font-semibold text-accent-strong transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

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
  const phase = useCollectorPhase();
  const nearby = useNearbySnapshot();
  const [open, setOpen] = useState<'history' | 'summary' | 'collector' | null>(null);
  // 「只看哪类」只做本页视觉与本地态，不接采集业务（Phase 1 明确不做）
  const [nearbyMode, setNearbyMode] = useState<'battle' | 'nearby'>('nearby');

  // 页面里别处（头像弹层的「去导入」）也能把采集面板打开：用递增请求号触发
  useEffect(() => {
    if (ctx.collectorRequest > 0) setOpen('collector');
  }, [ctx.collectorRequest]);

  const toggle = (next: 'history' | 'summary' | 'collector') =>
    setOpen((current) => (current === next ? null : next));

  const latest = history[0] ?? null;
  const busy = phase === 'starting' || phase === 'capturing' || phase === 'stopping';
  // P1-2：状态看 status，不看展示文案（`已导入` 这类字符串不能当状态机）
  const latestOk = latest ? latest.status === 'ok' : false;
  const status = busy ? '采集中' : latestOk ? '已导入' : '已停止';
  const statusChip = status === '已停止' ? CHIP_OFF : CHIP_ON;

  const snapshot = latestSnapshot(ctx.snapshots);
  const lastText = latest
    ? `上次 ${formatCaptureStamp(latest.at)}`
    : snapshot
      ? `上次 ${stampOf(snapshot.importedAt)}`
      : '上次 暂无';
  // 没有历史就写事实「暂无」，不用「还没有」绕一圈（原型无数据态同样常驻）
  const resultText = latest ? captureResultText(latest) : '暂无采集记录';

  const pets = nearby?.pets ?? [];
  const nearbyCount = pets.length;
  const rareCount = pets.filter((pet) => pet.rare).length;
  const targets = ctx.todos.nearbyTargets;

  return (
    <div data-section="collect-nearby">
      {/* 三阶段反馈（本机 / 私有云 / 小组）跟卡片同一层，导入完就能看到 */}
      <ImportOutcomeNotice onOpenGroups={ctx.onOpenGroups} />

      <div className="grid grid-cols-2 items-stretch gap-2.5">
        <div
          role="button"
          tabIndex={0}
          aria-label="采集"
          aria-expanded={open === 'history'}
          data-testid="profile-collect-card"
          data-tour="profile-sync"
          onClick={() => toggle('history')}
          onKeyDown={activateOnKey(() => toggle('history'))}
          className={`${CARD} rounded-card border border-line bg-surface p-s3 shadow-card`}
        >
          <div className="flex h-full flex-col">
            <div className="flex items-center gap-s1">
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-ink-strong">
                采集
              </span>
              <span data-testid="profile-collect-status" className={statusChip}>
                {status}
              </span>
            </div>
            <p className="mt-s1 truncate text-meta text-ink-muted" data-testid="profile-collect-last">
              {lastText}
            </p>
            <p
              className="mt-0.5 truncate text-meta text-ink-muted"
              title={resultText}
              data-testid="profile-collect-result"
            >
              {resultText}
            </p>
            <button
              type="button"
              data-testid="profile-collect-history"
              aria-expanded={open === 'history'}
              onClick={(event) => {
                event.stopPropagation();
                toggle('history');
              }}
              className="mt-s1 self-start rounded-sm text-meta text-ink-soft transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              历史 {history.length} 条 ›
            </button>
            <div className="mt-auto pt-s2">
              <button
                type="button"
                data-testid="profile-entry-collect"
                aria-expanded={open === 'collector'}
                onClick={(event) => {
                  event.stopPropagation();
                  toggle('collector');
                }}
                className={BTN_WIDE}
              >
                单次采集
              </button>
            </div>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-label="附近精灵"
          aria-expanded={open === 'summary'}
          data-testid="profile-nearby-card"
          onClick={() => toggle('summary')}
          onKeyDown={activateOnKey(() => toggle('summary'))}
          className={`${CARD} rounded-card border border-line bg-surface p-s3 shadow-card`}
        >
          <div className="flex h-full flex-col">
            <div className="flex items-center gap-s1">
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-ink-strong">
                附近精灵
              </span>
              <button
                type="button"
                data-testid="profile-nearby-more"
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.onGoNearby();
                }}
                className="shrink-0 rounded-sm text-caption font-normal text-ink-muted transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                完整列表 ›
              </button>
            </div>
            <p className="mt-s1 flex items-baseline gap-0.5 text-hero font-bold leading-none text-ink-strong">
              <span data-testid="profile-nearby-count">{nearbyCount}</span>
              <small className="text-meta font-normal text-ink-muted">只</small>
            </p>
            <p
              className="mt-0.5 truncate text-meta text-ink-muted"
              data-testid="profile-nearby-meta"
            >
              稀有 {rareCount} · 目标 {targets} 只
            </p>
            <div className="mt-auto pt-s2">
              <div className="flex gap-0.5 rounded-tile bg-surface-sunken p-0.5" role="group" aria-label="看哪类">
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
              <button
                type="button"
                data-testid="profile-nearby-live"
                onClick={(event) => {
                  event.stopPropagation();
                  ctx.onGoNearby();
                }}
                className={`${BTN_WIDE} mt-1.5`}
              >
                持续采集
              </button>
            </div>
          </div>
        </div>
      </div>

      {open === 'history' ? (
        <CaptureHistoryPanel
          entries={history}
          snapshot={snapshot}
          onDelete={removeCaptureHistory}
          onReimport={() => setOpen('collector')}
          onGoDashboard={ctx.onGoDashboard}
        />
      ) : null}

      {open === 'summary' ? (
        <div className="mt-2.5">
          <NearbyFilterSummary targets={targets} onGoNearby={ctx.onGoNearby} />
        </div>
      ) : null}

      {open === 'collector' ? <div className="mt-2.5"><CollectSection ctx={ctx} /></div> : null}
    </div>
  );
}
