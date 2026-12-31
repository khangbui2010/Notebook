import {Bookmark} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {getCoverOption} from '../../../../constants/covers';
import {
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  A5_PAGE_WIDTH_PX,
} from '../../../../types/notebook';
import {
  measureBaselineMetrics,
  type BaselineMetrics,
} from '../../../editor/NotebookEditor';

let sharedDemoMetrics: BaselineMetrics | null = null;

/**
 * Reuses the exact same font baseline probe as NotebookEditor so demo text sits
 * identically on the 27px ruled grid in both light and dark modes.
 */
export function useDemoBaselineMetrics(): BaselineMetrics {
  const [metrics, setMetrics] = useState<BaselineMetrics>(() => {
    if (!sharedDemoMetrics) {
      sharedDemoMetrics = measureBaselineMetrics(A5_LINE_HEIGHT_PX);
    }
    return sharedDemoMetrics;
  });

  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      if (cancelled) return;
      const next = measureBaselineMetrics(A5_LINE_HEIGHT_PX);
      sharedDemoMetrics = next;
      setMetrics((prev) =>
        prev.baselineY === next.baselineY && prev.largeShiftY === next.largeShiftY
          ? prev
          : next,
      );
    };
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(sync);
    }
    return () => {
      cancelled = true;
    };
  }, []);

  return metrics;
}

interface DemoSheetFrameProps {
  notebookName: string;
  coverColor: string;
  pageLabel?: string;
  dateLabel?: string;
  bookmarked?: boolean;
  showRedMargin?: boolean;
  /** Visible logical height of the 620px-wide real .notebook-sheet before cropping. */
  cropHeightPx?: number;
  /** Optional style tag (e.g. buildRedactionRevealCss) scoped to this sheet. */
  injectedCss?: string;
  /** Extra classes placed on the outer real .notebook-sheet article. */
  sheetClassName?: string;
  /** Optional peeking sheet behind the main page to convey a real multi-page stack. */
  showStackBack?: boolean;
  /** Ref forwarded to the real 620×877 .notebook-sheet DOM node for pointer math. */
  sheetRef?: React.RefObject<HTMLElement | null>;
  /** Ref forwarded to the real .notebook-lined-area DOM node. */
  linedAreaRef?: React.RefObject<HTMLDivElement | null>;
  /** Content rendered inside the real .notebook-lined-area. */
  children: React.ReactNode;
  /** Floating layers rendered directly inside .notebook-sheet (images, tables, graphs, overlays). */
  sheetOverlays?: React.ReactNode;
  /** Content rendered beneath the main paper inside the demo column (e.g. live formula inputs). */
  belowSheet?: React.ReactNode;
  /** Optional click handler on .notebook-lined-area (e.g. toggling redaction tape). */
  onLinedAreaClick?: React.MouseEventHandler<HTMLDivElement>;
}

/**
 * Responsive scaled window onto a REAL `.notebook-sheet` (620px logical width).
 * Never alters fonts, line-height, borders, or colors — scales uniformly with CSS transform.
 */
