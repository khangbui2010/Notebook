import {AlertTriangle, Trash2, X} from 'lucide-react';
import React, {useEffect} from 'react';

interface TrashNotebookModalProps {
  open: boolean;
  notebookName: string;
  isDirtyFromFile: boolean;
  fileName: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const TrashNotebookModal: React.FC<TrashNotebookModalProps> = ({
  open,
  notebookName,
  isDirtyFromFile,
  fileName,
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
      aria-labelledby="trash-notebook-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-border)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-[var(--surface-danger-ink)]">
            <Trash2 className="h-4 w-4 shrink-0" strokeWidth={2} />
            <h2
              id="trash-notebook-modal-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Chuyển vở vào thùng rác?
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

        <div className="space-y-3 px-5 py-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            Bạn sắp xóa quyển vở{' '}
            <strong className="font-semibold text-[var(--text-primary)]">“{notebookName}”</strong>{' '}
            khỏi kệ vở và chuyển vào <strong className="font-medium text-[var(--text-primary)]">Thùng rác</strong>.
          </p>

          {isDirtyFromFile && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              <p>
                Quyển vở này đang có <strong className="font-semibold">thay đổi chưa lưu vào tệp</strong>
                {fileName ? ` (${fileName})` : ''}. Nếu sau này bị xóa hẳn, những thay đổi chưa lưu đó sẽ mất.
              </p>
            </div>
          )}

          <p className="text-[11px] text-[var(--text-muted)]">
            Tệp <strong className="font-medium text-[var(--text-secondary)]">.ntb</strong> trên máy tính{' '}
            <strong className="font-medium text-[var(--text-secondary)]">không bị xóa</strong>. Bạn có thể
            khôi phục vở từ Thùng rác trong vòng 30 ngày.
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
            Chuyển vào thùng rác
          </button>
        </div>
      </div>
    </div>
  );
};
