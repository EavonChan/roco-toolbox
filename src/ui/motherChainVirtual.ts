/**
 * 母本链清单「行级虚拟化」纯函数与测量工具（2026-12-19 PERF3，#129 正向增量，按最新 test 适配）。
 *
 * 背景：已收集 198 条母本链。旧实现「首帧 2 组 + 空闲补齐 + 骨架」最终仍把 198 行全部挂进 DOM，
 * 按图鉴号更是一次性把 198 行塞进一个分区一起挂出。现在只挂视口附近的行，
 * 其余行用分区内 `<ul>` 的 padding-top / padding-bottom 等高占位撑住。
 *
 * 最新 test 的现行口径（不能回退）：
 * - RV-107：每组独立一行分区外壳 / 标题；不按旧的 `packEggGroupsIntoRows` 合并小组；
 * - RV-97 / RV-102：卡片网格 `repeat(auto-fit, minmax(44px, 1fr))`，实际列数随分区宽度变化；
 * - 横屏 ≥1000px 时 `.mother-chain-list` 自己排 2 列（收起筛选且够宽时 3 列）。
 * 所以虚拟窗口是**每个分区各自的局部行窗口**，不是把所有分区假设成单列线性串起来。
 *
 * 记 T = 分区总行数、W = 窗口内行数、stride = 行高 + 行距（gap）：
 *
 *   非空窗口（localStart..localEnd，W = localEnd - localStart > 0）：
 *     topPad    = localStart * stride
 *     bottomPad = (T - localEnd) * stride
 *     窗口内容高 = W * 行高 + (W - 1) * gap = W * stride - gap
 *     合计 = T * stride - gap = T * 行高 + (T - 1) * gap ✅
 *
 *   空窗口（整个分区在视口上方或下方）：
 *     整段占位 = T * stride - gap（不能写 T * stride，否则多一个 gap）
 *
 * 行高：现行母本卡固定 104px（PetCardLayout h-[104px]）+ gap-1(4px) = 108。
 */

/** 母本卡行高（`PetCardLayout` 的 `h-[104px]`，2026-12-16 现行口径；不再有旧 156px 大卡） */
export const MOTHER_ROW_HEIGHT_PX = 104;
/** 卡片网格行距（`ul.grid.gap-1` = 0.25rem = 4px） */
export const MOTHER_ROW_GAP_PX = 4;
/** 可见行上下各多挂的 grid 行数（母本卡一行是 4~7 张真卡，取 1 控制挂载成本） */
export const MOTHER_OVERSCAN_ROWS = 1;
/** jsdom（无布局）滚动定位估算用：分区标题行高度、分区间距（`gap-2` / `space-y-2`）。 */
export const MOTHER_TITLE_FALLBACK_PX = 28;
export const MOTHER_SECTION_GAP_PX = 8;
/** 单张母本卡的 CSS 最小列宽（`minmax(44px, 1fr)`，RV-97/102） */
export const MOTHER_CARD_MIN_TRACK_PX = 44;
/** `ul.grid.gap-1` 的列间距 */
export const MOTHER_CARD_GRID_GAP_PX = 4;
/** 母本网格左右 `px-2`（各 8px） */
export const MOTHER_CARD_GRID_PADDING_X_PX = 16;

export interface MotherRowMetrics {
  height: number;
  gap: number;
  stride: number;
}

export interface MotherSectionLayout {
  /** 该分区第一行在整张链清单里的全局行号（分区独立开窗后固定为 0，保留给占位公式） */
  startRow: number;
  /** 该分区的 grid 行数 = ceil(条数 / 实际列数) */
  rows: number;
}

export interface MotherRowWindow {
  /** 窗口起始局部行（含） */
  startRow: number;
  /** 窗口结束局部行（不含）；startRow === endRow 表示空窗口（整段在视口上方/下方） */
  endRow: number;
}

/** 分区内容区（ul 盒子）的纵向范围；top/bottom 与 viewTop/viewBottom 同一坐标系。 */
export interface MotherSectionBounds {
  top: number;
  bottom: number;
}

