import {
  ChevronDown,
  ChevronUp,
  History,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {COVER_COLORS} from '../../../constants/covers';
import {
  TRASH_RETENTION_DAYS,
  type StoredDraftRecord,
  type StoredNotebookDraftGroup,
  type StoredTrashRecord,
} from '../../../types/notebook';
import {loadNotebookViewState} from '../../../utils/viewState';
import {NotebookCover} from '../../common/NotebookCover';

interface BookshelfSectionProps {
  draftGroups: StoredNotebookDraftGroup[];
  trashRecords: StoredTrashRecord[];
  onOpenNewModal: () => void;
  onResumeDraft: (draft: StoredDraftRecord) => void;
  onRenameNotebook: (group: StoredNotebookDraftGroup, nextName: string) => Promise<void> | void;
  onChangeNotebookColor: (
    group: StoredNotebookDraftGroup,
    nextColor: string,
  ) => Promise<void> | void;
  onSaveNotebookToFile: (group: StoredNotebookDraftGroup) => Promise<void> | void;
  onRequestDeleteNotebook: (group: StoredNotebookDraftGroup) => void;
  onRestoreFromTrash: (record: StoredTrashRecord) => void;
  onRequestPermanentDelete: (record: StoredTrashRecord) => void;
}

interface ShelfEntry {
  group: StoredNotebookDraftGroup;
  primary: StoredDraftRecord;
  isOnlyBackup: boolean;
  lastOpenedMs: number;
  lastOpenedIso: string;
}

interface MenuState {
  notebookId: string;
  x: number;
  y: number;
}

function getColsForWidth(width: number): number {
  if (width >= 1024) return 4;
  if (width >= 640) return 3;
  return 2;
}

function parseMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function formatLastOpened(iso: string): string {
  const ms = parseMs(iso);
  if (!ms) return '';
  const now = Date.now();
  const diffMin = Math.floor((now - ms) / 60_000);
  if (diffMin < 1) return 'Vừa mở';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const date = new Date(ms);
  const today = new Date();
  const isSameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  if (isSameDay) {
    return `Hôm nay ${date.toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'})}`;
  }
  return date.toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric'});
}

function formatTrashTime(iso: string): string {
  try {
    const date = new Date(iso);
    const time = date.toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'});
    const day = date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return `${time}, ${day}`;
  } catch {
    return '';
  }
}

function getRemainingTrashDays(deletedAtIso: string): number {
  const deletedMs = parseMs(deletedAtIso);
  if (!deletedMs) return TRASH_RETENTION_DAYS;
  const remainingMs = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000 - (Date.now() - deletedMs);
  return Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

export const BookshelfSection: React.FC<BookshelfSectionProps> = ({
  draftGroups,
  trashRecords,
  onOpenNewModal,
  onResumeDraft,
  onRenameNotebook,
  onChangeNotebookColor,
  onSaveNotebookToFile,
  onRequestDeleteNotebook,
  onRestoreFromTrash,
  onRequestPermanentDelete,
}) => {
  const [cols, setCols] = useState<number>(() =>
    typeof window !== 'undefined' ? getColsForWidth(window.innerWidth) : 4,
  );
  const [expanded, setExpanded] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [renameTarget, setRenameTarget] = useState<StoredNotebookDraftGroup | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [colorTarget, setColorTarget] = useState<StoredNotebookDraftGroup | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleResize = () => setCols(getColsForWidth(window.innerWidth));
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenu(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    const handleScroll = () => setMenu(null);
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [menu]);

  useEffect(() => {
    if (!renameTarget && !colorTarget) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRenameTarget(null);
        setColorTarget(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [renameTarget, colorTarget]);

  const sortedEntries = useMemo<ShelfEntry[]>(() => {
    const items: ShelfEntry[] = [];
    for (const group of draftGroups) {
      const primary = group.active ?? group.backup;
      if (!primary) continue;
      const viewState = loadNotebookViewState(group.notebookId);
      const viewMs = parseMs(viewState?.updatedAt);
      const savedMs = parseMs(primary.savedAt);
      const lastOpenedMs = Math.max(viewMs, savedMs);
      const lastOpenedIso = viewMs >= savedMs && viewState?.updatedAt ? viewState.updatedAt : primary.savedAt;
      items.push({
        group,
        primary,
        isOnlyBackup: !group.active && Boolean(group.backup),
        lastOpenedMs,
        lastOpenedIso,
      });
    }
    items.sort((a, b) => b.lastOpenedMs - a.lastOpenedMs);
    return items;
  }, [draftGroups]);

  // Only the most recently opened active notebook displays the bookmark ribbon
  const latestActiveId = useMemo(() => {
    return sortedEntries.find((entry) => !entry.isOnlyBackup)?.group.notebookId ?? null;
  }, [sortedEntries]);

  // Reserve 1 slot for "+ Vở mới" at the end of the shelf; max 2 rows when collapsed
  const maxSlotsCollapsed = cols * 2;
  const maxBooksCollapsed = Math.max(1, maxSlotsCollapsed - 1);
  const hasOverflow = sortedEntries.length > maxBooksCollapsed;
  const visibleEntries =
    expanded || !hasOverflow ? sortedEntries : sortedEntries.slice(0, maxBooksCollapsed);

  // Split visible items + "+ Vở mới" card into physical wooden shelf rows
  type ShelfSlot =
    | {kind: 'book'; entry: ShelfEntry}
    | {kind: 'new'};

  const rows = useMemo<ShelfSlot[][]>(() => {
    const allSlots: ShelfSlot[] = visibleEntries.map((entry) => ({kind: 'book', entry}));
    allSlots.push({kind: 'new'});
    const grouped: ShelfSlot[][] = [];
    for (let i = 0; i < allSlots.length; i += cols) {
      grouped.push(allSlots.slice(i, i + cols));
    }
    return grouped;
  }, [visibleEntries, cols]);

  const openMenuAt = (notebookId: string, clientX: number, clientY: number) => {
    const menuW = 220;
    const menuH = 232;
    const margin = 12;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const clampedX = Math.max(margin, Math.min(vw - menuW - margin, clientX));
    const clampedY = Math.max(margin, Math.min(vh - menuH - margin, clientY));
    setMenu({notebookId, x: clampedX, y: clampedY});
  };

  const activeMenuEntry = menu
    ? sortedEntries.find((e) => e.group.notebookId === menu.notebookId) ?? null
    : null;

  const gridColsClass =
    cols === 4
      ? 'grid-cols-4'
      : cols === 3
        ? 'grid-cols-3'
        : 'grid-cols-2';

  return (
    <section id="ke-vo" className="mt-14 scroll-mt-6">
      {/* Header row */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Kệ vở
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
            {sortedEntries.length > 0
              ? `${sortedEntries.length} quyển trên trình duyệt · sắp theo lần mở gần nhất`
              : 'Chưa có quyển vở nào trên kệ'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {trashRecords.length > 0 && (
            <button
              type="button"
              onClick={() => setTrashOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span className="tabular-nums">Thùng rác ({trashRecords.length})</span>
              {trashOpen ? (
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Empty shelf state */}
      {sortedEntries.length === 0 ? (
        <div className="pt-4">
          <div className="flex flex-col items-center justify-center gap-4 px-4 pb-6 pt-8 text-center">
            <button
              type="button"
              onClick={onOpenNewModal}
              className="group flex h-44 w-32 flex-col items-center justify-center gap-2 rounded-r-xl rounded-l-md border-2 border-dashed border-[var(--chrome-border)] bg-[var(--chrome-bg)]/60 text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--chrome-bg)] hover:text-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <Plus className="h-6 w-6 transition-transform group-hover:scale-110" strokeWidth={1.8} />
              <span className="text-xs font-medium">Vở mới</span>
            </button>
            <div className="max-w-sm">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Kệ vở đang trống
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Tạo quyển vở đầu tiên hoặc mở một tệp .ntb có sẵn trên máy để bắt đầu ghi bài.
              </p>
            </div>
          </div>
          <div className="ntb-wood-plank" aria-hidden="true" />
        </div>
      ) : (
        <div className="space-y-10">
          {rows.map((rowSlots, rowIdx) => (
            <div key={rowIdx}>
              {/* Books resting directly on top of the wooden shelf */}
              <div className={`grid items-end gap-x-5 px-2 pb-[2px] sm:px-4 ${gridColsClass}`}>
                {rowSlots.map((slot) => {
                  if (slot.kind === 'new') {
                    return (
                      <div key="new-slot" className="flex justify-center">
                        <button
                          type="button"
                          onClick={onOpenNewModal}
                          className="group flex h-44 w-32 flex-col items-center justify-center gap-2 rounded-r-xl rounded-l-md border-2 border-dashed border-[var(--chrome-border)] bg-[var(--chrome-bg)]/60 text-[var(--text-secondary)] transition-all duration-200 hover:-translate-y-1 hover:border-[var(--accent)] hover:bg-[var(--chrome-bg)] hover:text-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] sm:h-52 sm:w-38"
                        >
                          <Plus
                            className="h-6 w-6 transition-transform duration-200 group-hover:scale-110"
                            strokeWidth={1.7}
                          />
                          <span className="text-xs font-medium whitespace-nowrap sm:text-sm">
                            + Vở mới
                          </span>
                        </button>
                      </div>
                    );
                  }

                  const {entry} = slot;
                  const {group, primary, isOnlyBackup} = entry;
                  const isCurrent = group.notebookId === latestActiveId;

                  return (
                    <div
                      key={group.notebookId}
                      className="group relative flex justify-center"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openMenuAt(group.notebookId, e.clientX, e.clientY);
                      }}
                    >
                      <div className="relative flex justify-center">
                        <button
                          type="button"
                          onClick={() => onResumeDraft(primary)}
                          className="block rounded-r-xl rounded-l-md text-left transition-transform duration-200 ease-out hover:-translate-y-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                          title={`Mở "${primary.document.meta.name}"`}
                        >
                          <NotebookCover
                            name={primary.document.meta.name}
                            coverColor={primary.document.meta.coverColor}
                            size="md"
                            showRibbon={isCurrent}
                            className={`!h-44 !w-32 sm:!h-52 sm:!w-38 ${isOnlyBackup ? 'opacity-85' : ''}`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            openMenuAt(group.notebookId, rect.right - 180, rect.bottom + 6);
                          }}
                          aria-label={`Tùy chọn cho "${primary.document.meta.name}"`}
                          className="absolute left-[18%] top-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-md bg-black/35 text-white opacity-90 backdrop-blur-[2px] transition-opacity hover:bg-black/55 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                        >
                          <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Wooden shelf plank */}
              <div className="ntb-wood-plank pointer-events-none" aria-hidden="true" />

              {/* Unboxed metadata aligned directly below each book */}
              <div className={`mt-3 grid gap-x-5 px-2 sm:px-4 ${gridColsClass}`}>
                {rowSlots.map((slot) => {
                  if (slot.kind === 'new') {
                    return <div key="new-meta" aria-hidden="true" />;
                  }
                  const {group, primary, isOnlyBackup, lastOpenedIso} = slot.entry;
                  const isDirty = !isOnlyBackup && Boolean(group.active?.isDirtyFromFile);

                  return (
                    <div
                      key={`${group.notebookId}-meta`}
                      className="min-w-0 text-center"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openMenuAt(group.notebookId, e.clientX, e.clientY);
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onResumeDraft(primary)}
                        className="max-w-full truncate text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
                        title={primary.document.meta.name}
                      >
                        {primary.document.meta.name}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 text-[11px] leading-tight text-[var(--text-secondary)] tabular-nums">
                        <span>{primary.document.pages.length} trang</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatLastOpened(lastOpenedIso)}</span>
                      </div>
                      {isDirty ? (
                        <div className="mt-0.5 text-[11px] font-medium leading-tight text-amber-700 dark:text-amber-300">
                          Chưa lưu vào tệp
                        </div>
                      ) : isOnlyBackup ? (
                        <div className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)]">
                          Bản dự phòng
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Expand / Collapse toggle when more than 2 rows */}
      {hasOverflow && (
        <div className="mt-2 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Thu gọn kệ</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span className="tabular-nums">Xem tất cả ({sortedEntries.length} quyển)</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Expandable 30-day Trash list */}
      {trashRecords.length > 0 && trashOpen && (
        <div className="mt-8 border-t border-[var(--chrome-border)] pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <Trash2 className="h-4 w-4" strokeWidth={1.8} />
              <span className="tabular-nums">Thùng rác ({trashRecords.length})</span>
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Tự xóa hẳn khỏi ứng dụng sau {TRASH_RETENTION_DAYS} ngày (không xóa tệp .ntb trên máy).
            </p>
          </div>

          <div className="mt-4 divide-y divide-[var(--chrome-border)] border-y border-[var(--chrome-border)]">
            {trashRecords.map((rec) => {
              const daysLeft = getRemainingTrashDays(rec.deletedAt);
              return (
                <div key={rec.notebookId} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span
                        className="h-9 w-7 shrink-0 rounded-r-[4px] rounded-l-[2px] border border-black/15 opacity-60"
                        style={{backgroundColor: rec.document.meta.coverColor}}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {rec.document.meta.name}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-secondary)] tabular-nums">
                          <span>{rec.document.pages.length} trang</span>
                          <span aria-hidden="true">·</span>
                          <span>Xóa lúc {formatTrashTime(rec.deletedAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Còn {daysLeft} ngày</span>
                          {rec.isDirtyFromFile && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 dark:text-amber-300">
                                Chưa lưu vào tệp
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRestoreFromTrash(rec)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                        <span>Khôi phục</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestPermanentDelete(rec)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-[#b91c1c] transition-colors hover:bg-red-500/10 dark:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                        <span>Xóa vĩnh viễn</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Context / "⋯" Menu */}
      {menu && activeMenuEntry && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-50 w-[220px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] py-1.5 shadow-xl"
          style={{left: `${menu.x}px`, top: `${menu.y}px`}}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = activeMenuEntry.group;
              setMenu(null);
              setRenameDraft(activeMenuEntry.primary.document.meta.name);
              setRenameTarget(target);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
            <span>Đổi tên</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = activeMenuEntry.group;
              setMenu(null);
              setColorTarget(target);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            <Palette className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
            <span>Đổi màu bìa</span>
          </button>

          {activeMenuEntry.group.backup && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const backup = activeMenuEntry.group.backup!;
                setMenu(null);
                onResumeDraft(backup);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
            >
              <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <span>Mở bản dự phòng</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = activeMenuEntry.group;
              setMenu(null);
              void onSaveNotebookToFile(target);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          >
            <Save className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
            <span>Lưu ra tệp</span>
          </button>

          <div className="my-1 border-t border-[var(--chrome-border)]" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = activeMenuEntry.group;
              setMenu(null);
              onRequestDeleteNotebook(target);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#b91c1c] transition-colors hover:bg-red-500/10 dark:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Xóa vào thùng rác</span>
          </button>
        </div>
      )}

      {/* Rename Notebook Dialog */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRenameTarget(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-5 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelf-rename-title"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--chrome-border)]">
              <h3 id="shelf-rename-title" className="text-base font-semibold text-[var(--text-primary)]">
                Đổi tên vở
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = renameDraft.trim();
                const target = renameTarget;
                setRenameTarget(null);
                if (cleaned) void onRenameNotebook(target, cleaned);
              }}
              className="mt-4 space-y-4"
            >
              <input
                type="text"
                autoFocus
                maxLength={80}
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="w-full rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="rounded-md px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  Lưu tên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Cover Color Dialog */}
      {colorTarget && (() => {
        const currentPrimary = colorTarget.active ?? colorTarget.backup;
        const currentColor = currentPrimary?.document.meta.coverColor ?? COVER_COLORS[0].cover;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setColorTarget(null);
            }}
          >
            <div
              className="w-full max-w-sm rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="shelf-color-title"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[var(--chrome-border)]">
                <h3 id="shelf-color-title" className="text-base font-semibold text-[var(--text-primary)]">
                  Đổi màu bìa
                </h3>
                <button
                  type="button"
                  onClick={() => setColorTarget(null)}
                  className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
                  aria-label="Đóng"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2">
                {COVER_COLORS.map((opt) => {
                  const selected = opt.cover.toLowerCase() === currentColor.toLowerCase();
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const target = colorTarget;
                        setColorTarget(null);
                        void onChangeNotebookColor(target, opt.cover);
                      }}
                      className={`flex flex-col items-center gap-1 rounded-md border p-1.5 text-[11px] transition-colors ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--chrome-active)] font-medium text-[var(--chrome-active-ink)]'
                          : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]'
                      }`}
                    >
                      <span
                        className="h-7 w-full rounded-[3px] border border-black/15"
                        style={{backgroundColor: opt.cover}}
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
