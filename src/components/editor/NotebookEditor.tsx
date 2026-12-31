import {EditorContent, useEditor, type Editor, type JSONContent} from '@tiptap/react';
import {Bookmark} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getCoverOption} from '../../constants/covers';
import {createNotebookExtensions} from '../../editor/extensions';
import type {MathEditEventDetail} from '../../editor/extensions/math';
import {
  deserializePresetMarks,
  presetMarksPluginKey,
  serializePresetMarks,
  type PresetMarkJson,
} from '../../editor/extensions/presetMarks';
import {
  createSearchHighlightMeta,
  searchHighlightPluginKey,
} from '../../editor/extensions/searchHighlight';
import type {SearchMatch} from '../../editor/search/notebookSearch';
import {
  doesViewOverflow,
  splitDocIntoA5Pages,
} from '../../editor/pagination/overflowEngine';
import {extractImageFilesFromDataTransfer} from '../../services/images/imageProcessor';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  createEmptyContent,
  type NotebookPage,
  type NotebookPageImage,
} from '../../types/notebook';
import {
  PageImageVisuals,
  SelectedImageOverlay,
  useImageTransformController,
} from './PageImageLayer';
import {
  PageTableLayer,
  type ActiveTableCellTarget,
  type SelectedTableTarget,
} from './PageTableLayer';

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
  selectedImageId: string | null;
  pendingFocus: PendingFocusTarget | null;
  searchQuery: string;
  activeSearchMatch: SearchMatch | null;
  presetMarksRef: React.MutableRefObject<PresetMarkJson[] | null>;
  getAssetUrl: (assetId: string) => string | null;
  onSelectImage: (pageId: string, imageId: string | null) => void;
  onInsertImageFiles: (
    pageId: string,
    files: File[],
    dropRatio?: {x: number; y: number},
  ) => void;
  onUpdateImageGeometry: (
    pageId: string,
    imageId: string,
    next: Pick<NotebookPageImage, 'x' | 'y' | 'width' | 'height'>,
  ) => void;
  onToggleImageLayer: (pageId: string, imageId: string) => void;
  onDeleteImage: (pageId: string, imageId: string) => void;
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
  onEditMath: (pageId: string, editor: Editor, detail: MathEditEventDetail) => void;
  onRenameNotebook: (name: string) => void;
  onSelectionTick: () => void;
  activeTableCell: ActiveTableCellTarget | null;
  selectedTable: SelectedTableTarget | null;
  onFocusTableCell: (target: ActiveTableCellTarget | null) => void;
  onSelectTable: (target: SelectedTableTarget | null) => void;
  onUpdateTableGeometry: (
    pageId: string,
    tableId: string,
    next: {x: number; y: number; colWidths: number[]},
  ) => void;
  onUpdateTableCellContent: (
    pageId: string,
    tableId: string,
    rowIndex: number,
    colIndex: number,
    content: JSONContent,
    coalesceKey?: string,
  ) => void;
  onInsertTableRow: (
    pageId: string,
    tableId: string,
    atIndex: number,
    currentTableHeight: number,
  ) => void;
  onInsertTableCol: (pageId: string, tableId: string, atIndex: number) => void;
  onDeleteTableRow: (pageId: string, tableId: string, rowIndex: number) => void;
  onDeleteTableCol: (pageId: string, tableId: string, colIndex: number) => void;
  onDeleteTable: (pageId: string, tableId: string) => void;
  onTabAppendTableRow: (
    pageId: string,
    tableId: string,
    currentTableHeight: number,
  ) => void;
  onToast: (message: string) => void;
}

interface BaselineMetrics {
  baselineY: number;
  largeShiftY: number;
}

