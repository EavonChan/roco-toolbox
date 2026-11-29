import { useEffect, useRef, useState } from 'react';
import type { CaptureAnalysis } from '../../../collector/captureProgress';
import { useCaptureProgress } from '../../../collector/useCaptureProgress';
import { observeCollectorState } from '../../../collector/captureOriginStore';
import {
  readCollectorState,
  type CollectorState,
} from '../../../collector/nativeCollector';
import type { AutoImportState } from '../../../collector/autoImportFlow';
import { useNearbyCardStats } from '../useNearbyCardStats';
import { closeRowPanel } from '../profilePanelStore';
import type { ProfilePageContext } from '../types';

/**
 * 采集卡 / 附近卡下方的就地实时面板（2026-11-29 Phase 1.5 第三轮）。
 *
 * 原型：`startSingle` 的进度面板（阶段 + 百分比 + 进度条 + 角色/背包/蛋仓三项检查 +
 * 四阶段指示）与 `liveHTML` 的实时面板（模式 + 文件大小 + 三项检查 + 停止并保存）。
 * 这里只用现有采集桥的真实状态渲染；网页版没有桥时由外层标成「网页版只查看」。
 */

/** 身份卡 / 采集卡共用的状态 chip 样式。 */
const CHIP =
  'inline-flex min-h-5 shrink-0 items-center rounded-chip border border-line bg-surface px-1.5 text-caption font-semibold text-ink-muted';
const CHIP_ON =
  'inline-flex min-h-5 shrink-0 items-center rounded-chip border border-accent-line bg-accent-soft px-1.5 text-caption font-semibold text-accent-strong';

const STAGES = ['collect', 'save', 'import', 'sync'] as const;
type StageKey = (typeof STAGES)[number];
const STAGE_TEXT: Record<StageKey, string> = {
  collect: '采集数据',
  save: '保存到本机',
  import: '导入解析',
  sync: '私有同步',
};

const pad2 = (value: number): string => String(value).padStart(2, '0');
const clockText = (ms = Date.now()): string => {
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
};

/**
 * 采集桥状态轮询：只在面板打开时跑（页面收起后不占 CPU）。
 * 读到新状态就交给 `observeCollectorState` 绑定采集归属 / 会话。
 */
export function useCollectorState(active: boolean): CollectorState | null {
  const [state, setState] = useState<CollectorState | null>(null);
  useEffect(() => {
    if (!active) {
      setState(null);
      return;
    }
    let alive = true;
    let reading = false;
    const tick = async () => {
      if (reading) return;
      reading = true;
      try {
        const next = await readCollectorState();
        if (!alive) return;
        setState(next);
        observeCollectorState(next);
      } catch {
        // 读不到就保持上一次状态：不把临时错误画成「采集失败」
      } finally {
        reading = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      if (!document.hidden) void tick();
    }, 1200);
    const onVisible = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active]);
  return state;
}

function checkClass(ok: boolean): string {
  return ok ? 'text-accent-strong' : 'text-warn';
}

function analysisChecks(
  analysis: CaptureAnalysis | null,
  roleName: string,
): Array<{ text: string; ok: boolean }> {
  return [
    {
      text: analysis?.hasProfile ? `角色：${roleName}` : '角色：等待登录',
      ok: Boolean(analysis?.hasProfile),
    },
    {
      text: analysis ? `背包：已识别 ${analysis.boxes} 个盒子` : '背包：还没读到',
      ok: Boolean(analysis) && (analysis?.boxes ?? 0) > 0,
    },
    {
      text: analysis?.hasEggInventory
        ? `蛋仓：已识别 ${analysis.eggRecords} 条${analysis.eggInventoryComplete ? ' · 已收齐' : ''}`
        : '蛋仓：等待打开蛋仓',
      ok: Boolean(analysis?.hasEggInventory),
    },
  ];
}

