import {AlertTriangle, X} from 'lucide-react';
import React, {useEffect} from 'react';

interface UnsavedChangesModalProps {
  open: boolean;
  notebookName: string;
  onSaveAndContinue: () => void;
  onDiscardAndContinue: () => void;
  onCancel: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  open,
  notebookName,
  onSaveAndContinue,
  onDiscardAndContinue,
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
        aria-labelledby="unsaved-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" strokeWidth={1.8} />
            <h2 id="unsaved-title" className="text-base font-semibold text-[var(--text-primary)]">
              Chưa lưu vào tệp .ntb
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
          Quyển <strong className="font-medium text-[var(--text-primary)]">{notebookName}</strong> có
          thay đổi chưa được lưu vào tệp trên máy. Bạn muốn lưu trước khi tiếp tục không?
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            Ở lại
          </button>
          <button
            type="button"
            onClick={onDiscardAndContinue}
            className="rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3.5 py-2 text-sm font-medium text-[var(--surface-danger-ink)] transition-colors hover:bg-[var(--surface-danger-bg)]"
          >
            Bỏ thay đổi
          </button>
          <button
            type="button"
            onClick={onSaveAndContinue}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            Lưu tệp
          </button>
        </div>
      </div>
    </div>
  );
};