function measureBaselineMetrics(lineHeight: number): BaselineMetrics {
  if (typeof document === 'undefined') {
    return {
      baselineY: Math.round(lineHeight * 0.74),
      largeShiftY: Math.round((lineHeight / 2) * 100) / 100,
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

  // Both normal and double-span <p> use base font-size 20px; large inline spans keep line-height: 0
  const single = makeRow(20, lineHeight);
  const large = makeRow(20, lineHeight * 2);

  probe.appendChild(single.row);
  probe.appendChild(large.row);
  document.body.appendChild(probe);

  const singleTop = single.row.getBoundingClientRect().top;
  const b1 = single.marker.getBoundingClientRect().bottom - singleTop;

  const largeTop = large.row.getBoundingClientRect().top;
  const b2 = large.marker.getBoundingClientRect().bottom - largeTop;

  document.body.removeChild(probe);

  const largeShiftY = b1 + lineHeight - b2;

  return {
    baselineY: Math.round(b1 * 100) / 100,
    largeShiftY: Math.round(largeShiftY * 100) / 100,
  };
}

let cachedMetrics: BaselineMetrics | null = null;

function hasTextAtPoint(clientX: number, clientY: number): boolean {
  const docAny = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => {offsetNode: Node; offset: number} | null;
  };
  let node: Node | null = null;
  let offset = 0;

  if (typeof docAny.caretRangeFromPoint === 'function') {
    const range = docAny.caretRangeFromPoint(clientX, clientY);
    if (!range) return false;
    node = range.startContainer;
    offset = range.startOffset;
  } else if (typeof docAny.caretPositionFromPoint === 'function') {
    const pos = docAny.caretPositionFromPoint(clientX, clientY);
    if (!pos) return false;
    node = pos.offsetNode;
    offset = pos.offset;
  } else {
    return false;
  }

  if (node.nodeType !== Node.TEXT_NODE || !node.textContent || !node.textContent.trim()) {
    return false;
  }

  // Check exact bounding box of the character near the click
  const len = node.textContent.length;
  const start = Math.max(0, Math.min(len - 1, offset));
  const end = Math.min(len, start + 1);
  if (end <= start) return false;
  const charRange = document.createRange();
  charRange.setStart(node, start);
  charRange.setEnd(node, end);
  const rect = charRange.getBoundingClientRect();
  return (
    clientX >= rect.left - 2 &&
    clientX <= rect.right + 2 &&
    clientY >= rect.top - 2 &&
    clientY <= rect.bottom + 2
  );
}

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
  selectedImageId,
  pendingFocus,
  searchQuery,
  activeSearchMatch,
  presetMarksRef,
  getAssetUrl,
  onSelectImage,
  onInsertImageFiles,
  onUpdateImageGeometry,
  onToggleImageLayer,
  onDeleteImage,
  onConsumeFocus,
  onActivate,
  onPageContentChange,
  onPageOverflow,
  onToggleBookmark,
  onToggleRedactionId,
  onEditMath,
  onRenameNotebook,
  onSelectionTick,
  activeTableCell,
  selectedTable,
  onFocusTableCell,
  onSelectTable,
  onUpdateTableGeometry,
  onUpdateTableCellContent,
  onInsertTableRow,
  onInsertTableCol,
  onDeleteTableRow,
  onDeleteTableCol,
  onDeleteTable,
  onTabAppendTableRow,
  onToast,
}) => {
  const [metrics, setMetrics] = useState<BaselineMetrics>(() => {
    if (!cachedMetrics) {
      cachedMetrics = measureBaselineMetrics(A5_LINE_HEIGHT_PX);
    }
    return cachedMetrics;
  });
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(notebookName);
  const [isDragOver, setIsDragOver] = useState(false);

  const pageRef = useRef<HTMLElement | null>(null);
  const dragDepthRef = useRef(0);
  const pointerDownPosRef = useRef<{x: number; y: number} | null>(null);
  const pendingImeUpdateRef = useRef(false);
  const isPastingRef = useRef(false);
  const isCheckingOverflowRef = useRef(false);
  const lastSyncNonceRef = useRef(syncNonce);
  const lastPageIdRef = useRef(page.id);

  const pageImages = page.images ?? [];
  const selectedImage = useMemo(
    () => pageImages.find((img) => img.id === selectedImageId) ?? null,
    [pageImages, selectedImageId],
  );

  const {previewRect, startDrag} = useImageTransformController(pageRef, (imageId, next) => {
    onUpdateImageGeometry(page.id, imageId, next);
  });

  const latestPropsRef = useRef({
    page,
    pageIndex,
    showRedMargin,
    presetMarksRef,
    onActivate,
    onPageContentChange,
    onPageOverflow,
    onSelectionTick,
    onInsertImageFiles,
    onSelectImage,
    onEditMath,
    onFocusTableCell,
    onSelectTable,
  });
  latestPropsRef.current = {
    page,
    pageIndex,
    showRedMargin,
    presetMarksRef,
    onActivate,
    onPageContentChange,
    onPageOverflow,
    onSelectionTick,
    onInsertImageFiles,
    onSelectImage,
    onEditMath,
    onFocusTableCell,
    onSelectTable,
  };

  const cover = getCoverOption(coverColor);
  const extensions = useMemo(() => createNotebookExtensions(), []);

  useEffect(() => {
    setTitleDraft(notebookName);
  }, [notebookName]);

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
        paste: (_view: unknown, event: Event) => {
          const clipEvent = event as ClipboardEvent;
          const imgFiles = extractImageFilesFromDataTransfer(clipEvent.clipboardData);
          if (imgFiles.length > 0) {
            clipEvent.preventDefault();
            const currentProps = latestPropsRef.current;
            currentProps.onInsertImageFiles(currentProps.page.id, imgFiles);
            return true;
          }
          isPastingRef.current = true;
          return false;
        },
        drop: (_view: unknown, event: Event) => {
          const dragEvent = event as DragEvent;
          const imgFiles = extractImageFilesFromDataTransfer(dragEvent.dataTransfer);
          if (imgFiles.length > 0) {
            dragEvent.preventDefault();
            // Let parent article's onDrop handle exact page coordinates
            return true;
          }
          return false;
        },
      },
    }),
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
      currentProps.onSelectImage(currentProps.page.id, null);
      currentProps.onFocusTableCell(null);
      currentProps.onSelectTable(null);

      // Restore preset marks when returning from the ribbon onto an empty paragraph
      if (
        !ed.view.composing &&
        ed.state.selection.empty &&
        ed.state.selection.$from.parent.content.size === 0 &&
        !ed.state.storedMarks &&
        currentProps.presetMarksRef.current &&
        currentProps.presetMarksRef.current.length > 0
      ) {
        const restored = deserializePresetMarks(
          currentProps.presetMarksRef.current,
          ed.schema,
        );
        if (restored.length > 0) {
          ed.view.dispatch(
            ed.state.tr
              .setStoredMarks(restored)
              .setMeta(presetMarksPluginKey, {action: 'sync'}),
          );
        }
      }
      currentProps.onSelectionTick();
    },
    onUpdate: ({editor: ed}) => {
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
      const currentProps = latestPropsRef.current;

      if (transaction.storedMarksSet && ed.state.selection.empty) {
        currentProps.presetMarksRef.current =
          ed.state.storedMarks !== null
            ? serializePresetMarks(ed.state.storedMarks)
            : null;
      } else if (
        !transaction.docChanged &&
        transaction.selectionSet &&
        !transaction.storedMarksSet &&
        !transaction.getMeta(presetMarksPluginKey) &&
        ed.state.selection.$from.parent.content.size > 0
      ) {
        // Clicking into existing text clears the cross-page preset override
        currentProps.presetMarksRef.current = null;
      }

      if (
        transaction.docChanged ||
        transaction.selectionSet ||
        transaction.storedMarksSet
      ) {
        currentProps.onSelectionTick();
      }
    },
  });

  // Blur TipTap when user selects a floating image or table frame so Delete/Backspace removes it (not text)
  useEffect(() => {
    if ((selectedImageId || selectedTable) && editor && editor.isFocused) {
      editor.commands.blur();
    }
  }, [selectedImageId, selectedTable, editor]);

  useEffect(() => {
    if (
      editor &&
      isActive &&
      activeTableCell?.pageId !== page.id &&
      selectedTable?.pageId !== page.id
    ) {
      onActivate(pageIndex, editor);
    }
  }, [
    editor,
    isActive,
    pageIndex,
    page.id,
    activeTableCell?.pageId,
    selectedTable?.pageId,
    onActivate,
  ]);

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
    const handleEditMathEvent = (event: Event) => {
      const custom = event as CustomEvent<MathEditEventDetail>;
      if (!custom.detail) return;
      const currentProps = latestPropsRef.current;
      currentProps.onActivate(currentProps.pageIndex, editor);
      currentProps.onEditMath(currentProps.page.id, editor, custom.detail);
    };
    dom.addEventListener('ntb-edit-math', handleEditMathEvent);
    return () => {
      dom.removeEventListener('compositionend', handleCompositionEnd);
      dom.removeEventListener('ntb-edit-math', handleEditMathEvent);
    };
  }, [editor, checkAndHandleOverflow]);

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
    if (!pageChanged && syncChanged) {
      const maxPos = editor.state.doc.content.size;
      const safePos = Math.max(1, Math.min(maxPos - 1, prevSel.from));
      try {
        editor.commands.setTextSelection(safePos);
      } catch {
        // Ignore if doc changed drastically
      }
    }
  }, [editor, page.id, page.content, syncNonce]);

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

      // Carry preset formatting onto a newly opened / overflowed blank page
      const savedPreset = latestPropsRef.current.presetMarksRef.current;
      if (
        savedPreset &&
        savedPreset.length > 0 &&
        editor.state.selection.empty &&
        editor.state.selection.$from.parent.content.size === 0
      ) {
        const restored = deserializePresetMarks(savedPreset, editor.schema);
        if (restored.length > 0) {
          editor.view.dispatch(
            editor.state.tr
              .setStoredMarks(restored)
              .setMeta(presetMarksPluginKey, {action: 'sync'}),
          );
          latestPropsRef.current.onSelectionTick();
        }
      }
    });
  }, [editor, pendingFocus, page.id, onConsumeFocus]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const meta = createSearchHighlightMeta(searchQuery, activeSearchMatch, page.id);
    const tr = editor.state.tr.setMeta(searchHighlightPluginKey, meta);
    editor.view.dispatch(tr);
  }, [editor, searchQuery, activeSearchMatch, page.id, syncNonce]);

  const redactionRevealCss = useMemo(() => {
    if (revealedIds.size === 0) return '';
    return Array.from(revealedIds)
      .map((id) => {
        const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
        return `
.notebook-lined-area .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"],
.ntb-table-cell .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"],
.ntb-table-cell .ntb-redaction[data-redaction-id="${safeId}"] {
  background-color: rgba(100, 116, 139, 0.14);
  background-image: none;
  color: inherit !important;
  box-shadow: inset 0 0 0 1px rgba(100, 116, 139, 0.35);
}
.notebook-lined-area .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"] *,
.ntb-table-cell .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"] *,
.ntb-table-cell .ntb-redaction[data-redaction-id="${safeId}"] * {
  color: inherit !important;
}`;
      })
      .join('\n');
  }, [revealedIds]);

  const handlePointerDown = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      pointerDownPosRef.current = {x: event.clientX, y: event.clientY};

      // Allow selecting a below-text image by clicking an empty spot inside its bounds
      const pageEl = pageRef.current;
      if (pageEl && pageImages.some((i) => i.layer === 'below')) {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          const rect = pageEl.getBoundingClientRect();
          const rx = (event.clientX - rect.left) / rect.width;
          const ry = (event.clientY - rect.top) / rect.height;
          const belowHit = [...pageImages]
            .reverse()
            .find(
              (img) =>
                img.layer === 'below' &&
                rx >= img.x &&
                rx <= img.x + img.width &&
                ry >= img.y &&
                ry <= img.y + img.height,
            );
          if (belowHit && !hasTextAtPoint(event.clientX, event.clientY)) {
            onSelectImage(page.id, belowHit.id);
            event.preventDefault();
            return;
          }
        }
      }

      if (selectedImageId) {
        onSelectImage(page.id, null);
      }
      if (activeTableCell) {
        onFocusTableCell(null);
      }
      if (selectedTable) {
        onSelectTable(null);
      }
    },
    [
      page.id,
      pageImages,
      selectedImageId,
      onSelectImage,
      activeTableCell,
      onFocusTableCell,
      selectedTable,
      onSelectTable,
    ],
  );

  const handleEditorClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (editor) onActivate(pageIndex, editor);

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

  // Drag & drop image files onto the A5 page
  const hasFilePayload = (dt: DataTransfer | null) =>
    Boolean(dt && Array.from(dt.types).includes('Files'));

  const handleDragEnter = (event: React.DragEvent<HTMLElement>) => {
    if (!hasFilePayload(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (!hasFilePayload(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!hasFilePayload(event.dataTransfer)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragOver(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLElement>) => {
    dragDepthRef.current = 0;
    setIsDragOver(false);
    const imgFiles = extractImageFilesFromDataTransfer(event.dataTransfer);
    if (imgFiles.length === 0) return;

    event.preventDefault();
    event.stopPropagation();

    const pageEl = pageRef.current;
    let dropRatio: {x: number; y: number} | undefined;
    if (pageEl) {
      const rect = pageEl.getBoundingClientRect();
      dropRatio = {
        x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
      };
    }

    if (editor) onActivate(pageIndex, editor);
    onInsertImageFiles(page.id, imgFiles, dropRatio);
  };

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
    '--large-shift-y': `${metrics.largeShiftY}px`,
  } as React.CSSProperties;

  const spreadClass =
    spreadPosition === 'left'
      ? 'notebook-sheet-left'
      : spreadPosition === 'right'
        ? 'notebook-sheet-right'
        : '';

  return (
    <article
      ref={pageRef}
      className={`notebook-sheet ${spreadClass} ${showRedMargin ? '' : 'no-margin'} ${
        isActive && spreadPosition !== 'single' ? 'is-active-page' : ''
      } ${isDragOver ? 'is-image-drag-over' : ''}`}
      style={sheetStyle}
      onMouseDown={() => {
        if (editor) onActivate(pageIndex, editor);
      }}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {redactionRevealCss && <style>{redactionRevealCss}</style>}

      {/* Below-text floating images layer (z-index: 1) */}
      <PageImageVisuals
        images={pageImages}
        layer="below"
        selectedImageId={selectedImageId}
        previewRect={previewRect}
        getAssetUrl={getAssetUrl}
        onSelectImage={(imgId) => onSelectImage(page.id, imgId)}
        onStartMove={(e, img) => startDrag('move', e, img)}
      />

      {/* Thin top binding strip tinted with notebook cover color */}
      <div
        className={`relative z-[3] h-1 w-full shrink-0 ${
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

      {/* Bookmark ribbon button hanging from top-right edge of each page */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark(page.id);
        }}
        className={`absolute -top-0.5 right-5 z-[10] flex h-7 w-5 items-start justify-center pt-0.5 transition-transform hover:translate-y-0.5 ${
          page.bookmarked ? 'text-[#b91c1c]' : 'text-[#9ca3af] hover:text-[#b91c1c]/80'
        }`}
        title={page.bookmarked ? 'Bỏ đánh dấu trang này' : 'Đánh dấu trang này'}
        aria-label={page.bookmarked ? 'Bỏ đánh dấu trang' : 'Đánh dấu trang'}
        aria-pressed={page.bookmarked}
      >
        <Bookmark
          className="h-4 w-4 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
          fill={page.bookmarked ? '#c83e3b' : 'transparent'}
          strokeWidth={1.7}
        />
      </button>

      {/* Fixed height page header band (32px) */}
      <header
        className="relative z-[2] flex h-[32px] shrink-0 items-end justify-between gap-3 pb-1 pt-1.5"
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
                className="w-full max-w-xs rounded bg-[var(--chrome-hover)] px-1.5 py-0 text-[17px] leading-tight text-[var(--paper-ink)] outline-none ring-1 ring-[var(--accent)]/50"
                style={{fontFamily: 'var(--notebook-default-font)'}}
                aria-label="Tên quyển vở"
              />
            ) : (
              <h1
                className="cursor-text truncate text-[17px] leading-tight text-[var(--paper-ink)]"
                style={{fontFamily: 'var(--notebook-default-font)'}}
                onClick={() => setIsEditingTitle(true)}
                title="Bấm để đổi tên vở"
              >
                {notebookName}
              </h1>
            )
          ) : (
            <span
              className="block truncate text-[14px] leading-tight text-[var(--paper-header-muted)]"
              style={{fontFamily: 'var(--notebook-default-font)'}}
            >
              {notebookName}
            </span>
          )}
        </div>
        <span
          className="shrink-0 text-[12px] leading-tight text-[var(--text-muted)] tabular-nums"
          style={{fontFamily: 'var(--notebook-default-font)'}}
        >
          {todayFormatted}
        </span>
      </header>

      {/* Breathing gap above line 1 (5px) */}
      <div className="relative z-[2] h-[5px] shrink-0" aria-hidden="true" />

      {/* Fixed 30-line writing surface (810px) */}
      <div
        className="notebook-lined-area shrink-0"
        onMouseDown={handlePointerDown}
        onClick={handleEditorClick}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Fixed page footer band (24px) */}
      <footer
        className="relative z-[2] mt-auto flex h-[24px] shrink-0 items-center justify-between px-9 text-[11px] text-[var(--text-muted)] tabular-nums"
        style={{fontFamily: 'var(--ui-font)'}}
      >
        <span className="truncate opacity-75">620×877</span>
        <span className="font-medium text-[var(--text-secondary)]">
          Trang {pageIndex + 1} / {totalPages}
        </span>
      </footer>

      {/* Above-text floating images layer (z-index: 4) */}
      <PageImageVisuals
        images={pageImages}
        layer="above"
        selectedImageId={selectedImageId}
        previewRect={previewRect}
        getAssetUrl={getAssetUrl}
        onSelectImage={(imgId) => onSelectImage(page.id, imgId)}
        onStartMove={(e, img) => startDrag('move', e, img)}
      />

      {/* Free-floating editable tables layer (z-index: 6) */}
      <PageTableLayer
        tables={page.tables ?? []}
        pageId={page.id}
        pageIndex={pageIndex}
        syncNonce={syncNonce}
        activeCell={activeTableCell}
        selectedTable={selectedTable}
        revealedIds={revealedIds}
        searchQuery={searchQuery}
        activeSearchMatch={activeSearchMatch}
        presetMarksRef={presetMarksRef}
        onActivateCellEditor={onActivate}
        onFocusCell={(target) => onFocusTableCell(target)}
        onSelectTable={onSelectTable}
        onUpdateTableGeometry={onUpdateTableGeometry}
        onUpdateCellContent={onUpdateTableCellContent}
        onInsertRow={onInsertTableRow}
        onInsertCol={onInsertTableCol}
        onDeleteRow={onDeleteTableRow}
        onDeleteCol={onDeleteTableCol}
        onDeleteTable={onDeleteTable}
        onTabAppendRow={onTabAppendTableRow}
        onToggleRedactionId={onToggleRedactionId}
        onSelectionTick={onSelectionTick}
        onToast={onToast}
      />

      {/* Interactive selection box, corner handles, and layer/delete controls (always on top) */}
      {selectedImage && (
        <SelectedImageOverlay
          image={selectedImage}
          pageRef={pageRef}
          previewRect={previewRect}
          onStartDrag={startDrag}
          onToggleLayer={(imgId) => onToggleImageLayer(page.id, imgId)}
          onDelete={(imgId) => onDeleteImage(page.id, imgId)}
        />
      )}

      {/* Subtle drop cue while dragging an image file over this A5 page */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-2 z-[20] flex items-center justify-center rounded border-2 border-dashed border-[#1e3a5f]/70 bg-[#1e3a5f]/[0.06]">
          <span className="rounded-md bg-[var(--chrome-bg)] px-3.5 py-2 text-xs font-medium text-[#1e3a5f] shadow-sm">
            Thả ảnh JPG, PNG hoặc WebP vào trang này
          </span>
        </div>
      )}
    </article>
  );
};
