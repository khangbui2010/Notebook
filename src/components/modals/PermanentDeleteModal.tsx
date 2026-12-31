import {AlertTriangle, Loader2, Trash2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';

interface PermanentDeleteModalProps {
  open: boolean;
  notebookName: string;
  canRemoveDiskFile: boolean;
  diskFileName: string;
  isDeleting: boolean;
  errorMessage: string | null;
  onConfirm: (alsoDeleteDiskFile: boolean) => void;
  onCancel: () => void;
}

export const PermanentDeleteModal: React.FC<PermanentDeleteModalProps> = ({
  open,
  notebookName,
  canRemoveDiskFile,
  diskFileName,
  isDeleting,
  errorMessage,
  onConfirm,
  onCancel,
}) => {
  const [alsoDeleteDisk, setAlsoDeleteDisk] = useState(false);

  useEffect(() => {
    if (open) {
      setAlsoDeleteDisk(false);
    }
  }, [open, notebookName, diskFileName]);

  useEffect(() => {
    if (!open || isDeleting) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, isDeleting, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="permanent-delete-modal-title"
      onMouseDown={(e) => {
        if (!isDeleting && e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-border)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-[var(--surface-danger-ink)]">
            <Trash2 className="h-4 w-4 shrink-0" strokeWidth={2} />
            <h2
              id="permanent-delete-modal-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Xóa vĩnh viễn vở?
            </h2>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            Quyển vở{' '}
            <strong className="font-semibold text-[var(--text-primary)]">“{notebookName}”</strong>{' '}
            và toàn bộ bản nháp trong ứng dụng sẽ bị xóa vĩnh viễn. Hành động này{' '}
            <strong className="font-semibold text-[var(--text-primary)]">không thể hoàn tác</strong>.
          </p>

          {canRemoveDiskFile ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3 py-2.5">
              <input
                type="checkbox"
                checked={alsoDeleteDisk}
                disabled={isDeleting}
                onChange={(e) => setAlsoDeleteDisk(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#b91c1c]"
              />
              <span className="space-y-1">
                <span className="block font-medium text-[var(--text-primary)]">
                  Xóa luôn tệp .ntb trên máy
                </span>
                <span className="block break-all text-[11px] text-[var(--text-secondary)]">
                  Tệp: <strong className="font-medium text-[var(--text-primary)]">{diskFileName}</strong>
                </span>
                <span className="block text-[11px] text-[#b91c1c] dark:text-red-300">
                  Cảnh báo: tệp bị xóa trực tiếp, không vào Recycle Bin và không khôi phục được.
                </span>
              </span>
            </label>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">
              Tệp .ntb trên máy tính (nếu có) không bị xóa.
            </p>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-red-700 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              <p>{errorMessage}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--chrome-border)] px-5 py-3">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="h-8 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => onConfirm(canRemoveDiskFile && alsoDeleteDisk)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#b91c1c] px-3.5 text-xs font-medium text-white hover:bg-[#991b1b] disabled:opacity-60"
          >
            {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{isDeleting ? 'Đang xóa…' : 'Xóa vĩnh viễn'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
