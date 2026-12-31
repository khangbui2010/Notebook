import React, {useEffect, useRef, useState} from 'react';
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
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onMouseDown={(e) => {
          // Keep text selection active inside TipTap editor
          e.preventDefault();
        }}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 items-center gap-1 rounded px-2 text-xs transition-colors hover:bg-[var(--chrome-hover)] ${
          open ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]' : 'text-[var(--text-primary)]'
        }`}
        title={label}
        aria-label={label}
        aria-expanded={open}
      >
        {children}
      </button>

      {open && (
        <div
          className="absolute left-0 top-full z-40 mt-1.5 w-48 rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-2.5 shadow-lg"
          role="dialog"
          aria-label={label}
        >
          <p className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">{label}</p>
          <div className="grid grid-cols-4 gap-1.5">
            {swatches.map((swatch) => {
              const isSelected =
                activeColor?.toLowerCase() === swatch.value.toLowerCase();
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
        </div>
      )}
    </div>
  );
};
