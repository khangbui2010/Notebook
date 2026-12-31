import type {Mark, Node as ProseMirrorNode} from '@tiptap/pm/model';
import {TextSelection} from '@tiptap/pm/state';
import {EditorContent, useEditor, type Editor, type JSONContent} from '@tiptap/react';
import {Bookmark} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getCoverOption} from '../../constants/covers';
import {createNotebookExtensions} from '../../editor/extensions';
import type {MathEditEventDetail} from '../../editor/extensions/math';
import {
  deserializePresetMarks,
  filterPresetMarks,
  presetMarksPluginKey,
  serializePresetMarks,
  type PresetMarkJson,
} from '../../editor/extensions/presetMarks';
import {
  createSearchHighlightMeta,
  searchHighlightPluginKey,
} from '../../editor/extensions/searchHighlight';
import type {SearchMatch} from '../../editor/search/notebookSearch';
import type {FlashingInsertTarget} from '../../editor/placement/smartPlacement';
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
  type NotebookPageCodeFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageMathFloat,
} from '../../types/notebook';
import {
  PageFloatLayer,
  type SelectedFloatTarget,
} from './PageFloatLayer';
import {
  PageGraphVisuals,
  SelectedGraphOverlay,
  useGraphTransformController,
} from './PageGraphLayer';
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

export interface InflowBlockContextTarget {
  kind: 'code' | 'math';
  pos: number;
  yPx: number;
  language?: string;
  code?: string;
  latex?: string;
}

export interface PendingFocusTarget {
  pageId: string;
  position: 'start' | 'end' | number;
  preventScroll?: boolean;
  restorePresetMarks?: boolean;
  presetMarks?: PresetMarkJson[] | null;
}

export interface PendingFlashTarget {
  pageId: string;
  blockId: string;
  nonce: number;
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
  pendingFlash: PendingFlashTarget | null;
  searchQuery: string;
  activeSearchMatch: SearchMatch | null;
  presetMarksRef: React.MutableRefObject<PresetMarkJson[] | null>;
  getExistingBlockIds: () => Set<string>;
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
  onConsumeFlash: () => void;
  onOpenEditorContextMenu: (
    pageId: string,
    editor: Editor,
    clientX: number,
    clientY: number,
    inflowBlock?: InflowBlockContextTarget,
  ) => void;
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
  selectedGraphId: string | null;
  onSelectGraph: (pageId: string, graphId: string | null) => void;
  onEditGraph: (pageId: string, graph: NotebookPageGraph) => void;
  onUpdateGraphGeometry: (
    pageId: string,
    graphId: string,
    next: Pick<NotebookPageGraph, 'x' | 'y' | 'width' | 'height'>,
  ) => void;
  onToggleGraphLayer: (pageId: string, graphId: string) => void;
  onDeleteGraph: (pageId: string, graphId: string) => void;
  selectedFloat: SelectedFloatTarget | null;
  onSelectFloat: (target: SelectedFloatTarget | null) => void;
  onUpdateFloatGeometry: (
    pageId: string,
    floatId: string,
    next: {x: number; y: number; width: number},
  ) => void;
  onUpdateCodeFloat: (
    pageId: string,
    floatId: string,
    patch: Partial<Pick<NotebookPageCodeFloat, 'code' | 'language'>>,
    coalesceKey?: string,
  ) => void;
  onEditMathFloat: (pageId: string, fl: NotebookPageMathFloat) => void;
  onDockFloatToFlow: (pageId: string, floatId: string) => void;
  onDeleteFloat: (pageId: string, floatId: string) => void;
  flashingInsert?: FlashingInsertTarget | null;
  pendingCodeFocus?: {pageId: string; floatId: string; nonce: number} | null;
  onToast: (message: string) => void;
}

export interface BaselineMetrics {
  baselineY: number;
  largeShiftY: number;
}

