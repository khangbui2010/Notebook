import {ArrowDownToLine, ArrowUpToLine, Trash2} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  type NotebookPageImage,
} from '../../types/notebook';

type CornerHandle = 'nw' | 'ne' | 'sw' | 'se';

const AUTO_SCROLL_EDGE_PX = 48;
const AUTO_SCROLL_MAX_SPEED_PX = 18;
const MIN_IMAGE_SIZE_PX = 36;

interface DragSession {
  mode: 'move' | CornerHandle;
  imageId: string;
  initial: NotebookPageImage;
  lastClientX: number;
  lastClientY: number;
  // Normalized page ratios for move
  grabOffsetX: number;
  grabOffsetY: number;
  // Logical page px (620 × 877) for aspect-locked corner resize
  aspectPx: number;
  anchorRight: boolean;
  anchorBottom: boolean;
  anchorX: number;
  anchorY: number;
  grabOffsetPxX: number;
  grabOffsetPxY: number;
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

function observePageZoomAncestors(
  el: HTMLElement,
  onResize: () => void,
): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null;
  const ro = new ResizeObserver(() => onResize());
  let curr: HTMLElement | null = el;
  for (let depth = 0; curr && depth < 5; depth += 1) {
    ro.observe(curr);
    curr = curr.parentElement;
  }
  return ro;
}

interface PageImageVisualsProps {
  images: NotebookPageImage[];
  layer: 'above' | 'below';
  selectedImageId: string | null;
  previewRect: {imageId: string; x: number; y: number; width: number; height: number} | null;
  maskedIds?: ReadonlySet<string>;
  offsetYById?: ReadonlyMap<string, number>;
  getAssetUrl: (assetId: string) => string | null;
  onSelectImage: (imageId: string) => void;
  onStartMove: (event: React.PointerEvent, img: NotebookPageImage) => void;
}

/**
 * Pure image bitmap layer placed either below text (`z-index: 1`) or above text (`z-index: 4`).
 */
