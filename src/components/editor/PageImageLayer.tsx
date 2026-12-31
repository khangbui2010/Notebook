import {ArrowDownToLine, ArrowUpToLine, Trash2} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {A5_PAGE_WIDTH_PX, type NotebookPageImage} from '../../types/notebook';

type CornerHandle = 'nw' | 'ne' | 'sw' | 'se';

interface DragSession {
  mode: 'move' | CornerHandle;
  imageId: string;
  startClientX: number;
  startClientY: number;
  pageW: number;
  pageH: number;
  initial: NotebookPageImage;
  aspectPx: number;
}

interface PageImageVisualsProps {
  images: NotebookPageImage[];
  layer: 'above' | 'below';
  selectedImageId: string | null;
  previewRect: {imageId: string; x: number; y: number; width: number; height: number} | null;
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
        const rect = previewRect && previewRect.imageId === img.id ? previewRect : img;
        const isSelected = selectedImageId === img.id;

        return (
          <div
            key={img.id}
            className={`absolute select-none ${
              layer === 'above' ? 'pointer-events-auto cursor-move' : 'pointer-events-none'
            } ${isSelected ? 'opacity-100' : ''}`}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
            }}
            onPointerDown={
              layer === 'above'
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
        className="pointer-events-auto absolute cursor-move ring-2 ring-[#1e3a5f]/85"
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
    const handleMove = (event: PointerEvent) => {
      const s = sessionRef.current;
      if (!s) return;

      const dx = event.clientX - s.startClientX;
      const dy = event.clientY - s.startClientY;

      const initLeft = s.initial.x * s.pageW;
      const initTop = s.initial.y * s.pageH;
      const initW = s.initial.width * s.pageW;
      const initH = s.initial.height * s.pageH;

      let left = initLeft;
      let top = initTop;
      let w = initW;
      let h = initH;

      if (s.mode === 'move') {
        left = Math.max(0, Math.min(s.pageW - initW, initLeft + dx));
        top = Math.max(0, Math.min(s.pageH - initH, initTop + dy));
      } else {
        const aspect = s.aspectPx;
        const zoomScale = s.pageW / A5_PAGE_WIDTH_PX;
        const minSizePx = 36 * zoomScale;
        const minW = aspect >= 1 ? minSizePx * aspect : minSizePx;

        // Anchor the opposite corner cleanly
        const anchorRight = s.mode === 'nw' || s.mode === 'sw';
        const anchorBottom = s.mode === 'nw' || s.mode === 'ne';
        const anchorX = anchorRight ? initLeft + initW : initLeft;
        const anchorY = anchorBottom ? initTop + initH : initTop;

        const rawW = anchorRight ? initW - dx : initW + dx;
        const maxWByX = anchorRight ? anchorX : s.pageW - anchorX;
        const maxHByY = anchorBottom ? anchorY : s.pageH - anchorY;
        const maxWByY = maxHByY * aspect;
        const maxAllowedW = Math.max(minW, Math.min(maxWByX, maxWByY));

        w = Math.max(Math.min(minW, maxAllowedW), Math.min(maxAllowedW, rawW));
        h = w / aspect;

        left = anchorRight ? anchorX - w : anchorX;
        top = anchorBottom ? anchorY - h : anchorY;

        // Final safety clamp within exact page bounds
        left = Math.max(0, Math.min(s.pageW - w, left));
        top = Math.max(0, Math.min(s.pageH - h, top));
      }

      const next = {
        imageId: s.imageId,
        x: Number((left / s.pageW).toFixed(5)),
        y: Number((top / s.pageH).toFixed(5)),
        width: Number((w / s.pageW).toFixed(5)),
        height: Number((h / s.pageH).toFixed(5)),
      };
      previewRef.current = next;
      setPreviewRect(next);
    };

    const handleUp = () => {
      const s = sessionRef.current;
      const finalRect = previewRef.current;
      sessionRef.current = null;
      previewRef.current = null;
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

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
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
    const rect = pageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    event.preventDefault();
    const aspectPx = (img.width * rect.width) / Math.max(1, img.height * rect.height);

    sessionRef.current = {
      mode,
      imageId: img.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      pageW: rect.width,
      pageH: rect.height,
      initial: img,
      aspectPx,
    };
  };

  return {previewRect, startDrag};
}
