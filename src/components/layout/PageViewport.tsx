import React, {useEffect, useLayoutEffect, useRef} from 'react';
import {remeasureAllCodeEditors} from '../../editor/code/codeMeasure';
import type {PageFlipState} from '../../hooks/usePageFlip';
import {
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  type NotebookLayoutMode,
} from '../../types/notebook';

export interface PendingScrollRestore {
  nonce: number;
  scrollLeft: number;
  scrollTop: number;
}

interface PageViewportProps {
  layoutMode: NotebookLayoutMode;
  hasTwoSheetsInSpread: boolean;
  fitToScreen: boolean;
  zoom: number;
  flipState: PageFlipState | null;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  pendingScrollRestore?: PendingScrollRestore | null;
  onConsumeScrollRestore?: () => void;
  onScrollChange?: (pos: {scrollLeft: number; scrollTop: number}) => void;
  onFitZoomChange: (fitScale: number) => void;
  onWheelZoom: (nextZoom: number) => void;
  children: React.ReactNode;
}

interface ZoomAnchor {
  pageX: number;
  pageY: number;
  viewportX: number;
  viewportY: number;
}

const VIEWPORT_PAD_X = 32;
const VIEWPORT_PAD_Y = 24;
const MIN_FIT_SCALE = 0.35;
const MAX_FIT_SCALE = 1.65;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;

