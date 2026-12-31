import {X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {COVER_COLORS, DEFAULT_COVER_COLOR} from '../../constants/covers';
import {NotebookCover} from '../common/NotebookCover';

interface NewNotebookModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, coverColor: string) => void;
}

export const NewNotebookModal: React.FC<NewNotebookModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [coverColor, setCoverColor] = useState(DEFAULT_COVER_COLOR);

  useEffect(() => {
    if (open) {
      setName('');
      setCoverColor(DEFAULT_COVER_COLOR);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onCreate(name.trim() || 'Vở ghi chép mới', coverColor);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-6 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-notebook-title"
      >
        <div className="flex items-center justify-between border-b border-[var(--chrome-border)] pb-3.5">
          <h2 id="new-notebook-title" className="text-lg font-semibold text-[var(--text-primary)]">
            Tạo vở mới
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-6 sm:grid-cols-[180px_1fr] sm:items-center">
          {/* Live tactile cover preview */}
          <div className="flex justify-center">
            <NotebookCover name={name || 'Vở mới'} coverColor={coverColor} size="md" />
          </div>

          <div className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="notebook-name-input"
                className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
              >
                Tên quyển vở
              </label>
              <input
                id="notebook-name-input"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Toán 12, Nhật ký học tập..."
                maxLength={80}
                className="w-full rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>

            <div>
              <span className="mb-2 block text-sm font-medium text-[var(--text-primary)]">
                Màu bìa
              </span>
              <div className="grid grid-cols-4 gap-2">
                {COVER_COLORS.map((opt) => {
                  const selected = opt.cover === coverColor;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCoverColor(opt.cover)}
                      className={`group flex flex-col items-center gap-1 rounded-md border p-1.5 text-[11px] transition-colors ${
                        selected
                          ? 'border-[#1e3a5f] bg-[#e3ebf3]/60 text-[#1e3a5f] font-medium'
                          : 'border-transparent hover:bg-[var(--chrome-hover)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <span
                        className="h-6 w-full rounded-[3px] border border-black/15"
                        style={{backgroundColor: opt.cover}}
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--chrome-border)] pt-4 sm:col-span-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#1e3a5f] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#162c48]"
            >
              Tạo vở
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
