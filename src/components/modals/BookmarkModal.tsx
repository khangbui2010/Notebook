import {Bookmark, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

interface BookmarkModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  pageNumber: number;
  initialName: string;
  initialDescription: string;
  onSave: (name: string, description: string) => void;
  onCancel: () => void;
}

export const BookmarkModal: React.FC<BookmarkModalProps> = ({
  open,
  mode,
  pageNumber,
  initialName,
  initialDescription,
  onSave,
  onCancel,
}) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setDescription(initialDescription);
    const id = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, initialName, initialDescription]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onCancel]);

  if (!open) return null;

  const submit = () => {
    onSave(name.trim(), description.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bookmark-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bookmark
              className="h-4 w-4 text-[#b91c1c]"
              fill="#c83e3b"
              strokeWidth={1.8}
            />
            <h2
              id="bookmark-modal-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              {mode === 'edit'
                ? `Sửa dấu trang — Trang ${pageNumber}`
                : `Tạo dấu trang — Trang ${pageNumber}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3.5 px-5 py-4"
        >
          <div>
            <label
              htmlFor="bookmark-name-input"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              Tên dấu trang <span className="font-normal text-[var(--text-muted)]">(tùy chọn)</span>
            </label>
            <input
              ref={nameInputRef}
              id="bookmark-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
              maxLength={120}
              placeholder="Ví dụ: Công thức cần nhớ..."
              className="h-9 w-full rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>

          <div>
            <label
              htmlFor="bookmark-desc-input"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              Mô tả <span className="font-normal text-[var(--text-muted)]">(tùy chọn)</span>
            </label>
            <textarea
              id="bookmark-desc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              maxLength={400}
              placeholder="Ghi chú ngắn cho dấu trang này (Shift+Enter để xuống dòng)..."
              className="w-full resize-none rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[var(--text-muted)]">
              Enter để lưu · Esc để hủy
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="h-8 rounded-md border border-[var(--chrome-border)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="h-8 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Lưu
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
