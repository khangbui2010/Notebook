import {ChevronLeft, ChevronRight, Trash2} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import type {NotebookLayoutMode} from '../../types/notebook';

interface PaginationBarProps {
  totalPages: number;
  currentPageIndex: number;
  layoutMode: NotebookLayoutMode;
  onPrevPage: () => void;
  onNextPage: () => void;
  onJumpToPage: (pageIndex: number) => void;
  onRequestDeletePage: () => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  totalPages,
  currentPageIndex,
  layoutMode,
  onPrevPage,
  onNextPage,
  onJumpToPage,
  onRequestDeletePage,
}) => {
  const [inputValue, setInputValue] = useState(String(currentPageIndex + 1));

  useEffect(() => {
    setInputValue(String(currentPageIndex + 1));
  }, [currentPageIndex]);

  const commitJump = () => {
    const parsed = Number.parseInt(inputValue, 10);
    if (!Number.isFinite(parsed)) {
      setInputValue(String(currentPageIndex + 1));
      return;
    }
    const clamped = Math.max(1, Math.min(totalPages, parsed));
    setInputValue(String(clamped));
    if (clamped - 1 !== currentPageIndex) {
      onJumpToPage(clamped - 1);
    }
  };

  const canGoPrev =
    layoutMode === 'spread' ? currentPageIndex >= 2 || currentPageIndex > 0 : currentPageIndex > 0;
  const canGoNext =
    layoutMode === 'spread'
      ? Math.floor(currentPageIndex / 2) * 2 + 2 < totalPages
      : currentPageIndex < totalPages - 1;

  return (
    <footer className="z-20 flex h-11 shrink-0 items-center justify-between gap-3 border-t border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-3 sm:px-5">
      {/* Spacer for visual centering on desktop */}
      <div className="hidden w-24 sm:block" aria-hidden="true" />

      {/* Center: Prev / Jump to page / Next */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onPrevPage}
          disabled={!canGoPrev}
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-35"
          title="Trang trước (Page Up · Alt+Page Up lùi 10 trang)"
          aria-label="Trang trước"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.9} />
          <span className="hidden sm:inline">Trước</span>
        </button>

        <div className="flex items-center gap-1.5 px-1 text-xs text-[var(--text-secondary)]">
          <span className="hidden sm:inline">Trang</span>
          <input
            type="text"
            inputMode="numeric"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={commitJump}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                commitJump();
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="h-7 w-12 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] text-center text-xs font-medium tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            aria-label="Nhảy đến số trang"
            title="Nhập số trang rồi nhấn Enter"
          />
          <span className="tabular-nums">/ {totalPages}</span>
        </div>

        <button
          type="button"
          onClick={onNextPage}
          disabled={!canGoNext}
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-35"
          title="Trang sau (Page Down · Alt+Page Down tiến 10 trang)"
          aria-label="Trang sau"
        >
          <span className="hidden sm:inline">Sau</span>
          <ChevronRight className="h-4 w-4" strokeWidth={1.9} />
        </button>
      </div>

      {/* Right: Xóa trang */}
      <div className="flex w-auto justify-end sm:w-24">
        <button
          type="button"
          onClick={onRequestDeletePage}
          disabled={totalPages <= 1}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-danger-bg)] hover:text-[var(--surface-danger-ink)] disabled:cursor-not-allowed disabled:opacity-35"
          title={
            totalPages <= 1
              ? 'Không thể xóa trang duy nhất của vở'
              : `Xóa trang ${currentPageIndex + 1}`
          }
          aria-label="Xóa trang"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span className="hidden sm:inline">Xóa trang</span>
        </button>
      </div>
    </footer>
  );
};
