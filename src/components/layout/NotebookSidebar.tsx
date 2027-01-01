import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  FolderTree,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {SearchMatch} from '../../editor/search/notebookSearch';
import type {NotebookPage, TocItem} from '../../types/notebook';
import {
  buildBlockLocationMap,
  buildPageIndexMap,
  collectSubtreeIds,
  extractCollapsedIdsFromStorage,
  flattenVisibleTocTree,
  getAncestorIds,
  getTocSiblingMoveState,
  isDescendantOrSelf,
  resolveTocLocation,
  saveCollapsedIdsToStorage,
  type ResolvedTocLocation,
} from '../../utils/tocTree';

type SidebarTab = 'toc' | 'bookmarks';
type DropPosition = 'before' | 'after' | 'inside';

interface PendingInlineCreate {
  parentId: string | null;
}

type TocContextMenuState =
  | {kind: 'root'; x: number; y: number}
  | {kind: 'item'; itemId: string; x: number; y: number};

interface TocContextMenuProps {
  menu: TocContextMenuState;
  item: TocItem | null;
  onClose: () => void;
  onAddRoot: () => void;
  onAddChild: (itemId: string) => void;
  onAttachPosition: (itemId: string) => void;
  onRename: (itemId: string) => void;
  onDelete: (item: TocItem) => void;
}

const MENU_VIEWPORT_MARGIN = 8;

const TocContextMenu: React.FC<TocContextMenuProps> = ({
  menu,
  item,
  onClose,
  onAddRoot,
  onAddChild,
  onAttachPosition,
  onRename,
  onDelete,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{left: number; top: number}>(() => ({
    left: menu.x,
    top: menu.y,
  }));
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxLeft = Math.max(MENU_VIEWPORT_MARGIN, vw - rect.width - MENU_VIEWPORT_MARGIN);
    const maxTop = Math.max(MENU_VIEWPORT_MARGIN, vh - rect.height - MENU_VIEWPORT_MARGIN);
    const left = Math.min(Math.max(MENU_VIEWPORT_MARGIN, menu.x), maxLeft);
    const top = Math.min(Math.max(MENU_VIEWPORT_MARGIN, menu.y), maxTop);
    setCoords({left, top});
    setReady(true);
  }, [menu.x, menu.y, menu.kind, item?.id]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const handleDismiss = () => onClose();

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [onClose]);

  if (menu.kind === 'item' && !item) return null;
  if (typeof document === 'undefined') return null;

  const itemClass =
    'flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)] focus:bg-[var(--chrome-hover)] focus:outline-none';

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={menu.kind === 'root' ? 'Thao tác mục lục gốc' : `Thao tác mục ${item?.title ?? ''}`}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        visibility: ready ? 'visible' : 'hidden',
      }}
      className="fixed z-[80] min-w-[230px] max-w-[calc(100vw-16px)] rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-1 shadow-xl"
    >
      {menu.kind === 'root' ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onAddRoot();
          }}
          className={itemClass}
        >
          <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2.1} />
          <span>Thêm mục lớn</span>
        </button>
      ) : (
        item && (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onAddChild(item.id);
              }}
              className={itemClass}
            >
              <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={2} />
              <span>Thêm mục con</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onAttachPosition(item.id);
              }}
              className={itemClass}
            >
              <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.9} />
              <span>Gắn vào dòng hiện tại (đổi vị trí)</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onRename(item.id);
              }}
              className={itemClass}
            >
              <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.9} />
              <span>Đổi tên</span>
            </button>
            <div className="my-1 border-t border-[var(--chrome-border)]" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onDelete(item);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--surface-danger-ink)] transition-colors hover:bg-[var(--surface-danger-bg)] focus:bg-[var(--surface-danger-bg)] focus:outline-none"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
              <span>Xóa</span>
            </button>
          </>
        )
      )}
    </div>,
    document.body,
  );
};

