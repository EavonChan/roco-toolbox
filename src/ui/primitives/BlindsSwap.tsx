import { Component, createRef, type ReactNode } from 'react';

/**
 * 整页轻量切换原语（BlindsSwap，2026-12-27 轻量化）：
 * swapKey 变化时只对 .blinds-content 播一次 GPU 合成过渡（translate3d + opacity，默认 220ms）；
 * 不再逐张克隆 30 个卡片 DOM、不再逐槽 getBoundingClientRect、不再隐藏 live 卡片。
 * 全部 finished / 兜底 timeout 后清理并派发一次 `blindsswap` 事件（冒泡）+ onSwap；
 * 半途再切先提交上一轮；减少动态 / data-motion=off / 无 WAAPI / animate 异常均安全直切。
 */

export const BLINDS_SWAP_DEFAULTS = {
  duration: 220,
  stagger: 0,
  easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
} as const;

export interface BlindsSwapDetail {
  from: string;
  to: string;
}

export interface BlindsSwapProps {
  swapKey: string;
  children?: ReactNode;
  className?: string;
  duration?: number;
  /** 兼容保留：整页轻量过渡不再按列错峰。 */
  stagger?: number;
  /** 兼容保留：不切片，此参数不参与动画。 */
  strip?: number;
  easing?: string;
  onSwap?: (detail: BlindsSwapDetail) => void;
}

const SWAP_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: 'translate3d(14px, 0px, 0px)' },
  { opacity: 1, transform: 'translate3d(0px, 0px, 0px)' },
];

const FALLBACK_BUFFER_MS = 240;

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function resolveTiming(props: BlindsSwapProps): { duration: number; easing: string } {
  const duration =
    finiteNumber(props.duration) && props.duration > 0
      ? props.duration
      : BLINDS_SWAP_DEFAULTS.duration;
  const easing =
    typeof props.easing === 'string' && props.easing.trim() !== ''
      ? props.easing
      : BLINDS_SWAP_DEFAULTS.easing;
  return { duration, easing };
}

/** 每次切换现读：prefers-reduced-motion 或 html[data-motion='off'] 命中则直切。 */
function motionDisabled(): boolean {
  try {
    if (
      typeof document !== 'undefined' &&
      document.documentElement?.getAttribute('data-motion') === 'off'
    ) {
      return true;
    }
    if (
      typeof document !== 'undefined' &&
      (document.documentElement?.getAttribute('data-motion-off') ?? '').split(/\s+/).includes('pageTurn')
    ) {
      return true;
    }
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function canAnimate(): boolean {
  try {
    return (
      typeof Element !== 'undefined' &&
      typeof (Element.prototype as { animate?: unknown }).animate === 'function'
    );
  } catch {
    return false;
  }
}

export class BlindsSwap extends Component<BlindsSwapProps> {
  private stageRef = createRef<HTMLDivElement>();
  private contentRef = createRef<HTMLDivElement>();
  private overlayRef = createRef<HTMLDivElement>();
  /** 当前进行中的一轮：调用即提交/中止（取消动画、清层、按需派发）。 */
  private activeFinish: ((silent?: boolean) => void) | null = null;

  componentDidUpdate(prevProps: BlindsSwapProps): void {
    if (prevProps.swapKey === this.props.swapKey) return;
    const from = prevProps.swapKey;
    const to = this.props.swapKey;

    // 半途再切：先提交上一轮（取消动画、清层、派发），再起新一轮。
    this.settleActive();

    const stage = this.stageRef.current;
    const overlay = this.overlayRef.current;
    const content = this.contentRef.current;
    if (!stage || !overlay) return;

    this.startSwap(stage, overlay, content, from, to);
  }

  componentWillUnmount(): void {
    // 卸载只清理，不派发事件。
    this.settleActive(true);
  }

  private settleActive(silent = false): void {
    const finish = this.activeFinish;
    if (!finish) return;
    this.activeFinish = null;
    finish(silent);
  }

  private emitSwap(stage: HTMLElement, from: string, to: string): void {
    const detail: BlindsSwapDetail = { from, to };
    try {
      stage.dispatchEvent(
        new CustomEvent<BlindsSwapDetail>('blindsswap', { detail, bubbles: true }),
      );
    } catch {
      /* 事件派发失败不影响 onSwap */
    }
    this.props.onSwap?.(detail);
  }

  /** 安全直切：不建动画、不动内容可见性，派发一次。 */
  private finishDirect(
    stage: HTMLElement,
    overlay: HTMLElement,
    content: HTMLElement | null,
    from: string,
    to: string,
  ): void {
    overlay.replaceChildren();
    content?.removeAttribute('data-blinds-turning');
    this.emitSwap(stage, from, to);
  }

  private startSwap(
    stage: HTMLElement,
    overlay: HTMLElement,
    content: HTMLElement | null,
    from: string,
    to: string,
  ): void {
    // 任何路径开始前，覆盖层都必须是空的（上一轮已在上面提交清理）。
    overlay.replaceChildren();

    if (!content || !canAnimate() || motionDisabled()) {
      this.finishDirect(stage, overlay, content, from, to);
      return;
    }

    const { duration, easing } = resolveTiming(this.props);
    let anim: Animation;
    let done = false;
    let timer: number | undefined;

    const cleanup = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      try {
        if (anim && anim.finished && typeof anim.finished.catch === 'function') {
          anim.finished.catch(() => undefined);
        }
        anim?.cancel();
      } catch {
        /* 已结束或被取消的动画忽略 */
      }
      overlay.replaceChildren();
      content.removeAttribute('data-blinds-turning');
    };

    const finishRound = (silent = false) => {
      if (done) return;
      done = true;
      cleanup();
      if (!silent) this.emitSwap(stage, from, to);
    };

    try {
      content.setAttribute('data-blinds-turning', 'true');
      anim = content.animate(SWAP_KEYFRAMES, {
        duration,
        easing,
        fill: 'both',
      });
      if (!anim || !anim.finished || typeof anim.finished.then !== 'function') {
        throw new Error('BlindsSwap: invalid animation');
      }
    } catch {
      done = true;
      cleanup();
      this.emitSwap(stage, from, to);
      return;
    }

    this.activeFinish = finishRound;

    timer = window.setTimeout(() => {
      if (this.activeFinish === finishRound) {
        this.activeFinish = null;
        finishRound();
      }
    }, duration + FALLBACK_BUFFER_MS);

    Promise.resolve(anim.finished)
      .catch(() => undefined)
      .then(() => {
        if (this.activeFinish === finishRound) {
          this.activeFinish = null;
          finishRound();
        }
      });
  }

  render(): ReactNode {
    const { swapKey, className, children } = this.props;
    return (
      <div
        ref={this.stageRef}
        className={`blinds-stage${className ? ` ${className}` : ''}`}
        data-blinds-stage="true"
        data-blinds-key={swapKey}
      >
        <div ref={this.contentRef} className="blinds-content">
          {children}
        </div>
        <div
          ref={this.overlayRef}
          className="blinds-overlay"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 60,
            pointerEvents: 'none',
          }}
        />
      </div>
    );
  }
}

export default BlindsSwap;
