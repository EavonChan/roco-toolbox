import { createModuleStore } from '../ui/createModuleStore';
import { readCaptureOrigin } from './captureOriginStore';
import type { CollectorState } from './nativeCollector';

/**
 * 采集运行态（2026-11-29 R7：持续 / 单次采集跨页面保持）。
 *
 * 用户实机反馈：「在持续采集过程中，进入到完整列表后再回来，采集状态窗消失，
 * 然后点击持续采集提示采集正在进行中」。
 *
 * 根因：采集是否在跑只记在 `CollectNearbySection` 的组件内 `useState` 里，
 * 「我的」页卸载（去附近页）就丢了；再点按钮又发一次开始，壳回「采集正在进行中」。
 *
 * 这里把「在跑的是哪种采集 + 开始时间 + 会话」放到模块级 store，并写 localStorage：
 * 切页、刷新、清缓存、热重启后都还能认出「后台真的在采」。
 * 与壳状态的一致性由 `reconcileCaptureRunWithCollector` 负责对账：
 * - 壳在采（starting / capturing）而这里没记 → 按采集归属认领回运行态；
 * - 壳已停（idle / stopping / failed）而这里还记着 → 清掉，避免「壳已停、网页还显示停止」。
 *
 * 注意：没有采集桥（网页版只查看）时读不到壳状态，这里不擅自清；
 * 组件离开页面时会自己清掉那份「只查看」的假运行态（见 CollectNearbySection）。
 */
export type CaptureRunKind = 'live' | 'single';

export interface CaptureRun {
  kind: CaptureRunKind;
  /** 开始时间（ms）：壳刚收到开始、phase 还没变 capturing 时用它做启动宽限 */
  startedAt: number;
  /** 采集桥会话 id；刚点开始时 fileId 还没出来（null），phase=capturing 后绑定 */
  session: string | null;
}

export interface LiveCaptureState {
  run: CaptureRun | null;
}

const KEY = 'roco.liveCapture';

/**
 * 启动宽限：点开始后壳要过一会儿才进 capturing，这期间读到的还是 idle。
 * 宽限内不把运行态当成「壳已停」清掉，否则按钮会在开始的一瞬间弹回「持续采集」。
 */
const START_GRACE_MS = 6000;

const normalizeRun = (value: unknown): CaptureRun | null => {
  if (value == null || typeof value !== 'object') return null;
  const raw = value as Partial<CaptureRun>;
  if (raw.kind !== 'live' && raw.kind !== 'single') return null;
  if (typeof raw.startedAt !== 'number' || !Number.isFinite(raw.startedAt) || raw.startedAt <= 0) return null;
  return {
    kind: raw.kind,
    startedAt: raw.startedAt,
    session: typeof raw.session === 'string' && raw.session !== '' ? raw.session : null,
  };
};

const store = createModuleStore<LiveCaptureState>({ run: null }, {
  persistKey: KEY,
  migrate: (loaded) => ({ run: normalizeRun((loaded as LiveCaptureState | null)?.run) }),
});

export function readCaptureRun(): CaptureRun | null {
  return store.get().run;
}

export function useCaptureRun(): CaptureRun | null {
  return store.use().run;
}

/** 点「持续采集 / 单次采集」时调用：记下在跑的是哪种、什么时候开始的。 */
export function beginCaptureRun(kind: CaptureRunKind): void {
  const current = store.get().run;
  // 重复点同一种不再刷新开始时间：否则宽限一直续着，壳真停了也清不掉
  if (current && current.kind === kind) return;
  store.set({ run: { kind, startedAt: Date.now(), session: null } });
}

/** 采集真正开始后把当前会话 id 绑进运行态（壳的 fileId 只在 capturing 时才可信）。 */
export function bindCaptureRunSession(session: string | null | undefined): void {
  const run = store.get().run;
  if (!run || !session || run.session === session) return;
  store.set({ run: { ...run, session } });
}

/** 停止 / 自动导入走完 / 壳确认已停：清掉运行态。 */
export function endCaptureRun(): void {
  if (store.get().run == null) return;
  store.set({ run: null });
}

export type ReconcileResult = 'adopted' | 'cleared' | null;

export interface ReconcileOptions {
  /** 读壳状态的时刻（默认现在）：早于这次读开始的运行态才算「真的过去」 */
  observedAt?: number;
  /** 自动停止 / 导入流程还在跑：壳已离开 capturing 也要保留运行态，等流程收尾 */
  keepRunning?: boolean;
}

/**
 * 与真实采集状态对账（挂载 / 轮询时调）。
 *
 * - 壳在采而运行态没记：按采集归属认领（`profile` → 单次，其它 → 持续），返回 'adopted'；
 * - 壳在采且会话 id 变了：把新会话绑上去；
 * - 壳已停而运行态还记着：过了启动宽限就清掉，返回 'cleared'。
 *
 * 读不到壳状态（没有桥 / 临时读失败）时不动：网页版只查看靠自己的假状态。
 */
export function reconcileCaptureRunWithCollector(
  state: CollectorState | null,
  options: ReconcileOptions = {},
): ReconcileResult {
  if (!state) return null;
  const observedAt = options.observedAt ?? Date.now();
  const run = store.get().run;
  if (state.phase === 'capturing' || state.phase === 'starting') {
    if (!run) {
      // 清缓存 / 热重启后网页这边没记，但壳还在采：认领回运行态，别再发一次开始
      const kind: CaptureRunKind = readCaptureOrigin().origin === 'profile' ? 'single' : 'live';
      store.set({ run: { kind, startedAt: observedAt, session: state.fileId || null } });
      return 'adopted';
    }
    if (state.fileId) bindCaptureRunSession(state.fileId);
    return null;
  }
  if (!run || options.keepRunning) return null;
  if (observedAt - run.startedAt < START_GRACE_MS) return null;
  store.set({ run: null });
  return 'cleared';
}

/** 测试用：清空运行态。 */
export function resetLiveCaptureForTest(): void {
  store.set({ run: null });
}
