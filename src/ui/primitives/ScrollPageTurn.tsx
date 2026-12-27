import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

export interface ScrollPageTurnProps {
  /** 全部页内容（按页序）。未接管时只渲染 pages[activeIndex]。 */
  pages: readonly ReactNode[];
  /** 当前页（未接管时的展示页 / 首次接管时的对齐页）。 */
  activeIndex: number;
  /** 滚动落到新页时回调（仅页码变化时触发）。 */
  onIndexChange?: (index: number) => void;
  /** 变化时横向滚动回最左并从 0 重新同步（如切换账号）。 */
  resetKey?: string | number | null;
  className?: string;
  ariaLabel?: string;
  /** 兼容保留：旧整页翻页角度，不再参与整页 transform。 */
  turn?: number;
  /** 兼容保留：旧整页透视距离，不再参与整页 transform。 */
  perspective?: number;
  /** 兼容保留：旧整页压暗强度，不再参与整页压暗。 */
  shade?: number;
  /** 透传到每个翻页页容器的 data-testid。 */
  pageTestId?: string;
  /** 卡片级翻转的槽位选择器（默认普通网格与标准卡网格的直接子项）。 */
  flipItemSelector?: string;
}

export interface ScrollPageTurnHandle {
  goTo(index: number): boolean;
  index(): number;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const INTERACTIVE_SELECTOR = 'a, button, input, textarea, select, [contenteditable]';
const DEFAULT_FLIP_ITEM_SELECTOR = '.sim-page-grid > *, .sim-standard-grid > *';
const FLIP_DURATION = 420;
const FLIP_STAGGER = 24;
const FLIP_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';

/** 卡片翻转关键帧：前进（下一页）0 → -180°，后退（上一页）0 → +180°。 */
function flipKeyframes(dir: 1 | -1): Keyframe[] {
  return [
    { transform: 'perspective(1000px) rotateY(0deg)' },
    { transform: `perspective(1000px) rotateY(${dir * 180}deg)` },
  ];
}

interface FlipSlot {
  left: number;
  top: number;
  width: number;
  height: number;
  oldEl: HTMLElement;
  newEl: HTMLElement;
}

interface ActiveFlipRun {
  layer: HTMLElement;
  animations: Animation[];
  front: HTMLElement | null;
  timer: number | null;
  disposed: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 每次现读减少动态偏好；matchMedia 缺失或抛错一律按 false。 */
function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return Boolean(window.matchMedia(REDUCED_MOTION_QUERY).matches);
  } catch {
    return false;
  }
}

/** prefers-reduced-motion: reduce 或 html[data-motion='off'] 任一命中即跳过卡片翻转。 */
function readMotionDisabled(): boolean {
  try {
    if (typeof document !== 'undefined') {
      if (document.documentElement.getAttribute('data-motion') === 'off') return true;
      const offParts = (document.documentElement.getAttribute('data-motion-off') ?? '').split(/\s+/);
      if (offParts.includes('pageTurn')) return true;
    }
  } catch {
    return readReducedMotion();
  }
  return readReducedMotion();
}

function disposeFlipRun(run: ActiveFlipRun): void {
  if (run.disposed) return;
  run.disposed = true;
  for (const animation of run.animations) {
    try {
      animation.cancel();
    } catch {
      /* 动画已不可取消时忽略 */
    }
  }
  if (run.timer !== null) {
    try {
      window.clearTimeout(run.timer);
    } catch {
      /* 环境无计时器时忽略 */
    }
    run.timer = null;
  }
  try {
    run.layer.remove();
  } catch {
    /* 已脱离 DOM 时忽略 */
  }
  if (run.front) {
    try {
      run.front.removeAttribute('data-flipping');
    } catch {
      /* 节点已卸载时忽略 */
    }
  }
}

/** 克隆槽位卡片并隔离交互/测试标识：去掉 id、data-testid、autofocus，设为 aria-hidden + inert + 不可点击。 */
function isolateClone(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const strip = (node: Element) => {
    node.removeAttribute('id');
    node.removeAttribute('data-testid');
    node.removeAttribute('autofocus');
  };
  strip(clone);
  clone.querySelectorAll('[id], [data-testid], [autofocus]').forEach(strip);
  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('inert', '');
  if (clone.style) {
    clone.style.pointerEvents = 'none';
    clone.style.margin = '0px';
    clone.style.maxWidth = 'none';
    clone.style.width = '100%';
    clone.style.height = '100%';
    clone.style.boxSizing = 'border-box';
  }
  return clone;
}

