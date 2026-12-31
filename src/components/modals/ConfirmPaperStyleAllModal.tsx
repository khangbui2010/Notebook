import {FileText, X} from 'lucide-react';
import React, {useEffect} from 'react';
import type {NotebookPaperStyle} from '../../types/notebook';
import {PAPER_STYLE_OPTIONS} from '../../utils/paperStyles';

interface ConfirmPaperStyleAllModalProps {
  open: boolean;
  targetStyle: NotebookPaperStyle;
  addedPageCount: number;
  totalPagesBefore: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmPaperStyleAllModal: React.FC<ConfirmPaperStyleAllModalProps> = ({
  open,
  targetStyle,
  addedPageCount,
  totalPagesBefore,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const styleLabel =
    PAPER_STYLE_OPTIONS.find((o) => o.id === targetStyle)?.label ?? 'Kẻ ngang';

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-paper-style-all-title"
      onMouseDown={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--chrome-active)] text-[var(--accent)]">
              <FileText className="h-4.5 w-4.5" strokeWidth={1.8} />
            </span>
            <h2
              id="confirm-paper-style-all-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Đổi kiểu giấy cả vở sang {styleLabel}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
          Áp dụng cho toàn bộ{' '}
          <strong className="font-semibold text-[var(--text-primary)] tabular-nums">
            {totalPagesBefore}
          </strong>{' '}
          trang hiện có (trang mới tạo sau này cũng dùng kiểu{' '}
          <strong className="font-semibold text-[var(--text-primary)]">{styleLabel}</strong>).
        </p>

        <div className="mt-3 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
          {addedPageCount > 0 ? (
            <>
              Sẽ thêm{' '}
              <strong className="font-semibold text-[var(--accent)] tabular-nums">
                {addedPageCount} trang mới
              </strong>{' '}
              (tổng cộng{' '}
              <strong className="font-semibold tabular-nums">
                {totalPagesBefore + addedPageCount} trang
              </strong>
              ) để chứa phần chữ và khối không vừa vùng ghi Cornell. Không mất nội dung nào và có
              thể hoàn tác bằng <strong>Ctrl+Z</strong>.
            </>
          ) : (
            <>
              Không cần thêm trang mới (giữ nguyên{' '}
              <strong className="font-semibold tabular-nums">{totalPagesBefore} trang</strong>). Có
              thể hoàn tác bằng <strong>Ctrl+Z</strong>.
            </>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            Áp dụng cho cả vở
          </button>
        </div>
      </div>
    </div>
  );
};
