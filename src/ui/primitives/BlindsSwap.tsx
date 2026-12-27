import { Component, createRef, type ReactNode } from 'react';

/**
 * 卡片级翻转切换原语（BlindsSwap，T-20261222-08）：
 * swapKey 变化时只克隆每张 live 卡片，在新卡槽位做「旧卡 → 新卡」绕 Y 轴的 3D 翻转（同列同步、列间错峰）；
 * 不生成竖条切片、不裁切整页、不隐藏 .blinds-content，只临时隐藏正在翻转槽位的新 live 卡片。
 * 旧/新网格全部子节点（含空格子）按 DOM 顺序一一对应槽位；新槽位是空格子时一律跳过（最后一页空槽不浪费动画），
 * 旧槽位是空格子、新槽位是卡片时仍按同序号对齐翻转。
 * 全部 finished / 兜底 timeout 后清层、恢复 live 并派发一次 `blindsswap` 事件（冒泡）+ onSwap；
 * 半途再切先提交上一轮；减少动态 / data-motion=off / 无 WAAPI / 尺寸为 0 / 无卡片 / animate 异常均安全直切。
 */

export const BLINDS_SWAP_DEFAULTS = {
  duration: 420,
  stagger: 36,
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
  stagger?: number;
  /** 兼容旧接口：卡片级翻转不切片，此参数不参与动画。 */
  strip?: number;
  easing?: string;
  onSwap?: (detail: BlindsSwapDetail) => void;
}

interface BlindsSnapshot {
  from: string;
  slots: OldSlot[];
}

interface OldSlot {
  /** 更新提交前克隆下来的旧卡片快照（脱离 DOM，React 复用 live 节点也不会改到它）。 */
  clone: HTMLElement;
}

interface FlipCandidate {
  oldEl: HTMLElement;
  newEl: HTMLElement;
  rect: DOMRect;
}

const GRID_SELECTOR = '.sim-page-grid, .sim-standard-grid';
const EMPTY_SLOT_SELECTOR = '.sim-card-empty, .sim-standard-empty';
const MAX_SLOTS = 30;
const COLUMN_TOLERANCE = 0.5;
const FALLBACK_BUFFER_MS = 240;