export const PageImageVisuals: React.FC<PageImageVisualsProps> = ({
  images,
  layer,
  selectedImageId,
  previewRect,
  maskedIds,
  offsetYById,
  getAssetUrl,
  onSelectImage,
  onStartMove,
}) => {
  const filtered = images.filter((img) => img.layer === layer);
  if (filtered.length === 0) return null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[3px] ${
        layer === 'below' ? 'z-[1]' : 'z-[4]'
      }`}
    >
      {filtered.map((img) => {
        const url = getAssetUrl(img.assetId);
        if (!url) return null;
        const isMasked = maskedIds?.has(img.id) ?? false;
        const isPreviewing = Boolean(previewRect && previewRect.imageId === img.id);
        const rect = isPreviewing && previewRect ? previewRect : img;
        const offsetYPx = isPreviewing ? 0 : offsetYById?.get(img.id) ?? 0;
        const isSelected = selectedImageId === img.id;

        return (
          <div
            key={img.id}
            data-image-id={img.id}
            aria-hidden={isMasked || undefined}
            className={`absolute select-none ${
              layer === 'above' && !isMasked
                ? 'pointer-events-auto cursor-move'
                : 'pointer-events-none'
            } ${isSelected ? 'opacity-100' : ''}`}
            style={{
              left: `${rect.x * 100}%`,
              top: `calc(${rect.y * 100}% + ${offsetYPx}px)`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
              visibility: isMasked ? 'hidden' : 'visible',
            }}
            onPointerDown={
              layer === 'above' && !isMasked
                ? (e) => {
                    e.stopPropagation();
                    onSelectImage(img.id);
                    onStartMove(e, img);
                  }
                : undefined
            }
          >
            <img
              src={url}
              alt=""
              draggable={false}
              className="h-full w-full object-fill select-none"
            />
          </div>
        );
      })}
    </div>
  );
};

interface SelectedImageOverlayProps {
  image: NotebookPageImage;
  pageRef: React.RefObject<HTMLElement | null>;
  previewRect: {imageId: string; x: number; y: number; width: number; height: number} | null;
  flashing?: boolean;
  onStartDrag: (mode: 'move' | CornerHandle, event: React.PointerEvent, img: NotebookPageImage) => void;
  onToggleLayer: (imageId: string) => void;
  onDelete: (imageId: string) => void;
}

/**
 * Interactive chrome rendered above both text and images (`z-index: 12`) whenever
 * an image is selected — so even `layer: 'below'` images can be smoothly dragged,
 * resized with aspect lock, brought back above text, or deleted.
 */
export const SelectedImageOverlay: React.FC<SelectedImageOverlayProps> = ({
  image,
  previewRect,
  flashing = false,
  onStartDrag,
  onToggleLayer,
  onDelete,
}) => {
  const rect = previewRect && previewRect.imageId === image.id ? previewRect : image;
  const placeToolbarBelow = rect.y < 0.08;

  const handleClass =
    'absolute h-3 w-3 rounded-[2px] border-[1.5px] border-[var(--accent)] bg-white shadow-sm';

  return (
    <div className="pointer-events-none absolute inset-0 z-[12]">
      <div
        data-selected-image-id={image.id}
        className={`pointer-events-auto absolute cursor-move ring-2 ring-[#1e3a5f]/85 ${
          flashing ? 'ntb-insert-flash' : ''
        }`}
        style={{
          left: `${rect.x * 100}%`,
          top: `${rect.y * 100}%`,
          width: `${rect.width * 100}%`,
          height: `${rect.height * 100}%`,
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStartDrag('move', e, image);
        }}
      >
        {/* 4 corner resize handles (locked aspect ratio) */}
        <button
          type="button"
          aria-label="Đổi cỡ góc trên trái"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartDrag('nw', e, image);
          }}
          className={`${handleClass} -left-1.5 -top-1.5 cursor-nwse-resize`}
        />
        <button
          type="button"
          aria-label="Đổi cỡ góc trên phải"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartDrag('ne', e, image);
          }}
          className={`${handleClass} -right-1.5 -top-1.5 cursor-nesw-resize`}
        />
        <button
          type="button"
          aria-label="Đổi cỡ góc dưới trái"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartDrag('sw', e, image);
          }}
          className={`${handleClass} -bottom-1.5 -left-1.5 cursor-nesw-resize`}
        />
        <button
          type="button"
          aria-label="Đổi cỡ góc dưới phải"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartDrag('se', e, image);
          }}
          className={`${handleClass} -bottom-1.5 -right-1.5 cursor-nwse-resize`}
        />

        {/* Compact floating action strip */}
        <div
          className={`pointer-events-auto absolute left-1/2 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-0.5 shadow-md ${
            placeToolbarBelow ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLayer(image.id);
            }}
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
            title={
              image.layer === 'above'
                ? 'Đặt ảnh xuống dưới chữ'
                : 'Đưa ảnh lên trên chữ'
            }
          >
            {image.layer === 'above' ? (
              <>
                <ArrowDownToLine className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <span>Dưới chữ</span>
              </>
            ) : (
              <>
                <ArrowUpToLine className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <span>Trên chữ</span>
              </>
            )}
          </button>

          <span className="h-4 w-px bg-[var(--chrome-border)]" aria-hidden="true" />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(image.id);
            }}
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--surface-danger-ink)] transition-colors hover:bg-[var(--surface-danger-bg)]"
            title="Xóa ảnh (Delete)"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Xóa</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Shared pointer-drag & aspect-locked corner resize controller for floating page images.
 * Keeps every dragged/resized image strictly inside [0..1] page bounds.
 */
