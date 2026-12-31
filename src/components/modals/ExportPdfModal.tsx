import {Printer, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';

export interface ExportPdfOptions {
  fromPage: number; // 1-based inclusive
  toPage: number; // 1-based inclusive
  revealRedactions: boolean;
}

interface ExportPdfModalProps {
  open: boolean;
  notebookName: string;
  totalPages: number;
  currentPageNumber: number;
  onExport: (options: ExportPdfOptions) => void;
  onClose: () => void;
}

export const ExportPdfModal: React.FC<ExportPdfModalProps> = ({
  open,
  notebookName,
  totalPages,
  currentPageNumber,
  onExport,
  onClose,
}) => {
  const [scope, setScope] = useState<'all' | 'range'>('all');
  const [fromInput, setFromInput] = useState('1');
  const [toInput, setToInput] = useState(String(totalPages));
  const [revealRedactions, setRevealRedactions] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope('all');
    setFromInput(String(Math.max(1, Math.min(totalPages, currentPageNumber))));
    setToInput(String(Math.max(1, Math.min(totalPages, currentPageNumber))));
    setRevealRedactions(false);
    setError(null);
  }, [open, totalPages, currentPageNumber]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (scope === 'all') {
      onExport({fromPage: 1, toPage: totalPages, revealRedactions});
      return;
    }

    const fromNum = Number.parseInt(fromInput.trim(), 10);
    const toNum = Number.parseInt(toInput.trim(), 10);

    if (!Number.isFinite(fromNum) || !Number.isFinite(toNum)) {
      setError('Vui lòng nhập số trang hợp lệ.');
      return;
    }
    if (fromNum < 1 || toNum < 1 || fromNum > totalPages || toNum > totalPages) {
      setError(`Số trang phải nằm trong khoảng từ 1 đến ${totalPages}.`);
      return;
    }
    if (fromNum > toNum) {
      setError('Trang bắt đầu không được lớn hơn trang kết thúc.');
      return;
    }

    setError(null);
    onExport({fromPage: fromNum, toPage: toNum, revealRedactions});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-pdf-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="export-pdf-title"
              className="text-lg font-semibold text-[var(--text-primary)]"
            >
              Xuất PDF khổ A5
            </h2>
            <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
              {notebookName} · {totalPages} trang
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {/* Phạm vi trang */}
        <fieldset className="mt-5">
          <legend className="text-xs font-semibold text-[var(--text-primary)]">
            Phạm vi trang
          </legend>
          <div className="mt-2 space-y-2">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/60">
              <input
                type="radio"
                name="pdf-scope"
                checked={scope === 'all'}
                onChange={() => {
                  setScope('all');
                  setError(null);
                }}
                className="accent-[var(--accent)]"
              />
              <span>
                Cả vở{' '}
                <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                  (trang 1 – {totalPages})
                </span>
              </span>
            </label>

            <div className="rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2.5 transition-colors hover:border-[var(--accent)]/60">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
                <input
                  type="radio"
                  name="pdf-scope"
                  checked={scope === 'range'}
                  onChange={() => setScope('range')}
                  className="accent-[var(--accent)]"
                />
                <span>Khoảng trang</span>
              </label>

              {scope === 'range' && (
                <div className="mt-2.5 flex items-center gap-2 pl-6 text-xs text-[var(--text-secondary)]">
                  <label className="flex items-center gap-1.5">
                    <span>Từ</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={fromInput}
                      onChange={(e) => {
                        setFromInput(e.target.value);
                        setError(null);
                      }}
                      className="h-8 w-20 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2 text-sm tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>đến</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={toInput}
                      onChange={(e) => {
                        setToInput(e.target.value);
                        setError(null);
                      }}
                      className="h-8 w-20 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2 text-sm tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
          {error && (
            <p className="mt-1.5 text-xs text-[var(--surface-danger-ink)]" role="alert">
              {error}
            </p>
          )}
        </fieldset>

        {/* Băng che */}
        <fieldset className="mt-5">
          <legend className="text-xs font-semibold text-[var(--text-primary)]">
            Nội dung dưới băng che
          </legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                !revealRedactions
                  ? 'border-[var(--accent)] bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
                  : 'border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
              }`}
            >
              <input
                type="radio"
                name="pdf-redaction"
                checked={!revealRedactions}
                onChange={() => setRevealRedactions(false)}
                className="accent-[var(--accent)]"
              />
              <span>Che đáp án</span>
            </label>

            <label
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                revealRedactions
                  ? 'border-[var(--accent)] bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
                  : 'border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
              }`}
            >
              <input
                type="radio"
                name="pdf-redaction"
                checked={revealRedactions}
                onChange={() => setRevealRedactions(true)}
                className="accent-[var(--accent)]"
              />
              <span>Hiện đáp án</span>
            </label>
          </div>
        </fieldset>

        <p className="mt-4 rounded-lg border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          Tệp PDF luôn xuất trên <strong className="font-semibold text-[var(--text-primary)]">nền giấy sáng khổ A5</strong> để in rõ nét kể cả khi đang bật chế độ tối. Trong hộp thoại in, chọn{' '}
          <strong className="font-semibold text-[var(--text-primary)]">Lưu dưới dạng PDF</strong> và bật{' '}
          <strong className="font-semibold text-[var(--text-primary)]">Đồ họa nền</strong>.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-4 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Xuất PDF</span>
          </button>
        </div>
      </form>
    </div>
  );
};
