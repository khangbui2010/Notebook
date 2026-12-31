import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {ColorSwatch} from '../../editor/fonts';

interface ColorPalettePopoverProps {
  label: string;
  activeColor: string | null;
  swatches: ColorSwatch[];
  allowClear?: boolean;
  clearLabel?: string;
  allowCustom?: boolean;
  onSelect: (color: string | null) => void;
  children: React.ReactNode;
}

export const ColorPalettePopover: React.FC<ColorPalettePopoverProps> = ({
  label,
  activeColor,
  swatches,
  allowClear = false,
  clearLabel = 'Bỏ màu',
  allowCustom = false,
  onSelect,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{top: number; left: number}>({top: 0, left: 0});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelWidth = 196;
    const left = Math.max(8, Math.min(window.innerWidth - panelWidth - 8, rect.left));
    const top = Math.min(window.innerHeight - 180, rect.bottom + 6);
    setCoords({top, left});
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handleResizeOrScroll = () => updatePosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
    };
  }, [open, updatePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseDown={(e) => {
          // Keep text selection active inside TipTap editor
          e.preventDefault();
        }}
        onClick={() => {
          if (!open) updatePosition();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs transition-colors hover:bg-[var(--chrome-hover)] ${
          open
            ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
            : 'text-[var(--text-primary)]'
        }`}
        title={label}
        aria-label={label}
        aria-expanded={open}
      >
        {children}
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-[100] w-[196px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-2.5 shadow-xl"
            style={{top: coords.top, left: coords.left}}
            role="dialog"
            aria-label={label}
            onMouseDown={(e) => {
              // Keep editor selection intact while clicking inside palette
              const target = e.target as HTMLElement;
              if (target.tagName !== 'INPUT') {
                e.preventDefault();
              }
            }}
          >
            <p className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">{label}</p>
            <div className="grid grid-cols-4 gap-1.5">
              {swatches.map((swatch) => {
                const isSelected = activeColor?.toLowerCase() === swatch.value.toLowerCase();
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onSelect(swatch.value);
                      setOpen(false);
                    }}
                    title={swatch.label}
                    aria-label={swatch.label}
                    className={`h-7 w-full rounded border transition-transform hover:scale-105 ${
                      isSelected
                        ? 'border-[#1e3a5f] ring-2 ring-[#1e3a5f]/35'
                        : 'border-black/15'
                    }`}
                    style={{backgroundColor: swatch.value}}
                  />
                );
              })}
            </div>

            {(allowCustom || allowClear) && (
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--chrome-border)] pt-2">
                {allowCustom && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                    <span>Khác</span>
                    <input
                      type="color"
                      value={activeColor || '#1f242b'}
                      onChange={(e) => onSelect(e.target.value)}
                      className="h-5 w-6 cursor-pointer rounded border border-black/15 bg-transparent p-0"
                      aria-label="Chọn màu tùy ý"
                    />
                  </label>
                )}
                {allowClear && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onSelect(null);
                      setOpen(false);
                    }}
                    className="ml-auto text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {clearLabel}
                  </button>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
};
