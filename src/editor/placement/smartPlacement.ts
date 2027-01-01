import type {Editor} from '@tiptap/react';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  getTableRowHeightsPx,
  TABLE_AREA_TOP_PX,
  type NotebookPage,
  type NotebookPageFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageTable,
} from '../../types/notebook';

export interface PlacedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type InsertBlockKind = 'image' | 'table' | 'graph' | 'code' | 'math';

export interface PendingInsertEffect {
  nonce: number;
  pageId: string;
  kind: InsertBlockKind;
  itemId: string;
  focusCode?: boolean;
}

export interface FlashingInsertTarget {
  pageId: string;
  kind: InsertBlockKind;
  itemId: string;
  nonce: number;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function snapDownToLine(y: number): number {
  return Math.max(0, Math.floor(y / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX);
}

function snapUpToLine(y: number): number {
  return Math.max(0, Math.ceil((y - 0.5) / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX);
}

function rectsOverlap(a: PlacedRect, b: PlacedRect, tolerancePx = 2): boolean {
  return (
    a.x < b.x + b.width - tolerancePx &&
    a.x + a.width > b.x + tolerancePx &&
    a.y < b.y + b.height - tolerancePx &&
    a.y + a.height > b.y + tolerancePx
  );
}

export function estimateTableHeightPx(table: NotebookPageTable): number {
  const heights = getTableRowHeightsPx(table, A5_LINE_HEIGHT_PX);
  return Math.max(A5_LINE_HEIGHT_PX, heights.reduce((s, h) => s + h, 0));
}

export function estimateFloatHeightPx(fl: NotebookPageFloat): number {
  if (fl.kind === 'code') {
    const lineCount = Math.max(1, fl.code.split('\n').length);
    // Header (~30px) + padding + visible code lines (approx 20px each)
    const approxPx = 48 + lineCount * 21;
    return Math.max(3, Math.ceil(approxPx / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
  }
  return A5_LINE_HEIGHT_PX * 3;
}

export function ratioRectToWritingArea(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): PlacedRect {
  return {
    x: rect.x * A5_PAGE_WIDTH_PX,
    y: rect.y * A5_PAGE_HEIGHT_PX - TABLE_AREA_TOP_PX,
    width: rect.width * A5_PAGE_WIDTH_PX,
    height: rect.height * A5_PAGE_HEIGHT_PX,
  };
}

export function writingAreaYToRatioY(yWa: number): number {
  return (yWa + TABLE_AREA_TOP_PX) / A5_PAGE_HEIGHT_PX;
}

/**
 * Collects all occupied block bounding boxes on a page in writing-area logical px (620×810).
 * Reads real rendered heights from DOM when the page is mounted (zoom-invariant),
 * falling back to model estimates otherwise.
 */
export function collectPageOccupiedRects(
  page: NotebookPage,
  pageEl?: HTMLElement | null,
): PlacedRect[] {
  const rects: PlacedRect[] = [];
  const linedEl = pageEl?.querySelector('.notebook-lined-area') as HTMLElement | null;
  const pageRect = pageEl?.getBoundingClientRect() ?? null;
  const scaleX = pageEl && pageRect && pageRect.width > 0 ? pageRect.width / A5_PAGE_WIDTH_PX : 1;
  const scaleY = pageEl && pageRect && pageRect.height > 0 ? pageRect.height / A5_PAGE_HEIGHT_PX : 1;

  const measureFromDom = (selector: string): PlacedRect | null => {
    if (!pageEl || !linedEl || !pageRect) return null;
    const node = pageEl.querySelector(selector) as HTMLElement | null;
    if (!node) return null;
    const r = node.getBoundingClientRect();
    const lr = linedEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return {
      x: (r.left - pageRect.left) / scaleX,
      y: (r.top - lr.top) / scaleY,
      width: r.width / scaleX,
      height: r.height / scaleY,
    };
  };

  for (const tbl of page.tables ?? []) {
    const domRect = measureFromDom(`[data-table-id="${tbl.id}"]`);
    if (domRect) {
      rects.push(domRect);
    } else {
      const width = tbl.colWidths.reduce((s, w) => s + w, 0);
      rects.push({
        x: tbl.x,
        y: tbl.y,
        width,
        height: estimateTableHeightPx(tbl),
      });
    }
  }

  for (const fl of page.floats ?? []) {
    const domRect = measureFromDom(`[data-float-id="${fl.id}"]`);
    if (domRect) {
      rects.push(domRect);
    } else {
      rects.push({
        x: fl.x,
        y: fl.y,
        width: fl.width,
        height: estimateFloatHeightPx(fl),
      });
    }
  }

  for (const img of page.images ?? []) {
    rects.push(ratioRectToWritingArea(img));
  }

  for (const graph of page.graphs ?? []) {
    rects.push(ratioRectToWritingArea(graph));
  }

  return rects;
}

/**
 * Computes the preferred logical starting Y (in writing-area px `[0, 810]`, snapped to 27px).
 * Priority:
 *   1. Cursor line inside the active page's body TipTap editor (not inside a table cell).
 *   2. Vertical midpoint of the visible slice of the target page inside the scroll viewport.
 */
export function getPreferredInsertY(params: {
  pageId: string;
  blockHeight: number;
  activeEditor: Editor | null;
  viewportEl: HTMLElement | null;
  maxContentHeight?: number;
}): number {
  const {pageId, blockHeight, activeEditor, viewportEl, maxContentHeight = A5_CONTENT_HEIGHT_PX} = params;
  const maxStartY = Math.max(0, snapDownToLine(maxContentHeight - blockHeight));

  const pageEl = findPageElement(viewportEl, pageId);
  const linedEl = pageEl?.querySelector('.notebook-lined-area') as HTMLElement | null;

  // 1. Check active body cursor belonging strictly to the target page
  if (
    activeEditor &&
    !activeEditor.isDestroyed &&
    linedEl &&
    !activeEditor.view.dom.closest('.ntb-table-wrap')
  ) {
    const edSheet = activeEditor.view.dom.closest('.notebook-sheet') as HTMLElement | null;
    if (edSheet?.getAttribute('data-page-id') === pageId) {
      try {
        const coords = activeEditor.view.coordsAtPos(activeEditor.state.selection.head);
        const lr = linedEl.getBoundingClientRect();
        if (lr.height > 0) {
          const scaleY = lr.height / maxContentHeight;
          const rawY = (coords.top - lr.top) / scaleY;
          if (Number.isFinite(rawY)) {
            return Math.max(0, Math.min(maxStartY, snapDownToLine(rawY)));
          }
        }
      } catch {
        // Fall through to viewport midpoint if coordsAtPos throws on edge states
      }
    }
  }

  // 2. No cursor on target page -> center of currently visible region of the target page
  if (viewportEl && linedEl) {
    const vpRect = viewportEl.getBoundingClientRect();
    const lr = linedEl.getBoundingClientRect();
    if (lr.height > 0) {
      const scaleY = lr.height / A5_CONTENT_HEIGHT_PX;
      const visTop = Math.max(vpRect.top, lr.top);
      const visBottom = Math.min(vpRect.bottom, lr.bottom);
      if (visBottom > visTop) {
        const midScreenY = (visTop + visBottom) / 2;
        const midLogicalY = (midScreenY - lr.top) / scaleY;
        const centeredY = midLogicalY - blockHeight / 2;
        return Math.max(0, Math.min(maxStartY, snapDownToLine(centeredY)));
      }
    }
  }

  // Safe fallback if page isn't mounted yet
  return Math.max(0, Math.min(maxStartY, A5_LINE_HEIGHT_PX * 2));
}

function findFreeYOnPage(
  startY: number,
  x: number,
  width: number,
  height: number,
  occupied: PlacedRect[],
  maxContentHeight: number = A5_CONTENT_HEIGHT_PX,
): number | null {
  const maxAllowedY = maxContentHeight - height;
  if (maxAllowedY < 0) {
    // Oversized block taller than one full page — allow at y=0 only if page has no existing blocks
    return occupied.length === 0 ? 0 : null;
  }

  let candidateY = snapDownToLine(Math.max(0, startY));
  // Guard against infinite loop if malformed rects appear
  for (let iter = 0; iter < 60; iter += 1) {
    if (candidateY > maxAllowedY + 0.5) return null;

    const testRect: PlacedRect = {x, y: candidateY, width, height};
    let maxCollidingBottom = -1;

    for (const occ of occupied) {
      if (rectsOverlap(testRect, occ)) {
        const bottom = occ.y + occ.height;
        if (bottom > maxCollidingBottom) {
          maxCollidingBottom = bottom;
        }
      }
    }

    if (maxCollidingBottom < 0) {
      return candidateY;
    }

    const nextY = snapUpToLine(maxCollidingBottom);
    candidateY = nextY > candidateY ? nextY : candidateY + A5_LINE_HEIGHT_PX;
  }

  return null;
}

export interface SmartPlacementResult {
  /** Target page index in the resulting pages array. */
  targetPageIndex: number;
  /** If true, caller must splice a new blank page at `targetPageIndex` before inserting. */
  needsNewPage: boolean;
  /** Writing-area logical Y (px from top of 30-line writing area, snapped to 27px). */
  y: number;
}

/**
 * Finds the best non-overlapping vertical slot starting from `preferredY` on `startPageIndex`.
 * If the page is full, tries `startPageIndex + 1` from y=0; if that page doesn't exist or is
 * also full, requests inserting a new blank page right after `startPageIndex`.
 */
export function resolveSmartPlacement(params: {
  pages: NotebookPage[];
  startPageIndex: number;
  x: number;
  width: number;
  height: number;
  preferredY: number;
  viewportEl: HTMLElement | null;
  extraOccupiedByPageId?: Map<string, PlacedRect[]>;
  maxContentHeight?: number;
}): SmartPlacementResult {
  const {
    pages,
    startPageIndex,
    x,
    width,
    height,
    preferredY,
    viewportEl,
    extraOccupiedByPageId,
    maxContentHeight = A5_CONTENT_HEIGHT_PX,
  } = params;

  const getOccupied = (page: NotebookPage): PlacedRect[] => {
    const pageEl = findPageElement(viewportEl, page.id);
    const base = collectPageOccupiedRects(page, pageEl);
    const extra = extraOccupiedByPageId?.get(page.id);
    return extra && extra.length > 0 ? [...base, ...extra] : base;
  };

  const currentPage = pages[startPageIndex];
  if (currentPage) {
    const fitY = findFreeYOnPage(
      preferredY,
      x,
      width,
      height,
      getOccupied(currentPage),
      maxContentHeight,
    );
    if (fitY !== null) {
      return {targetPageIndex: startPageIndex, needsNewPage: false, y: fitY};
    }
  }

  // Try next page immediately after startPageIndex
  const nextIdx = startPageIndex + 1;
  const nextPage = pages[nextIdx];
  if (nextPage) {
    const fitNextY = findFreeYOnPage(
      0,
      x,
      width,
      height,
      getOccupied(nextPage),
      maxContentHeight,
    );
    if (fitNextY !== null) {
      return {targetPageIndex: nextIdx, needsNewPage: false, y: fitNextY};
    }
  }

  // Next page doesn't exist or is also full -> insert a new blank page right after startPageIndex
  return {targetPageIndex: nextIdx, needsNewPage: true, y: 0};
}

export function findPageElement(
  viewportEl: HTMLElement | null,
  pageId: string,
): HTMLElement | null {
  if (!viewportEl) return null;
  const safeId = pageId.replace(/[^a-zA-Z0-9_-]/g, '');
  return viewportEl.querySelector(`[data-page-id="${safeId}"]`) as HTMLElement | null;
}

export function findInsertBlockElement(
  viewportEl: HTMLElement | null,
  effect: Pick<PendingInsertEffect, 'pageId' | 'kind' | 'itemId'>,
): HTMLElement | null {
  const pageEl = findPageElement(viewportEl, effect.pageId);
  if (!pageEl) return null;
  const safeId = effect.itemId.replace(/[^a-zA-Z0-9_-]/g, '');

  switch (effect.kind) {
    case 'image':
      return (
        (pageEl.querySelector(`[data-selected-image-id="${safeId}"]`) as HTMLElement | null) ??
        (pageEl.querySelector(`[data-image-id="${safeId}"]`) as HTMLElement | null)
      );
    case 'graph':
      return (
        (pageEl.querySelector(`[data-selected-graph-id="${safeId}"]`) as HTMLElement | null) ??
        (pageEl.querySelector(`[data-graph-id="${safeId}"]`) as HTMLElement | null)
      );
    case 'table':
      return pageEl.querySelector(`[data-table-id="${safeId}"]`) as HTMLElement | null;
    case 'code':
    case 'math':
      return pageEl.querySelector(`[data-float-id="${safeId}"]`) as HTMLElement | null;
    default:
      return null;
  }
}

/**
 * Checks visibility of `targetEl` inside `viewportEl` using `getBoundingClientRect()`
 * (accurate across EVERY CSS transform zoom level).
 * If already fully visible within padding, does NOT scroll.
 * Otherwise scrolls cleanly without ever changing focus.
 */
export function scrollElementIntoViewport(
  viewportEl: HTMLElement,
  targetEl: HTMLElement,
  reducedMotion: boolean,
  padPx = 28,
): boolean {
  const vpRect = viewportEl.getBoundingClientRect();
  const elRect = targetEl.getBoundingClientRect();
  if (elRect.width <= 0 || elRect.height <= 0) return false;

  const isVertVisible =
    elRect.top >= vpRect.top + padPx && elRect.bottom <= vpRect.bottom - padPx;
  const isHorizVisible =
    elRect.left >= vpRect.left + padPx && elRect.right <= vpRect.right - padPx;

  if (isVertVisible && isHorizVisible) {
    return false;
  }

  let deltaY = 0;
  if (!isVertVisible) {
    if (elRect.height + padPx * 2 <= vpRect.height) {
      // Center block vertically when it fits comfortably inside the viewport
      const targetTop = vpRect.top + (vpRect.height - elRect.height) / 2;
      deltaY = elRect.top - targetTop;
    } else if (elRect.top < vpRect.top + padPx) {
      deltaY = elRect.top - (vpRect.top + padPx);
    } else {
      deltaY = elRect.bottom - (vpRect.bottom - padPx);
    }
  }

  let deltaX = 0;
  if (!isHorizVisible) {
    if (elRect.width + padPx * 2 <= vpRect.width) {
      const targetLeft = vpRect.left + (vpRect.width - elRect.width) / 2;
      deltaX = elRect.left - targetLeft;
    } else if (elRect.left < vpRect.left + padPx) {
      deltaX = elRect.left - (vpRect.left + padPx);
    } else {
      deltaX = elRect.right - (vpRect.right - padPx);
    }
  }

  const nextLeft = Math.max(0, viewportEl.scrollLeft + deltaX);
  const nextTop = Math.max(0, viewportEl.scrollTop + deltaY);

  if (Math.abs(nextLeft - viewportEl.scrollLeft) < 1 && Math.abs(nextTop - viewportEl.scrollTop) < 1) {
    return false;
  }

  viewportEl.scrollTo({
    left: nextLeft,
    top: nextTop,
    behavior: reducedMotion ? 'auto' : 'smooth',
  });
  return true;
}

export type AnyPageBlockItem =
  | NotebookPageImage
  | NotebookPageTable
  | NotebookPageGraph
  | NotebookPageFloat;