export const PageViewport: React.FC<PageViewportProps> = ({
  layoutMode,
  hasTwoSheetsInSpread,
  fitToScreen,
  zoom,
  flipState,
  scrollContainerRef,
  pendingScrollRestore,
  onConsumeScrollRestore,
  onScrollChange,
  onFitZoomChange,
  onWheelZoom,
  children,
}) => {
  const internalContainerRef = useRef<HTMLDivElement>(null);
  const containerRef = scrollContainerRef ?? internalContainerRef;
  const stageRef = useRef<HTMLDivElement>(null);
  const pendingAnchorRef = useRef<ZoomAnchor | null>(null);
  const restoringScrollRef = useRef(false);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onFitZoomChangeRef = useRef(onFitZoomChange);
  onFitZoomChangeRef.current = onFitZoomChange;
  const onWheelZoomRef = useRef(onWheelZoom);
  onWheelZoomRef.current = onWheelZoom;
  const onScrollChangeRef = useRef(onScrollChange);
  onScrollChangeRef.current = onScrollChange;
  const onConsumeScrollRestoreRef = useRef(onConsumeScrollRestore);
  onConsumeScrollRestoreRef.current = onConsumeScrollRestore;

  const sheetCount = layoutMode === 'spread' && hasTwoSheetsInSpread ? 2 : 1;
  const contentW = A5_PAGE_WIDTH_PX * sheetCount;
  const contentH = A5_PAGE_HEIGHT_PX;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const computeFit = () => {
      const availW = Math.max(180, el.clientWidth - VIEWPORT_PAD_X);
      const availH = Math.max(180, el.clientHeight - VIEWPORT_PAD_Y);
      const rawScale = Math.min(availW / contentW, availH / contentH, MAX_FIT_SCALE);
      const clamped = Math.max(MIN_FIT_SCALE, Math.round(rawScale * 1000) / 1000);
      onFitZoomChangeRef.current(clamped);
    };

    computeFit();

    const observer = new ResizeObserver(() => computeFit());
    observer.observe(el);
    return () => observer.disconnect();
  }, [contentW, contentH]);

  // Ctrl + wheel / touchpad two-finger pinch zoom anchored at the pointer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;

      // Always block browser page zoom over the writing surface
      event.preventDefault();
      event.stopPropagation();

      if (event.deltaY === 0) return;

      const currentZoom = zoomRef.current;
      // Smooth continuous factor for touchpad pinch; crisp ~10-12% notch for mouse wheel
      const sensitivity =
        event.deltaMode === 1
          ? 0.04
          : Math.abs(event.deltaY) >= 50
            ? 0.0012
            : 0.006;
      const factor = Math.exp(-event.deltaY * sensitivity);
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round(currentZoom * factor * 1000) / 1000),
      );

      if (Math.abs(nextZoom - currentZoom) < 0.001) return;

      const stageEl = stageRef.current;
      if (stageEl) {
        const containerRect = el.getBoundingClientRect();
        const stageRect = stageEl.getBoundingClientRect();
        pendingAnchorRef.current = {
          pageX: (event.clientX - stageRect.left) / currentZoom,
          pageY: (event.clientY - stageRect.top) / currentZoom,
          viewportX: event.clientX - containerRect.left,
          viewportY: event.clientY - containerRect.top,
        };
      }

      onWheelZoomRef.current(nextZoom);
    };

    el.addEventListener('wheel', handleWheel, {passive: false});
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Re-align scroll position immediately after React commits the new zoom so the point under cursor stays still
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    pendingAnchorRef.current = null;

    const el = containerRef.current;
    const stageEl = stageRef.current;
    if (!el || !stageEl) return;

    const containerRect = el.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();

    const desiredStageLeft = containerRect.left + anchor.viewportX - anchor.pageX * zoom;
    const desiredStageTop = containerRect.top + anchor.viewportY - anchor.pageY * zoom;

    el.scrollLeft += stageRect.left - desiredStageLeft;
    el.scrollTop += stageRect.top - desiredStageTop;
  }, [zoom]);

  // Restore saved scroll position after zoom / layout mode commits
  useLayoutEffect(() => {
    if (!pendingScrollRestore) return;
    const el = containerRef.current;
    if (!el) return;

    restoringScrollRef.current = true;
    const apply = () => {
      el.scrollLeft = pendingScrollRestore.scrollLeft;
      el.scrollTop = pendingScrollRestore.scrollTop;
    };
    apply();

    const raf = window.requestAnimationFrame(() => {
      if (containerRef.current) {
        containerRef.current.scrollLeft = pendingScrollRestore.scrollLeft;
        containerRef.current.scrollTop = pendingScrollRestore.scrollTop;
      }
      restoringScrollRef.current = false;
      onConsumeScrollRestoreRef.current?.();
    });

    return () => {
      window.cancelAnimationFrame(raf);
      restoringScrollRef.current = false;
    };
  }, [pendingScrollRestore, zoom, layoutMode, fitToScreen, containerRef]);

  // Re-measure all CodeMirror editors whenever the 3D flip finishes
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const handleAnimationEnd = (e: AnimationEvent) => {
      if (e.target instanceof HTMLElement && e.target.classList.contains('notebook-sheet')) {
        remeasureAllCodeEditors();
      }
    };
    stageEl.addEventListener('animationend', handleAnimationEnd);
    return () => {
      stageEl.removeEventListener('animationend', handleAnimationEnd);
    };
  }, []);

  // Re-measure CodeMirror when flipState settles back to idle (handles reduced motion / timeout)
  const prevFlipRef = useRef<PageFlipState | null>(null);
  useEffect(() => {
    if (prevFlipRef.current !== null && flipState === null) {
      remeasureAllCodeEditors();
    }
    prevFlipRef.current = flipState;
  }, [flipState]);

  // Re-measure CodeMirror when zoom or 1/2-page layout mode changes (CSS transform scale changes do not fire ResizeObserver)
  useLayoutEffect(() => {
    if (flipState !== null) return;
    remeasureAllCodeEditors();
  }, [zoom, layoutMode, hasTwoSheetsInSpread, flipState]);

  const scaledW = Math.round(contentW * zoom);
  const scaledH = Math.round(contentH * zoom);

  const flipClass = flipState
    ? `ntb-flip-${layoutMode === 'spread' ? 'spread' : 'single'}-${flipState.dir}-${flipState.parity}`
    : '';

  return (
    <div
      ref={containerRef}
      onScroll={(e) => {
        if (restoringScrollRef.current || pendingScrollRestore) return;
        const target = e.currentTarget;
        onScrollChangeRef.current?.({
          scrollLeft: target.scrollLeft,
          scrollTop: target.scrollTop,
        });
      }}
      className={`flex-1 bg-[var(--desk-bg)] ${
        fitToScreen ? 'overflow-hidden' : 'overflow-auto'
      }`}
    >
      {/* Using m-auto on the spacer instead of items-center/justify-center guarantees all 4 edges stay scrollable when zoomed in */}
      <div className={`flex min-h-full min-w-full ${fitToScreen ? 'p-3' : 'w-max min-w-full p-6'}`}>
        <div
          className="relative m-auto shrink-0"
          style={{
            width: `${scaledW}px`,
            height: `${scaledH}px`,
          }}
        >
          <div
            ref={stageRef}
            className={`ntb-flip-stage ${
              layoutMode === 'spread'
                ? 'notebook-spread flex w-fit items-start'
                : 'flex w-fit items-start'
            } ${flipClass}`}
            style={{
              width: `${contentW}px`,
              height: `${contentH}px`,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
