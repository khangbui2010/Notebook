import {FileText} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {NotebookPaperStyle} from '../../types/notebook';
import {PAPER_STYLE_OPTIONS, type PaperStyleScope} from '../../utils/paperStyles';

const preventFocusLoss = (e: React.MouseEvent) => {
  e.preventDefault();
};

export const PaperStyleThumbnail: React.FC<{styleId: NotebookPaperStyle}> = ({styleId}) => {
  if (styleId === 'blank') {
    return (
      <div className="relative h-14 w-10 overflow-hidden rounded-[2px] border border-[var(--paper-border)] bg-[var(--paper-bg)] shadow-xs">
        <div className="h-[3px] w-full bg-[var(--accent)]/60" />
        <div className="mt-1.5 h-px w-full bg-[var(--paper-rule-header)]" />
      </div>
    );
  }

  if (styleId === 'cornell') {
    return (
      <div className="relative h-14 w-10 overflow-hidden rounded-[2px] border border-[var(--paper-border)] bg-[var(--paper-bg)] shadow-xs">
        <div className="h-[3px] w-full bg-[var(--accent)]/60" />
        <div className="mt-1.5 h-px w-full bg-[var(--paper-rule-header)]" />
        {/* Cue vertical divider (170 / 620 ≈ 27.4% ≈ 11px) */}
        <div className="absolute bottom-[11px] left-[11px] top-[9px] w-[1.5px] bg-[var(--cornell-divider)]" />
        {/* Notes horizontal rules (lightest tier) */}
        <div
          className="absolute bottom-[11px] left-[12.5px] right-0 top-[10px]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent 0, transparent 5px, var(--cornell-rule) 5px, var(--cornell-rule) 6px)',
          }}
        />
        {/* Summary horizontal divider (strongest tier) */}
        <div className="absolute bottom-[11px] left-0 right-0 h-[1.5px] bg-[var(--cornell-divider)]" />
        <div className="absolute bottom-0 left-0 right-0 h-[11px] bg-[var(--paper-blank-bg)]/70" />
      </div>
    );
  }

  // Default: lined
  return (
    <div className="relative h-14 w-10 overflow-hidden rounded-[2px] border border-[var(--paper-border)] bg-[var(--paper-bg)] shadow-xs">
      <div className="h-[3px] w-full bg-[var(--accent)]/60" />
      <div className="mt-1.5 h-px w-full bg-[var(--paper-rule-header)]" />
      <div className="absolute bottom-1 left-[6px] top-[9px] w-px bg-[var(--paper-margin)]/70" />
      <div
        className="absolute bottom-1 left-0 right-0 top-[10px]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, transparent 0, transparent 5px, var(--paper-rule) 5px, var(--paper-rule) 6px)',
        }}
      />
    </div>
  );
};

interface PaperStylePickerPanelProps {
  currentStyle: NotebookPaperStyle;
  onApply: (style: NotebookPaperStyle, scope: PaperStyleScope) => void;
  onClose?: () => void;
}

export const PaperStylePickerPanel: React.FC<PaperStylePickerPanelProps> = ({
  currentStyle,
  onApply,
  onClose,
}) => {
  const [scope, setScope] = useState<PaperStyleScope>('page');

  return (
    <div
      className="w-[268px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-3 shadow-xl"
      role="dialog"
      aria-label="Chọn kiểu giấy"
      onMouseDown={preventFocusLoss}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-[var(--text-primary)]">Kiểu giấy</span>
        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">620×877 · 27px</span>
      </div>

      {/* Scope selector: Trang này (default) / Cả vở */}
      <div
        className="mb-2.5 grid grid-cols-2 gap-1 rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5"
        role="group"
        aria-label="Phạm vi áp dụng kiểu giấy"
      >
        <button
          type="button"
          onMouseDown={preventFocusLoss}
          onClick={() => setScope('page')}
          className={`rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
            scope === 'page'
              ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          aria-pressed={scope === 'page'}
        >
          Trang này
        </button>
        <button
          type="button"
          onMouseDown={preventFocusLoss}
          onClick={() => setScope('all')}
          className={`rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
            scope === 'all'
              ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          aria-pressed={scope === 'all'}
        >
          Cả vở
        </button>
      </div>

      {/* 3 paper style preview cards ONLY */}
      <div className="grid grid-cols-3 gap-1.5">
        {PAPER_STYLE_OPTIONS.map((opt) => {
          const active = opt.id === currentStyle;
          return (
            <button
              key={opt.id}
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => {
                onApply(opt.id, scope);
                onClose?.();
              }}
              className={`flex flex-col items-center gap-1.5 rounded-md border p-2 text-center transition-colors ${
                active
                  ? 'border-[var(--accent)] bg-[var(--chrome-active)]/70 text-[var(--chrome-active-ink)]'
                  : 'border-[var(--chrome-border)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[var(--accent)]/60 hover:bg-[var(--chrome-hover)]'
              }`}
              title={opt.description}
              aria-pressed={active}
            >
              <PaperStyleThumbnail styleId={opt.id} />
              <span className="text-[11px] font-medium leading-tight">{opt.label}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[10px] leading-snug text-[var(--text-muted)]">
        {scope === 'all'
          ? 'Trang mới tạo cũng dùng kiểu giấy này. Đổi sang Cornell sẽ báo trước số trang thêm.'
          : 'Đổi kiểu giấy không làm mất chữ hay dữ liệu cột câu hỏi / tóm tắt Cornell.'}
      </p>
    </div>
  );
};

interface PaperStylePickerButtonProps {
  currentStyle: NotebookPaperStyle;
  onApply: (style: NotebookPaperStyle, scope: PaperStyleScope) => void;
}

export const PaperStylePickerButton: React.FC<PaperStylePickerButtonProps> = ({
  currentStyle,
  onApply,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{top: number; left: number}>({top: 0, left: 0});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const updatePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 268;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const top = Math.min(window.innerHeight - 260, rect.bottom + 6);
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

  const activeLabel =
    PAPER_STYLE_OPTIONS.find((o) => o.id === currentStyle)?.label ?? 'Kẻ ngang';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseDown={preventFocusLoss}
        onClick={() => {
          if (!open) updatePos();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2.5 text-xs font-medium transition-colors ${
          open
            ? 'border-[var(--accent)] bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
            : 'border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
        }`}
        title={`Kiểu giấy trang hiện tại: ${activeLabel} (Kẻ ngang / Cornell / Trơn)`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <FileText className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
        <span>Kiểu giấy</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-[110]"
            style={{top: coords.top, left: coords.left}}
          >
            <PaperStylePickerPanel
              currentStyle={currentStyle}
              onApply={onApply}
              onClose={() => setOpen(false)}
            />
          </div>,
          document.body,
        )}
    </>
  );
};