/** jsdom / 首帧无布局时的确定性行高回退 */
export function fallbackMotherRowMetrics(): MotherRowMetrics {
  return {
    height: MOTHER_ROW_HEIGHT_PX,
    gap: MOTHER_ROW_GAP_PX,
    stride: MOTHER_ROW_HEIGHT_PX + MOTHER_ROW_GAP_PX,
  };
}

function autoFitColumnCount(contentWidth: number, gap: number, minTrack: number): number {
  if (!Number.isFinite(contentWidth) || contentWidth <= 0) return 1;
  const safeGap = Number.isFinite(gap) && gap >= 0 ? gap : MOTHER_CARD_GRID_GAP_PX;
  const safeTrack = Number.isFinite(minTrack) && minTrack > 0 ? minTrack : MOTHER_CARD_MIN_TRACK_PX;
  return Math.max(1, Math.floor((contentWidth + safeGap) / (safeTrack + safeGap)));
}

/**
 * 现行 auto-fit 模板的实际列数估算：n 列需要 n*minTrack + (n-1)*gap ≤ contentWidth。
 * jsdom / 首帧无布局时可确定性估算；真实浏览器挂载后用 `measureAutoFitColumns` 实测覆盖。
 */
export function estimateAutoFitColumns(
  sectionWidth: number,
  options: { minTrackPx?: number; gapPx?: number; horizontalPaddingPx?: number } = {},
): number {
  const padding = options.horizontalPaddingPx ?? MOTHER_CARD_GRID_PADDING_X_PX;
  const contentWidth = (Number.isFinite(sectionWidth) ? sectionWidth : 0) - padding;
  return autoFitColumnCount(
    contentWidth,
    options.gapPx ?? MOTHER_CARD_GRID_GAP_PX,
    options.minTrackPx ?? MOTHER_CARD_MIN_TRACK_PX,
  );
}

/** 实测一个分区 ul 的 auto-fit 实际列数；jsdom / 无宽度返回 null（调用方保留 fallback） */
export function measureAutoFitColumns(list: HTMLElement | null): number | null {
  if (!list || typeof window === 'undefined') return null;
  const rect = list.getBoundingClientRect();
  if (!(rect.width > 0)) return null;
  let gap = MOTHER_CARD_GRID_GAP_PX;
  let paddingLeft = 8;
  let paddingRight = 8;
  try {
    const style = window.getComputedStyle(list);
    const columnGap = parseFloat(style.columnGap || '');
    const gapValue = parseFloat(style.gap || '');
    if (Number.isFinite(columnGap) && columnGap >= 0) gap = columnGap;
    else if (Number.isFinite(gapValue) && gapValue >= 0) gap = gapValue;
    const left = parseFloat(style.paddingLeft || '');
    const right = parseFloat(style.paddingRight || '');
    if (Number.isFinite(left) && left >= 0) paddingLeft = left;
    if (Number.isFinite(right) && right >= 0) paddingRight = right;
  } catch {
    /* 保留 px-2 / gap-1 的确定值 */
  }
  return autoFitColumnCount(rect.width - paddingLeft - paddingRight, gap, MOTHER_CARD_MIN_TRACK_PX);
}

/** 分区 `<ul>` 的上下占位（px）。layout.startRow 为 0 时 window 就是局部行窗口。 */
export function sectionWindowPadding(
  layout: MotherSectionLayout,
  window: MotherRowWindow,
  stride: number,
  gap: number,
): { top: number; bottom: number } {
  if (layout.rows <= 0) return { top: 0, bottom: 0 };
  const localStartRow = Math.max(0, Math.min(layout.rows, window.startRow - layout.startRow));
  const localEndRow = Math.max(
    localStartRow,
    Math.min(layout.rows, window.endRow - layout.startRow),
  );
  if (localEndRow <= localStartRow) {
    const fullHeight = Math.max(0, layout.rows * stride - gap);
    return localStartRow >= layout.rows
      ? { top: fullHeight, bottom: 0 }
      : { top: 0, bottom: fullHeight };
  }
  return {
    top: localStartRow * stride,
    bottom: (layout.rows - localEndRow) * stride,
  };
}

