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
  /** 兼容保留：旧逐卡翻转槽位选择器；整页轻量过渡不再克隆卡片。 */
  flipItemSelector?: string;
}

export interface ScrollPageTurnHandle {
  goTo(index: number): boolean;
  index(): number;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const INTERACTIVE_SELECTOR = 'a, button, input, textarea, select, [contenteditable]';
const TURN_DURATION = 220;
const TURN_DISTANCE = 24;
const TURN_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** 整页轻量过渡关键帧：前进从右侧轻滑入、后退从左侧轻滑入，仅 transform + opacity。 */
function turnKeyframes(direction: 1 | -1): Keyframe[] {
  return [
    { opacity: 0, transform: `translate3d(${direction * TURN_DISTANCE}px, 0px, 0px)` },
    { opacity: 1, transform: 'translate3d(0px, 0px, 0px)' },
  ];
}

interface ActiveTurnRun {
  animation: Animation;
  front: HTMLElement;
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

/** prefers-reduced-motion: reduce 或 html[data-motion='off'] 任一命中即跳过整页过渡。 */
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

function disposeTurnRun(run: ActiveTurnRun): void {
  if (run.disposed) return;
  run.disposed = true;
  try {
    if (run.animation.finished && typeof run.animation.finished.catch === 'function') {
      run.animation.finished.catch(() => undefined);
    }
    run.animation.cancel();
  } catch {
    /* 动画已不可取消时忽略 */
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
    run.front.removeAttribute('data-turning');
  } catch {
    /* 节点已卸载时忽略 */
  }
}

/**
 * 滚动翻页原语（横向，2026-12-27 轻量化）：
 * sticky 页横向排在轨道里，左右滚动位置决定当前页（过半页即切换）。
 * 渐进接管：clientWidth <= 0 或 pages < 2 时只渲染当前页；测得宽度后加 .is-ready 渲染轨道与全部页。
 * 切页时仅当前页可读可聚焦；普通动态下对 active page 的 .scroll-page-turn__front 播一次
 * 220ms transform + opacity 整页轻量过渡（不克隆卡片 DOM、不逐张测量 getBoundingClientRect）。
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
    const wasReadyRef = useRef(false);
    const activeTurnRef = useRef<ActiveTurnRun | null>(null);

    const currentPageWidth = useCallback((): number => {
      return widthRef.current || scrollRef.current?.clientWidth || 1;
    }, []);

    const computeIndex = useCallback((): number => {
      const el = scrollRef.current;
      const count = pagesCountRef.current;
      if (!el || count < 1) return 0;
      return clamp(Math.round(el.scrollLeft / currentPageWidth()), 0, count - 1);
    }, [currentPageWidth]);

    /** 立即结束并清理当前整页过渡：取消动画并去掉 will-change 标记。 */
    const clearTurn = useCallback(() => {
      const run = activeTurnRef.current;
      if (!run) return;
      activeTurnRef.current = null;
      disposeTurnRun(run);
    }, []);

    /** 仅当前页 is-active 可见可读可聚焦，其余 inert + aria-hidden；状态未变时不写 DOM。 */
    const commitActive = useCallback((index: number) => {
      const list = pageRefs.current;
      const count = pagesCountRef.current;
      for (let i = 0; i < count; i += 1) {
        const page = list[i];
        if (!page) continue;
        if (i === index) {
          if (!page.classList.contains('is-active')) page.classList.add('is-active');
          if (page.hasAttribute('inert')) page.removeAttribute('inert');
          if (page.hasAttribute('aria-hidden')) page.removeAttribute('aria-hidden');
        } else {
          if (page.classList.contains('is-active')) page.classList.remove('is-active');
          if (!page.hasAttribute('inert')) page.setAttribute('inert', '');
          if (page.getAttribute('aria-hidden') !== 'true') page.setAttribute('aria-hidden', 'true');
        }
      }
    }, []);

