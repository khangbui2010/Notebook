import {EditorContent, useEditor, type Editor, type JSONContent} from '@tiptap/react';
import {Bookmark} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getCoverOption} from '../../constants/covers';
import {createNotebookExtensions} from '../../editor/extensions';
import {
  doesViewOverflow,
  splitDocIntoA5Pages,
} from '../../editor/pagination/overflowEngine';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  createEmptyContent,
  type NotebookPage,
} from '../../types/notebook';

export interface PendingFocusTarget {
  pageId: string;
  position: 'start' | 'end' | number;
}

interface NotebookEditorProps {
  page: NotebookPage;
  pageIndex: number;
  totalPages: number;
  spreadPosition: 'single' | 'left' | 'right';
  isActive: boolean;
  syncNonce: number;
  notebookName: string;
  coverColor: string;
  showRedMargin: boolean;
  revealedIds: Set<string>;
  pendingFocus: PendingFocusTarget | null;
  onConsumeFocus: () => void;
  onActivate: (pageIndex: number, editor: Editor) => void;
  onPageContentChange: (
    pageId: string,
    content: JSONContent,
    coalesceKey?: string,
  ) => void;
  onPageOverflow: (
    pageId: string,
    chunks: JSONContent[],
    moveCursorToNext: boolean,
    isPaste: boolean,
  ) => void;
  onToggleBookmark: (pageId: string) => void;
  onToggleRedactionId: (id: string) => void;
  onRenameNotebook: (name: string) => void;
  onSelectionTick: () => void;
}

interface BaselineMetrics {
  baselineY: number;
  largePadTop: number;
  largePadBottom: number;
}

function measureBaselineMetrics(lineHeight: number): BaselineMetrics {
  if (typeof document === 'undefined') {
    return {
      baselineY: Math.round(lineHeight * 0.7),
      largePadTop: Math.round(lineHeight * 0.32),
      largePadBottom: Math.round(lineHeight * 0.68),
    };
  }

  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-9999px';
  probe.style.top = '0';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  probe.style.width = '400px';
  probe.style.fontFamily = '"Patrick Hand", "Be Vietnam Pro", sans-serif';

  const makeRow = (fontSize: number, lh: number) => {
    const row = document.createElement('div');
    row.style.position = 'relative';
    row.style.fontSize = `${fontSize}px`;
    row.style.lineHeight = `${lh}px`;
    row.style.margin = '0';
    row.style.padding = '0';

    row.appendChild(document.createTextNode('Hg'));

    const marker = document.createElement('span');
    marker.style.display = 'inline-block';
    marker.style.width = '0';
    marker.style.height = '0';
    marker.style.verticalAlign = 'baseline';
    row.appendChild(marker);

    return {row, marker};
  };

  const single = makeRow(20, lineHeight);
  const large = makeRow(36, lineHeight * 2);

  probe.appendChild(single.row);
  probe.appendChild(large.row);
  document.body.appendChild(probe);

  const singleTop = single.row.getBoundingClientRect().top;
  const b1 = single.marker.getBoundingClientRect().bottom - singleTop;

  const largeTop = large.row.getBoundingClientRect().top;
  const b2 = large.marker.getBoundingClientRect().bottom - largeTop;

  document.body.removeChild(probe);

  let padTop = b1 + lineHeight - b2;
  while (padTop < 0) padTop += lineHeight;
  padTop = padTop % lineHeight;
  const padBottom = lineHeight - padTop;

  return {
    baselineY: Math.round(b1 * 100) / 100,
    largePadTop: Math.round(padTop * 100) / 100,
    largePadBottom: Math.round(padBottom * 100) / 100,
  };
}

let cachedMetrics: BaselineMetrics | null = null;

