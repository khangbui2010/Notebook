import React, {useEffect, useRef} from 'react';
import {
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  type NotebookLayoutMode,
} from '../../types/notebook';

interface PageViewportProps {
  layoutMode: NotebookLayoutMode;
  hasTwoSheetsInSpread: boolean;
  fitToScreen: boolean;
  zoom: number;
  onFitZoomChange: (fitScale: number) => void;
  children: React.ReactNode;
}

const VIEWPORT_PAD_X = 32;
const VIEWPORT_PAD_Y = 24;
const MIN_FIT_SCALE = 0.35;
const MAX_FIT_SCALE = 1.65;

export const PageViewport: React.FC<PageViewportProps> = ({
  layoutMode,
  hasTwoSheetsInSpread,
  fitToScreen,
  zoom,
  onFitZoomChange,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const onFitZoomChangeRef = useRef(onFitZoomChange);
  onFitZoomChangeRef.current = onFitZoomChange;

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

  const scaledW = Math.round(contentW * zoom);
  const scaledH = Math.round(contentH * zoom);

  return (
    <div
      ref={containerRef}
      className={`flex-1 bg-[var(--desk-bg)] ${
        fitToScreen ? 'overflow-hidden' : 'overflow-auto'
      }`}
    >
      <div className="flex min-h-full min-w-full items-center justify-center px-4 py-3">
        {/* Exact scaled layout spacer so zero phantom scrollbars appear */}
        <div
          className="relative shrink-0"
          style={{
            width: `${scaledW}px`,
            height: `${scaledH}px`,
          }}
        >
          <div
            className={
              layoutMode === 'spread'
                ? 'notebook-spread flex w-fit items-start'
                : 'flex w-fit items-start'
            }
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
