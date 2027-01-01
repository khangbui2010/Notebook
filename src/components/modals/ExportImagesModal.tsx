import {Image as ImageIcon, Loader2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {
  resolveExportPageRange,
  type ExportImageFormat,
  type ExportImageScale,
  type ExportImageScope,
  type ExportImagesOptions,
} from '../../services/export/exportImages';

interface ExportImagesModalProps {
  open: boolean;
  notebookName: string;
  totalPages: number;
  currentPageNumber: number;
  isExporting?: boolean;
  progressLabel?: string | null;
  onExport: (options: ExportImagesOptions) => void;
  onClose: () => void;
}

export const ExportImagesModal: React.FC<ExportImagesModalProps> = ({
  open,
  notebookName,
  totalPages,
  currentPageNumber,
  isExporting = false,
  progressLabel = null,
  onExport,
  onClose,
}) => {
  const [scope, setScope] = useState<ExportImageScope>('current');
  const [fromInput, setFromInput] = useState('1');
  const [toInput, setToInput] = useState(String(totalPages));
  const [format, setFormat] = useState<ExportImageFormat>('png');
  const [scale, setScale] = useState<ExportImageScale>(2);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const safeCur = Math.max(1, Math.min(totalPages, currentPageNumber));
    setScope('current');
    setFromInput(String(safeCur));
    setToInput(String(safeCur));
    setFormat('png');
    setScale(2);
    setError(null);
  }, [open, totalPages, currentPageNumber]);

  useEffect(() => {
    if (!open || isExporting) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, isExporting, onClose]);

  if (!open) return null;

  const previewRange = resolveExportPageRange(
    scope,
    totalPages,
    currentPageNumber,
    fromInput,
    toInput,
  );
  const selectedCount = previewRange.ok ? previewRange.pages.length : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isExporting) return;
    const resolved = resolveExportPageRange(
      scope,
      totalPages,
      currentPageNumber,
      fromInput,
      toInput,
    );
    if (!resolved.ok) {
      setError(resolved.error);
      return;
    }
    setError(null);
    onExport({
      scope,
      fromPage: resolved.fromPage,
      toPage: resolved.toPage,
      format,
      scale,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-images-title"
      onMouseDown={(e) => {
        if (!isExporting && e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="export-images-title"
              className="text-lg font-semibold text-[var(--text-primary)]"
            >
              Xuất trang thành ảnh
            </h2>
            <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
              {notebookName} · {totalPages} trang
            </p>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {/* Phạm vi trang */}
        <fieldset className="mt-5" disabled={isExporting}>
          <legend className="text-xs font-semibold text-[var(--text-primary)]">
            Phạm vi trang
          </legend>
          <div className="mt-2 space-y-2">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/60">
              <input
                type="radio"
                name="img-scope"
                checked={scope === 'current'}
                onChange={() => {
                  setScope('current');
                  setError(null);
                }}
                className="accent-[var(--accent)]"
              />
              <span>
                Trang hiện tại{' '}
                <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                  (trang {currentPageNumber})
                </span>
              </span>
            </label>

            <div className="rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2.5 transition-colors hover:border-[var(--accent)]/60">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
                <input
                  type="radio"
                  name="img-scope"
                  checked={scope === 'range'}
                  onChange={() => {
                    setScope('range');
                    setError(null);
                  }}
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

            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/60">
              <input
                type="radio"
                name="img-scope"
                checked={scope === 'all'}
                onChange={() => {
                  setScope('all');
                  setError(null);
                }}
                className="accent-[var(--accent)]"
              />
              <span>
                Tất cả trang{' '}
                <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                  (trang 1 – {totalPages})
                </span>
              </span>
            </label>
          </div>
          {error && (
            <p className="mt-1.5 text-xs text-[var(--surface-danger-ink)]" role="alert">
              {error}
            </p>
          )}
        </fieldset>

        {/* Định dạng & Độ nét */}
        <div className="mt-5 grid grid-cols-2 gap-4">
          <fieldset disabled={isExporting}>
            <legend className="text-xs font-semibold text-[var(--text-primary)]">
              Định dạng
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['png', 'jpg'] as ExportImageFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`h-9 rounded-lg border text-xs font-semibold uppercase transition-colors ${
                    format === fmt
                      ? 'border-[var(--accent)] bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
                      : 'border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset disabled={isExporting}>
            <legend className="text-xs font-semibold text-[var(--text-primary)]">
              Độ nét
            </legend>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {([1, 2, 3] as ExportImageScale[]).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScale(sc)}
                  className={`h-9 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                    scale === sc
                      ? 'border-[var(--accent)] bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
                      : 'border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                  }`}
                >
                  {sc}x
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <p className="mt-4 rounded-lg border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          {selectedCount > 1 ? (
            <>
              Xuất <strong className="font-semibold text-[var(--text-primary)]">{selectedCount} trang</strong> sẽ được đóng gói vào một tệp{' '}
              <strong className="font-semibold text-[var(--text-primary)]">.zip</strong> (tên tệp có số trang).{' '}
            </>
          ) : (
            <>Tải về một tệp ảnh <strong className="font-semibold text-[var(--text-primary)]">.{format}</strong> duy nhất. </>
          )}
          Chữ đang <strong className="font-semibold text-[var(--text-primary)]">Che</strong> vẫn bị che. Chạy hoàn toàn offline.
        </p>

        {isExporting && progressLabel && (
          <p className="mt-3 flex items-center gap-2 text-xs font-medium text-[var(--accent)]" role="status">
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
            <span>{progressLabel}</span>
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="h-9 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-4 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] disabled:opacity-40"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isExporting}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
            ) : (
              <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.9} />
            )}
            <span>{isExporting ? 'Đang xuất...' : 'Xuất ảnh'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