interface NotebookSidebarProps {
  open: boolean;
  notebookId: string;
  notebookName: string;
  pages: NotebookPage[];
  tocItems: TocItem[];
  currentPageIndex: number;
  visiblePageIndices: number[];
  activeSearchMatch: SearchMatch | null;
  activeTab?: SidebarTab;
  onChangeTab?: (tab: SidebarTab) => void;
  collapsedIds?: Set<string>;
  onChangeCollapsedIds?: (ids: string[]) => void;
  onToggleOpen: () => void;
  onJumpToPage: (pageIndex: number) => void;
  onJumpToTocItem: (item: TocItem, location: ResolvedTocLocation) => void;
  onCreateTocItem: (title: string, parentId: string | null) => void;
  onRenameTocItem: (id: string, title: string) => void;
  onDeleteTocItem: (id: string, title: string, descendantCount: number) => void;
  onMoveTocItem: (draggedId: string, targetId: string | null, position: DropPosition) => void;
  onAttachTocToCursor: (id: string) => void;
  onAttachTocToPageNumber: (id: string, pageNumber: number) => void;
  onEditBookmark: (pageId: string) => void;
  onDeleteBookmark: (pageId: string) => void;
}

interface InlineTocInputProps {
  initialValue?: string;
  placeholder?: string;
  depth: number;
  onSave: (value: string) => void;
  onCancel: () => void;
}

const InlineTocInput: React.FC<InlineTocInputProps> = ({
  initialValue = '',
  placeholder = 'Nhập tên mục...',
  depth,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const committedRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    committedRef.current = false;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      if (initialValue) inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [initialValue]);

  const commit = () => {
    if (cancelledRef.current || committedRef.current) return;
    committedRef.current = true;
    const clean = draft.trim();
    if (!clean) {
      onCancel();
      return;
    }
    onSave(clean);
  };

  return (
    <div
      className="flex items-center gap-1 py-1 pr-1"
      style={{paddingLeft: `${Math.min(depth, 6) * 14 + 6}px`}}
    >
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancelledRef.current = true;
            onCancel();
          }
        }}
        maxLength={160}
        placeholder={placeholder}
        className="h-6 min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--surface-input)] px-1.5 text-xs text-[var(--text-primary)] outline-none"
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={commit}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--accent)] hover:bg-[var(--chrome-hover)]"
        title="Lưu (Enter)"
        aria-label="Lưu mục"
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          cancelledRef.current = true;
          onCancel();
        }}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
        title="Hủy (Esc)"
        aria-label="Hủy"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
};

interface AttachPanelProps {
  totalPages: number;
  currentPageNumber: number | null;
  status: ResolvedTocLocation['status'];
  onAttachCursor: () => void;
  onAttachPage: (pageNumber: number) => void;
  onClose: () => void;
}

const AttachPanel: React.FC<AttachPanelProps> = ({
  totalPages,
  currentPageNumber,
  status,
  onAttachCursor,
  onAttachPage,
  onClose,
}) => {
  const [pageDraft, setPageDraft] = useState(
    currentPageNumber ? String(currentPageNumber) : '',
  );

  const handleSubmitPage = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > totalPages) return;
    onAttachPage(parsed);
    onClose();
  };

  return (
    <div
      className="mx-1.5 mb-1 mt-0.5 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2 shadow-sm"
      onClick={(e) => e.stopPropagation()}
    >
      <p className="mb-1.5 text-[10px] leading-snug text-[var(--text-secondary)]">
        {status === 'missing'
          ? 'Đoạn hoặc trang cũ đã bị xóa. Chọn vị trí mới:'
          : status === 'unassigned'
            ? 'Mục này chưa gắn vị trí. Gắn ngay:'
            : 'Đổi vị trí liên kết của mục:'}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            onAttachCursor();
            onClose();
          }}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded bg-[var(--accent)] px-2 text-[10px] font-medium text-white hover:bg-[var(--accent-hover)]"
          title="Gắn vào dòng đang đặt con trỏ"
        >
          <Crosshair className="h-3 w-3" strokeWidth={2} />
          <span>Gắn vào đây</span>
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-1">
          <input
            type="number"
            min={1}
            max={totalPages}
            value={pageDraft}
            onChange={(e) => setPageDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmitPage();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder={`1–${totalPages}`}
            aria-label="Số trang"
            className="h-6 w-full min-w-0 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 text-[10px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] tabular-nums"
          />
          <button
            type="button"
            onClick={handleSubmitPage}
            className="inline-flex h-6 shrink-0 items-center rounded border border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-1.5 text-[10px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            Trang
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-6 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
          aria-label="Đóng"
        >
          <X className="h-3 w-3" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};

interface BookmarkRowProps {
  pageId: string;
  pageIndex: number;
  name: string;
  description: string;
  isActive: boolean;
  isCompanion: boolean;
  isSearchHit: boolean;
  onJump: (pageIndex: number) => void;
  onEdit: (pageId: string) => void;
  onDelete: (pageId: string) => void;
}