export function useImageTransformController(
  pageRef: React.RefObject<HTMLElement | null>,
  onCommit: (
    imageId: string,
    next: Pick<NotebookPageImage, 'x' | 'y' | 'width' | 'height'>,
  ) => void,
) {
  const sessionRef = useRef<DragSession | null>(null);
  const cleanupActiveRef = useRef<(() => void) | null>(null);
  const previewRef = useRef<{
    imageId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [previewRect, setPreviewRect] = useState<{
    imageId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  useEffect(() => {
    return () => {
      cleanupActiveRef.current?.();
      cleanupActiveRef.current = null;
      sessionRef.current = null;
      previewRef.current = null;
    };
  }, []);

  const startDrag = (
    mode: 'move' | CornerHandle,
    event: React.PointerEvent,
    img: NotebookPageImage,
  ) => {
    if (event.button !== 0) return;
    const pageEl = pageRef.current;
    if (!pageEl) return;
    const startRect = pageEl.getBoundingClientRect();
    if (startRect.width <= 0 || startRect.height <= 0) return;

    event.preventDefault();
    cleanupActiveRef.current?.();

    const pointerRatioX = (event.clientX - startRect.left) / startRect.width;
    const pointerRatioY = (event.clientY - startRect.top) / startRect.height;

    const initLeft = img.x * A5_PAGE_WIDTH_PX;
    const initTop = img.y * A5_PAGE_HEIGHT_PX;
    const initW = img.width * A5_PAGE_WIDTH_PX;
    const initH = img.height * A5_PAGE_HEIGHT_PX;
    const aspectPx = initW / Math.max(0.001, initH);

    const anchorRight = mode === 'nw' || mode === 'sw';
    const anchorBottom = mode === 'nw' || mode === 'ne';
    const anchorX = anchorRight ? initLeft + initW : initLeft;
    const anchorY = anchorBottom ? initTop + initH : initTop;
    const cornerX = anchorRight ? initLeft : initLeft + initW;
    const cornerY = anchorBottom ? initTop : initTop + initH;

    sessionRef.current = {
      mode,
      imageId: img.id,
      initial: img,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      grabOffsetX: pointerRatioX - img.x,
      grabOffsetY: pointerRatioY - img.y,
      aspectPx,
      anchorRight,
      anchorBottom,
      anchorX,
      anchorY,
      grabOffsetPxX: pointerRatioX * A5_PAGE_WIDTH_PX - cornerX,
      grabOffsetPxY: pointerRatioY * A5_PAGE_HEIGHT_PX - cornerY,
    };

    let autoScrollRaf: number | null = null;
    let wheelRaf: number | null = null;
    let disposed = false;

    const recompute = () => {
      if (disposed) return;
      const s = sessionRef.current;
      const currentPageEl = pageRef.current;
      if (!s || !currentPageEl) return;

      const rect = currentPageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const pRatioX = (s.lastClientX - rect.left) / rect.width;
      const pRatioY = (s.lastClientY - rect.top) / rect.height;

      let nextX = s.initial.x;
      let nextY = s.initial.y;
      let nextW = s.initial.width;
      let nextH = s.initial.height;

      if (s.mode === 'move') {
        nextX = Math.max(0, Math.min(1 - s.initial.width, pRatioX - s.grabOffsetX));
        nextY = Math.max(0, Math.min(1 - s.initial.height, pRatioY - s.grabOffsetY));
      } else {
        const pointerPxX = pRatioX * A5_PAGE_WIDTH_PX;
        const pointerPxY = pRatioY * A5_PAGE_HEIGHT_PX;
        const targetCornerX = pointerPxX - s.grabOffsetPxX;
        const targetCornerY = pointerPxY - s.grabOffsetPxY;

        const vx = s.anchorRight ? s.anchorX - targetCornerX : targetCornerX - s.anchorX;
        const vy = s.anchorBottom ? s.anchorY - targetCornerY : targetCornerY - s.anchorY;
        const t = (vx * s.aspectPx + vy) / (s.aspectPx * s.aspectPx + 1);
        const rawW = t * s.aspectPx;

        const minW = s.aspectPx >= 1 ? MIN_IMAGE_SIZE_PX * s.aspectPx : MIN_IMAGE_SIZE_PX;
        const maxWByX = s.anchorRight ? s.anchorX : A5_PAGE_WIDTH_PX - s.anchorX;
        const maxHByY = s.anchorBottom ? s.anchorY : A5_PAGE_HEIGHT_PX - s.anchorY;
        const maxWByY = maxHByY * s.aspectPx;
        const maxAllowedW = Math.max(minW, Math.min(maxWByX, maxWByY));

        const wPx = Math.max(Math.min(minW, maxAllowedW), Math.min(maxAllowedW, rawW));
        const hPx = wPx / s.aspectPx;

        let leftPx = s.anchorRight ? s.anchorX - wPx : s.anchorX;
        let topPx = s.anchorBottom ? s.anchorY - hPx : s.anchorY;
        leftPx = Math.max(0, Math.min(A5_PAGE_WIDTH_PX - wPx, leftPx));
        topPx = Math.max(0, Math.min(A5_PAGE_HEIGHT_PX - hPx, topPx));

        nextX = leftPx / A5_PAGE_WIDTH_PX;
        nextY = topPx / A5_PAGE_HEIGHT_PX;
        nextW = wPx / A5_PAGE_WIDTH_PX;
        nextH = hPx / A5_PAGE_HEIGHT_PX;
      }

      const next = {
        imageId: s.imageId,
        x: Number(nextX.toFixed(5)),
        y: Number(nextY.toFixed(5)),
        width: Number(nextW.toFixed(5)),
        height: Number(nextH.toFixed(5)),
      };
      previewRef.current = next;
      setPreviewRect(next);
    };

    const stopAutoScroll = () => {
      if (autoScrollRaf !== null) {
        cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
    };

    const tickAutoScroll = () => {
      autoScrollRaf = null;
      if (disposed) return;
      const s = sessionRef.current;
      const currentPageEl = pageRef.current;
      if (!s || !currentPageEl) return;

      const scrollEl = findVerticalScrollContainer(currentPageEl);
      if (!scrollEl) return;

      const step = getEdgeAutoScrollStep(scrollEl, s.lastClientY);
      if (step === 0) return;

      const prevTop = scrollEl.scrollTop;
      scrollEl.scrollTop += step;
      if (scrollEl.scrollTop !== prevTop) {
        recompute();
        autoScrollRaf = requestAnimationFrame(tickAutoScroll);
      }
    };

    const ensureAutoScroll = () => {
      if (disposed || autoScrollRaf !== null) return;
      const s = sessionRef.current;
      const currentPageEl = pageRef.current;
      if (!s || !currentPageEl) return;
      const scrollEl = findVerticalScrollContainer(currentPageEl);
      if (!scrollEl) return;
      if (getEdgeAutoScrollStep(scrollEl, s.lastClientY) !== 0) {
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
      const s = sessionRef.current;
      if (!s) return;
      s.lastClientX = ev.clientX;
      s.lastClientY = ev.clientY;
      recompute();
      ensureAutoScroll();
    };

    const handleScroll = () => {
      recompute();
      ensureAutoScroll();
    };

    const handleWindowResize = () => {
      recompute();
      ensureAutoScroll();
    };

    const resizeObserver = observePageZoomAncestors(pageEl, () => {
      recompute();
      ensureAutoScroll();
    });

    const detach = () => {
      if (disposed) return;
      disposed = true;
      stopAutoScroll();
      if (wheelRaf !== null) {
        cancelAnimationFrame(wheelRaf);
        wheelRaf = null;
      }
      resizeObserver?.disconnect();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('wheel', scheduleWheelRecompute, true);
      window.removeEventListener('resize', handleWindowResize);
      if (cleanupActiveRef.current === detach) {
        cleanupActiveRef.current = null;
      }
    };

    const handleUp = () => {
      recompute();
      const s = sessionRef.current;
      const finalRect = previewRef.current;
      sessionRef.current = null;
      previewRef.current = null;
      detach();
      setPreviewRect(null);

      if (!s || !finalRect) return;
      const changed =
        Math.abs(finalRect.x - s.initial.x) > 0.0005 ||
        Math.abs(finalRect.y - s.initial.y) > 0.0005 ||
        Math.abs(finalRect.width - s.initial.width) > 0.0005 ||
        Math.abs(finalRect.height - s.initial.height) > 0.0005;

      if (changed) {
        onCommitRef.current(s.imageId, {
          x: finalRect.x,
          y: finalRect.y,
          width: finalRect.width,
          height: finalRect.height,
        });
      }
    };

    cleanupActiveRef.current = detach;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('wheel', scheduleWheelRecompute, {capture: true, passive: true});
    window.addEventListener('resize', handleWindowResize);
  };

  return {previewRect, startDrag};
}
