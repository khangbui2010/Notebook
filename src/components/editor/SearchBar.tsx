import {ChevronDown, ChevronUp, Search, X} from 'lucide-react';
import React, {useEffect, useRef} from 'react';
import type {SearchMetaKind} from '../../editor/search/notebookSearch';

interface SearchBarProps {
  open: boolean;
  query: string;
  matchCount: number;
  activeIndex: number;
  focusNonce: number;
  activeMetaKind?: SearchMetaKind;
  onQueryChange: (next: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

const META_KIND_LABEL: Record<SearchMetaKind, string> = {
  title: 'Tiêu đề',
  bookmarkName: 'Dấu trang',
  bookmarkDescription: 'Mô tả',
  tocItem: 'Mục lục',
  floatCode: 'Khối code',
  floatMath: 'Công thức',
  graphTitle: 'Đồ thị',
  cornellCue: 'Câu hỏi',
  cornellSummary: 'Tóm tắt',
};

export const SearchBar: React.FC<SearchBarProps> = ({
  open,
  query,
  matchCount,
  activeIndex,
  focusNonce,
  activeMetaKind,
  onQueryChange,
  onPrev,
  onNext,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [open, focusNonce]);

  if (!open) return null;

  const statusLabel = !query
    ? ''
    : matchCount === 0
      ? '0 kết quả'
      : `${activeIndex + 1} / ${matchCount}`;

  return (
    <div
      className="fixed right-4 top-[132px] z-40 flex items-center gap-1.5 rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-2.5 py-1.5 shadow-xl"
      role="search"
      aria-label="Tìm kiếm trong toàn bộ vở"
    >
      <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.9} />

      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) onPrev();
            else onNext();
          }
        }}
        placeholder="Tìm trong cả vở..."
        aria-label="Từ khóa tìm kiếm"
        className="h-7 w-44 rounded bg-[var(--surface-input)] px-2 text-xs text-[var(--text-primary)] outline-none ring-1 ring-[var(--chrome-border)] focus:ring-[var(--accent)] sm:w-56"
      />

      {activeMetaKind && matchCount > 0 && (
        <span className="shrink-0 rounded bg-[var(--chrome-active)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--chrome-active-ink)]">
          {META_KIND_LABEL[activeMetaKind]}
        </span>
      )}

      {statusLabel && (
        <span
          className={`min-w-[54px] shrink-0 text-center text-[11px] tabular-nums ${
            matchCount === 0 ? 'text-[var(--surface-danger-ink)]' : 'text-[var(--text-secondary)]'
          }`}
          aria-live="polite"
        >
          {statusLabel}
        </span>
      )}

      <span className="h-4 w-px shrink-0 bg-[var(--chrome-border)]" aria-hidden="true" />

      <button
        type="button"
        onClick={onPrev}
        disabled={matchCount === 0}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-35"
        title="Kết quả trước (Shift+Enter)"
        aria-label="Kết quả trước"
      >
        <ChevronUp className="h-4 w-4" strokeWidth={1.9} />
      </button>

      <button
        type="button"
        onClick={onNext}
        disabled={matchCount === 0}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-35"
        title="Kết quả sau (Enter)"
        aria-label="Kết quả sau"
      >
        <ChevronDown className="h-4 w-4" strokeWidth={1.9} />
      </button>

      <button
        type="button"
        onClick={onClose}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
        title="Đóng tìm kiếm (Esc)"
        aria-label="Đóng tìm kiếm"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
};