const BookmarkRow = React.memo<BookmarkRowProps>(
  ({
    pageId,
    pageIndex,
    name,
    description,
    isActive,
    isCompanion,
    isSearchHit,
    onJump,
    onEdit,
    onDelete,
  }) => {
    const rowBg = isActive
      ? 'bg-[var(--chrome-active)] border-l-2 border-[var(--accent)]'
      : isCompanion
        ? 'bg-[var(--chrome-active)]/45 border-l-2 border-[var(--accent)]/45'
        : 'border-l-2 border-transparent hover:bg-[var(--chrome-hover)]';

    return (
      <li
        data-bookmark-page-id={pageId}
        className={`group rounded-r-md px-2 py-2 transition-colors ${rowBg} ${
          isSearchHit ? 'ring-1 ring-inset ring-amber-500/80 bg-amber-500/15' : ''
        }`}
      >
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            onClick={() => onJump(pageIndex)}
            className="min-w-0 flex-1 text-left"
          >
            <div className="flex items-center gap-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#b91c1c] tabular-nums">
                <Bookmark className="h-3 w-3" fill="#c83e3b" strokeWidth={1.8} />
                Trang {pageIndex + 1}
              </span>
            </div>
            <p
              className={`mt-1 truncate text-xs ${
                name
                  ? 'font-medium text-[var(--text-primary)]'
                  : 'italic text-[var(--text-muted)]'
              }`}
            >
              {name || 'Dấu trang không tên'}
            </p>
            {description && (
              <p className="mt-0.5 line-clamp-3 whitespace-pre-line break-words text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {description}
              </p>
            )}
          </button>

          <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(pageId);
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
              title="Sửa dấu trang"
              aria-label={`Sửa dấu trang trang ${pageIndex + 1}`}
            >
              <Pencil className="h-3 w-3" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(pageId);
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--surface-danger-ink)] hover:bg-[var(--surface-danger-bg)]"
              title="Xóa dấu trang"
              aria-label={`Xóa dấu trang trang ${pageIndex + 1}`}
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </li>
    );
  },
);
BookmarkRow.displayName = 'BookmarkRow';