export const NotebookEditor: React.FC<NotebookEditorProps> = ({
  page,
  pageIndex,
  totalPages,
  spreadPosition,
  isActive,
  syncNonce,
  notebookName,
  coverColor,
  showRedMargin,
  revealedIds,
  pendingFocus,
  onConsumeFocus,
  onActivate,
  onPageContentChange,
  onPageOverflow,
  onToggleBookmark,
  onToggleRedactionId,
  onRenameNotebook,
  onSelectionTick,
}) => {
  const [metrics, setMetrics] = useState<BaselineMetrics>(() => {
    if (!cachedMetrics) {
      cachedMetrics = measureBaselineMetrics(A5_LINE_HEIGHT_PX);
    }
    return cachedMetrics;
  });
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(notebookName);

  const pointerDownPosRef = useRef<{x: number; y: number} | null>(null);
  const pendingImeUpdateRef = useRef(false);
  const isPastingRef = useRef(false);
  const isCheckingOverflowRef = useRef(false);
  const lastSyncNonceRef = useRef(syncNonce);
  const lastPageIdRef = useRef(page.id);

  const latestPropsRef = useRef({
    page,
    pageIndex,
    showRedMargin,
    onActivate,
    onPageContentChange,
    onPageOverflow,
    onSelectionTick,
  });
  latestPropsRef.current = {
    page,
    pageIndex,
    showRedMargin,
    onActivate,
    onPageContentChange,
    onPageOverflow,
    onSelectionTick,
  };

  const cover = getCoverOption(coverColor);
  const extensions = useMemo(() => createNotebookExtensions(), []);

  useEffect(() => {
    setTitleDraft(notebookName);
  }, [notebookName]);

  // Re-measure exact font baseline after bundled web fonts finish loading
  useEffect(() => {
    let cancelled = false;
    const measure = () => {
      const next = measureBaselineMetrics(A5_LINE_HEIGHT_PX);
      cachedMetrics = next;
      if (!cancelled) setMetrics(next);
    };
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      document.fonts.ready.then(measure);
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const checkAndHandleOverflow = useCallback((ed: Editor) => {
    if (ed.isDestroyed || ed.view.composing || isCheckingOverflowRef.current) return false;
    if (!doesViewOverflow(ed.view, A5_CONTENT_HEIGHT_PX)) {
      isPastingRef.current = false;
      return false;
    }

    isCheckingOverflowRef.current = true;
    try {
      const currentProps = latestPropsRef.current;
      const fullJson = ed.getJSON();
      const chunks = splitDocIntoA5Pages(
        fullJson,
        ed.schema,
        currentProps.showRedMargin,
        A5_LINE_HEIGHT_PX,
        A5_CONTENT_HEIGHT_PX,
      );

      if (chunks.length <= 1) {
        isPastingRef.current = false;
        return false;
      }

      const selFrom = ed.state.selection.from;
      const firstChunkSize = ed.schema.nodeFromJSON(chunks[0]).content.size;
      const wasPaste = isPastingRef.current;
      isPastingRef.current = false;

      // Move cursor to the next page if user typed/entered past the first chunk boundary
      const moveCursorToNext = wasPaste || selFrom >= firstChunkSize - 1;

      currentProps.onPageOverflow(currentProps.page.id, chunks, moveCursorToNext, wasPaste);
      return true;
    } finally {
      isCheckingOverflowRef.current = false;
    }
  }, []);

  const staticEditorProps = useMemo(
    () => ({
      attributes: {
        spellcheck: 'false',
        autocomplete: 'off',
        autocorrect: 'off',
        autocapitalize: 'off',
        'aria-label': `Trang ${pageIndex + 1}`,
      },
      handleDOMEvents: {
        paste: () => {
          isPastingRef.current = true;
          return false;
        },
      },
    }),
    // Keep object stable across renders while typing (only update aria-label if pageIndex shifts)
    [pageIndex],
  );

  const editor = useEditor({
    extensions,
    content: page.content ?? createEmptyContent(),
    editorProps: staticEditorProps,
    immediatelyRender: true,
    onFocus: ({editor: ed}) => {
      const currentProps = latestPropsRef.current;
      currentProps.onActivate(currentProps.pageIndex, ed);
    },
    onUpdate: ({editor: ed}) => {
      // Unikey / Vietnamese IME safety: defer state updates & overflow checks during composition
      if (ed.view.composing) {
        pendingImeUpdateRef.current = true;
        return;
      }

      const didOverflow = checkAndHandleOverflow(ed);
      if (!didOverflow) {
        const currentProps = latestPropsRef.current;
        currentProps.onPageContentChange(
          currentProps.page.id,
          ed.getJSON(),
          `typing:${currentProps.page.id}`,
        );
      }
    },
    onSelectionUpdate: ({editor: ed}) => {
      if (ed.view.composing) return;
      latestPropsRef.current.onSelectionTick();
    },
    onTransaction: ({editor: ed, transaction}) => {
      if (ed.view.composing) return;
      if (transaction.docChanged || transaction.selectionSet) {
        latestPropsRef.current.onSelectionTick();
      }
    },
  });

  // Notify parent when this editor mounts as active page
  useEffect(() => {
    if (editor && isActive) {
      onActivate(pageIndex, editor);
    }
  }, [editor, isActive, pageIndex, onActivate]);

  // Flush deferred IME composition updates cleanly right after Unikey finishes composing
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const handleCompositionEnd = () => {
      window.setTimeout(() => {
        if (editor.isDestroyed) return;
        if (pendingImeUpdateRef.current) {
          pendingImeUpdateRef.current = false;
          const didOverflow = checkAndHandleOverflow(editor);
          if (!didOverflow) {
            const currentProps = latestPropsRef.current;
            currentProps.onPageContentChange(
              currentProps.page.id,
              editor.getJSON(),
              `typing:${currentProps.page.id}`,
            );
          }
        }
        latestPropsRef.current.onSelectionTick();
      }, 0);
    };
    dom.addEventListener('compositionend', handleCompositionEnd);
    return () => dom.removeEventListener('compositionend', handleCompositionEnd);
  }, [editor, checkAndHandleOverflow]);

  // Sync external document updates (Undo/Redo, overflow split trim, open file, page swap)
  // NEVER runs during normal typing so Unikey composition is never disturbed.
  useEffect(() => {
    if (!editor) return;
    const pageChanged = lastPageIdRef.current !== page.id;
    const syncChanged = lastSyncNonceRef.current !== syncNonce;
    if (!pageChanged && !syncChanged) return;

    lastPageIdRef.current = page.id;
    lastSyncNonceRef.current = syncNonce;

    if (editor.view.composing) return;
    const prevSel = editor.state.selection;
    editor.commands.setContent(page.content ?? createEmptyContent(), {
      emitUpdate: false,
    });
    // Restore approximate cursor on same page (e.g. after font size overflow pushed tail off)
    if (!pageChanged && syncChanged) {
      const maxPos = editor.state.doc.content.size;
      const safePos = Math.max(1, Math.min(maxPos - 1, prevSel.from));
      try {
        editor.commands.setTextSelection(safePos);
      } catch {
        // Ignore if doc structure changed drastically
      }
    }
  }, [editor, page.id, page.content, syncNonce]);

  // Handle requested focus handoff (e.g. when cursor crossed onto next page or user added a page)
  useEffect(() => {
    if (!editor || !pendingFocus || pendingFocus.pageId !== page.id) return;
    const target = pendingFocus.position;
    onConsumeFocus();

    window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      if (target === 'start' || target === 'end') {
        editor.commands.focus(target);
      } else {
        const maxPos = editor.state.doc.content.size;
        const safePos = Math.max(1, Math.min(maxPos - 1, target));
        editor.chain().focus().setTextSelection(safePos).run();
      }
    });
  }, [editor, pendingFocus, page.id, onConsumeFocus]);

  // Scoped CSS rules for revealed "băng che" spans — zero DOM mutations inside ProseMirror!
  const redactionRevealCss = useMemo(() => {
    if (revealedIds.size === 0) return '';
    return Array.from(revealedIds)
      .map((id) => {
        const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
        return `
.notebook-lined-area .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"] {
  background-color: rgba(47, 56, 68, 0.08);
  background-image: none;
  color: inherit !important;
  box-shadow: inset 0 0 0 1px rgba(47, 56, 68, 0.28);
}
.notebook-lined-area .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"] * {
  color: inherit !important;
}`;
      })
      .join('\n');
  }, [revealedIds]);

  const handlePointerDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    pointerDownPosRef.current = {x: event.clientX, y: event.clientY};
  }, []);

  const handleEditorClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (editor) {
        onActivate(pageIndex, editor);
      }

      const start = pointerDownPosRef.current;
      pointerDownPosRef.current = null;
      if (start) {
        const dist = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        if (dist > 5) return;
      }

      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;

      const target = event.target as HTMLElement | null;
      const redactionEl = target?.closest('.ntb-redaction') as HTMLElement | null;
      if (!redactionEl) return;

      const id = redactionEl.getAttribute('data-redaction-id');
      if (id) onToggleRedactionId(id);
    },
    [editor, onActivate, pageIndex, onToggleRedactionId],
  );

  const commitTitle = () => {
    setIsEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== notebookName) {
      onRenameNotebook(trimmed);
    } else {
      setTitleDraft(notebookName);
    }
  };

  const todayFormatted = useMemo(() => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    return `${day}/${month}/${year}`;
  }, []);

  const sheetStyle = {
    '--line-h': `${A5_LINE_HEIGHT_PX}px`,
    '--lines-per-page': String(A5_LINES_PER_PAGE),
    '--baseline-y': `${metrics.baselineY}px`,
    '--large-pad-top': `${metrics.largePadTop}px`,
    '--large-pad-bottom': `${metrics.largePadBottom}px`,
  } as React.CSSProperties;

  const spreadClass =
    spreadPosition === 'left'
      ? 'notebook-sheet-left'
      : spreadPosition === 'right'
        ? 'notebook-sheet-right'
        : '';

  return (
    <article
      className={`notebook-sheet ${spreadClass} ${showRedMargin ? '' : 'no-margin'} ${
        isActive && spreadPosition !== 'single' ? 'is-active-page' : ''
      }`}
      style={sheetStyle}
      onMouseDown={() => {
        if (editor) onActivate(pageIndex, editor);
      }}
    >
      {redactionRevealCss && <style>{redactionRevealCss}</style>}

      {/* Thin top binding strip tinted with notebook cover color */}
      <div
        className={`h-1.5 w-full shrink-0 ${
          spreadPosition === 'left'
            ? 'rounded-tl-[3px]'
            : spreadPosition === 'right'
              ? 'rounded-tr-[3px]'
              : 'rounded-t-[3px]'
        }`}
        style={{backgroundColor: cover.cover}}
        aria-hidden="true"
      />

      {/* Toggleable red vertical margin line */}
      {showRedMargin && <div className="notebook-margin-line" aria-hidden="true" />}

      {/* Bookmark ribbon button hanging from the top-right edge of each A5 page */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark(page.id);
        }}
        className={`absolute -top-0.5 right-5 z-10 flex h-8 w-6 items-start justify-center pt-1 transition-transform hover:translate-y-0.5 ${
          page.bookmarked ? 'text-[#b91c1c]' : 'text-[#9ca3af] hover:text-[#b91c1c]/80'
        }`}
        title={page.bookmarked ? 'Bỏ đánh dấu trang này' : 'Đánh dấu trang này'}
        aria-label={page.bookmarked ? 'Bỏ đánh dấu trang' : 'Đánh dấu trang'}
        aria-pressed={page.bookmarked}
      >
        <Bookmark
          className="h-5 w-5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
          fill={page.bookmarked ? '#c83e3b' : 'transparent'}
          strokeWidth={1.7}
        />
      </button>

      {/* Fixed height page header band */}
      <header
        className="relative flex h-[64px] shrink-0 items-end justify-between gap-3 pb-2.5 pt-4"
        style={{
          paddingLeft: showRedMargin ? '78px' : '36px',
          paddingRight: '52px',
          borderBottom: '1px solid var(--paper-rule-header)',
        }}
      >
        <div className="min-w-0 flex-1">
          {pageIndex === 0 ? (
            isEditingTitle ? (
              <input
                type="text"
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitTitle();
                  } else if (e.key === 'Escape') {
                    setTitleDraft(notebookName);
                    setIsEditingTitle(false);
                  }
                }}
                maxLength={80}
                className="w-full max-w-xs rounded bg-black/[0.03] px-1.5 py-0.5 text-[22px] leading-tight text-[#1f242b] outline-none ring-1 ring-[#1e3a5f]/40"
                style={{fontFamily: 'var(--notebook-default-font)'}}
                aria-label="Tên quyển vở"
              />
            ) : (
              <h1
                className="cursor-text truncate text-[22px] leading-tight text-[#1f242b]"
                style={{fontFamily: 'var(--notebook-default-font)'}}
                onClick={() => setIsEditingTitle(true)}
                title="Bấm để đổi tên vở"
              >
                {notebookName}
              </h1>
            )
          ) : (
            <span
              className="block truncate text-[16px] leading-tight text-[#6b7280]"
              style={{fontFamily: 'var(--notebook-default-font)'}}
            >
              {notebookName}
            </span>
          )}
        </div>
        <span
          className="shrink-0 text-[14px] leading-tight text-[#787f87] tabular-nums"
          style={{fontFamily: 'var(--notebook-default-font)'}}
        >
          {todayFormatted}
        </span>
      </header>

      {/* Breathing gap above line 1 */}
      <div className="h-[18px] shrink-0" aria-hidden="true" />

      {/* Fixed 17-line A5 writing surface */}
      <div
        className="notebook-lined-area shrink-0"
        onMouseDown={handlePointerDown}
        onClick={handleEditorClick}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Fixed page footer band with page number */}
      <footer
        className="mt-auto flex h-[48px] shrink-0 items-center justify-between px-9 text-xs text-[#787f87] tabular-nums"
        style={{fontFamily: 'var(--ui-font)'}}
      >
        <span className="truncate opacity-75">A5</span>
        <span className="font-medium text-[#585f68]">
          Trang {pageIndex + 1} / {totalPages}
        </span>
      </footer>
    </article>
  );
};