const FLIP_KEYFRAMES: Keyframe[] = [
  { transform: 'perspective(1000px) rotateY(0deg)' },
  { transform: 'perspective(1000px) rotateY(-180deg)' },
];

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function resolveTiming(props: BlindsSwapProps): { duration: number; stagger: number; easing: string } {
  const duration =
    finiteNumber(props.duration) && props.duration > 0
      ? props.duration
      : BLINDS_SWAP_DEFAULTS.duration;
  const stagger =
    finiteNumber(props.stagger) && props.stagger >= 0
      ? props.stagger
      : BLINDS_SWAP_DEFAULTS.stagger;
  const easing =
    typeof props.easing === 'string' && props.easing.trim() !== ''
      ? props.easing
      : BLINDS_SWAP_DEFAULTS.easing;
  return { duration, stagger, easing };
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

function isElement(node: unknown): node is HTMLElement {
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement;
}

function gridOf(root: HTMLElement): HTMLElement | null {
  const grid = root.querySelector(GRID_SELECTOR);
  return isElement(grid) ? grid : null;
}

/** 旧页全部子节点（含空格子）按 DOM 顺序克隆，最多 30 槽。 */
function captureOldSlots(root: HTMLElement): OldSlot[] {
  const grid = gridOf(root);
  if (!grid) return [];
  return Array.from(grid.children)
    .slice(0, MAX_SLOTS)
    .map((el) => ({
      clone: el.cloneNode(true) as HTMLElement,
    }));
}

/** 新页全部子节点（含空格子）按 DOM 顺序，最多 30 槽。 */
function captureLiveSlots(root: HTMLElement): HTMLElement[] {
  const grid = gridOf(root);
  if (!grid) return [];
  return Array.from(grid.children)
    .slice(0, MAX_SLOTS)
    .map((el) => el as HTMLElement);
}

/** 克隆隔离：去 id / data-testid / autofocus / 翻转标记，不可聚焦不可点，铺满槽位，不带任何裁切偏移。 */
function makeClone(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const scrub = (root: HTMLElement) => {
    root.removeAttribute('id');
    root.removeAttribute('data-testid');
    root.removeAttribute('autofocus');
    root.removeAttribute('data-blinds-flipping');
    root.style.visibility = '';
  };
  scrub(clone);
  clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  clone.querySelectorAll('[data-testid]').forEach((node) => node.removeAttribute('data-testid'));
  clone.querySelectorAll('[autofocus]').forEach((node) => node.removeAttribute('autofocus'));
  clone.querySelectorAll('[data-blinds-flipping]').forEach((node) => {
    node.removeAttribute('data-blinds-flipping');
    if (isElement(node)) node.style.visibility = '';
  });

  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('inert', '');
  clone.removeAttribute('tabindex');

  const style = clone.style;
  style.position = 'absolute';
  style.left = '0px';
  style.top = '0px';
  style.width = '100%';
  style.height = '100%';
  style.margin = '0px';
  style.maxWidth = 'none';
  style.maxHeight = 'none';
  style.boxSizing = 'border-box';
  style.visibility = '';
  style.opacity = '1';
  style.transform = 'none';
  style.animation = 'none';
  style.transition = 'none';
  style.pointerEvents = 'none';
  return clone;
}

function styleFace(face: HTMLElement): void {
  const style = face.style;
  style.position = 'absolute';
  style.inset = '0';
  style.width = '100%';
  style.height = '100%';
  style.overflow = 'hidden';
  style.backfaceVisibility = 'hidden';
  style.pointerEvents = 'none';
}

interface HiddenLive {
  el: HTMLElement;
  prevAttr: string | null;
  prevVisibility: string;
}

export class BlindsSwap extends Component<BlindsSwapProps> {
  private stageRef = createRef<HTMLDivElement>();
  private contentRef = createRef<HTMLDivElement>();
  private overlayRef = createRef<HTMLDivElement>();
  /** 当前进行中的一轮：调用即提交/中止（取消动画、清层、恢复 live、按需派发）。 */
  private activeFinish: ((silent?: boolean) => void) | null = null;

  getSnapshotBeforeUpdate(prevProps: BlindsSwapProps): BlindsSnapshot | null {
    if (prevProps.swapKey === this.props.swapKey) return null;
    const stage = this.stageRef.current;
    if (!stage) return null;
    return { from: prevProps.swapKey, slots: captureOldSlots(stage) };
  }

  componentDidUpdate(
    prevProps: BlindsSwapProps,
    _prevState: unknown,
    snapshot: BlindsSnapshot | null,
  ): void {
    if (prevProps.swapKey === this.props.swapKey) return;
    const from = prevProps.swapKey;
    const to = this.props.swapKey;

    // 半途再切：先提交上一轮（取消动画、清层、恢复 live、派发），再起新一轮。
    this.settleActive();

    const stage = this.stageRef.current;
    const overlay = this.overlayRef.current;
    if (!stage || !overlay) return;

    this.startSwap(stage, overlay, snapshot, from, to);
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

  /** 安全直切：不建覆盖层、不隐藏 live 卡片，派发一次。 */
  private finishDirect(stage: HTMLElement, overlay: HTMLElement, from: string, to: string): void {
    overlay.replaceChildren();
    stage.querySelectorAll<HTMLElement>('[data-blinds-flipping]').forEach((el) => {
      el.removeAttribute('data-blinds-flipping');
      el.style.visibility = '';
    });
    this.emitSwap(stage, from, to);
  }

  private startSwap(
    stage: HTMLElement,
    overlay: HTMLElement,
    snapshot: BlindsSnapshot | null,
    from: string,
    to: string,
  ): void {
    // 任何路径开始前，覆盖层都必须是空的（上一轮已在上面提交清理）。
    overlay.replaceChildren();

    if (!snapshot || snapshot.from !== from || !canAnimate() || motionDisabled()) {
      this.finishDirect(stage, overlay, from, to);
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    if (!(stageRect.width > 0) || !(stageRect.height > 0)) {
      this.finishDirect(stage, overlay, from, to);
      return;
    }

    const liveSlots = captureLiveSlots(stage);
    const pairCount = Math.min(snapshot.slots.length, liveSlots.length);
    if (pairCount === 0) {
      this.finishDirect(stage, overlay, from, to);
      return;
    }

    // 同序号一一对应：新槽位是空格子一律跳过（不管旧槽位是不是空）；旧空→新卡照常翻转；新槽位尺寸为 0 跳过。
    const candidates: FlipCandidate[] = [];
    for (let i = 0; i < pairCount; i += 1) {
      const oldSlot = snapshot.slots[i];
      const newEl = liveSlots[i];
      if (newEl.matches(EMPTY_SLOT_SELECTOR)) continue;
      const rect = newEl.getBoundingClientRect();
      if (!(rect.width > 0) || !(rect.height > 0)) continue;
      candidates.push({ oldEl: oldSlot.clone, newEl, rect });
    }
    if (candidates.length === 0) {
      this.finishDirect(stage, overlay, from, to);
      return;
    }

    // 列波浪：按新槽位相对 stage 的 left 归列（容差 0.5px），从左到右递增 delay，同列同步。
    const columnLefts: number[] = [];
    for (const candidate of candidates) {
      const left = candidate.rect.left - stageRect.left;
      if (!columnLefts.some((known) => Math.abs(known - left) <= COLUMN_TOLERANCE)) {
        columnLefts.push(left);
      }
    }
    columnLefts.sort((a, b) => a - b);
    const columnOf = (left: number): number =>
      columnLefts.findIndex((known) => Math.abs(known - left) <= COLUMN_TOLERANCE);

    const { duration, stagger, easing } = resolveTiming(this.props);
    const maxDelay = Math.max(0, columnLefts.length - 1) * stagger;

    const cards: HTMLElement[] = [];
    const hidden: HiddenLive[] = [];
    const anims: Animation[] = [];
    let done = false;
    let timer: number | undefined;

    const restoreHidden = () => {
      hidden.forEach((item) => {
        if (item.prevAttr === null) item.el.removeAttribute('data-blinds-flipping');
        else item.el.setAttribute('data-blinds-flipping', item.prevAttr);
        item.el.style.visibility = item.prevVisibility;
      });
      hidden.length = 0;
    };

    const cleanupDom = () => {
      overlay.replaceChildren();
      cards.length = 0;
      restoreHidden();
    };

    const finishRound = (silent = false) => {
      if (done) return;
      done = true;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      anims.forEach((anim) => {
        try {
          // cancel() 会让 finished 以 AbortError 拒绝；先挂 catch，避免未处理拒绝。
          if (anim.finished && typeof anim.finished.catch === 'function') {
            anim.finished.catch(() => undefined);
          }
          anim.cancel();
        } catch {
          /* 已结束或被取消的动画忽略 */
        }
      });
      anims.length = 0;
      cleanupDom();
      if (!silent) this.emitSwap(stage, from, to);
    };

    try {
      for (const candidate of candidates) {
        const { oldEl, newEl, rect } = candidate;

        const card = document.createElement('div');
        card.className = 'blinds-card';
        card.setAttribute('aria-hidden', 'true');
        card.style.position = 'absolute';
        card.style.left = `${rect.left - stageRect.left}px`;
        card.style.top = `${rect.top - stageRect.top}px`;
        card.style.width = `${rect.width}px`;
        card.style.height = `${rect.height}px`;
        card.style.perspective = '1000px';
        card.style.pointerEvents = 'none';

        const inner = document.createElement('div');
        inner.className = 'blinds-card__inner';
        inner.style.width = '100%';
        inner.style.height = '100%';
        inner.style.transformStyle = 'preserve-3d';
        inner.style.willChange = 'transform';

        const front = document.createElement('div');
        front.className = 'blinds-card__face blinds-card__face--front';
        styleFace(front);
        front.appendChild(makeClone(oldEl));

        const back = document.createElement('div');
        back.className = 'blinds-card__face blinds-card__face--back';
        styleFace(back);
        back.style.transform = 'rotateY(180deg)';
        back.appendChild(makeClone(newEl));

        inner.append(front, back);
        card.appendChild(inner);
        overlay.appendChild(card);
        cards.push(card);

        // 只隐藏正在翻转槽位的新 live 卡片；网格外筛选栏/页脚/其它卡片不受影响。
        hidden.push({
          el: newEl,
          prevAttr: newEl.getAttribute('data-blinds-flipping'),
          prevVisibility: newEl.style.visibility,
        });
        newEl.setAttribute('data-blinds-flipping', 'true');
        newEl.style.visibility = 'hidden';

        const delay = Math.max(0, columnOf(rect.left - stageRect.left)) * stagger;
        const anim = inner.animate(FLIP_KEYFRAMES, {
          duration,
          delay,
          easing,
          fill: 'both',
        });
        if (!anim || !anim.finished || typeof anim.finished.then !== 'function') {
          throw new Error('BlindsSwap: invalid animation');
        }
        anims.push(anim);
      }
    } catch {
      // 任意一条 animate 失败：取消已建动画、清层、恢复 live，直接显示新页并派发一次。
      done = true;
      anims.forEach((anim) => {
        try {
          if (anim.finished && typeof anim.finished.catch === 'function') {
            anim.finished.catch(() => undefined);
          }
          anim.cancel();
        } catch {
          /* ignore */
        }
      });
      anims.length = 0;
      cleanupDom();
      this.emitSwap(stage, from, to);
      return;
    }

    this.activeFinish = finishRound;

    timer = window.setTimeout(() => {
      if (this.activeFinish === finishRound) {
        this.activeFinish = null;
        finishRound();
      }
    }, duration + maxDelay + FALLBACK_BUFFER_MS);

    Promise.all(anims.map((anim) => Promise.resolve(anim.finished).catch(() => undefined))).then(
      () => {
        if (this.activeFinish === finishRound) {
          this.activeFinish = null;
          finishRound();
        }
      },
    );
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