function createFlipFace(doc: Document, className: string): HTMLElement {
  const face = doc.createElement('div');
  face.className = className;
  face.setAttribute('aria-hidden', 'true');
  face.setAttribute('inert', '');
  face.style.position = 'absolute';
  face.style.top = '0px';
  face.style.left = '0px';
  face.style.width = '100%';
  face.style.height = '100%';
  face.style.margin = '0px';
  face.style.maxWidth = 'none';
  face.style.pointerEvents = 'none';
  face.style.backfaceVisibility = 'hidden';
  face.style.setProperty('-webkit-backface-visibility', 'hidden');
  return face;
}

function readBox(rect: DOMRect): { left: number; top: number; width: number; height: number } {
  const width = rect.width || rect.right - rect.left;
  const height = rect.height || rect.bottom - rect.top;
  return { left: rect.left, top: rect.top, width, height };
}

/**
 * 滚动翻页原语（横向）：sticky 页横向排在轨道里，左右滚动位置决定当前页（过半页即切换）。
 * 渐进接管：clientWidth <= 0 或 pages < 2 时只渲染当前页；测得宽度后加 .is-ready 渲染轨道与全部页。
 * 切页时仅当前页可读可聚焦；普通动态下在 active page 内建覆盖层，让每个卡片槽位各自绕自身中心 3D 翻转
 * （前进旧卡正面 → 新卡背面 -180°；后退新卡正面 → 旧卡背面 +180°），不做任何整页旋转或整页压暗。
 */
