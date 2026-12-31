import {
  Check,
  Copy,
  CornerDownLeft,
  GripHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  ALLOWED_CODE_LANGUAGES,
  CODE_LANGUAGES,
  lowlight,
} from '../../editor/extensions/codeBlock';
import {renderLatexIntoElement} from '../../editor/extensions/math';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  FLOAT_MAX_WIDTH_PX,
  FLOAT_MIN_WIDTH_PX,
  TABLE_AREA_TOP_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookPageCodeFloat,
  type NotebookPageFloat,
  type NotebookPageMathFloat,
} from '../../types/notebook';

const AUTO_SCROLL_EDGE_PX = 48;
const AUTO_SCROLL_MAX_SPEED_PX = 18;

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: {className?: string[] | string};
  children?: HastNode[];
}

function renderHastNodes(nodes: HastNode[], keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.type === 'text') return node.value ?? '';
    if (node.type === 'element' && node.tagName === 'span') {
      const cls = Array.isArray(node.properties?.className)
        ? node.properties.className.join(' ')
        : typeof node.properties?.className === 'string'
          ? node.properties.className
          : undefined;
      return (
        <span key={key} className={cls}>
          {Array.isArray(node.children) ? renderHastNodes(node.children, key) : null}
        </span>
      );
    }
    if (Array.isArray(node.children)) {
      return <React.Fragment key={key}>{renderHastNodes(node.children, key)}</React.Fragment>;
    }
    return null;
  });
}

function findVerticalScrollContainer(el: HTMLElement | null): HTMLElement | null {
  let curr = el?.parentElement ?? null;
  while (curr) {
    const style = window.getComputedStyle(curr);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      curr.scrollHeight > curr.clientHeight
    ) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return null;
}

