import {Table2} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

const MAX_PICKER_ROWS = 6;
const MAX_PICKER_COLS = 8;

interface TableGridPickerProps {
  onSelect: (rows: number, cols: number) => void;
}

const preventFocusLoss = (e: React.MouseEvent) => {
  e.preventDefault();
};

export const TableGridPicker: React.FC<TableGridPickerProps> = ({onSelect}) => {
  const [open, setOpen] = useState(false);
  const [hoverRows, setHoverRows] = useState(0);
  const [hoverCols, setHoverCols] = useState(0);
  const [coords, setCoords] = useState<{top: number; left: number}>({top: 0, left: 0});

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const updatePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 228;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const top = Math.min(window.innerHeight - 230, rect.bottom + 6);
    setCoords({top, left});
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, updatePos]);

  const handlePick = (r: number, c: number) => {
    setOpen(false);
    setHoverRows(0);
    setHoverCols(0);
    onSelect(r, c);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseDown={preventFocusLoss}
        onClick={() => {
          if (!open) {
            setHoverRows(0);
            setHoverCols(0);
            updatePos();
          }
          setOpen((prev) => !prev);
        }}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
          open
            ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
        }`}
        title="Chèn bảng tự do trên trang (chọn số hàng và cột)"
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Table2 className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
        <span>Bảng</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-[100] w-[228px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-3 shadow-xl"
            style={{top: coords.top, left: coords.left}}
            role="dialog"
            aria-label="Chọn kích thước bảng"
            onMouseDown={preventFocusLoss}
            onMouseLeave={() => {
              setHoverRows(0);
              setHoverCols(0);
            }}
          >
            <p className="mb-2 text-xs font-medium text-[var(--text-primary)] tabular-nums">
              {hoverRows > 0 && hoverCols > 0
                ? `Chèn bảng ${hoverRows} × ${hoverCols}`
                : 'Chọn số hàng và cột'}
            </p>

            <div
              className="grid gap-1"
              style={{gridTemplateColumns: `repeat(${MAX_PICKER_COLS}, minmax(0, 1fr))`}}
            >
              {Array.from({length: MAX_PICKER_ROWS}, (_, rIdx) => {
                const r = rIdx + 1;
                return Array.from({length: MAX_PICKER_COLS}, (_, cIdx) => {
                  const c = cIdx + 1;
                  const active = r <= hoverRows && c <= hoverCols;
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onMouseDown={preventFocusLoss}
                      onMouseEnter={() => {
                        setHoverRows(r);
                        setHoverCols(c);
                      }}
                      onFocus={() => {
                        setHoverRows(r);
                        setHoverCols(c);
                      }}
                      onClick={() => handlePick(r, c)}
                      className={`h-5 w-5 rounded-[2px] border transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)]/25'
                          : 'border-[var(--chrome-border)] bg-[var(--surface-input)] hover:border-[var(--accent)]/60'
                      }`}
                      aria-label={`Chèn bảng ${r} hàng ${c} cột`}
                    />
                  );
                });
              })}
            </div>

            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              {hoverRows > 0 && hoverCols > 0
                ? `${hoverRows} hàng, ${hoverCols} cột`
                : 'Tối đa 6 × 8 khi chèn; có thể thêm sau'}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
};
