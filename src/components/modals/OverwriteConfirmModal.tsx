import {AlertTriangle, X} from 'lucide-react';
import React, {useEffect} from 'react';
import type {SaveConflictReason} from '../../services/fileFormat/fileAccess';

interface OverwriteConfirmModalProps {
  open: boolean;
  reason: SaveConflictReason;
  fileName: string;
  diskLastModified: number | null;
  onConfirmOverwrite: () => void;
  onSaveAsNew: () => void;
  onCancel: () => void;
}

function formatTimestamp(ms: number | null): string | null {
  if (ms === null || !Number.isFinite(ms)) return null;
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

export const OverwriteConfirmModal: React.FC<OverwriteConfirmModalProps> = ({
  open,
  reason,
  fileName,
  diskLastModified,
  onConfirmOverwrite,
  onSaveAsNew,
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

  const formattedTime = formatTimestamp(diskLastModified);
  const isBackup = reason === 'backup';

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
        aria-labelledby="overwrite-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" strokeWidth={1.8} />
            <h2 id="overwrite-title" className="text-base font-semibold text-[var(--text-primary)]">
              {isBackup ? 'Xác nhận ghi đè từ bản dự phòng' : 'Tệp trên đĩa đã thay đổi'}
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
          {isBackup ? (
            <>
              Bạn đang mở quyển vở từ <strong className="font-medium text-[var(--text-primary)]">bản dự phòng</strong>. Ghi đè sẽ thay thế nội dung tệp{' '}
              <strong className="font-medium text-[var(--text-primary)]">{fileName}</strong> trên máy
              {formattedTime ? ` (cập nhật lúc ${formattedTime})` : ''}. Bạn có muốn tiếp tục ghi đè không?
            </>
          ) : (
            <>
              Tệp <strong className="font-medium text-[var(--text-primary)]">{fileName}</strong> trên máy đã được sửa đổi sau lần đọc hoặc ghi gần nhất
              {formattedTime ? ` (lần sửa mới nhất: ${formattedTime})` : ''}. Bạn có muốn ghi đè nội dung hiện tại lên tệp đó không?
            </>
          )}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onSaveAsNew}
            className="rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            Lưu thành tệp mới
          </button>
          <button
            type="button"
            onClick={onConfirmOverwrite}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            Ghi đè
          </button>
        </div>
      </div>
    </div>
  );
};