function getEdgeAutoScrollStep(scrollEl: HTMLElement, clientY: number): number {
  const maxScrollTop = scrollEl.scrollHeight - scrollEl.clientHeight;
  if (maxScrollTop <= 0) return 0;
  const rect = scrollEl.getBoundingClientRect();
  if (clientY < rect.top + AUTO_SCROLL_EDGE_PX && scrollEl.scrollTop > 0) {
    const ratio = Math.min(1, Math.max(0, (rect.top + AUTO_SCROLL_EDGE_PX - clientY) / AUTO_SCROLL_EDGE_PX));
    return -Math.max(1, Math.ceil(ratio * AUTO_SCROLL_MAX_SPEED_PX));
  }
  if (clientY > rect.bottom - AUTO_SCROLL_EDGE_PX && scrollEl.scrollTop < maxScrollTop) {
    const ratio = Math.min(1, Math.max(0, (clientY - (rect.bottom - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX));
    return Math.max(1, Math.ceil(ratio * AUTO_SCROLL_MAX_SPEED_PX));
  }
  return 0;
}

function observePageZoomAncestors(el: HTMLElement, onResize: () => void): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null;
  const ro = new ResizeObserver(() => onResize());
  let curr: HTMLElement | null = el;
  for (let depth = 0; curr && depth < 5; depth += 1) {
    ro.observe(curr);
    curr = curr.parentElement;
  }
  return ro;
}

export interface SelectedFloatTarget {
  pageId: string;
  floatId: string;
}

interface FloatDragPreview {
  floatId: string;
  x: number;
  y: number;
  width: number;
}

interface PageFloatLayerProps {
  pageId: string;
  floats: NotebookPageFloat[];
  selectedFloat: SelectedFloatTarget | null;
  onSelectFloat: (target: SelectedFloatTarget | null) => void;
  onUpdateFloatGeometry: (
    pageId: string,
    floatId: string,
    next: {x: number; y: number; width: number},
  ) => void;
  onUpdateCodeFloat: (
    pageId: string,
    floatId: string,
    patch: Partial<Pick<NotebookPageCodeFloat, 'code' | 'language'>>,
    coalesceKey?: string,
  ) => void;
  onEditMathFloat: (pageId: string, fl: NotebookPageMathFloat) => void;
  onDockFloatToFlow: (pageId: string, floatId: string) => void;
  onDeleteFloat: (pageId: string, floatId: string) => void;
}

export const HighlightedCodeStatic: React.FC<{language: string; code: string}> = ({
  language,
  code,
}) => {
  const safeLang = ALLOWED_CODE_LANGUAGES.has(language) ? language : 'plaintext';
  const highlighted = useMemo<React.ReactNode>(() => {
    if (!code) return '\n';
    if (safeLang === 'plaintext') return code;
    try {
      const result = lowlight.highlight(safeLang, code);
      return renderHastNodes(result.children as HastNode[], 'fltok');
    } catch {
      return code;
    }
  }, [safeLang, code]);

  return <code className={`hljs language-${safeLang}`}>{highlighted}</code>;
};

interface CodeFloatBodyProps {
  fl: NotebookPageCodeFloat;
  onUpdateCode: (patch: Partial<Pick<NotebookPageCodeFloat, 'code' | 'language'>>, coalesceKey?: string) => void;
  onHeightChange: (h: number) => void;
}

const CodeFloatBody: React.FC<CodeFloatBodyProps> = ({fl, onUpdateCode, onHeightChange}) => {
  const innerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);

  const safeLang = ALLOWED_CODE_LANGUAGES.has(fl.language) ? fl.language : 'plaintext';

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      const snapped = Math.max(2, Math.ceil((h - 0.5) / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
      onHeightChange(snapped);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fl.code, fl.width, onHeightChange]);

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(fl.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      if (e.shiftKey) {
        const before = fl.code.slice(0, start);
        const lineStart = before.lastIndexOf('\n') + 1;
        const line = fl.code.slice(lineStart);
        let remove = 0;
        if (line.startsWith('  ')) remove = 2;
        else if (line.startsWith(' ') || line.startsWith('\t')) remove = 1;
        if (remove > 0) {
          const next = fl.code.slice(0, lineStart) + fl.code.slice(lineStart + remove);
          onUpdateCode({code: next}, `fcode:${fl.id}`);
          window.requestAnimationFrame(() => {
            ta.selectionStart = Math.max(lineStart, start - remove);
            ta.selectionEnd = Math.max(lineStart, end - remove);
          });
        }
      } else {
        const next = fl.code.slice(0, start) + '  ' + fl.code.slice(end);
        onUpdateCode({code: next}, `fcode:${fl.id}`);
        window.requestAnimationFrame(() => {
          ta.selectionStart = start + 2;
          ta.selectionEnd = start + 2;
        });
      }
    }
  };

  return (
    <div ref={innerRef} className="ntb-code-block ntb-float-code-block w-full">
      <div className="ntb-code-header">
        <select
          value={safeLang}
          onChange={(e) => onUpdateCode({language: e.target.value})}
          onPointerDown={(e) => e.stopPropagation()}
          className="ntb-code-lang-select"
          aria-label="Ngôn ngữ lập trình"
        >
          {CODE_LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleCopy}
          className="ntb-code-copy-btn"
          title="Sao chép mã nguồn"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" strokeWidth={2.2} />
              <span>Đã sao chép</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" strokeWidth={1.9} />
              <span>Sao chép</span>
            </>
          )}
        </button>
      </div>
      <div
        className="ntb-float-code-editor relative"
        onPointerDown={(e) => {
          // Clicking/dragging inside code selects text and types — NEVER drags the block!
          e.stopPropagation();
        }}
      >
        <pre className="ntb-code-pre pointer-events-none select-none overflow-hidden whitespace-pre-wrap break-words" aria-hidden="true">
          <HighlightedCodeStatic language={safeLang} code={fl.code ? `${fl.code}${fl.code.endsWith('\n') ? ' ' : ''}` : ' '} />
        </pre>
        <textarea
          ref={textareaRef}
          value={fl.code}
          onChange={(e) => onUpdateCode({code: e.target.value}, `fcode:${fl.id}`)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          placeholder="Nhập mã nguồn…"
          className="ntb-float-code-textarea absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent text-transparent caret-[var(--code-ink)] outline-none whitespace-pre-wrap break-words"
          style={{
            padding: '8px 10px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
            fontSize: '13px',
            lineHeight: '20px',
            tabSize: 2,
          }}
        />
      </div>
    </div>
  );
};

interface MathFloatBodyProps {
  fl: NotebookPageMathFloat;
  onDoubleClick: () => void;
  onHeightChange: (h: number) => void;
}