export interface SingleCapturePanelProps {
  ctx: ProfilePageContext;
  state: CollectorState | null;
  flow: AutoImportState;
  /** 没有采集桥（网页版）：只画结构并提示「网页版只查看」，不假装在采 */
  degraded: boolean;
  /** 进度走满时交给外层自动停止 / 导入 */
  onReady: (session: string) => void;
  /** 桌面版不会自动停止：给一个手动「停止并保存」出口 */
  onStop?: () => void;
}

/** E3 单次采集进行中：阶段名 + 百分比 + 进度条 + 三项检查 + 四阶段。 */
export function SingleCapturePanel({
  ctx,
  state,
  flow,
  degraded,
  onReady,
  onStop,
}: SingleCapturePanelProps) {
  const { progress, error: progressError } = useCaptureProgress(state);
  const fired = useRef<string | null>(null);

  useEffect(() => {
    if (degraded) return;
    if (progress?.stage !== 'ready' || !progress.session) return;
    if (fired.current === progress.session) return;
    fired.current = progress.session;
    onReady(progress.session);
  }, [degraded, progress, onReady]);

  const analysis = progress?.analysis ?? null;
  const roleName =
    ctx.snapshots.find((item) => item.importedAt)?.accountName ?? ctx.accountName ?? '本机角色';

  // 阶段以自动导入流程为准，采集阶段从解析进度推：数字是阶段进度，不是假字节百分比
  const flowStage: StageKey | null =
    flow.stage === 'stopping'
      ? 'save'
      : flow.stage === 'importing'
        ? 'import'
        : flow.stage === 'syncing'
          ? 'sync'
          : flow.stage === 'done'
            ? 'sync'
            : null;
  let activeStage: StageKey = 'collect';
  let pct = 0;
  if (flowStage) {
    activeStage = flowStage;
    pct = flowStage === 'save' ? 70 : flowStage === 'import' ? 82 : flow.stage === 'done' ? 100 : 92;
  } else if (progress) {
    switch (progress.stage) {
      case 'ready':
        pct = 70;
        break;
      case 'stabilizing':
        pct = 60;
        break;
      case 'collecting':
        pct = 40;
        break;
      default:
        pct = 8;
        break;
    }
  }
  const activeIndex = STAGES.indexOf(activeStage);

  return (
    <div data-testid="profile-single-progress">
      <div className={`${STAGES.length ? 'flex items-center justify-between gap-s2 text-meta font-semibold' : ''}`}>
        <span className="min-w-0 truncate text-ink-strong">{STAGE_TEXT[activeStage]}</span>
        <span className="shrink-0 tabular-nums text-accent-strong">{pct}%</span>
      </div>
      <div className="mt-s2 h-1.5 overflow-hidden rounded-pill bg-surface-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i className="block h-full rounded-pill bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      {degraded ? (
        <p className="mt-s1 text-caption leading-relaxed text-warn" data-testid="profile-collect-degraded">
          网页版只查看：真正的采集进度在桌面版 / 安卓版里显示。
        </p>
      ) : null}
      <div className="mt-s1 grid gap-0.5 text-caption" data-testid="profile-single-checks">
        {analysisChecks(analysis, roleName).map((check) => (
          <div key={check.text} className={checkClass(check.ok)}>
            {check.text}
          </div>
        ))}
      </div>
      <div className="mt-s2 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-caption text-ink-muted" data-testid="profile-single-stages">
        {STAGES.map((stage, index) => (
          <span key={stage} className="inline-flex items-center gap-1">
            {index > 0 ? <span className="text-ink-faint">›</span> : null}
            <span
              className={`inline-flex items-center gap-1 ${
                index < activeIndex ? 'text-accent-strong' : index === activeIndex ? 'font-semibold text-accent-strong' : ''
              }`}
            >
              <i
                className={`inline-block size-1.5 rounded-full ${
                  index <= activeIndex ? 'bg-accent' : 'bg-line-strong'
                }`}
              />
              {STAGE_TEXT[stage]}
            </span>
          </span>
        ))}
      </div>
      {progressError ? <p className="mt-s1 text-caption text-warn">{progressError}</p> : null}
      {flow.error || flow.completionError ? (
        <p className="mt-s1 text-caption text-warn">{flow.error ?? flow.completionError}</p>
      ) : null}
      {onStop ? (
        <div className="mt-s2 flex gap-s2">
          <button
            type="button"
            onClick={onStop}
            className="inline-flex min-h-8 flex-1 items-center justify-center rounded-tile border border-warn-line bg-warn-soft px-2 text-caption font-semibold text-warn"
          >
            停止并保存
          </button>
        </div>
      ) : null}
    </div>
  );
}

