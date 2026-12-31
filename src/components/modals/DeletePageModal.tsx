import {AlertTriangle, X} from 'lucide-react';
import React, {useEffect} from 'react';

interface DeletePageModalProps {
  open: boolean;
  pageNumber: number;
  hasContent: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DeletePageModal: React.FC<DeletePageModalProps> = ({
  open,
  pageNumber,
  hasContent,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-6 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-page-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#991b1b]" strokeWidth={1.8} />
            <h2 id="delete-page-title" className="text-base font-semibold text-[var(--text-primary)]">
              Xóa trang {pageNumber}?
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          {hasContent
            ? `Nội dung trên trang ${pageNumber} sẽ bị xóa khỏi vở. Bạn vẫn có thể bấm Hoàn tác (Ctrl+Z) nếu xóa nhầm.`
            : `Trang ${pageNumber} hiện đang trống. Bạn có chắc muốn xóa trang này không?`}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md bg-[#b91c1c] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#991b1b]"
          >
            Xóa trang
          </button>
        </div>
      </div>
    </div>
  );
};