/**
 * 无布局环境（jsdom / 首帧）用的分区内容框估算坐标：
 * 分区按 `sectionColumns` 列网格流式摆放（1 列竖屏 / 2 列横屏 / 3 列收起筛选够宽），
 * 每个分区高度 = 标题行 + 全量内容高，行/分区间 gap 与现行 CSS 一致（4 / 8px）。
 * 只用于 jsdom 滚动定位，真实浏览器一律以 DOM 实测 rect 为准。
 */
export function fallbackMotherSectionBounds(
  sectionGroupCounts: readonly number[],
  cardColumns: number,
  stride: number,
  gap: number,
  sectionColumns = 1,
  titleHeight = MOTHER_TITLE_FALLBACK_PX,
  sectionGap = MOTHER_SECTION_GAP_PX,
): MotherSectionBounds[] {
  const safeCardColumns = Math.max(1, Math.floor(cardColumns) || 1);
  const safeSectionColumns = Math.max(1, Math.floor(sectionColumns) || 1);
  const heights = sectionGroupCounts.map((count) => {
    const rows = count > 0 ? Math.ceil(count / safeCardColumns) : 0;
    const contentHeight = rows > 0 ? Math.max(0, rows * stride - gap) : 0;
    return { height: titleHeight + contentHeight, contentHeight };
  });
  const bounds: MotherSectionBounds[] = new Array(sectionGroupCounts.length);
  let y = 0;
  for (let start = 0; start < heights.length; start += safeSectionColumns) {
    const end = Math.min(heights.length, start + safeSectionColumns);
    let rowHeight = 0;
    for (let index = start; index < end; index += 1) {
      rowHeight = Math.max(rowHeight, heights[index].height);
    }
    for (let index = start; index < end; index += 1) {
      const top = y + titleHeight;
      bounds[index] = { top, bottom: top + heights[index].contentHeight };
    }
    y += rowHeight + sectionGap;
  }
  return bounds;
}

/**
 * 单个分区在给定可见纵向范围内的局部行窗口（含上下 overscan 行）。
 * 分区完全在视口下方 → 0..0（整段占位在底部）；完全在上方 → rows..rows（整段占位在顶部）。
 * 注意：空窗口必须保留在 0..0 或 rows..rows，不能套用「至少一行」的全局 clamp。
 */
export function localMotherRowWindow(
  contentTop: number,
  contentBottom: number,
  viewTop: number,
  viewBottom: number,
  totalRows: number,
  stride: number,
  gap: number,
  overscan = MOTHER_OVERSCAN_ROWS,
): MotherRowWindow {
  if (totalRows <= 0 || stride <= 0) return { startRow: 0, endRow: 0 };
  const expanded = Math.max(0, overscan) * stride;
  const paddedTop = viewTop - expanded;
  const paddedBottom = viewBottom + expanded;
  if (paddedBottom <= contentTop) return { startRow: 0, endRow: 0 };
  const contentEnd = Number.isFinite(contentBottom)
    ? contentBottom
    : contentTop + Math.max(0, totalRows * stride - gap);
  if (paddedTop >= contentEnd) return { startRow: totalRows, endRow: totalRows };
  const startRow = Math.max(
    0,
    Math.min(totalRows - 1, Math.floor((Math.max(paddedTop, contentTop) - contentTop) / stride)),
  );
  const endRow = Math.max(
    startRow + 1,
    Math.min(totalRows, Math.ceil((Math.min(paddedBottom, contentEnd) - contentTop) / stride)),
  );
  return { startRow, endRow };
}

/** 横屏 / 竖屏收集页真正的滚动容器是 `.collection-main`；判定与 PetList 同一口径。 */
export function findMotherScrollContainer(start: HTMLElement): HTMLElement | null {
  if (typeof window === 'undefined') return null;
  let node = start.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/** 当前 window 滚动位置（jsdom 测试可直接覆盖 window.scrollY） */
export function readWindowScrollY(): number {
  if (typeof window === 'undefined') return 0;
  const value = window.scrollY ?? window.pageYOffset;
  return Number.isFinite(value) ? value : 0;
}