const MathFloatBody: React.FC<MathFloatBodyProps> = ({fl, onDoubleClick, onHeightChange}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const katexRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const inner = katexRef.current;
    const outer = outerRef.current;
    if (!inner || !outer) return;
    renderLatexIntoElement(inner, fl.latex, true);
    const raf = window.requestAnimationFrame(() => {
      const h = inner.getBoundingClientRect().height;
      const snapped = Math.max(2, Math.ceil((h + 10) / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
      onHeightChange(snapped);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [fl.latex, fl.width, onHeightChange]);

  return (
    <div
      ref={outerRef}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      className="ntb-float-math-block flex w-full cursor-pointer items-center justify-center overflow-x-auto overflow-y-hidden rounded-md px-2 py-1"
      title="Bấm đúp để sửa công thức toán"
    >
      <div ref={katexRef} className="ntb-math-block-inner" />
    </div>
  );
};

export const PageFloatLayer: React.FC<PageFloatLayerProps> = ({
  pageId,
  floats,
  selectedFloat,
  onSelectFloat,
  onUpdateFloatGeometry,
  onUpdateCodeFloat,
  onEditMathFloat,
  onDockFloatToFlow,
  onDeleteFloat,
}) => {
  const areaRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const heightsRef = useRef<Map<string, number>>(new Map());
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<FloatDragPreview | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    floatId: string;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const t = window.setTimeout(() => {
      window.addEventListener('mousedown', close);
      window.addEventListener('scroll', close, true);
    }, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  const recordHeight = (floatId: string, h: number) => {
    if (heightsRef.current.get(floatId) === h) return;
    heightsRef.current.set(floatId, h);
    setHeights((prev) => (prev[floatId] === h ? prev : {...prev, [floatId]: h}));
  };

  const startTransform = (
    mode: 'move' | 'resize-r' | 'resize-l',
    event: React.PointerEvent,
    fl: NotebookPageFloat,
  ) => {
    if (event.button !== 0) return;
    const areaEl = areaRef.current;
    if (!areaEl) return;
    const startRect = areaEl.getBoundingClientRect();
    if (startRect.width <= 0 || startRect.height <= 0) return;

    event.preventDefault();
    event.stopPropagation();
    cleanupRef.current?.();
    onSelectFloat({pageId, floatId: fl.id});

    const scaleX = startRect.width / A5_PAGE_WIDTH_PX;
    const scaleY = startRect.height / A5_CONTENT_HEIGHT_PX;
    const startPointerX = (event.clientX - startRect.left) / scaleX;
    const startPointerY = (event.clientY - startRect.top) / scaleY;
    const grabOffsetX = startPointerX - fl.x;
    const grabOffsetY = startPointerY - fl.y;
    const anchorRightX = fl.x + fl.width;
    const floatH = heightsRef.current.get(fl.id) ?? A5_LINE_HEIGHT_PX * 2;
    const maxY = Math.max(
      0,
      Math.floor((A5_CONTENT_HEIGHT_PX - floatH) / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX,
    );

    let lastClientX = event.clientX;
    let lastClientY = event.clientY;
    let current: FloatDragPreview = {
      floatId: fl.id,
      x: fl.x,
      y: fl.y,
      width: fl.width,
    };
    let autoScrollRaf: number | null = null;
    let wheelRaf: number | null = null;
    let disposed = false;

    const recompute = () => {
      if (disposed || !areaRef.current) return;
      const rect = areaRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const sx = rect.width / A5_PAGE_WIDTH_PX;
      const sy = rect.height / A5_CONTENT_HEIGHT_PX;
      const px = (lastClientX - rect.left) / sx;
      const py = (lastClientY - rect.top) / sy;

      if (mode === 'move') {
        const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - fl.width);
        const nx = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(px - grabOffsetX)));
        const rawY = Math.max(0, Math.min(maxY, py - grabOffsetY));
        const ny = Math.max(
          0,
          Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX),
        );
        current = {floatId: fl.id, x: nx, y: ny, width: fl.width};
      } else if (mode === 'resize-r') {
        const maxW = Math.min(FLOAT_MAX_WIDTH_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - fl.x);
        const nw = Math.max(FLOAT_MIN_WIDTH_PX, Math.min(maxW, Math.round(px - fl.x)));
        current = {floatId: fl.id, x: fl.x, y: fl.y, width: nw};
      } else {
        const maxLeft = anchorRightX - FLOAT_MIN_WIDTH_PX;
        const nx = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxLeft, Math.round(px)));
        const nw = Math.min(FLOAT_MAX_WIDTH_PX, anchorRightX - nx);
        current = {floatId: fl.id, x: anchorRightX - nw, y: fl.y, width: nw};
      }
      setPreview(current);
    };

    const tickAutoScroll = () => {
      autoScrollRaf = null;
      if (disposed || !areaRef.current) return;
      const scrollEl = findVerticalScrollContainer(areaRef.current);
      if (!scrollEl) return;
      const step = getEdgeAutoScrollStep(scrollEl, lastClientY);
      if (step === 0) return;
      const prevTop = scrollEl.scrollTop;
      scrollEl.scrollTop += step;
      if (scrollEl.scrollTop !== prevTop) {
        recompute();
        autoScrollRaf = requestAnimationFrame(tickAutoScroll);
      }
    };

    const ensureAutoScroll = () => {
      if (disposed || autoScrollRaf !== null || !areaRef.current) return;
      const scrollEl = findVerticalScrollContainer(areaRef.current);
      if (!scrollEl) return;
      if (getEdgeAutoScrollStep(scrollEl, lastClientY) !== 0) {
        autoScrollRaf = requestAnimationFrame(tickAutoScroll);
      }
    };

    const scheduleWheelRecompute = () => {
      if (wheelRaf !== null) return;
      wheelRaf = requestAnimationFrame(() => {
        wheelRaf = null;
        recompute();
        ensureAutoScroll();
      });
    };

    const handleMove = (ev: PointerEvent) => {
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      recompute();
      ensureAutoScroll();
    };

    const handleScroll = () => {
      recompute();
      ensureAutoScroll();
    };

    const ro = observePageZoomAncestors(areaEl, () => {
      recompute();
      ensureAutoScroll();
    });

    const detach = () => {
      if (disposed) return;
      disposed = true;
      if (autoScrollRaf !== null) {
        cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
      if (wheelRaf !== null) {
        cancelAnimationFrame(wheelRaf);
        wheelRaf = null;
      }
      ro?.disconnect();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('wheel', scheduleWheelRecompute, true);
      window.removeEventListener('resize', handleScroll);
      if (cleanupRef.current === detach) cleanupRef.current = null;
    };

    const handleUp = () => {
      recompute();
      const finalPos = current;
      detach();
      setPreview(null);
      if (
        finalPos.x !== fl.x ||
        finalPos.y !== fl.y ||
        finalPos.width !== fl.width
      ) {
        onUpdateFloatGeometry(pageId, fl.id, {
          x: finalPos.x,
          y: finalPos.y,
          width: finalPos.width,
        });
      }
    };

    cleanupRef.current = detach;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('wheel', scheduleWheelRecompute, {capture: true, passive: true});
    window.addEventListener('resize', handleScroll);
  };

  if (floats.length === 0) return null;

  const activeMenuFloat = contextMenu
    ? floats.find((f) => f.id === contextMenu.floatId) ?? null
    : null;

  return (
    <div
      ref={areaRef}
      className="pointer-events-none absolute left-0 right-0"
      style={{
        top: `${TABLE_AREA_TOP_PX}px`,
        height: `${A5_CONTENT_HEIGHT_PX}px`,
        zIndex: 7,
      }}
    >
      {floats.map((fl) => {
        const isSel = selectedFloat?.pageId === pageId && selectedFloat.floatId === fl.id;
        const pos = preview && preview.floatId === fl.id ? preview : fl;
        const floatH = heights[fl.id] ?? A5_LINE_HEIGHT_PX * 2;
        const maxY = Math.max(
          0,
          Math.floor((A5_CONTENT_HEIGHT_PX - floatH) / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX,
        );
        const safeY = Math.max(0, Math.min(maxY, pos.y));
        const placeToolbarBelow = safeY < 28;

        return (
          <div
            key={fl.id}
            data-float-id={fl.id}
            className={`ntb-float-block pointer-events-auto absolute ${
              isSel ? 'ring-2 ring-[#1e3a5f]/85 rounded-md' : ''
            }`}
            style={{
              left: `${pos.x}px`,
              top: `${safeY}px`,
              width: `${pos.width}px`,
              minHeight: `${floatH}px`,
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
              onSelectFloat({pageId, floatId: fl.id});
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelectFloat({pageId, floatId: fl.id});
              setContextMenu({floatId: fl.id, x: e.clientX, y: e.clientY});
            }}
          >
            {/* Dedicated drag grip handle */}
            <button
              type="button"
              onPointerDown={(e) => startTransform('move', e, fl)}
              className={`absolute -left-2 -top-2 z-20 flex h-5 w-5 cursor-grab items-center justify-center rounded border border-[var(--chrome-border)] bg-[var(--chrome-bg)] text-[var(--text-secondary)] shadow-sm transition-opacity active:cursor-grabbing ${
                isSel ? 'opacity-100' : 'opacity-65 hover:opacity-100'
              }`}
              title="Kéo để di chuyển khối (bám dòng kẻ 27px)"
              aria-label="Kéo để di chuyển khối"
            >
              <GripHorizontal className="h-3 w-3" strokeWidth={2} />
            </button>

            {/* Left & right width resize handles */}
            {isSel && (
              <>
                <div
                  onPointerDown={(e) => startTransform('resize-l', e, fl)}
                  className="absolute -left-1.5 bottom-2 top-2 z-20 w-2.5 cursor-ew-resize"
                  title="Kéo để đổi độ rộng"
                >
                  <div className="mx-auto mt-1 h-full w-[3px] rounded-full bg-[var(--accent)]/60" />
                </div>
                <div
                  onPointerDown={(e) => startTransform('resize-r', e, fl)}
                  className="absolute -right-1.5 bottom-2 top-2 z-20 w-2.5 cursor-ew-resize"
                  title="Kéo để đổi độ rộng"
                >
                  <div className="mx-auto mt-1 h-full w-[3px] rounded-full bg-[var(--accent)]/60" />
                </div>
              </>
            )}

            {/* Selection strip */}
            {isSel && (
              <div
                className={`absolute right-0 z-30 flex items-center gap-0.5 whitespace-nowrap rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-0.5 shadow-md ${
                  placeToolbarBelow ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                }`}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {fl.kind === 'math' && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditMathFloat(pageId, fl);
                      }}
                      className="inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                      title="Sửa công thức (bấm đúp)"
                    >
                      <Pencil className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.8} />
                      <span>Sửa</span>
                    </button>
                    <span className="h-3.5 w-px bg-[var(--chrome-border)]" />
                  </>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDockFloatToFlow(pageId, fl.id);
                  }}
                  className="inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                  title="Đưa khối về trong dòng chữ"
                >
                  <CornerDownLeft className="h-3 w-3 text-[var(--text-secondary)]" strokeWidth={1.8} />
                  <span>Đưa về dòng</span>
                </button>
                <span className="h-3.5 w-px bg-[var(--chrome-border)]" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteFloat(pageId, fl.id);
                  }}
                  className="inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--surface-danger-ink)] hover:bg-[var(--surface-danger-bg)]"
                  title="Xóa khối (Delete)"
                >
                  <Trash2 className="h-3 w-3" strokeWidth={1.8} />
                  <span>Xóa</span>
                </button>
              </div>
            )}

            {fl.kind === 'code' ? (
              <CodeFloatBody
                fl={fl}
                onUpdateCode={(patch, key) => onUpdateCodeFloat(pageId, fl.id, patch, key)}
                onHeightChange={(h) => recordHeight(fl.id, h)}
              />
            ) : (
              <MathFloatBody
                fl={fl}
                onDoubleClick={() => onEditMathFloat(pageId, fl)}
                onHeightChange={(h) => recordHeight(fl.id, h)}
              />
            )}
          </div>
        );
      })}

      {/* Context menu for free-floating blocks */}
      {contextMenu && activeMenuFloat && (
        <div
          className="pointer-events-auto fixed z-[100] min-w-[168px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-1 shadow-xl"
          style={{
            left: `${Math.min(contextMenu.x, window.innerWidth - 184)}px`,
            top: `${Math.min(contextMenu.y, window.innerHeight - 92)}px`,
          }}
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const id = activeMenuFloat.id;
              setContextMenu(null);
              onDockFloatToFlow(pageId, id);
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            <CornerDownLeft className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
            <span>Đưa về dòng</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const id = activeMenuFloat.id;
              setContextMenu(null);
              onDeleteFloat(pageId, id);
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--surface-danger-ink)] hover:bg-[var(--surface-danger-bg)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Xóa khối</span>
          </button>
        </div>
      )}
    </div>
  );
};
