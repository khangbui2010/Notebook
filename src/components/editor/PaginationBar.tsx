import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  File,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import type {NotebookLayoutMode, NotebookPage} from '../../types/notebook';

interface PaginationBarProps {
  pages: NotebookPage[];
  currentPageIndex: number;
  layoutMode: NotebookLayoutMode;
  onPrevPage: () => void;
  onNextPage: () => void;
  onJumpToPage: (pageIndex: number) => void;
  onChangeLayoutMode: (mode: NotebookLayoutMode) => void;
  onAddPage: () => void;
  onRequestDeletePage: () => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  pages,
  currentPageIndex,
  layoutMode,
  onPrevPage,
  onNextPage,
  onJumpToPage,
  onChangeLayoutMode,
  onAddPage,
  onRequestDeletePage,
}) => {
  const totalPages = pages.length;
  const [inputValue, setInputValue] = useState(String(currentPageIndex + 1));
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const bookmarkRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInputValue(String(currentPageIndex + 1));
  }, [currentPageIndex]);

  useEffect(() => {
    if (!bookmarkOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (!bookmarkRef.current?.contains(e.target as Node)) {
        setBookmarkOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBookmarkOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [bookmarkOpen]);

  const bookmarkedPages = pages
    .map((page, index) => ({page, index}))
    .filter((item) => item.page.bookmarked);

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
    <footer className="z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-t border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-3 sm:px-5">
      {/* Left: Page actions & bookmarks list */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onAddPage}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          title="Thêm một trang A5 mới ngay sau trang hiện tại"
        >
          <FilePlus2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
          <span className="hidden sm:inline">Thêm trang</span>
        </button>

        <button
          type="button"
          onClick={onRequestDeletePage}
          disabled={totalPages <= 1}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-red-50 hover:text-[#991b1b] disabled:cursor-not-allowed disabled:opacity-35"
          title={
            totalPages <= 1
              ? 'Không thể xóa trang duy nhất của vở'
              : `Xóa trang ${currentPageIndex + 1}`
          }
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span className="hidden sm:inline">Xóa trang</span>
        </button>

        <div ref={bookmarkRef} className="relative">
          <button
            type="button"
            onClick={() => setBookmarkOpen((o) => !o)}
            className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
              bookmarkOpen
                ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]'
            }`}
            title="Xem danh sách trang đã đánh dấu"
            aria-expanded={bookmarkOpen}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              fill={bookmarkedPages.length > 0 ? '#c83e3b' : 'transparent'}
              stroke={bookmarkedPages.length > 0 ? '#b91c1c' : 'currentColor'}
              strokeWidth={1.8}
            />
            <span className="hidden sm:inline">Dấu trang</span>
            {bookmarkedPages.length > 0 && (
              <span className="tabular-nums text-[var(--text-secondary)]">
                ({bookmarkedPages.length})
              </span>
            )}
          </button>

          {bookmarkOpen && (
            <div
              className="absolute bottom-full left-0 z-40 mb-2 w-56 rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-2 shadow-lg"
              role="dialog"
              aria-label="Trang đã đánh dấu"
            >
              <p className="px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
                Trang đã đánh dấu
              </p>
              {bookmarkedPages.length === 0 ? (
                <p className="px-2 py-2.5 text-xs text-[var(--text-muted)]">
                  Chưa có trang nào. Bấm biểu tượng dấu trang ở góc phải trên trang vở để đánh dấu.
                </p>
              ) : (
                <ul className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">
                  {bookmarkedPages.map(({page, index}) => (
                    <li key={page.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToPage(index);
                          setBookmarkOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs transition-colors ${
                          index === currentPageIndex
                            ? 'bg-[var(--chrome-active)] font-medium text-[var(--chrome-active-ink)]'
                            : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                        }`}
                      >
                        <span className="tabular-nums">Trang {index + 1}</span>
                        <Bookmark className="h-3 w-3 text-[#b91c1c]" fill="#c83e3b" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Center: Prev / Jump to page / Next */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onPrevPage}
          disabled={!canGoPrev}
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-35"
          title="Trang trước (Page Up)"
          aria-label="Trang trước"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.9} />
          <span className="hidden md:inline">Trước</span>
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
            className="h-7 w-12 rounded border border-[var(--chrome-border)] bg-white text-center text-xs font-medium text-[var(--text-primary)] tabular-nums outline-none focus:border-[#1e3a5f]"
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
          title="Trang sau (Page Down)"
          aria-label="Trang sau"
        >
          <span className="hidden md:inline">Sau</span>
          <ChevronRight className="h-4 w-4" strokeWidth={1.9} />
        </button>
      </div>

      {/* Right: 1-page / 2-page view segmented switch */}
      <div className="flex items-center gap-0.5 rounded-md border border-[var(--chrome-border)] bg-black/[0.03] p-0.5">
        <button
          type="button"
          onClick={() => onChangeLayoutMode('single')}
          className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 text-xs font-medium transition-colors ${
            layoutMode === 'single'
              ? 'bg-white text-[var(--accent)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          title="Xem 1 trang"
          aria-pressed={layoutMode === 'single'}
        >
          <File className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span className="hidden sm:inline">1 trang</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeLayoutMode('spread')}
          className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 text-xs font-medium transition-colors ${
            layoutMode === 'spread'
              ? 'bg-white text-[var(--accent)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          title="Xem 2 trang cạnh nhau"
          aria-pressed={layoutMode === 'spread'}
        >
          <BookOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span className="hidden sm:inline">2 trang</span>
        </button>
      </div>
    </footer>
  );
};
