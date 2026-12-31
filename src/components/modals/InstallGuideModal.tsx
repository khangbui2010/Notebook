import {Monitor, X} from 'lucide-react';
import React, {useEffect} from 'react';

interface InstallGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({open, onClose}) => {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-6 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Monitor className="h-5 w-5 shrink-0 text-[#1e3a5f]" strokeWidth={1.8} />
            <h2 id="install-guide-title" className="text-base font-semibold text-[var(--text-primary)]">
              Cài đặt về máy tính
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Trình duyệt hiện tại không hỗ trợ cài đặt tự động. Để cài <strong>Vở Ghi Chép</strong>{' '}
          lên Windows với cửa sổ riêng, biểu tượng trong menu Start và mở trực tiếp tệp{' '}
          <strong>.ntb</strong>, vui lòng dùng <strong>Google Chrome</strong> hoặc{' '}
          <strong>Microsoft Edge</strong>.
        </p>

        <ol className="mt-3.5 space-y-1.5 text-sm text-[var(--text-primary)]">
          <li>1. Mở địa chỉ ứng dụng bằng Chrome hoặc Edge.</li>
          <li>
            2. Bấm nút <strong>Tải ứng dụng</strong> trên thanh công cụ, hoặc chọn biểu tượng cài đặt
            ở cuối thanh địa chỉ.
          </li>
          <li>3. Sau khi cài xong, ứng dụng dùng được bình thường cả khi mất mạng.</li>
        </ol>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[#1e3a5f] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162c48]"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};