    const startTurn = useCallback(
      (oldIndex: number, newIndex: number, list: Array<HTMLDivElement | null>) => {
        const newPage = list[newIndex];
        const direction: 1 | -1 = newIndex > oldIndex ? 1 : -1;

        // 快速连续切页：先清理上一轮过渡，再提交当前页可见性。
        clearTurn();
        commitActive(newIndex);
        if (!newPage) return;

        const front = newPage.querySelector<HTMLElement>('.scroll-page-turn__front');
        if (
          !front ||
          typeof front.animate !== 'function' ||
          typeof Element === 'undefined' ||
          typeof (Element.prototype as unknown as { animate?: unknown }).animate !== 'function'
        ) {
          return;
        }

        let animation: Animation;
        try {
          front.setAttribute('data-turning', 'true');
          animation = front.animate(turnKeyframes(direction), {
            duration: TURN_DURATION,
            easing: TURN_EASING,
            fill: 'both',
          });
        } catch {
          try {
            front.removeAttribute('data-turning');
          } catch {
            /* 节点已卸载时忽略 */
          }
          return;
        }

        if (!animation || !animation.finished) {
          try {
            animation?.cancel();
          } catch {
            /* 忽略 */
          }
          try {
            front.removeAttribute('data-turning');
          } catch {
            /* 忽略 */
          }
          return;
        }

        const run: ActiveTurnRun = {
          animation,
          front,
          timer: null,
          disposed: false,
        };
        activeTurnRef.current = run;
        try {
          run.timer = window.setTimeout(() => {
            if (activeTurnRef.current === run) clearTurn();
          }, TURN_DURATION + 160);
        } catch {
          run.timer = null;
        }
        Promise.resolve(animation.finished)
          .catch(() => undefined)
          .then(() => {
            if (activeTurnRef.current === run) clearTurn();
          });
      },
      [clearTurn, commitActive],
    );

    /**
     * 从 scrollLeft / 页宽现算当前页并写 DOM：
     * - 过半页切页：index = clamp(Math.round(scrollLeft / pageWidth), 0, n - 1)；
     * - 页码未变化时只做无写入的状态校验，不触发重排；
     * - 普通动态且页码变化时对 active page 播一次整页轻量过渡（前进从右 / 后退从左）；
     * - 减少动态或 data-motion=off 直接提交；页码变化时回调 onIndexChange。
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
      if (index === prev) {
        if (activeTurnRef.current && readMotionDisabled()) clearTurn();
        commitActive(index);
        return;
      }

      const reduce = readMotionDisabled();
      lastIndexRef.current = index;
      if (!reduce && prev >= 0 && prev < count) {
        startTurn(prev, index, list);
      } else {
        clearTurn();
        commitActive(index);
      }
      onIndexChangeRef.current?.(index);
    }, [clearTurn, commitActive, currentPageWidth, startTurn]);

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

    // 接管/宽度/页数变化：首次接管对齐 activeIndex；之后宽度/页数变化按当前页重定位，避免误切页。
    useLayoutEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      if (!ready) {
        wasReadyRef.current = false;
        clearTurn();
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
        const current = clamp(lastIndexRef.current, 0, n - 1);
        el.scrollLeft = current * w;
      }
      update();
    }, [clearTurn, n, ready, update, width]);

    // resetKey 变化：清理当前过渡，横向回到最左并从 0 重新同步（强制回调一次 0）。
    useLayoutEffect(() => {
      clearTurn();
      const el = scrollRef.current;
      if (el) el.scrollLeft = 0;
      if (!readyRef.current) {
        lastIndexRef.current = activeIndexRef.current;
        return;
      }
      lastIndexRef.current = -1;
      update();
    }, [clearTurn, resetKey, update]);

    // 卸载时清理过渡动画与兜底计时器。
    useEffect(() => () => clearTurn(), [clearTurn]);

    // 减少动态偏好变化时立即重算（命中时清理当前过渡）；兼容只有 addListener 的旧 matchMedia。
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