export const NotebookSidebar: React.FC<NotebookSidebarProps> = React.memo(
  ({
    open,
    notebookId,
    notebookName,
    pages,
    tocItems,
    currentPageIndex,
    visiblePageIndices,
    activeSearchMatch,
    activeTab: controlledActiveTab,
    onChangeTab,
    collapsedIds: controlledCollapsedIds,
    onChangeCollapsedIds,
    onToggleOpen,
    onJumpToPage,
    onJumpToTocItem,
    onCreateTocItem,
    onRenameTocItem,
    onDeleteTocItem,
    onMoveTocItem,
    onAttachTocToCursor,
    onAttachTocToPageNumber,
    onEditBookmark,
    onDeleteBookmark,
  }) => {
    const [internalActiveTab, setInternalActiveTab] = useState<SidebarTab>('toc');
    const activeTab = controlledActiveTab ?? internalActiveTab;
    const setActiveTab = useCallback(
      (tab: SidebarTab) => {
        if (controlledActiveTab === undefined) {
          setInternalActiveTab(tab);
        }
        onChangeTab?.(tab);
      },
      [controlledActiveTab, onChangeTab],
    );
    const [internalCollapsedIds, setInternalCollapsedIds] = useState<Set<string>>(() =>
      extractCollapsedIdsFromStorage(notebookId),
    );
    const collapsedIds = controlledCollapsedIds ?? internalCollapsedIds;
    const [pendingCreate, setPendingCreate] = useState<PendingInlineCreate | null>(null);
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [attachOpenId, setAttachOpenId] = useState<string | null>(null);
    const [contextMenu, setContextMenu] = useState<TocContextMenuState | null>(null);
    const [draggedId, setDraggedId] = useState<string | null>(null);
    const [dropTarget, setDropTarget] = useState<{
      id: string | null;
      position: DropPosition;
    } | null>(null);
    const [isNarrow, setIsNarrow] = useState(() =>
      typeof window !== 'undefined' ? window.innerWidth < 960 : false,
    );

    const listContainerRef = useRef<HTMLDivElement>(null);

    const closeContextMenu = useCallback(() => {
      setContextMenu(null);
    }, []);

    // Reload collapsed branches whenever active notebook changes
    useEffect(() => {
      if (controlledCollapsedIds === undefined) {
        setInternalCollapsedIds(extractCollapsedIdsFromStorage(notebookId));
      }
      setPendingCreate(null);
      setRenamingId(null);
      setAttachOpenId(null);
      setContextMenu(null);
    }, [notebookId, controlledCollapsedIds]);

    useEffect(() => {
      if (!open || activeTab !== 'toc') {
        setContextMenu(null);
      }
    }, [open, activeTab]);

    useEffect(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      const mq = window.matchMedia('(max-width: 959px)');
      const update = () => setIsNarrow(mq.matches);
      update();
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }, []);

    const toggleCollapse = useCallback(
      (id: string) => {
        const next = new Set(collapsedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        if (controlledCollapsedIds === undefined) {
          setInternalCollapsedIds(next);
        }
        saveCollapsedIdsToStorage(notebookId, next);
        onChangeCollapsedIds?.(Array.from(next));
      },
      [collapsedIds, controlledCollapsedIds, notebookId, onChangeCollapsedIds],
    );

    const ensureExpanded = useCallback(
      (idsToExpand: string[]) => {
        if (idsToExpand.length === 0) return;
        let changed = false;
        const next = new Set(collapsedIds);
        for (const id of idsToExpand) {
          if (next.has(id)) {
            next.delete(id);
            changed = true;
          }
        }
        if (!changed) return;
        if (controlledCollapsedIds === undefined) {
          setInternalCollapsedIds(next);
        }
        saveCollapsedIdsToStorage(notebookId, next);
        onChangeCollapsedIds?.(Array.from(next));
      },
      [collapsedIds, controlledCollapsedIds, notebookId, onChangeCollapsedIds],
    );

    const blockLocationMap = useMemo(() => buildBlockLocationMap(pages), [pages]);
    const pageIndexMap = useMemo(() => buildPageIndexMap(pages), [pages]);
    const visibleSet = useMemo(() => new Set(visiblePageIndices), [visiblePageIndices]);

    const flatTocNodes = useMemo(
      () => flattenVisibleTocTree(tocItems, collapsedIds),
      [tocItems, collapsedIds],
    );
    const siblingMoveMap = useMemo(
      () => getTocSiblingMoveState(tocItems),
      [tocItems],
    );
    const contextMenuTargetItem = useMemo(() => {
      if (!contextMenu || contextMenu.kind !== 'item') return null;
      return tocItems.find((entry) => entry.id === contextMenu.itemId) ?? null;
    }, [contextMenu, tocItems]);

    // Lightweight metadata-only projection for Bookmarks tab (never mounts other editors)
    const bookmarks = useMemo(() => {
      const items: Array<{
        pageId: string;
        pageIndex: number;
        name: string;
        description: string;
      }> = [];
      for (let i = 0; i < pages.length; i += 1) {
        const p = pages[i];
        if (!p.bookmarked) continue;
        items.push({
          pageId: p.id,
          pageIndex: i,
          name: p.bookmarkName ?? '',
          description: p.bookmarkDescription ?? '',
        });
      }
      return items;
    }, [pages]);

    // Auto-expand and scroll to active Ctrl+F hit inside TOC or Bookmarks
    useEffect(() => {
      if (!open || !activeSearchMatch?.metaKind) return;
      const container = listContainerRef.current;
      if (!container) return;

      if (activeSearchMatch.metaKind === 'tocItem' && activeSearchMatch.tocItemId) {
        if (activeTab !== 'toc') setActiveTab('toc');
        const ancestors = getAncestorIds(tocItems, activeSearchMatch.tocItemId);
        if (ancestors.length > 0) ensureExpanded(ancestors);
        window.requestAnimationFrame(() => {
          const el = container.querySelector<HTMLElement>(
            `[data-toc-item-id="${CSS.escape(activeSearchMatch.tocItemId!)}"]`,
          );
          el?.scrollIntoView({block: 'nearest'});
        });
      } else if (
        (activeSearchMatch.metaKind === 'bookmarkName' ||
          activeSearchMatch.metaKind === 'bookmarkDescription') &&
        activeTab === 'bookmarks'
      ) {
        const el = container.querySelector<HTMLElement>(
          `[data-bookmark-page-id="${CSS.escape(activeSearchMatch.pageId)}"]`,
        );
        el?.scrollIntoView({block: 'nearest'});
      }
    }, [open, activeSearchMatch, activeTab, setActiveTab, tocItems, ensureExpanded]);

    const handleStartCreateChild = useCallback(
      (parentId: string | null) => {
        setRenamingId(null);
        setAttachOpenId(null);
        if (parentId) ensureExpanded([parentId]);
        setPendingCreate({parentId});
      },
      [ensureExpanded],
    );

    const handleCommitCreate = useCallback(
      (title: string) => {
        if (!pendingCreate) return;
        const parentId = pendingCreate.parentId;
        setPendingCreate(null);
        onCreateTocItem(title, parentId);
      },
      [pendingCreate, onCreateTocItem],
    );

    const handleRequestDelete = useCallback(
      (item: TocItem) => {
        const subtree = collectSubtreeIds(tocItems, item.id);
        const descendantCount = Math.max(0, subtree.size - 1);
        onDeleteTocItem(item.id, item.title, descendantCount);
      },
      [tocItems, onDeleteTocItem],
    );

    const handleBookmarkJump = useCallback(
      (pageIndex: number) => {
        onJumpToPage(pageIndex);
        if (isNarrow) onToggleOpen();
      },
      [onJumpToPage, isNarrow, onToggleOpen],
    );

    const handleTocClick = useCallback(
      (item: TocItem, location: ResolvedTocLocation) => {
        if (location.status === 'unassigned') {
          setAttachOpenId((prev) => (prev === item.id ? null : item.id));
          return;
        }
        if (location.status === 'missing') {
          setAttachOpenId(item.id);
          onJumpToTocItem(item, location);
          return;
        }
        onJumpToTocItem(item, location);
        if (isNarrow) onToggleOpen();
      },
      [onJumpToTocItem, isNarrow, onToggleOpen],
    );

    const handleRowDragStart = useCallback((e: React.DragEvent, id: string) => {
      setContextMenu(null);
      setDraggedId(id);
      setDropTarget(null);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
    }, []);

    const handleRowDragOver = useCallback(
      (e: React.DragEvent, targetId: string) => {
        if (!draggedId || draggedId === targetId) return;
        if (isDescendantOrSelf(tocItems, targetId, draggedId)) {
          e.dataTransfer.dropEffect = 'none';
          setDropTarget(null);
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
        const position: DropPosition =
          relY < 0.25 ? 'before' : relY > 0.75 ? 'after' : 'inside';
        setDropTarget({id: targetId, position});
      },
      [draggedId, tocItems],
    );

    const handleRowDrop = useCallback(
      (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        e.stopPropagation();
        const srcId = draggedId || e.dataTransfer.getData('text/plain');
        const currentDrop = dropTarget;
        setDraggedId(null);
        setDropTarget(null);
        if (!srcId || srcId === targetId) return;
        if (isDescendantOrSelf(tocItems, targetId, srcId)) return;
        const pos = currentDrop && currentDrop.id === targetId ? currentDrop.position : 'after';
        if (pos === 'inside') ensureExpanded([targetId]);
        onMoveTocItem(srcId, targetId, pos);
      },
      [draggedId, dropTarget, tocItems, ensureExpanded, onMoveTocItem],
    );

    const handleRootDragOver = useCallback(
      (e: React.DragEvent) => {
        if (!draggedId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDropTarget({id: null, position: 'inside'});
      },
      [draggedId],
    );

    const handleRootDrop = useCallback(
      (e: React.DragEvent) => {
        e.preventDefault();
        const srcId = draggedId || e.dataTransfer.getData('text/plain');
        setDraggedId(null);
        setDropTarget(null);
        if (!srcId) return;
        onMoveTocItem(srcId, null, 'after');
      },
      [draggedId, onMoveTocItem],
    );

    const handleDragEnd = useCallback(() => {
      setDraggedId(null);
      setDropTarget(null);
    }, []);

    const toggleButton = (
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        aria-label={open ? 'Đóng thanh mục lục và dấu trang' : 'Mở thanh mục lục và dấu trang'}
        title={
          open
            ? 'Đóng mục lục & dấu trang (Ctrl+\\)'
            : 'Mở mục lục & dấu trang (Ctrl+\\)'
        }
        className={`absolute top-1/2 z-40 flex h-14 w-5 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-[var(--chrome-border)] bg-[var(--chrome-bg)] text-xs font-bold text-[var(--text-secondary)] shadow-md transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)] ${
          open ? 'left-[272px]' : 'left-0'
        }`}
      >
        {open ? '<' : '>'}
      </button>
    );

    const panelContent = (
      <aside
        aria-label="Mục lục và dấu trang"
        className={`flex h-full w-[272px] shrink-0 flex-col border-r border-[var(--chrome-border)] bg-[var(--chrome-bg)] ${
          isNarrow ? 'shadow-2xl' : ''
        }`}
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-[var(--chrome-border)] bg-[var(--chrome-bar-bg)] p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('toc')}
            aria-pressed={activeTab === 'toc'}
            className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded px-2 text-xs font-medium transition-colors ${
              activeTab === 'toc'
                ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FolderTree className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
            <span>Mục lục</span>
            <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
              {tocItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bookmarks')}
            aria-pressed={activeTab === 'bookmarks'}
            className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded px-2 text-xs font-medium transition-colors ${
              activeTab === 'bookmarks'
                ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
            <span>Dấu trang</span>
            <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
              {bookmarks.length}
            </span>
          </button>
        </div>

        <div ref={listContainerRef} className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
          {activeTab === 'toc' ? (
            <div>
              {/* Root node = Notebook Name */}
              <div
                onDragOver={handleRootDragOver}
                onDrop={handleRootDrop}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({kind: 'root', x: e.clientX, y: e.clientY});
                }}
                className={`group mb-1 flex items-center gap-1.5 rounded-md border px-2 py-1.5 transition-colors ${
                  dropTarget && dropTarget.id === null
                    ? 'border-[var(--accent)] bg-[var(--chrome-active)]'
                    : 'border-transparent bg-[var(--chrome-bar-bg)]/60 hover:bg-[var(--chrome-hover)]'
                }`}
              >
                <BookOpen
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                  strokeWidth={1.9}
                />
                <span
                  className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]"
                  title={notebookName}
                >
                  {notebookName}
                </span>
                <button
                  type="button"
                  onClick={() => handleStartCreateChild(null)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--accent)]"
                  title="Thêm mục lớn"
                  aria-label="Thêm mục lớn"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                </button>
              </div>

              {pendingCreate && pendingCreate.parentId === null && (
                <InlineTocInput
                  depth={0}
                  placeholder="Tên mục lớn..."
                  onSave={handleCommitCreate}
                  onCancel={() => setPendingCreate(null)}
                />
              )}

              {flatTocNodes.length === 0 && !pendingCreate ? (
                <div className="px-3 py-8 text-center">
                  <FolderTree
                    className="mx-auto mb-2 h-6 w-6 text-[var(--text-muted)] opacity-60"
                    strokeWidth={1.6}
                  />
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Chưa có mục lục nào
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                    Bấm nút “+” cạnh tên vở, hoặc bôi đen chữ rồi nhấn Ctrl+Shift+M.
                  </p>
                </div>
              ) : (
                <ul className="space-y-0.5">
                  {flatTocNodes.map(({item, depth, hasChildren, isCollapsed}) => {
                    const location = resolveTocLocation(item, blockLocationMap, pageIndexMap);
                    const isActive =
                      location.pageIndex !== null && location.pageIndex === currentPageIndex;
                    const isCompanion =
                      location.pageIndex !== null &&
                      !isActive &&
                      visibleSet.has(location.pageIndex);
                    const isSearchHit =
                      Boolean(activeSearchMatch) &&
                      activeSearchMatch?.metaKind === 'tocItem' &&
                      activeSearchMatch?.tocItemId === item.id;
                    const isUnassigned = location.status === 'unassigned';
                    const isMissing = location.status === 'missing';
                    const isDragging = draggedId === item.id;
                    const moveState = siblingMoveMap.get(item.id) ?? {
                      canMoveUp: false,
                      canMoveDown: false,
                      prevSiblingId: null,
                      nextSiblingId: null,
                    };
                    const currentDropPos =
                      dropTarget && dropTarget.id === item.id ? dropTarget.position : null;

                    const rowTone = isActive
                      ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)] border-l-2 border-[var(--accent)]'
                      : isCompanion
                        ? 'bg-[var(--chrome-active)]/45 text-[var(--text-primary)] border-l-2 border-[var(--accent)]/45'
                        : 'border-l-2 border-transparent hover:bg-[var(--chrome-hover)]';

                    const dropClass =
                      currentDropPos === 'before'
                        ? 'border-t-2 border-t-[var(--accent)]'
                        : currentDropPos === 'after'
                          ? 'border-b-2 border-b-[var(--accent)]'
                          : currentDropPos === 'inside'
                            ? 'ring-1 ring-inset ring-[var(--accent)] bg-[var(--chrome-active)]/70'
                            : '';

                    return (
                      <li key={item.id} data-toc-item-id={item.id}>
                        {renamingId === item.id ? (
                          <InlineTocInput
                            initialValue={item.title}
                            depth={depth}
                            onSave={(nextTitle) => {
                              setRenamingId(null);
                              if (nextTitle !== item.title) {
                                onRenameTocItem(item.id, nextTitle);
                              }
                            }}
                            onCancel={() => setRenamingId(null)}
                          />
                        ) : (
                          <div
                            draggable
                            onDragStart={(e) => handleRowDragStart(e, item.id)}
                            onDragOver={(e) => handleRowDragOver(e, item.id)}
                            onDrop={(e) => handleRowDrop(e, item.id)}
                            onDragEnd={handleDragEnd}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setContextMenu({
                                kind: 'item',
                                itemId: item.id,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                            className={`group relative flex items-center rounded-r-md pr-1 transition-colors ${rowTone} ${dropClass} ${
                              isSearchHit
                                ? 'ring-1 ring-inset ring-amber-500/80 bg-amber-500/15'
                                : ''
                            } ${isDragging ? 'opacity-45' : ''}`}
                            style={{paddingLeft: `${Math.min(depth, 6) * 14 + 2}px`}}
                          >
                            {/* Expand / collapse chevron */}
                            {hasChildren ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleCollapse(item.id);
                                }}
                                className="inline-flex h-6 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                                aria-label={isCollapsed ? 'Mở nhánh' : 'Thu gọn nhánh'}
                                title={isCollapsed ? 'Mở nhánh' : 'Thu gọn nhánh'}
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="h-3 w-3" strokeWidth={2.2} />
                                ) : (
                                  <ChevronDown className="h-3 w-3" strokeWidth={2.2} />
                                )}
                              </button>
                            ) : (
                              <span className="w-4 shrink-0" aria-hidden="true" />
                            )}

                            {/* Title click target */}
                            <button
                              type="button"
                              onClick={() => handleTocClick(item, location)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-1 text-left"
                              title={
                                isMissing
                                  ? `${item.title} — Mất vị trí (bấm để gắn lại)`
                                  : isUnassigned
                                    ? `${item.title} — Chưa gắn vị trí (bấm để gắn)`
                                    : `${item.title} (Trang ${location.pageNumber})`
                              }
                            >
                              <span
                                className={`min-w-0 flex-1 truncate text-xs ${
                                  isUnassigned
                                    ? 'text-[var(--text-muted)]'
                                    : isMissing
                                      ? 'text-[var(--text-secondary)]'
                                      : isActive
                                        ? 'font-semibold'
                                        : depth === 0
                                          ? 'font-medium text-[var(--text-primary)]'
                                          : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {item.title}
                              </span>
                            </button>

                            {/* Hover actions: only ↑ ↓ reorder buttons */}
                            <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                              <button
                                type="button"
                                disabled={!moveState.canMoveUp}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!moveState.prevSiblingId) return;
                                  onMoveTocItem(item.id, moveState.prevSiblingId, 'before');
                                }}
                                className={`inline-flex h-5 w-5 items-center justify-center rounded ${
                                  moveState.canMoveUp
                                    ? 'text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--accent)]'
                                    : 'cursor-not-allowed text-[var(--text-muted)] opacity-35'
                                }`}
                                title={
                                  moveState.canMoveUp
                                    ? 'Di chuyển lên'
                                    : 'Không thể di chuyển lên'
                                }
                                aria-label={`Di chuyển ${item.title} lên`}
                              >
                                <ArrowUp className="h-3 w-3" strokeWidth={2.1} />
                              </button>
                              <button
                                type="button"
                                disabled={!moveState.canMoveDown}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!moveState.nextSiblingId) return;
                                  onMoveTocItem(item.id, moveState.nextSiblingId, 'after');
                                }}
                                className={`inline-flex h-5 w-5 items-center justify-center rounded ${
                                  moveState.canMoveDown
                                    ? 'text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--accent)]'
                                    : 'cursor-not-allowed text-[var(--text-muted)] opacity-35'
                                }`}
                                title={
                                  moveState.canMoveDown
                                    ? 'Di chuyển xuống'
                                    : 'Không thể di chuyển xuống'
                                }
                                aria-label={`Di chuyển ${item.title} xuống`}
                              >
                                <ArrowDown className="h-3 w-3" strokeWidth={2.1} />
                              </button>
                            </div>

                            {/* Right-side page number / missing badge */}
                            <span
                              className={`ml-1 shrink-0 text-right text-[10px] tabular-nums group-hover:hidden group-focus-within:hidden ${
                                isMissing
                                  ? 'inline-flex items-center gap-0.5 rounded bg-[var(--surface-danger-bg)] px-1 py-0.5 font-medium text-[var(--surface-danger-ink)]'
                                  : isUnassigned
                                    ? 'text-[var(--text-muted)] opacity-60'
                                    : isActive
                                      ? 'font-semibold text-[var(--chrome-active-ink)]'
                                      : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {isMissing ? (
                                <>
                                  <AlertCircle className="h-2.5 w-2.5" strokeWidth={2.2} />
                                  <span>Mất vị trí</span>
                                </>
                              ) : location.pageNumber !== null ? (
                                location.pageNumber
                              ) : (
                                '—'
                              )}
                            </span>
                          </div>
                        )}

                        {attachOpenId === item.id && (
                          <AttachPanel
                            totalPages={pages.length}
                            currentPageNumber={location.pageNumber}
                            status={location.status}
                            onAttachCursor={() => onAttachTocToCursor(item.id)}
                            onAttachPage={(pageNum) => onAttachTocToPageNumber(item.id, pageNum)}
                            onClose={() => setAttachOpenId(null)}
                          />
                        )}

                        {pendingCreate && pendingCreate.parentId === item.id && (
                          <InlineTocInput
                            depth={depth + 1}
                            placeholder="Tên mục con..."
                            onSave={handleCommitCreate}
                            onCancel={() => setPendingCreate(null)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : bookmarks.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <Bookmark
                className="mx-auto mb-2 h-6 w-6 text-[var(--text-muted)] opacity-60"
                strokeWidth={1.6}
              />
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Chưa có dấu trang nào
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                Bấm biểu tượng dấu trang ở góc phải trang hoặc nút “Dấu trang” trong tab Chèn.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {bookmarks.map((bm) => {
                const isActive = bm.pageIndex === currentPageIndex;
                const isCompanion = !isActive && visibleSet.has(bm.pageIndex);
                const isSearchHit =
                  Boolean(activeSearchMatch) &&
                  (activeSearchMatch?.metaKind === 'bookmarkName' ||
                    activeSearchMatch?.metaKind === 'bookmarkDescription') &&
                  activeSearchMatch?.pageId === bm.pageId;
                return (
                  <BookmarkRow
                    key={bm.pageId}
                    pageId={bm.pageId}
                    pageIndex={bm.pageIndex}
                    name={bm.name}
                    description={bm.description}
                    isActive={isActive}
                    isCompanion={isCompanion}
                    isSearchHit={isSearchHit}
                    onJump={handleBookmarkJump}
                    onEdit={onEditBookmark}
                    onDelete={onDeleteBookmark}
                  />
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    );

    const contextMenuPortal = contextMenu && (
      <TocContextMenu
        menu={contextMenu}
        item={contextMenuTargetItem}
        onClose={closeContextMenu}
        onAddRoot={() => handleStartCreateChild(null)}
        onAddChild={(itemId) => handleStartCreateChild(itemId)}
        onAttachPosition={(itemId) => {
          setRenamingId(null);
          setAttachOpenId(itemId);
        }}
        onRename={(itemId) => {
          setAttachOpenId(null);
          setRenamingId(itemId);
        }}
        onDelete={handleRequestDelete}
      />
    );

    if (!open) {
      return toggleButton;
    }

    if (isNarrow) {
      return (
        <>
          <div
            className="absolute inset-0 z-20 bg-black/25"
            onClick={onToggleOpen}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 z-30 flex">{panelContent}</div>
          {toggleButton}
          {contextMenuPortal}
        </>
      );
    }

    return (
      <>
        {panelContent}
        {toggleButton}
        {contextMenuPortal}
      </>
    );
  },
);
NotebookSidebar.displayName = 'NotebookSidebar';