export const DemoSheetFrame: React.FC<DemoSheetFrameProps> = ({
  notebookName,
  coverColor,
  pageLabel = 'Trang 1 / 1',
  dateLabel = 'Hôm nay',
  bookmarked = false,
  showRedMargin = true,
  cropHeightPx = 330,
  injectedCss,
  sheetClassName = '',
  showStackBack = false,
  sheetRef,
  linedAreaRef,
  children,
  sheetOverlays,
  belowSheet,
  onLinedAreaClick,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.76);
  const metrics = useDemoBaselineMetrics();
  const cover = getCoverOption(coverColor);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(Math.min(1, w / A5_PAGE_WIDTH_PX));
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sheetStyle = {
    '--line-h': `${A5_LINE_HEIGHT_PX}px`,
    '--lines-per-page': String(A5_LINES_PER_PAGE),
    '--baseline-y': `${metrics.baselineY}px`,
    '--large-shift-y': `${metrics.largeShiftY}px`,
    transform: `scale(${scale})`,
    transformOrigin: 'top left',
  } as React.CSSProperties;

  const visualHeight = Math.round(cropHeightPx * scale);

  return (
    <div className="mx-auto w-full max-w-[490px]">
      <div className="relative">
        {showStackBack && (
          <div
            className="pointer-events-none absolute inset-x-2 -bottom-2 top-2 rounded-[4px] border border-[var(--paper-border)] bg-[var(--paper-bg)] opacity-70 shadow-sm"
            aria-hidden="true"
          />
        )}
        <div
          ref={outerRef}
          className="relative w-full overflow-hidden rounded-[4px] border border-[var(--paper-border)] bg-[var(--paper-bg)] shadow-[var(--paper-shadow)]"
          style={{height: `${visualHeight}px`}}
        >
          <article
            ref={sheetRef}
            className={`notebook-sheet isolate ${showRedMargin ? '' : 'no-margin'} ${sheetClassName}`}
            style={{
              ...sheetStyle,
              border: 'none',
              boxShadow: 'none',
              borderRadius: 0,
            }}
          >
            {injectedCss && <style>{injectedCss}</style>}

            {/* Exact top binding strip */}
            <div
              className="relative z-[3] h-1 w-full shrink-0"
              style={{backgroundColor: cover.cover}}
              aria-hidden="true"
            />

            {/* Exact double red margin line */}
            {showRedMargin && <div className="notebook-margin-line" aria-hidden="true" />}

            {/* Exact bookmark ribbon */}
            <div
              className={`pointer-events-none absolute -top-0.5 right-5 z-[10] flex h-7 w-5 items-start justify-center pt-0.5 ${
                bookmarked ? 'text-[#b91c1c]' : 'text-[#9ca3af]'
              }`}
              aria-hidden="true"
            >
              <Bookmark
                className="h-4 w-4 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
                fill={bookmarked ? '#c83e3b' : 'transparent'}
                strokeWidth={1.7}
              />
            </div>

            {/* Exact 32px page header */}
            <header
              className="relative z-[2] flex h-[32px] shrink-0 items-end justify-between gap-3 pb-1 pt-1.5"
              style={{
                paddingLeft: showRedMargin ? '78px' : '36px',
                paddingRight: '52px',
                borderBottom: '1px solid var(--paper-rule-header)',
              }}
            >
              <span
                className="block truncate text-[15px] leading-tight text-[var(--paper-ink)]"
                style={{fontFamily: 'var(--notebook-default-font)'}}
              >
                {notebookName}
              </span>
              <span
                className="shrink-0 text-[12px] leading-tight text-[var(--text-muted)] tabular-nums"
                style={{fontFamily: 'var(--notebook-default-font)'}}
              >
                {dateLabel}
              </span>
            </header>

            {/* Exact 5px gap above line 1 */}
            <div className="relative z-[2] h-[5px] shrink-0" aria-hidden="true" />

            {/* Exact 30-line writing area */}
            <div
              ref={linedAreaRef}
              className="notebook-lined-area shrink-0"
              onClick={onLinedAreaClick}
            >
              {children}
            </div>

            {/* Exact page footer (visible only if cropHeightPx >= 877) */}
            <footer
              className="relative z-[2] mt-auto flex h-[24px] shrink-0 items-center justify-between px-9 text-[11px] text-[var(--text-muted)] tabular-nums"
              style={{fontFamily: 'var(--ui-font)'}}
            >
              <span className="truncate opacity-75">620×877</span>
              <span className="font-medium text-[var(--text-secondary)]">{pageLabel}</span>
            </footer>

            {/* Real floating layers (images, tables, graphs, selection overlays) */}
            {sheetOverlays}
          </article>

          {/* Subtle bottom fade hinting the real A5 page continues below */}
          {cropHeightPx < 860 && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-10"
              style={{
                background: 'linear-gradient(to bottom, transparent, var(--paper-bg))',
              }}
              aria-hidden="true"
            />
          )}
        </div>
      </div>

      {belowSheet && <div className="mt-3">{belowSheet}</div>}
    </div>
  );
};

interface ScriptedPointerProps {
  x: number;
  y: number;
  visible: boolean;
  pressing?: boolean;
}

/**
 * Purely visual cursor arrow inside a 620px logical `.notebook-sheet` indicating
 * where the automated script is clicking or dragging — never moves or hijacks the real mouse.
 */
export const ScriptedPointer: React.FC<ScriptedPointerProps> = ({
  x,
  y,
  visible,
  pressing = false,
}) => {
  if (!visible) return null;
  return (
    <div
      className="pointer-events-none absolute left-0 top-0 z-[30] transition-transform duration-300 ease-out"
      style={{
        transform: `translate(${x}px, ${y}px) scale(${pressing ? 0.86 : 1})`,
        transformOrigin: '3px 2px',
      }}
      aria-hidden="true"
    >
      <svg
        width="20"
        height="22"
        viewBox="0 0 20 22"
        className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]"
      >
        <path
          d="M2.5 1.8 L16.2 11.4 L10.2 12.1 L13.1 18.4 L10.4 19.6 L7.5 13.3 L2.6 17.1 Z"
          fill="#1f242b"
          stroke="#ffffff"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