export const ScrollPageTurn = forwardRef<ScrollPageTurnHandle, ScrollPageTurnProps>(
  function ScrollPageTurn(
    {
      pages,
      activeIndex,
      onIndexChange,
      resetKey,
      className,
      ariaLabel,
      pageTestId,
      flipItemSelector,
    },
    ref,
  ) {
    const n = pages.length;
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
    const [width, setWidth] = useState(0);
    const ready = width > 0 && n >= 2;

    const readyRef = useRef(ready);
    readyRef.current = ready;
    const widthRef = useRef(width);
    widthRef.current = width;
    const pagesCountRef = useRef(n);
    pagesCountRef.current = n;
    const activeIndexRef = useRef(activeIndex);
    activeIndexRef.current = activeIndex;
    const lastIndexRef = useRef(activeIndex);
    const onIndexChangeRef = useRef(onIndexChange);
    onIndexChangeRef.current = onIndexChange;
    const flipItemSelectorRef = useRef(flipItemSelector);
    flipItemSelectorRef.current = flipItemSelector;
    const wasReadyRef = useRef(false);
    const activeFlipRef = useRef<ActiveFlipRun | null>(null);

    const currentPageWidth = useCallback((): number => {
      const el = scrollRef.current;
      return el?.clientWidth || widthRef.current || 1;
    }, []);

    const computeIndex = useCallback((): number => {
      const el = scrollRef.current;
      const count = pagesCountRef.current;
      if (!el || count < 1) return 0;
      return clamp(Math.round(el.scrollLeft / currentPageWidth()), 0, count - 1);
    }, [currentPageWidth]);

    /** 立即结束并清理当前卡片翻转：取消动画、移除覆盖层、恢复真实新页可见。 */
    const clearFlip = useCallback(() => {
      const run = activeFlipRef.current;
      if (!run) return;
      activeFlipRef.current = null;
      disposeFlipRun(run);
    }, []);

    /** 仅当前页 is-active 可见可读可聚焦，其余 inert + aria-hidden + CSS 隐藏；同时清掉旧整页样式。 */
    const commitActive = useCallback((index: number) => {
      const list = pageRefs.current;
      const count = pagesCountRef.current;
      for (let i = 0; i < count; i += 1) {
        const page = list[i];
        if (!page) continue;
        if (page.style.transform) page.style.transform = '';
        page.style.removeProperty('--spt-dim');
        page.classList.remove('is-turned');
        if (i === index) {
          page.classList.add('is-active');
          page.removeAttribute('inert');
          page.removeAttribute('aria-hidden');
        } else {
          page.classList.remove('is-active');
          page.setAttribute('inert', '');
          page.setAttribute('aria-hidden', 'true');
        }
      }
    }, []);

    const startFlip = useCallback(
      (oldIndex: number, newIndex: number, list: Array<HTMLDivElement | null>) => {
        const oldPage = list[oldIndex];
        const newPage = list[newIndex];
        // 方向感知：前进（新页序号更大）向前翻 -180°；后退反向翻 +180°。
        const dir: 1 | -1 = newIndex > oldIndex ? -1 : 1;
        const keyframes = flipKeyframes(dir);

        // 1) 在切换可见性之前测量旧页/新页槽位，保证旧页 inert/隐藏后仍拿到正确位置。
        const slots: FlipSlot[] = [];
        let canFlip = Boolean(oldPage && newPage);
        if (canFlip && oldPage && newPage) {
          const selector = flipItemSelectorRef.current || DEFAULT_FLIP_ITEM_SELECTOR;
          let oldItems: HTMLElement[] = [];
          let newItems: HTMLElement[] = [];
          try {
            oldItems = Array.from(oldPage.querySelectorAll<HTMLElement>(selector));
            newItems = Array.from(newPage.querySelectorAll<HTMLElement>(selector));
          } catch {
            canFlip = false;
          }
          if (canFlip) {
            const oldPageBox = readBox(oldPage.getBoundingClientRect());
            const newPageBox = readBox(newPage.getBoundingClientRect());
            const slotCount = Math.min(oldItems.length, newItems.length);
            if (slotCount === 0) canFlip = false;
            for (let k = 0; k < slotCount && canFlip; k += 1) {
              const oldBox = readBox(oldItems[k].getBoundingClientRect());
              const newBox = readBox(newItems[k].getBoundingClientRect());
              if (
                oldPageBox.width <= 0 ||
                oldPageBox.height <= 0 ||
                oldBox.width <= 0 ||
                oldBox.height <= 0 ||
                newBox.width <= 0 ||
                newBox.height <= 0 ||
                newPageBox.width <= 0 ||
                newPageBox.height <= 0
              ) {
                canFlip = false;
                break;
              }
              slots.push({
                left: newBox.left - newPageBox.left,
                top: newBox.top - newPageBox.top,
                width: newBox.width,
                height: newBox.height,
                oldEl: oldItems[k],
                newEl: newItems[k],
              });
            }
          }
        }
        const hasAnimate =
          Boolean(newPage) &&
          typeof (newPage as unknown as { animate?: unknown }).animate === 'function' &&
          typeof Element !== 'undefined' &&
          typeof (Element.prototype as unknown as { animate?: unknown }).animate === 'function';

        // 2) 先清理上一轮（快速连续切页不残留），再提交当前页可见性。
        clearFlip();
        commitActive(newIndex);
        if (!canFlip || !hasAnimate || !newPage) return;

        // 3) 构建逐槽位卡片翻转覆盖层（挂在 active page 内）。
        const doc = newPage.ownerDocument || document;
        const layer = doc.createElement('div');
        layer.className = 'scroll-card-flip-layer';
        layer.setAttribute('aria-hidden', 'true');
        layer.style.position = 'absolute';
        layer.style.inset = '0';
        layer.style.zIndex = '60';
        layer.style.pointerEvents = 'none';

        const inners: HTMLElement[] = [];
        for (let k = 0; k < slots.length; k += 1) {
          const slot = slots[k];
          const flip = doc.createElement('div');
          flip.className = 'scroll-card-flip';
          flip.setAttribute('aria-hidden', 'true');
          flip.style.position = 'absolute';
          flip.style.left = `${slot.left}px`;
          flip.style.top = `${slot.top}px`;
          flip.style.width = `${slot.width}px`;
          flip.style.height = `${slot.height}px`;
          flip.style.perspective = '1000px';
          flip.style.pointerEvents = 'none';
          flip.style.zIndex = '10';

          const inner = doc.createElement('div');
          inner.className = 'scroll-card-flip__inner';
          inner.style.width = '100%';
          inner.style.height = '100%';
          inner.style.transformStyle = 'preserve-3d';
          inner.style.setProperty('--spt-flip-delay', `${k * FLIP_STAGGER}ms`);
          inner.style.setProperty('--spt-flip-end', `${dir * 180}deg`);

          const front = createFlipFace(doc, 'scroll-card-flip__face scroll-card-flip__face--front');
          front.style.backfaceVisibility = 'hidden';
          front.appendChild(isolateClone(slot.oldEl));

          const back = createFlipFace(doc, 'scroll-card-flip__face scroll-card-flip__face--back');
          back.style.backfaceVisibility = 'hidden';
          back.style.transform = 'rotateY(180deg)';
          back.appendChild(isolateClone(slot.newEl));

          inner.appendChild(front);
          inner.appendChild(back);
          flip.appendChild(inner);
          layer.appendChild(flip);
          inners.push(inner);
        }

        const newFront = newPage.querySelector<HTMLElement>('.scroll-page-turn__front');
        newPage.appendChild(layer);
        if (newFront) newFront.setAttribute('data-flipping', 'true');

        const run: ActiveFlipRun = {
          layer,
          animations: [],
          front: newFront,
          timer: null,
          disposed: false,
        };

        // 4) WAAPI 逐槽位启动：perspective(1000px) + rotateY 0 → dir*180，420ms，延迟 k*24ms。
        let failed = false;
        try {
          for (let k = 0; k < inners.length; k += 1) {
            const animation = inners[k].animate(keyframes, {
              duration: FLIP_DURATION,
              delay: k * FLIP_STAGGER,
              easing: FLIP_EASING,
              fill: 'both',
            });
            if (!animation || !animation.finished) {
              failed = true;
              break;
            }
            run.animations.push(animation);
          }
        } catch {
          failed = true;
        }
        if (failed || run.animations.length === 0) {
          disposeFlipRun(run);
          return;
        }

        // 5) 登记为本轮；全部 finished 后收尾；另有兜底超时避免动画 promise 不落地时残留。
        activeFlipRef.current = run;
        try {
          run.timer = window.setTimeout(
            () => {
              if (activeFlipRef.current === run) clearFlip();
            },
            FLIP_DURATION + Math.max(0, inners.length - 1) * FLIP_STAGGER + 240,
          );
        } catch {
          run.timer = null;
        }
        Promise.all(
          run.animations.map((animation) => {
            try {
              return Promise.resolve(animation.finished).catch(() => undefined);
            } catch {
              return Promise.resolve();
            }
          }),
        ).then(() => {
          if (activeFlipRef.current === run) clearFlip();
        });
      },
      [clearFlip, commitActive],
    );

    /**
     * 从 scrollLeft / clientWidth 现算当前页并写 DOM：
     * - 过半页切页：index = clamp(Math.round(scrollLeft / pageWidth), 0, n - 1)；
     * - 页容器无整页 transform/压暗，仅当前页 is-active 可见可读可聚焦，其余 inert + aria-hidden；
     * - 普通动态且页码变化时启动逐卡片翻转（前进 -180° / 后退 +180°）；减少动态或 data-motion=off 时跳过覆盖层/动画立即提交；
     * - 页码变化时回调 onIndexChange。
     */
    const update = useCallback(() => {
      const el = scrollRef.current;
      const count = pagesCountRef.current;
      if (!el || count < 1) return;
      const w = currentPageWidth();
      const left = el.scrollLeft;
      const list = pageRefs.current;
      const index = clamp(Math.round(left / w), 0, count - 1);
      const prev = lastIndexRef.current;
      const changed = index !== prev;
      const reduce = readMotionDisabled();

      if (changed) {
        lastIndexRef.current = index;
        if (!reduce && prev >= 0 && prev < count && prev !== index) {
          startFlip(prev, index, list);
        } else {
          clearFlip();
          commitActive(index);
        }
        onIndexChangeRef.current?.(index);
        return;
      }

      if (reduce) clearFlip();
      commitActive(index);
    }, [clearFlip, commitActive, currentPageWidth, startFlip]);

    const goTo = useCallback(
      (requested: number): boolean => {
        const el = scrollRef.current;
        const count = pagesCountRef.current;
        if (!readyRef.current || !el || count < 2) return false;
        const target = clamp(requested, 0, count - 1);
        const left = target * currentPageWidth();
        const reduce = readMotionDisabled();
        let fellBack = false;
        if (typeof el.scrollTo === 'function') {
          try {
            el.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
          } catch {
            fellBack = true;
          }
        } else {
          fellBack = true;
        }
        if (fellBack) {
          el.scrollLeft = left;
          update();
        } else if (reduce) {
          // 减少动态：不等滚动事件，立即按新位置重算。
          update();
        }
        return true;
      },
      [currentPageWidth, update],
    );

    useImperativeHandle(
      ref,
      () => ({
        goTo,
        index: () => computeIndex(),
      }),
      [computeIndex, goTo],
    );

    // 测量滚动区宽度：优先 ResizeObserver，缺失时退回 window resize。
    useLayoutEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      const measure = () => {
        const next = el.clientWidth;
        const nextWidth = next > 0 && pagesCountRef.current >= 2 ? next : 0;
        setWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      };
      measure();
      if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(() => measure());
        observer.observe(el);
        return () => observer.disconnect();
      }
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }, [n]);

    // 接管/宽度/页数变化：首次接管对齐 activeIndex，之后把 scrollLeft 夹回有效范围，再重算。
    useLayoutEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      if (!ready) {
        wasReadyRef.current = false;
        clearFlip();
        lastIndexRef.current = activeIndexRef.current;
        return;
      }
      const w = width || el.clientWidth || 1;
      if (!wasReadyRef.current) {
        wasReadyRef.current = true;
        const initial = clamp(activeIndexRef.current, 0, n - 1);
        el.scrollLeft = initial * w;
        lastIndexRef.current = initial;
      } else {
        const maxLeft = Math.max(0, n - 1) * w;
        if (el.scrollLeft > maxLeft) el.scrollLeft = maxLeft;
      }
      update();
    }, [clearFlip, n, ready, update, width]);

    // resetKey 变化：清理当前翻转，横向回到最左并从 0 重新同步（强制回调一次 0）。
    useLayoutEffect(() => {
      clearFlip();
      const el = scrollRef.current;
      if (el) el.scrollLeft = 0;
      if (!readyRef.current) {
        lastIndexRef.current = activeIndexRef.current;
        return;
      }
      lastIndexRef.current = -1;
      update();
    }, [clearFlip, resetKey, update]);

    // 卸载时清理覆盖层、取消动画与兜底计时器。
    useEffect(() => () => clearFlip(), [clearFlip]);

    // 减少动态偏好变化时立即重算（命中时清理当前翻转）；兼容只有 addListener 的旧 matchMedia。
    useEffect(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      let query: MediaQueryList;
      try {
        query = window.matchMedia(REDUCED_MOTION_QUERY);
      } catch {
        return;
      }
      if (!query) return;
      const onChange = () => update();
      if (typeof query.addEventListener === 'function') {
        query.addEventListener('change', onChange);
        return () => query.removeEventListener('change', onChange);
      }
      if (typeof query.addListener === 'function') {
        query.addListener(onChange);
        return () => query.removeListener(onChange);
      }
      return;
    }, [update]);

    const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!readyRef.current || pagesCountRef.current < 2) return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as Element | null;
      const el = scrollRef.current;
      if (target && target !== el && typeof target.closest === 'function' && target.closest(INTERACTIVE_SELECTOR)) {
        return;
      }
      const current = computeIndex();
      let next: number | null = null;
      if (event.key === 'ArrowRight' || event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey)) {
        next = current + 1;
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp' || (event.key === ' ' && event.shiftKey)) {
        next = current - 1;
      } else if (event.key === 'Home') {
        next = 0;
      } else if (event.key === 'End') {
        next = pagesCountRef.current - 1;
      }
      if (next === null) return;
      event.preventDefault();
      goTo(next);
    };

    const rootClassName = ['scroll-page-turn', ready ? 'is-ready' : '', className ?? ''].filter(Boolean).join(' ');
    const rootStyle = ready
      ? ({ '--spt-pages': String(n), '--spt-page-width': `${width}px` } as CSSProperties)
      : undefined;
    const safeActive = n > 0 ? clamp(activeIndex, 0, n - 1) : 0;

    return (
      <div
        ref={scrollRef}
        className={rootClassName}
        style={rootStyle}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        onScroll={update}
        onKeyDown={handleKeyDown}
      >
        {ready ? (
          <div className="scroll-page-turn__track">
            {pages.map((page, index) => (
              <div
                key={index}
                ref={(node) => {
                  pageRefs.current[index] = node;
                }}
                className="scroll-page-turn__page"
                style={{ zIndex: n - index }}
                data-page-index={index}
                data-testid={pageTestId}
              >
                <div className="scroll-page-turn__front">{page}</div>
              </div>
            ))}
          </div>
        ) : (
          pages[safeActive] ?? null
        )}
      </div>
    );
  },
);

export default ScrollPageTurn;