export function measureBaselineMetrics(lineHeight: number): BaselineMetrics {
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

export function buildRedactionRevealCss(
  revealedIds: Set<string>,
  scopePrefix = '',
): string {
  if (revealedIds.size === 0) return '';
  const prefix = scopePrefix ? `${scopePrefix} ` : '';
  return Array.from(revealedIds)
    .map((id) => {
      const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
      return `
${prefix}.notebook-lined-area .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"],
${prefix}.ntb-table-cell .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"],
${prefix}.ntb-table-cell .ntb-redaction[data-redaction-id="${safeId}"] {
  background-color: rgba(100, 116, 139, 0.14);
  background-image: none;
  color: inherit !important;
  box-shadow: inset 0 0 0 1px rgba(100, 116, 139, 0.35);
}
${prefix}.notebook-lined-area .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"] *,
${prefix}.ntb-table-cell .ProseMirror .ntb-redaction[data-redaction-id="${safeId}"] *,
${prefix}.ntb-table-cell .ntb-redaction[data-redaction-id="${safeId}"] * {
  color: inherit !important;
}`;
    })
    .join('\n');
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

const PROVISIONAL_BLANK_LINES_META = 'ntbProvisionalBlankLines';

interface ProvisionalBlankLinesState {
  preDoc: ProseMirrorNode;
  insertedDoc: ProseMirrorNode;
  insertedFrom: number;
  targetPos: number;
}

interface PointerDownBlankCandidate {
  targetLineIndex: number;
  preMarks: PresetMarkJson[];
}

function measureContentMetricsInLinedArea(
  linedAreaEl: HTMLElement,
  proseMirrorEl: HTMLElement,
): {scaleY: number; flowHeightPx: number; visualBottomPx: number; usedLines: number} {
  const linedRect = linedAreaEl.getBoundingClientRect();
  const scaleY = linedRect.height > 0 ? linedRect.height / A5_CONTENT_HEIGHT_PX : 1;

  let flowHeightPx = 0;
  let visualBottomPx = 0;

  for (const child of Array.from(proseMirrorEl.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const style = window.getComputedStyle(child);
    const mt = Number.parseFloat(style.marginTop) || 0;
    const mb = Number.parseFloat(style.marginBottom) || 0;
    flowHeightPx += child.offsetHeight + mt + mb;
    const childBottom = (child.getBoundingClientRect().bottom - linedRect.top) / scaleY;
    if (childBottom > visualBottomPx) visualBottomPx = childBottom;
  }

  const usedLines = Math.max(
    1,
    Math.ceil((flowHeightPx - 1) / A5_LINE_HEIGHT_PX),
  );

  return {scaleY, flowHeightPx, visualBottomPx, usedLines};
}

function isInteractiveEditorTarget(target: HTMLElement | null): boolean {
  if (!target) return false;
  return Boolean(
    target.closest(
      '.ntb-redaction, .ntb-math-inline, .ntb-math-block, .ntb-code-block-outer, .ntb-code-block, .cm-editor, pre, button, input, select, textarea, a',
    ),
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
  pendingFlash,
  searchQuery,
  activeSearchMatch,
  presetMarksRef,
  getExistingBlockIds,
  getAssetUrl,
  onSelectImage,
  onInsertImageFiles,
  onUpdateImageGeometry,
  onToggleImageLayer,
  onDeleteImage,
  onConsumeFocus,
  onConsumeFlash,
  onOpenEditorContextMenu,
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
  selectedGraphId,
  onSelectGraph,
  onEditGraph,
  onUpdateGraphGeometry,
  onToggleGraphLayer,
  onDeleteGraph,
  selectedFloat,
  onSelectFloat,
  onUpdateFloatGeometry,
  onUpdateCodeFloat,
  onEditMathFloat,
  onDockFloatToFlow,
  onDeleteFloat,
  flashingInsert = null,
  pendingCodeFocus = null,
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
  const linedAreaRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const pointerDownPosRef = useRef<{x: number; y: number} | null>(null);
  const isPointerDownInEditorRef = useRef(false);
  const selectedBelowImageOnDownRef = useRef(false);
  const pointerDownBlankCandidateRef = useRef<PointerDownBlankCandidate | null>(null);
  const provisionalRef = useRef<ProvisionalBlankLinesState | null>(null);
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

  const pageGraphs = page.graphs ?? [];
  const selectedGraph = useMemo(
    () => pageGraphs.find((g) => g.id === selectedGraphId) ?? null,
    [pageGraphs, selectedGraphId],
  );

  const {previewRect, startDrag} = useImageTransformController(pageRef, (imageId, next) => {
    onUpdateImageGeometry(page.id, imageId, next);
  });

  const {previewRect: graphPreviewRect, startDrag: startGraphDrag} = useGraphTransformController(
    pageRef,
    (graphId, next) => {
      onUpdateGraphGeometry(page.id, graphId, next);
    },
  );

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
  const getExistingBlockIdsRef = useRef(getExistingBlockIds);
  getExistingBlockIdsRef.current = getExistingBlockIds;
  const extensions = useMemo(
    () =>
      createNotebookExtensions({
        getExistingBlockIds: () => getExistingBlockIdsRef.current(),
      }),
    [],
  );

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

  const revertProvisionalBlankLines = useCallback(
    (ed: Editor, nextCursorPos?: number, clearPresetOnText = true) => {
      const prov = provisionalRef.current;
      if (!prov || ed.isDestroyed || ed.view.composing) return;
      provisionalRef.current = null;

      // Only revert if user never altered the provisional doc
      if (!ed.state.doc.eq(prov.insertedDoc)) return;

      const currentMarks =
        ed.state.selection.empty && ed.state.storedMarks !== null
          ? filterPresetMarks(ed.state.storedMarks)
          : null;

      const tr = ed.state.tr;
      tr.replaceWith(0, tr.doc.content.size, prov.preDoc.content);

      const maxPos = Math.max(1, tr.doc.content.size - 1);
      const rawPos = nextCursorPos !== undefined ? nextCursorPos : maxPos;
      const safePos = Math.max(1, Math.min(maxPos, rawPos));
      tr.setSelection(TextSelection.create(tr.doc, safePos));

      const landingEmpty = tr.selection.$from.parent.content.size === 0;
      if (landingEmpty && currentMarks !== null) {
        tr.setStoredMarks(currentMarks);
        tr.setMeta(presetMarksPluginKey, {action: 'sync'});
      } else if (!landingEmpty && clearPresetOnText) {
        tr.setMeta(presetMarksPluginKey, {action: 'clear'});
        latestPropsRef.current.presetMarksRef.current = null;
      }

      tr.setMeta(PROVISIONAL_BLANK_LINES_META, 'revert');
      ed.view.dispatch(tr);
    },
    [],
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
    onBlur: ({editor: ed, event}) => {
      const prov = provisionalRef.current;
      if (!prov) return;

      const related = event.relatedTarget as HTMLElement | null;
      const isRibbonControl =
        Boolean(related) &&
        ((Boolean(related!.closest('header')) && !pageRef.current?.contains(related)) ||
          Boolean(related!.closest('[role="dialog"]')));
      if (isRibbonControl) return;

      queueMicrotask(() => {
        if (ed.isDestroyed || ed.view.composing || ed.isFocused) return;
        if (provisionalRef.current !== prov) return;
        revertProvisionalBlankLines(ed);
      });
    },
    onUpdate: ({editor: ed, transaction}) => {
      const provMeta = transaction.getMeta(PROVISIONAL_BLANK_LINES_META);
      if (provMeta === 'insert' || provMeta === 'revert') {
        return;
      }
      if (transaction.getMeta('ntbBlockIdAssign')) {
        return;
      }

      if (ed.view.composing) {
        pendingImeUpdateRef.current = true;
        return;
      }

      const prov = provisionalRef.current;
      if (prov) {
        if (ed.state.doc.eq(prov.insertedDoc)) {
          return;
        }
        // User actually typed / edited on the provisional blank line: commit so Ctrl+Z undoes lines + text together
        provisionalRef.current = null;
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
      const provMeta = transaction.getMeta(PROVISIONAL_BLANK_LINES_META);

      if (transaction.storedMarksSet && ed.state.selection.empty) {
        currentProps.presetMarksRef.current =
          ed.state.storedMarks !== null
            ? serializePresetMarks(ed.state.storedMarks)
            : null;
      } else if (
        !provMeta &&
        !pointerDownBlankCandidateRef.current &&
        !transaction.docChanged &&
        transaction.selectionSet &&
        !transaction.storedMarksSet &&
        !transaction.getMeta(presetMarksPluginKey) &&
        ed.state.selection.$from.parent.content.size > 0
      ) {
        // Clicking into existing text clears the cross-page preset override
        currentProps.presetMarksRef.current = null;
      }

      // If cursor moved away from provisional blank lines via keyboard/focus (not mid mouse-drag), revert them cleanly
      const prov = provisionalRef.current;
      if (
        prov &&
        !provMeta &&
        !isPointerDownInEditorRef.current &&
        !transaction.docChanged &&
        transaction.selectionSet &&
        (!ed.state.selection.empty || ed.state.selection.from !== prov.targetPos)
      ) {
        const nextPos = ed.state.selection.from;
        queueMicrotask(() => {
          if (ed.isDestroyed || ed.view.composing || isPointerDownInEditorRef.current) return;
          if (provisionalRef.current !== prov) return;
          if (ed.state.selection.empty && ed.state.selection.from === prov.targetPos) return;
          revertProvisionalBlankLines(ed, nextPos);
        });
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
          const prov = provisionalRef.current;
          if (prov) {
            if (editor.state.doc.eq(prov.insertedDoc)) {
              latestPropsRef.current.onSelectionTick();
              return;
            }
            provisionalRef.current = null;
          }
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
    const handleWindowPointerUp = () => {
      isPointerDownInEditorRef.current = false;
      window.setTimeout(() => {
        if (!isPointerDownInEditorRef.current) {
          pointerDownBlankCandidateRef.current = null;
        }
      }, 0);
    };
    dom.addEventListener('compositionend', handleCompositionEnd);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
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
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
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
    provisionalRef.current = null;
    pointerDownBlankCandidateRef.current = null;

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
    const preventScroll = Boolean(pendingFocus.preventScroll);
    const shouldForcePreset = Boolean(pendingFocus.restorePresetMarks);
    const capturedPreset =
      pendingFocus.presetMarks !== undefined
        ? pendingFocus.presetMarks
        : latestPropsRef.current.presetMarksRef.current;
    onConsumeFocus();

    window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      if (target === 'start' || target === 'end') {
        editor.commands.focus(target, {scrollIntoView: !preventScroll});
      } else {
        const maxPos = editor.state.doc.content.size;
        const safePos = Math.max(1, Math.min(maxPos - 1, target));
        editor
          .chain()
          .setTextSelection(safePos)
          .focus(undefined, {scrollIntoView: !preventScroll})
          .run();
      }

      if (shouldForcePreset && editor.state.selection.empty) {
        if (capturedPreset !== null) {
          const restored = deserializePresetMarks(capturedPreset, editor.schema);
          latestPropsRef.current.presetMarksRef.current = capturedPreset;
          editor.view.dispatch(
            editor.state.tr
              .setStoredMarks(restored)
              .setMeta(presetMarksPluginKey, {action: 'sync'}),
          );
          latestPropsRef.current.onSelectionTick();
        }
        return;
      }

      // Carry preset formatting onto a newly opened / overflowed blank page
      const savedPreset = capturedPreset;
      if (
        savedPreset &&
        savedPreset.length > 0 &&
        editor.state.selection.empty &&
        editor.state.selection.$from.parent.content.size === 0
      ) {
        const restored = deserializePresetMarks(savedPreset, editor.schema);
        if (restored.length > 0) {
          latestPropsRef.current.presetMarksRef.current = savedPreset;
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

  useEffect(() => {
    if (!editor || !pendingFlash || pendingFlash.pageId !== page.id) return;
    const targetBlockId = pendingFlash.blockId;
    onConsumeFlash();

    let cleanupTimer: number | null = null;
    const raf = window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      const dom = editor.view.dom as HTMLElement;
      const el = dom.querySelector<HTMLElement>(
        `[data-block-id="${CSS.escape(targetBlockId)}"]`,
      );
      if (!el) return;
      el.scrollIntoView({block: 'center', behavior: 'smooth'});
      el.classList.remove('ntb-toc-flash');
      void el.offsetWidth; // Force reflow so repeated jumps re-trigger the pulse
      el.classList.add('ntb-toc-flash');
      cleanupTimer = window.setTimeout(() => {
        el.classList.remove('ntb-toc-flash');
      }, 1600);
    });

    return () => {
      window.cancelAnimationFrame(raf);
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer);
    };
  }, [editor, pendingFlash, page.id, onConsumeFlash]);

  const redactionRevealCss = useMemo(
    () => buildRedactionRevealCss(revealedIds),
    [revealedIds],
  );

  const handlePointerDown = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      pointerDownPosRef.current = {x: event.clientX, y: event.clientY};
      isPointerDownInEditorRef.current = true;
      selectedBelowImageOnDownRef.current = false;
      pointerDownBlankCandidateRef.current = null;

      // Allow selecting a below-text image or graph by clicking an empty spot inside its bounds
      const pageEl = pageRef.current;
      if (
        pageEl &&
        (pageImages.some((i) => i.layer === 'below') ||
          pageGraphs.some((g) => g.layer === 'below'))
      ) {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          const rect = pageEl.getBoundingClientRect();
          const rx = (event.clientX - rect.left) / rect.width;
          const ry = (event.clientY - rect.top) / rect.height;
          if (!hasTextAtPoint(event.clientX, event.clientY)) {
            const belowGraphHit = [...pageGraphs]
              .reverse()
              .find(
                (g) =>
                  g.layer === 'below' &&
                  rx >= g.x &&
                  rx <= g.x + g.width &&
                  ry >= g.y &&
                  ry <= g.y + g.height,
              );
            if (belowGraphHit) {
              selectedBelowImageOnDownRef.current = true;
              isPointerDownInEditorRef.current = false;
              onSelectGraph(page.id, belowGraphHit.id);
              event.preventDefault();
              return;
            }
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
            if (belowHit) {
              selectedBelowImageOnDownRef.current = true;
              isPointerDownInEditorRef.current = false;
              onSelectImage(page.id, belowHit.id);
              event.preventDefault();
              return;
            }
          }
        }
      }

      // Snapshot active ribbon formatting before ProseMirror snaps a blank-line click into existing text
      if (
        event.button === 0 &&
        editor &&
        !editor.isDestroyed &&
        !editor.view.composing &&
        linedAreaRef.current &&
        !isInteractiveEditorTarget(event.target as HTMLElement | null)
      ) {
        const linedEl = linedAreaRef.current;
        const linedRect = linedEl.getBoundingClientRect();
        if (linedRect.height > 0) {
          const scaleY = linedRect.height / A5_CONTENT_HEIGHT_PX;
          const clickY = (event.clientY - linedRect.top) / scaleY;
          const targetLineIndex = Math.max(
            0,
            Math.min(A5_LINES_PER_PAGE - 1, Math.floor(clickY / A5_LINE_HEIGHT_PX)),
          );

          // Measure against preDoc when a provisional blank-line block is currently showing
          const prov = provisionalRef.current;
          const {flowHeightPx, visualBottomPx} = measureContentMetricsInLinedArea(
            linedEl,
            editor.view.dom as HTMLElement,
          );
          const safeThreshold = prov
            ? 0 // Re-evaluated precisely after reverting provisional lines in handleEditorClick
            : Math.max(flowHeightPx, visualBottomPx);

          if (clickY >= safeThreshold && !hasTextAtPoint(event.clientX, event.clientY)) {
            const savedPreset = latestPropsRef.current.presetMarksRef.current;
            const activeMarks: readonly Mark[] =
              savedPreset !== null
                ? deserializePresetMarks(savedPreset, editor.schema)
                : editor.state.selection.empty && editor.state.storedMarks !== null
                  ? filterPresetMarks(editor.state.storedMarks)
                  : filterPresetMarks(editor.state.selection.$from.marks());

            pointerDownBlankCandidateRef.current = {
              targetLineIndex,
              preMarks: serializePresetMarks(activeMarks),
            };
          }
        }
      }

      if (selectedImageId) {
        onSelectImage(page.id, null);
      }
      if (selectedGraphId) {
        onSelectGraph(page.id, null);
      }
      if (selectedFloat) {
        onSelectFloat(null);
      }
      if (activeTableCell) {
        onFocusTableCell(null);
      }
      if (selectedTable) {
        onSelectTable(null);
      }
    },
    [
      editor,
      page.id,
      pageImages,
      pageGraphs,
      selectedImageId,
      selectedGraphId,
      selectedFloat,
      onSelectImage,
      onSelectGraph,
      onSelectFloat,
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
      const blankCandidate = pointerDownBlankCandidateRef.current;
      pointerDownBlankCandidateRef.current = null;
      isPointerDownInEditorRef.current = false;

      if (selectedBelowImageOnDownRef.current) {
        selectedBelowImageOnDownRef.current = false;
        return;
      }

      if (start) {
        const dist = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        if (dist > 5) return;
      }

      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;

      const target = event.target as HTMLElement | null;
      const redactionEl = target?.closest('.ntb-redaction') as HTMLElement | null;
      if (redactionEl) {
        const id = redactionEl.getAttribute('data-redaction-id');
        if (id) onToggleRedactionId(id);
        return;
      }

      if (
        !editor ||
        editor.isDestroyed ||
        editor.view.composing ||
        !linedAreaRef.current ||
        isInteractiveEditorTarget(target)
      ) {
        return;
      }

      // If previous provisional blank lines are active, revert them cleanly before measuring the new click
      const existingProv = provisionalRef.current;
      if (existingProv) {
        // Compute clicked position in the current DOM first so clicks into existing text land accurately
        const clickCoords = editor.view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });
        revertProvisionalBlankLines(editor, clickCoords?.pos, true);
      }

      const linedEl = linedAreaRef.current;
      const proseMirrorEl = editor.view.dom as HTMLElement;
      const {scaleY, flowHeightPx, visualBottomPx, usedLines} =
        measureContentMetricsInLinedArea(linedEl, proseMirrorEl);
      const linedRect = linedEl.getBoundingClientRect();
      const clickY = (event.clientY - linedRect.top) / scaleY;
      const safeThreshold = Math.max(flowHeightPx, visualBottomPx);

      if (clickY < safeThreshold || hasTextAtPoint(event.clientX, event.clientY)) {
        return;
      }

      const targetLineIndex = Math.max(
        0,
        Math.min(A5_LINES_PER_PAGE - 1, Math.floor(clickY / A5_LINE_HEIGHT_PX)),
      );
      const maxInsertable = Math.max(0, A5_LINES_PER_PAGE - usedLines);
      let insertCount = Math.min(maxInsertable, targetLineIndex - usedLines + 1);

      // Final height guard so inserting blank lines never overflows past line 30 (810px)
      while (
        insertCount > 0 &&
        flowHeightPx + insertCount * A5_LINE_HEIGHT_PX > A5_CONTENT_HEIGHT_PX + 1
      ) {
        insertCount -= 1;
      }

      if (insertCount <= 0) return;

      const paragraphType = editor.schema.nodes.paragraph;
      if (!paragraphType) return;

      const preDoc = editor.state.doc;
      const insertPos = preDoc.content.size;
      const blankNodes: ProseMirrorNode[] = [];
      for (let i = 0; i < insertCount; i += 1) {
        blankNodes.push(paragraphType.create({indent: 0}));
      }

      const activeMarks: readonly Mark[] = blankCandidate
        ? deserializePresetMarks(blankCandidate.preMarks, editor.schema)
        : latestPropsRef.current.presetMarksRef.current !== null
          ? deserializePresetMarks(
              latestPropsRef.current.presetMarksRef.current,
              editor.schema,
            )
          : editor.state.selection.empty && editor.state.storedMarks !== null
            ? filterPresetMarks(editor.state.storedMarks)
            : filterPresetMarks(editor.state.selection.$from.marks());

      const tr = editor.state.tr;
      tr.insert(insertPos, blankNodes);
      const targetPos = Math.max(1, tr.doc.content.size - 1);
      tr.setSelection(TextSelection.create(tr.doc, targetPos));
      tr.setStoredMarks(activeMarks);
      tr.setMeta(presetMarksPluginKey, {action: 'sync'});
      tr.setMeta(PROVISIONAL_BLANK_LINES_META, 'insert');

      latestPropsRef.current.presetMarksRef.current =
        activeMarks.length > 0 ? serializePresetMarks(activeMarks) : null;

      provisionalRef.current = {
        preDoc,
        insertedDoc: tr.doc,
        insertedFrom: insertPos,
        targetPos,
      };

      editor.view.dispatch(tr);
      editor.view.focus();
      latestPropsRef.current.onSelectionTick();
    },
    [editor, onActivate, pageIndex, onToggleRedactionId, revertProvisionalBlankLines],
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
      data-page-id={page.id}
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

      {/* Below-text floating graphs layer (z-index: 1) */}
      <PageGraphVisuals
        graphs={pageGraphs}
        layer="below"
        previewRect={graphPreviewRect}
        onSelectGraph={(graphId) => onSelectGraph(page.id, graphId)}
        onEditGraph={(graph) => onEditGraph(page.id, graph)}
        onStartMove={(e, graph) => startGraphDrag('move', e, graph)}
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
        ref={linedAreaRef}
        className="notebook-lined-area shrink-0"
        onMouseDown={handlePointerDown}
        onClick={handleEditorClick}
        onContextMenu={(e) => {
          if (!editor || editor.isDestroyed) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('.ntb-table-wrap, .ntb-float-block, button, input, select, textarea')) return;
          e.preventDefault();
          onActivate(pageIndex, editor);

          let inflowBlock: InflowBlockContextTarget | undefined;
          const blockEl = target?.closest('.ntb-code-block-outer, .ntb-math-block') as HTMLElement | null;
          if (blockEl && linedAreaRef.current) {
            try {
              const rawPos = editor.view.posAtDOM(blockEl, 0);
              const $pos = editor.state.doc.resolve(Math.max(0, Math.min(editor.state.doc.content.size, rawPos)));
              let nodePos: number | null = null;
              let nodeObj: ProseMirrorNode | null = null;
              for (let d = $pos.depth; d >= 0; d -= 1) {
                const candidate = d === 0 ? null : $pos.node(d);
                if (candidate && (candidate.type.name === 'codeBlock' || candidate.type.name === 'mathBlock')) {
                  nodePos = $pos.before(d);
                  nodeObj = candidate;
                  break;
                }
              }
              if (!nodeObj) {
                const after = $pos.nodeAfter;
                const before = $pos.nodeBefore;
                if (after && (after.type.name === 'codeBlock' || after.type.name === 'mathBlock')) {
                  nodePos = $pos.pos;
                  nodeObj = after;
                } else if (before && (before.type.name === 'codeBlock' || before.type.name === 'mathBlock')) {
                  nodePos = $pos.pos - before.nodeSize;
                  nodeObj = before;
                }
              }
              if (nodeObj && nodePos !== null) {
                const linedRect = linedAreaRef.current.getBoundingClientRect();
                const scaleY = linedRect.height > 0 ? linedRect.height / A5_CONTENT_HEIGHT_PX : 1;
                const blockRect = blockEl.getBoundingClientRect();
                const rawY = (blockRect.top - linedRect.top) / scaleY;
                const yPx = Math.max(0, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX);
                if (nodeObj.type.name === 'codeBlock') {
                  inflowBlock = {
                    kind: 'code',
                    pos: nodePos,
                    yPx,
                    language: String(nodeObj.attrs.language ?? 'plaintext'),
                    code: nodeObj.textContent,
                  };
                } else if (nodeObj.type.name === 'mathBlock') {
                  inflowBlock = {
                    kind: 'math',
                    pos: nodePos,
                    yPx,
                    latex: String(nodeObj.attrs.latex ?? ''),
                  };
                }
              }
            } catch {
              // Ignore DOM-to-pos errors safely
            }
          }

          onOpenEditorContextMenu(page.id, editor, e.clientX, e.clientY, inflowBlock);
        }}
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

      {/* Above-text floating graphs layer (z-index: 5) */}
      <PageGraphVisuals
        graphs={pageGraphs}
        layer="above"
        previewRect={graphPreviewRect}
        onSelectGraph={(graphId) => onSelectGraph(page.id, graphId)}
        onEditGraph={(graph) => onEditGraph(page.id, graph)}
        onStartMove={(e, graph) => startGraphDrag('move', e, graph)}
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
        flashingTableId={
          flashingInsert &&
          flashingInsert.kind === 'table' &&
          flashingInsert.pageId === page.id
            ? flashingInsert.itemId
            : null
        }
        onToast={onToast}
      />

      {/* Free-floating code & display math blocks layer (z-index: 7) */}
      <PageFloatLayer
        pageId={page.id}
        floats={page.floats ?? []}
        selectedFloat={selectedFloat}
        searchQuery={searchQuery}
        onSelectFloat={onSelectFloat}
        onUpdateFloatGeometry={onUpdateFloatGeometry}
        onUpdateCodeFloat={onUpdateCodeFloat}
        onEditMathFloat={onEditMathFloat}
        onDockFloatToFlow={onDockFloatToFlow}
        onDeleteFloat={onDeleteFloat}
        flashingFloatId={
          flashingInsert &&
          (flashingInsert.kind === 'code' || flashingInsert.kind === 'math') &&
          flashingInsert.pageId === page.id
            ? flashingInsert.itemId
            : null
        }
        focusCodeFloat={
          pendingCodeFocus && pendingCodeFocus.pageId === page.id
            ? {floatId: pendingCodeFocus.floatId, nonce: pendingCodeFocus.nonce}
            : null
        }
      />

      {/* Interactive selection box, corner handles, and layer/delete controls (always on top) */}
      {selectedImage && (
        <SelectedImageOverlay
          image={selectedImage}
          pageRef={pageRef}
          previewRect={previewRect}
          flashing={Boolean(
            flashingInsert &&
              flashingInsert.kind === 'image' &&
              flashingInsert.pageId === page.id &&
              flashingInsert.itemId === selectedImage.id,
          )}
          onStartDrag={startDrag}
          onToggleLayer={(imgId) => onToggleImageLayer(page.id, imgId)}
          onDelete={(imgId) => onDeleteImage(page.id, imgId)}
        />
      )}

      {/* Interactive selection box for floating graphs (z-index: 13) */}
      {selectedGraph && (
        <SelectedGraphOverlay
          graph={selectedGraph}
          previewRect={graphPreviewRect}
          flashing={Boolean(
            flashingInsert &&
              flashingInsert.kind === 'graph' &&
              flashingInsert.pageId === page.id &&
              flashingInsert.itemId === selectedGraph.id,
          )}
          onStartDrag={startGraphDrag}
          onEdit={(graph) => onEditGraph(page.id, graph)}
          onToggleLayer={(graphId) => onToggleGraphLayer(page.id, graphId)}
          onDelete={(graphId) => onDeleteGraph(page.id, graphId)}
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