export interface LiveCapturePanelProps {
  /** 当前采集模式：战斗 / 跑图 */
  mode: 'battle' | 'nearby';
  state: CollectorState | null;
  degraded: boolean;
  onStop: () => void;
}

/** E4 持续采集进行中：持续采集中 · 模式 + MiB + 三项检查 + 停止并保存。 */
export function LiveCapturePanel({ mode, state, degraded, onStop }: LiveCapturePanelProps) {
  const stats = useNearbyCardStats();
  const sizeMiB = (state?.bytes ?? 0) / (1024 * 1024);
  const battle = mode === 'battle';
  const updated = stats.updatedAt ? clockText(stats.updatedAt) : '—';
  const lastEncounter = stats.encounter?.guardName ?? '还没有';
  const checks = battle
    ? [
        { text: `本场命中：${stats.hit ? 1 : 0} 只`, ok: stats.hit },
        { text: `最近一场：${lastEncounter}`, ok: Boolean(stats.encounter) },
        { text: `对手/守卫：${stats.encounter ? '已识别' : '等待'}` , ok: Boolean(stats.encounter) },
      ]
    : [
        { text: `附近精灵：${stats.pets} 只`, ok: stats.pets > 0 },
        { text: `稀有：${stats.rare} 只 · 目标命中：${stats.hit ? 1 : 0}`, ok: stats.rare > 0 || stats.hit },
        { text: `更新于 ${updated}`, ok: stats.updatedAt != null },
      ];

  return (
    <div data-testid="profile-live-progress">
      <div className="flex items-center justify-between gap-s2 text-meta font-semibold">
        <span className="flex min-w-0 items-center gap-s1">
          <span className="size-[7px] shrink-0 animate-pulse rounded-full bg-accent" aria-hidden />
          <span className="truncate text-ink-strong">持续采集中 · {battle ? '战斗' : '跑图'}</span>
        </span>
        <span className={state ? CHIP_ON : CHIP} data-testid="profile-live-size">
          {sizeMiB.toFixed(1)} MiB
        </span>
      </div>
      {degraded ? (
        <p className="mt-s1 text-caption leading-relaxed text-warn">网页版只查看：真正的采集在桌面版 / 安卓版里执行。</p>
      ) : null}
      <div className="mt-s2 grid gap-0.5 text-caption" data-testid="profile-live-checks">
        {checks.map((check) => (
          <div key={check.text} className={checkClass(check.ok)}>
            {check.text}
          </div>
        ))}
      </div>
      <div className="mt-s2 flex gap-s2">
        <button
          type="button"
          onClick={onStop}
          data-testid="profile-live-stop"
          className="inline-flex min-h-8 flex-1 items-center justify-center rounded-tile border border-warn-line bg-warn-soft px-2 text-meta font-semibold text-warn"
        >
          停止并保存
        </button>
        <button
          type="button"
          onClick={closeRowPanel}
          className="inline-flex min-h-8 flex-1 items-center justify-center rounded-tile border border-line bg-surface px-2 text-meta font-medium text-ink-muted"
        >
          收起
        </button>
      </div>
    </div>
  );
}
