import {AlertTriangle, X} from 'lucide-react';
import React, {useEffect} from 'react';

interface DeleteTocModalProps {
  open: boolean;
  itemTitle: string;
  descendantCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DeleteTocModal: React.FC<DeleteTocModalProps> = ({
  open,
  itemTitle,
  descendantCount,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onCancel, onConfirm]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-toc-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-sm rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-border)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-[var(--surface-danger-ink)]">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} />
            <h2
              id="delete-toc-modal-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Xóa mục lục?
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        <div className="px-5 py-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            Mục <strong className="font-semibold text-[var(--text-primary)]">“{itemTitle}”</strong>{' '}
            đang chứa{' '}
            <strong className="font-semibold text-[var(--text-primary)]">
              {descendantCount} mục con
            </strong>
            . Xóa mục này sẽ xóa toàn bộ nhánh con bên trong.
          </p>
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            Nội dung trong các trang vở vẫn được giữ nguyên. Bạn có thể nhấn Ctrl+Z để hoàn tác.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--chrome-border)] px-5 py-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-8 rounded-md bg-[#b91c1c] px-3.5 text-xs font-medium text-white hover:bg-[#991b1b]"
          >
            Xóa nhánh
          </button>
        </div>
      </div>
    </div>
  );
};
