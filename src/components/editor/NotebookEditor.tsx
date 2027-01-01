import type {Mark, Node as ProseMirrorNode} from '@tiptap/pm/model';
import {TextSelection} from '@tiptap/pm/state';
import {EditorContent, useEditor, type Editor, type JSONContent} from '@tiptap/react';
import {Bookmark, Eye, EyeOff, Plus, Unlink, X} from 'lucide-react';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {getCoverOption} from '../../constants/covers';
import {createNotebookExtensions} from '../../editor/extensions';
import type {MathContextMenuEventDetail, MathEditEventDetail} from '../../editor/extensions/math';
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
  splitDocIntoA5PagesWithSplits,
} from '../../editor/pagination/overflowEngine';
import {extractImageFilesFromDataTransfer} from '../../services/images/imageProcessor';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  A5_PAGE_HEIGHT_PX,
  createBlockId,
  createEmptyContent,
  type CornellBlockAttachment,
  type NotebookPage,
  type NotebookPageCodeFloat,
  type NotebookPageCornell,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageMathFloat,
  type NotebookPaperStyle,
} from '../../types/notebook';
import {
  CORNELL_GEOMETRY,
  getPaperWritingHeightPx,
} from '../../utils/paperStyles';
import {
  collectPageCornellBlockRects,
  computeCornellPairAttachment,
  createCornellPairCue,
  findCueToExtendOnSplit,
  findOverlappingCue,
  getCornellPairAdjacencyFlags,
  getCuePairId,
  isCornellBlockEmpty,
  isCueAnswerHidden,
  layoutCornellPairs,
  ratioBlockToCornellWaRect,
  relinkCornellCue,
  resolveCornellBlocksAndPairs,
  resolveCornellCueRanges,
  setAllCueAnswersHidden,
  setCueEndBlock,
  shouldClearExplicitEndBlock,
  toggleCueAnswerHiddenById,
  unlinkCornellCue,
  type CornellMidSplitContinuation,
  type CornellPairBlockBounds,
} from '../../utils/cornellPairs';
import type {TableSelectionRange} from '../../utils/tableOps';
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
    next: Pick<NotebookPageImage, 'x' | 'y' | 'width' | 'height'> & CornellBlockAttachment,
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
  onMathContextMenu?: (
    pageId: string,
    editor: Editor,
    detail: MathContextMenuEventDetail,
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
    midSplits?: CornellMidSplitContinuation[],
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
    next: {x: number; y: number; colWidths: number[]; rowLines?: number[]; rowHeights?: number[]} & CornellBlockAttachment,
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
    next: Pick<NotebookPageGraph, 'x' | 'y' | 'width' | 'height'> & CornellBlockAttachment,
  ) => void;
  onToggleGraphLayer: (pageId: string, graphId: string) => void;
  onDeleteGraph: (pageId: string, graphId: string) => void;
  selectedFloat: SelectedFloatTarget | null;
  onSelectFloat: (target: SelectedFloatTarget | null) => void;
  onUpdateFloatGeometry: (
    pageId: string,
    floatId: string,
    next: {x: number; y: number; width: number} & CornellBlockAttachment,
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
  paperStyle?: NotebookPaperStyle;
  onUpdateCornell?: (
    pageId: string,
    patch: Partial<NotebookPageCornell>,
    coalesceKey?: string,
  ) => void;
  onToggleCornellNotesHidden?: (pageId: string) => void;
  pendingCueFocus?: {pageId: string; cueId: string; nonce: number} | null;
  tableCellSelection?: TableSelectionRange | null;
  onSelectTableCellRange?: (
    target: {pageId: string; tableId: string; range: TableSelectionRange} | null,
  ) => void;
  onTableContextAction?: (
    action: 'merge' | 'split' | 'toggleHeaderRow' | 'distributeCols',
    pageId: string,
    tableId: string,
  ) => void;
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
  onMathContextMenu,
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
  paperStyle = 'lined',
  onUpdateCornell,
  onToggleCornellNotesHidden,
  pendingCueFocus = null,
  tableCellSelection = null,
  onSelectTableCellRange,
  onTableContextAction,
  onToast,
}) => {
  const isCornell = paperStyle === 'cornell';
  const isBlankPaper = paperStyle === 'blank';
  const writingHeightPx = getPaperWritingHeightPx(paperStyle);
  const writingLinesCount = isCornell ? CORNELL_GEOMETRY.bodyLines : A5_LINES_PER_PAGE;
  const [cueBounds, setCueBounds] = useState<Map<string, CornellPairBlockBounds>>(() => new Map());
  const [cueHeights, setCueHeights] = useState<Map<string, number>>(() => new Map());
  const [cueHeaderHeight, setCueHeaderHeight] = useState(27);
  const [orphanTrayHeight, setOrphanTrayHeight] = useState(0);
  const [activeCueAnchorId, setActiveCueAnchorId] = useState<string | null>(null);
  const [cursorPairKey, setCursorPairKey] = useState<string | null>(null);
  const [hoveredNotesPairKey, setHoveredNotesPairKey] = useState<string | null>(null);
  const [hoveredNotesBlockIdx, setHoveredNotesBlockIdx] = useState<number | null>(null);
  const [cursorNotesBlockIdx, setCursorNotesBlockIdx] = useState<number | null>(null);
  const [uncuedNoteBlocks, setUncuedNoteBlocks] = useState<
    Array<{index: number; nodePos: number; topPx: number; bottomPx: number}>
  >([]);
  const [relinkingCueId, setRelinkingCueId] = useState<string | null>(null);
  const [resizePreview, setResizePreview] = useState<{cueId: string; bottomPx: number} | null>(null);
  const cueFocusIdRef = useRef<string | null>(null);
  const cueHeaderRef = useRef<HTMLDivElement | null>(null);
  const orphanTrayRef = useRef<HTMLDivElement | null>(null);
  const cueCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [cueMeasureTick, setCueMeasureTick] = useState(0);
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

  const placedCornellPairsRef = useRef<ReturnType<typeof layoutCornellPairs>['placed']>([]);
  const maskedIdsRef = useRef<{
    images: Set<string>;
    graphs: Set<string>;
    tables: Set<string>;
    floats: Set<string>;
  }>({images: new Set(), graphs: new Set(), tables: new Set(), floats: new Set()});

  const {previewRect, startDrag} = useImageTransformController(pageRef, (imageId, next) => {
    const attachment = isCornell
      ? computeCornellPairAttachment(
          ratioBlockToCornellWaRect('image', {id: imageId, ...next}),
          placedCornellPairsRef.current,
        )
      : {};
    onUpdateImageGeometry(page.id, imageId, {...next, ...attachment});
  });

  const {previewRect: graphPreviewRect, startDrag: startGraphDrag} = useGraphTransformController(
    pageRef,
    (graphId, next) => {
      const attachment = isCornell
        ? computeCornellPairAttachment(
            ratioBlockToCornellWaRect('graph', {id: graphId, ...next}),
            placedCornellPairsRef.current,
          )
        : {};
      onUpdateGraphGeometry(page.id, graphId, {...next, ...attachment});
    },
  );

  const handleCommitTableGeometry = useCallback(
    (
      targetPageId: string,
      tableId: string,
      next: {x: number; y: number; colWidths: number[]; rowLines?: number[]; rowHeights?: number[]},
    ) => {
      if (!isCornell) {
        onUpdateTableGeometry(targetPageId, tableId, next);
        return;
      }
      const domEl = pageRef.current?.querySelector(`[data-table-id="${tableId}"]`) as HTMLElement | null;
      const tbl = (page.tables ?? []).find((t) => t.id === tableId);
      const width = next.colWidths.reduce((s, w) => s + w, 0);
      const height =
        next.rowLines?.reduce((s, n) => s + n * A5_LINE_HEIGHT_PX, 0) ||
        next.rowHeights?.reduce((s, h) => s + h, 0) ||
        domEl?.offsetHeight ||
        Math.max(1, tbl?.rows.length ?? 2) * A5_LINE_HEIGHT_PX;
      const attachment = computeCornellPairAttachment(
        {x: next.x, y: next.y, width, height},
        placedCornellPairsRef.current,
      );
      onUpdateTableGeometry(targetPageId, tableId, {...next, ...attachment});
    },
    [isCornell, onUpdateTableGeometry, page.tables],
  );

  const handleCommitFloatGeometry = useCallback(
    (targetPageId: string, floatId: string, next: {x: number; y: number; width: number}) => {
      if (!isCornell) {
        onUpdateFloatGeometry(targetPageId, floatId, next);
        return;
      }
      const domEl = pageRef.current?.querySelector(`[data-float-id="${floatId}"]`) as HTMLElement | null;
      const fl = (page.floats ?? []).find((f) => f.id === floatId);
      const estH =
        fl?.kind === 'code'
          ? Math.max(3, Math.ceil((48 + Math.max(1, fl.code.split('\n').length) * 21) / A5_LINE_HEIGHT_PX)) *
            A5_LINE_HEIGHT_PX
          : A5_LINE_HEIGHT_PX * 2;
      const height = domEl?.offsetHeight || estH;
      const attachment = computeCornellPairAttachment(
        {x: next.x, y: next.y, width: next.width, height},
        placedCornellPairsRef.current,
      );
      onUpdateFloatGeometry(targetPageId, floatId, {...next, ...attachment});
    },
    [isCornell, onUpdateFloatGeometry, page.floats],
  );

  const latestPropsRef = useRef({
    page,
    pageIndex,
    showRedMargin,
    paperStyle,
    writingHeightPx,
    presetMarksRef,
    onActivate,
    onPageContentChange,
    onPageOverflow,
    onSelectionTick,
    onInsertImageFiles,
    onSelectImage,
    onEditMath,
    onMathContextMenu,
    onFocusTableCell,
    onSelectTable,
    onUpdateCornell,
  });
  latestPropsRef.current = {
    page,
    pageIndex,
    showRedMargin,
    paperStyle,
    writingHeightPx,
    presetMarksRef,
    onActivate,
    onPageContentChange,
    onPageOverflow,
    onSelectionTick,
    onInsertImageFiles,
    onSelectImage,
    onEditMath,
    onMathContextMenu,
    onFocusTableCell,
    onSelectTable,
    onUpdateCornell,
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
    const currentProps = latestPropsRef.current;
    if (!doesViewOverflow(ed.view, currentProps.writingHeightPx)) {
      isPastingRef.current = false;
      return false;
    }

    isCheckingOverflowRef.current = true;
    try {
      const fullJson = ed.getJSON();
      const {chunks, midSplits} = splitDocIntoA5PagesWithSplits(
        fullJson,
        ed.schema,
        currentProps.showRedMargin,
        A5_LINE_HEIGHT_PX,
        currentProps.writingHeightPx,
        currentProps.paperStyle,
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
      currentProps.onPageOverflow(
        currentProps.page.id,
        chunks,
        moveCursorToNext,
        wasPaste,
        midSplits,
      );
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

      // If a mid-block split happened inside a Cornell cue's explicit endBlockId block,
      // move endBlockId onto the newly split trailing sibling so answer text stays together
      // and pushes lower pairs down instead of stranding text outside the frame.
      const currentPropsForSplit = latestPropsRef.current;
      if (
        currentPropsForSplit.paperStyle === 'cornell' &&
        currentPropsForSplit.onUpdateCornell &&
        transaction.before.childCount < ed.state.doc.childCount
      ) {
        const cues = currentPropsForSplit.page.cornell?.cues ?? [];
        const hasExplicitEnd = cues.some((c) => !c.unlinked && Boolean(c.endBlockId));
        if (hasExplicitEnd) {
          const {$from} = ed.state.selection;
          const newIdx = $from.depth >= 1 ? $from.index(0) : -1;
          if (newIdx > 0 && newIdx < ed.state.doc.childCount) {
            const prevNode = ed.state.doc.child(newIdx - 1);
            const currNode = ed.state.doc.child(newIdx);
            const prevBlockId =
              typeof prevNode.attrs?.blockId === 'string' ? prevNode.attrs.blockId : '';
            const currBlockId =
              typeof currNode.attrs?.blockId === 'string' ? currNode.attrs.blockId : null;
            const currJson = currNode.toJSON() as JSONContent;
            const targetCue = !isCornellBlockEmpty(currJson)
              ? findCueToExtendOnSplit(cues, prevBlockId, currBlockId)
              : null;
            if (targetCue) {
              const nextEndId = createBlockId();
              let newPos = 0;
              for (let i = 0; i < newIdx; i += 1) {
                newPos += ed.state.doc.child(i).nodeSize;
              }
              ed.view.dispatch(
                ed.state.tr
                  .setNodeMarkup(newPos, undefined, {
                    ...currNode.attrs,
                    blockId: nextEndId,
                  })
                  .setMeta('ntbBlockIdAssign', true),
              );
              currentPropsForSplit.onUpdateCornell(currentPropsForSplit.page.id, {
                cues: setCueEndBlock(cues, targetCue.id, nextEndId),
              });
            }
          }
        }
      }

      const didOverflow = checkAndHandleOverflow(ed);
      setCueMeasureTick((n) => n + 1);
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
          setCueMeasureTick((n) => n + 1);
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
    const handleMathContextMenuEvent = (event: Event) => {
      const custom = event as CustomEvent<MathContextMenuEventDetail>;
      if (!custom.detail) return;
      const currentProps = latestPropsRef.current;
      currentProps.onActivate(currentProps.pageIndex, editor);
      currentProps.onMathContextMenu?.(currentProps.page.id, editor, custom.detail);
    };
    dom.addEventListener('ntb-edit-math', handleEditMathEvent);
    dom.addEventListener('ntb-math-context-menu', handleMathContextMenuEvent);
    return () => {
      dom.removeEventListener('compositionend', handleCompositionEnd);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
      dom.removeEventListener('ntb-edit-math', handleEditMathEvent);
      dom.removeEventListener('ntb-math-context-menu', handleMathContextMenuEvent);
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

  // Auto-resolve natural answer ranges: from each cue's anchor line until the first blank line or next cue
  const cornellCues = page.cornell?.cues ?? [];
  const resolvedCornellRanges = useMemo(
    () => (isCornell ? resolveCornellCueRanges(page.content, cornellCues) : []),
    [isCornell, page.content, cornellCues],
  );

  const blockToPairKeyMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of resolvedCornellRanges) {
      const pKey = getCuePairId(r.cue);
      for (const bid of r.blockIds) {
        map.set(bid, pKey);
      }
    }
    return map;
  }, [resolvedCornellRanges]);

  const activePairKey = activeCueAnchorId ?? hoveredNotesPairKey ?? cursorPairKey;

  const measureCornellCuePositions = useCallback(() => {
    if (!isCornell || !editor || editor.isDestroyed || !linedAreaRef.current) {
      return;
    }
    const linedEl = linedAreaRef.current;
    const linedRect = linedEl.getBoundingClientRect();
    const scaleY = linedRect.height > 0 ? linedRect.height / writingHeightPx : 1;
    const dom = editor.view.dom as HTMLElement;
    const children = Array.from(dom.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement,
    );
    const nextBounds = new Map<string, CornellPairBlockBounds>();

    for (const range of resolvedCornellRanges) {
      let minTop = Number.POSITIVE_INFINITY;
      let maxBottom = Number.NEGATIVE_INFINITY;
      for (let idx = range.startIndex; idx <= range.endIndex; idx += 1) {
        const targetEl = children[idx];
        if (!targetEl) continue;
        const rect = targetEl.getBoundingClientRect();
        const topPx = Math.max(0, Math.round((rect.top - linedRect.top) / scaleY));
        const bottomPx = Math.max(topPx + 1, Math.round((rect.bottom - linedRect.top) / scaleY));
        if (topPx < minTop) minTop = topPx;
        if (bottomPx > maxBottom) maxBottom = bottomPx;
      }
      if (Number.isFinite(minTop) && Number.isFinite(maxBottom)) {
        nextBounds.set(range.cue.id, {top: minTop, bottom: maxBottom});
      }
    }

    setCueBounds((prev) => {
      if (prev.size === nextBounds.size) {
        let same = true;
        for (const [k, v] of nextBounds.entries()) {
          const pv = prev.get(k);
          if (!pv || pv.top !== v.top || pv.bottom !== v.bottom) {
            same = false;
            break;
          }
        }
        if (same) return prev;
      }
      return nextBounds;
    });

    const nextHeights = new Map<string, number>();
    cueCardRefs.current.forEach((el, cueId) => {
      if (!el.isConnected) return;
      const h = Math.ceil(el.offsetHeight);
      if (h > 0) nextHeights.set(cueId, h);
    });
    setCueHeights((prev) => {
      if (prev.size === nextHeights.size) {
        let same = true;
        for (const [k, v] of nextHeights.entries()) {
          if (prev.get(k) !== v) {
            same = false;
            break;
          }
        }
        if (same) return prev;
      }
      return nextHeights;
    });

    if (cueHeaderRef.current) {
      const hh = Math.ceil(cueHeaderRef.current.offsetHeight);
      if (hh > 0) setCueHeaderHeight((prev) => (prev === hh ? prev : hh));
    }
    const oh = orphanTrayRef.current ? Math.ceil(orphanTrayRef.current.offsetHeight) : 0;
    setOrphanTrayHeight((prev) => (prev === oh ? prev : oh));

    // Measure non-empty top-level blocks NOT belonging to any linked Cornell pair
    const cuedIndices = new Set<number>();
    for (const range of resolvedCornellRanges) {
      for (let idx = range.startIndex; idx <= range.endIndex; idx += 1) {
        cuedIndices.add(idx);
      }
    }
    const nextUncued: Array<{index: number; nodePos: number; topPx: number; bottomPx: number}> = [];
    let docPos = 0;
    const doc = editor.state.doc;
    for (let idx = 0; idx < doc.childCount; idx += 1) {
      const node = doc.child(idx);
      const nodePos = docPos;
      docPos += node.nodeSize;
      if (cuedIndices.has(idx)) continue;
      if (isCornellBlockEmpty(node.toJSON() as JSONContent)) continue;
      const el = children[idx];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const topPx = Math.max(0, Math.round((rect.top - linedRect.top) / scaleY));
      const bottomPx = Math.max(topPx + 1, Math.round((rect.bottom - linedRect.top) / scaleY));
      nextUncued.push({index: idx, nodePos, topPx, bottomPx});
    }
    setUncuedNoteBlocks((prev) => {
      if (prev.length === nextUncued.length) {
        let same = true;
        for (let i = 0; i < prev.length; i += 1) {
          if (
            prev[i].index !== nextUncued[i].index ||
            prev[i].nodePos !== nextUncued[i].nodePos ||
            prev[i].topPx !== nextUncued[i].topPx ||
            prev[i].bottomPx !== nextUncued[i].bottomPx
          ) {
            same = false;
            break;
          }
        }
        if (same) return prev;
      }
      return nextUncued;
    });
  }, [isCornell, editor, writingHeightPx, resolvedCornellRanges]);

  useLayoutEffect(() => {
    measureCornellCuePositions();
    // Auto-size every cue textarea so wrapped Vietnamese text is never clipped
    if (!isCornell || !pageRef.current) return;
    const textareas = pageRef.current.querySelectorAll<HTMLTextAreaElement>(
      'textarea[data-cornell-cue-id]',
    );
    textareas.forEach((ta) => {
      ta.style.height = 'auto';
      ta.style.height = `${Math.max(19, ta.scrollHeight)}px`;
    });
  }, [measureCornellCuePositions, isCornell, syncNonce, cueMeasureTick, page.content, cornellCues]);

  // Focus newly created cue from context menu "Thêm câu hỏi"
  useEffect(() => {
    if (!pendingCueFocus || pendingCueFocus.pageId !== page.id) return;
    cueFocusIdRef.current = pendingCueFocus.cueId;
    setCueMeasureTick((n) => n + 1);
    const raf = window.requestAnimationFrame(() => {
      const el = pageRef.current?.querySelector<HTMLTextAreaElement>(
        `[data-cornell-cue-id="${CSS.escape(pendingCueFocus.cueId)}"]`,
      );
      if (el) {
        el.focus();
        el.select();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pendingCueFocus, page.id]);

  // Track which Cornell pair or top-level block contains the editor cursor
  useEffect(() => {
    if (!isCornell || !editor || editor.isDestroyed) {
      setCursorPairKey(null);
      setCursorNotesBlockIdx(null);
      return;
    }
    const updateCursorPair = () => {
      if (!editor.isFocused) {
        setCursorPairKey(null);
        setCursorNotesBlockIdx(null);
        return;
      }
      const {$from} = editor.state.selection;
      const node = $from.depth >= 1 ? $from.node(1) : null;
      const bid = typeof node?.attrs?.blockId === 'string' ? node.attrs.blockId : '';
      const pKey = bid ? blockToPairKeyMap.get(bid) ?? null : null;
      setCursorPairKey((prev) => (prev === pKey ? prev : pKey));
      const blockIdx = $from.depth >= 1 ? $from.index(0) : null;
      setCursorNotesBlockIdx((prev) => (prev === blockIdx ? prev : blockIdx));
    };
    updateCursorPair();
    editor.on('selectionUpdate', updateCursorPair);
    editor.on('focus', updateCursorPair);
    editor.on('blur', updateCursorPair);
    return () => {
      editor.off('selectionUpdate', updateCursorPair);
      editor.off('focus', updateCursorPair);
      editor.off('blur', updateCursorPair);
    };
  }, [isCornell, editor, blockToPairKeyMap]);

  // Cancel relink mode on Escape
  useEffect(() => {
    if (!relinkingCueId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setRelinkingCueId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [relinkingCueId]);

  useEffect(() => {
    if (!isCornell || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureCornellCuePositions());
    if (linedAreaRef.current) ro.observe(linedAreaRef.current);
    if (editor && !editor.isDestroyed) ro.observe(editor.view.dom);
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measureCornellCuePositions();
      });
    }
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [isCornell, editor, measureCornellCuePositions]);

  // Clear legacy class just in case
  useEffect(() => {
    if (!isCornell || !editor || editor.isDestroyed) return;
    const dom = editor.view.dom as HTMLElement;
    dom.querySelectorAll('.ntb-cornell-anchor-active').forEach((el) => {
      el.classList.remove('ntb-cornell-anchor-active');
    });
  }, [isCornell, editor, activePairKey, page.content, syncNonce]);

  const ensureBlockIdAtNodePos = useCallback(
    (targetNodePos: number): string | null => {
      if (!editor || editor.isDestroyed) return null;
      const targetNode = editor.state.doc.nodeAt(targetNodePos);
      if (!targetNode) return null;
      if (typeof targetNode.attrs.blockId === 'string' && targetNode.attrs.blockId) {
        return targetNode.attrs.blockId;
      }
      const newId = createBlockId();
      const tr = editor.state.tr
        .setNodeMarkup(targetNodePos, undefined, {
          ...targetNode.attrs,
          blockId: newId,
        })
        .setMeta('ntbBlockIdAssign', true);
      editor.view.dispatch(tr);
      latestPropsRef.current.onPageContentChange(
        page.id,
        editor.getJSON(),
        `cue-anchor:${page.id}`,
      );
      return newId;
    },
    [editor, page.id],
  );

  const focusCueTextarea = useCallback((cueId: string) => {
    cueFocusIdRef.current = cueId;
    setCueMeasureTick((n) => n + 1);
    window.requestAnimationFrame(() => {
      const el = pageRef.current?.querySelector<HTMLTextAreaElement>(
        `[data-cornell-cue-id="${CSS.escape(cueId)}"]`,
      );
      el?.focus();
    });
  }, []);

  const addCueAtNodePos = useCallback(
    (targetNodePos: number) => {
      if (!editor || editor.isDestroyed || !onUpdateCornell) return;
      const targetNode = editor.state.doc.nodeAt(targetNodePos);
      if (!targetNode) return;

      const existingBlockId =
        typeof targetNode.attrs.blockId === 'string' && targetNode.attrs.blockId
          ? targetNode.attrs.blockId
          : null;
      const currentCues = page.cornell?.cues ?? [];

      // If block already belongs to a pair (even multi-block), focus that cue instead of overlapping
      if (existingBlockId) {
        const overlapping = findOverlappingCue(currentCues, [existingBlockId]);
        if (overlapping) {
          focusCueTextarea(overlapping.id);
          return;
        }
      }

      const anchorBlockId = ensureBlockIdAtNodePos(targetNodePos);
      if (!anchorBlockId) return;

      const newCue = createCornellPairCue([anchorBlockId], '');
      onUpdateCornell(page.id, {
        cues: [...currentCues, newCue],
      });
      focusCueTextarea(newCue.id);
    },
    [
      editor,
      onUpdateCornell,
      page.id,
      page.cornell?.cues,
      ensureBlockIdAtNodePos,
      focusCueTextarea,
    ],
  );

  const relinkCueToNodePos = useCallback(
    (cueId: string, targetNodePos: number) => {
      if (!editor || editor.isDestroyed || !onUpdateCornell) return;
      const anchorBlockId = ensureBlockIdAtNodePos(targetNodePos);
      if (!anchorBlockId) return;
      const currentCues = page.cornell?.cues ?? [];
      const res = relinkCornellCue(currentCues, cueId, [anchorBlockId]);
      if (!res.ok) {
        onToast('Dòng này đã thuộc một cặp câu hỏi khác. Hãy bỏ liên kết cũ trước.');
        return;
      }
      onUpdateCornell(page.id, {cues: res.cues});
      setRelinkingCueId(null);
      setCueMeasureTick((n) => n + 1);
      onToast('Đã gắn lại câu hỏi vào dòng mới.');
    },
    [editor, onUpdateCornell, page.id, page.cornell?.cues, ensureBlockIdAtNodePos, onToast],
  );

  const findNodePosClosestToY = useCallback(
    (clickY: number): number | null => {
      if (!editor || editor.isDestroyed || !linedAreaRef.current) return null;
      const dom = editor.view.dom as HTMLElement;
      const linedRect = linedAreaRef.current.getBoundingClientRect();
      const scaleY = linedRect.height > 0 ? linedRect.height / writingHeightPx : 1;
      const children = Array.from(dom.children).filter(
        (el): el is HTMLElement =>
          el instanceof HTMLElement &&
          (el.tagName === 'P' ||
            el.classList.contains('ntb-math-block') ||
            el.classList.contains('ntb-code-block-outer')),
      );

      let chosenEl: HTMLElement | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      children.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const top = (rect.top - linedRect.top) / scaleY;
        const bottom = (rect.bottom - linedRect.top) / scaleY;
        if (clickY >= top && clickY <= bottom) {
          chosenEl = el;
          bestDist = 0;
        } else if (bestDist > 0) {
          const dist = Math.min(Math.abs(clickY - top), Math.abs(clickY - bottom));
          if (dist < bestDist) {
            bestDist = dist;
            chosenEl = el;
          }
        }
      });

      let targetNodePos: number | null = null;
      if (chosenEl) {
        try {
          const rawPos = editor.view.posAtDOM(chosenEl, 0);
          const $pos = editor.state.doc.resolve(rawPos);
          targetNodePos =
            $pos.depth >= 1
              ? $pos.before(1)
              : Math.max(0, Math.min(editor.state.doc.content.size, rawPos));
        } catch {
          targetNodePos = null;
        }
      }
      if (targetNodePos === null && editor.state.doc.childCount > 0) {
        targetNodePos = 0;
      }
      return targetNodePos;
    },
    [editor, writingHeightPx],
  );

  // Add a new cue anchored to the top-level block closest to `clickY` (in writing-area px)
  const handleAddCueAtY = useCallback(
    (clickY: number) => {
      const targetNodePos = findNodePosClosestToY(clickY);
      if (targetNodePos === null) return;
      addCueAtNodePos(targetNodePos);
    },
    [findNodePosClosestToY, addCueAtNodePos],
  );

  // Clicking `+` anchors to the active cursor's paragraph if focused, otherwise line 1
  const handleAddCueQuick = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    if (editor.isFocused && editor.state.doc.childCount > 0) {
      const $from = editor.state.selection.$from;
      const nodePos = $from.depth >= 1 ? $from.before(1) : 0;
      addCueAtNodePos(nodePos);
      return;
    }
    handleAddCueAtY(0);
  }, [editor, addCueAtNodePos, handleAddCueAtY]);

  const handleToggleSinglePairHidden = useCallback(
    (cueOrPairId: string) => {
      if (!onUpdateCornell) return;
      const currentCues = page.cornell?.cues ?? [];
      const nextCues = toggleCueAnswerHiddenById(
        currentCues,
        cueOrPairId,
        page.cornell?.notesHidden,
      );
      const patch: Partial<NotebookPageCornell> = {cues: nextCues};
      if (page.cornell?.notesHidden) patch.notesHidden = undefined;
      onUpdateCornell(page.id, patch);
    },
    [onUpdateCornell, page.id, page.cornell?.cues, page.cornell?.notesHidden],
  );

  const handleSetAllPairsHidden = useCallback(
    (hidden: boolean) => {
      if (!onUpdateCornell) return;
      const currentCues = page.cornell?.cues ?? [];
      const linkedCount = currentCues.filter((c) => !c.unlinked).length;
      if (linkedCount === 0) return;
      const nextCues = setAllCueAnswersHidden(currentCues, hidden);
      const patch: Partial<NotebookPageCornell> = {cues: nextCues};
      if (!hidden && page.cornell?.notesHidden) patch.notesHidden = undefined;
      onUpdateCornell(page.id, patch);
    },
    [onUpdateCornell, page.id, page.cornell?.cues, page.cornell?.notesHidden],
  );

  const handleStartFrameResize = useCallback(
    (event: React.MouseEvent, cueId: string, frameTop: number, initialBottom: number) => {
      if (!editor || editor.isDestroyed || !linedAreaRef.current || !onUpdateCornell) return;
      event.preventDefault();
      event.stopPropagation();

      const range = resolvedCornellRanges.find((r) => r.cue.id === cueId);
      if (!range) return;
      const rangeIdx = resolvedCornellRanges.findIndex((r) => r.cue.id === cueId);
      const nextRange = rangeIdx >= 0 && rangeIdx + 1 < resolvedCornellRanges.length
        ? resolvedCornellRanges[rangeIdx + 1]
        : null;

      const linedEl = linedAreaRef.current;
      const linedRect = linedEl.getBoundingClientRect();
      const scaleY = linedRect.height > 0 ? linedRect.height / writingHeightPx : 1;
      const dom = editor.view.dom as HTMLElement;
      const children = Array.from(dom.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement,
      );
      const maxAllowedIdx = nextRange ? Math.max(range.startIndex, nextRange.startIndex - 1) : children.length - 1;
      const minBottom = frameTop + A5_LINE_HEIGHT_PX;
      const maxBottom = Math.min(writingHeightPx, (() => {
        if (nextRange) {
          const nextEl = children[nextRange.startIndex];
          if (nextEl) {
            const nextTop = Math.round((nextEl.getBoundingClientRect().top - linedRect.top) / scaleY);
            return Math.max(minBottom, Math.floor((nextTop + 2) / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX);
          }
        }
        const lastEl = children[maxAllowedIdx];
        if (!lastEl) return writingHeightPx;
        const b = Math.round((lastEl.getBoundingClientRect().bottom - linedRect.top) / scaleY);
        return Math.max(minBottom, Math.ceil((b - 2) / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX);
      })());

      const snapY = (clientY: number) => {
        const rawY = (clientY - linedRect.top) / scaleY;
        const snapped = Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX;
        return Math.max(minBottom, Math.min(maxBottom, snapped));
      };

      setResizePreview({cueId, bottomPx: initialBottom});

      const onMove = (moveEvt: MouseEvent) => {
        setResizePreview({cueId, bottomPx: snapY(moveEvt.clientY)});
      };

      const onUp = (upEvt: MouseEvent) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        const targetBottom = snapY(upEvt.clientY);
        setResizePreview(null);

        // Pick the last allowed block whose midpoint falls inside `targetBottom`
        let chosenIdx = range.startIndex;
        for (let i = range.startIndex; i <= maxAllowedIdx; i += 1) {
          const el = children[i];
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          const elTop = (rect.top - linedRect.top) / scaleY;
          const elMid = (elTop + (rect.bottom - linedRect.top) / scaleY) / 2;
          if (elMid <= targetBottom) {
            chosenIdx = i;
          }
        }

        const docJson = editor.getJSON();
        const blocksJson = Array.isArray(docJson.content) ? docJson.content : [];
        const clearEnd = shouldClearExplicitEndBlock(
          blocksJson,
          range.startIndex,
          chosenIdx,
          nextRange ? nextRange.startIndex : null,
        );

        if (clearEnd) {
          onUpdateCornell(page.id, {
            cues: setCueEndBlock(page.cornell?.cues ?? [], cueId, undefined),
          });
          setCueMeasureTick((n) => n + 1);
          return;
        }

        // Resolve proseMirror node position for children[chosenIdx]
        const targetEl = children[chosenIdx];
        if (!targetEl) return;
        let targetNodePos = -1;
        let cursor = 0;
        for (let i = 0; i < editor.state.doc.childCount; i += 1) {
          if (i === chosenIdx) {
            targetNodePos = cursor;
            break;
          }
          cursor += editor.state.doc.child(i).nodeSize;
        }
        if (targetNodePos < 0) return;
        const endBlockId = ensureBlockIdAtNodePos(targetNodePos);
        if (!endBlockId) return;

        onUpdateCornell(page.id, {
          cues: setCueEndBlock(page.cornell?.cues ?? [], cueId, endBlockId),
        });
        setCueMeasureTick((n) => n + 1);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [
      editor,
      onUpdateCornell,
      page.id,
      page.cornell?.cues,
      resolvedCornellRanges,
      writingHeightPx,
      ensureBlockIdAtNodePos,
    ],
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
                  !maskedIdsRef.current.graphs.has(g.id) &&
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
                  !maskedIdsRef.current.images.has(img.id) &&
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
        Math.min(writingLinesCount - 1, Math.floor(clickY / A5_LINE_HEIGHT_PX)),
      );
      const maxInsertable = Math.max(0, writingLinesCount - usedLines);
      let insertCount = Math.min(maxInsertable, targetLineIndex - usedLines + 1);

      // Final height guard so inserting blank lines never overflows past page writing height
      while (
        insertCount > 0 &&
        flowHeightPx + insertCount * A5_LINE_HEIGHT_PX > writingHeightPx + 1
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
    [
      editor,
      onActivate,
      pageIndex,
      onToggleRedactionId,
      revertProvisionalBlankLines,
      writingHeightPx,
      writingLinesCount,
    ],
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
    '--lines-per-page': String(writingLinesCount),
    '--baseline-y': `${metrics.baselineY}px`,
    '--large-shift-y': `${metrics.largeShiftY}px`,
  } as React.CSSProperties;

  const spreadClass =
    spreadPosition === 'left'
      ? 'notebook-sheet-left'
      : spreadPosition === 'right'
        ? 'notebook-sheet-right'
        : '';
  const paperClass = isCornell
    ? 'paper-cornell'
    : isBlankPaper
      ? 'paper-blank'
      : 'paper-lined';

  // Compute snapped, non-overlapping pair frames aligned to the 27px ruled line grid
  const rawPositionedPairs = useMemo(
    () =>
      layoutCornellPairs(cornellCues, cueBounds, {
        lineHeightPx: A5_LINE_HEIGHT_PX,
        minCueTopPx: Math.max(27, cueHeaderHeight),
        maxBottomPx: Math.max(
          A5_LINE_HEIGHT_PX * 2,
          writingHeightPx - (orphanTrayHeight > 0 ? orphanTrayHeight + 4 : 0),
        ),
        cueHeightsById: cueHeights,
        defaultCueHeightPx: A5_LINE_HEIGHT_PX,
        gapPx: 0,
      }),
    [cornellCues, cueBounds, cueHeaderHeight, writingHeightPx, orphanTrayHeight, cueHeights],
  );

  // Resolve Cornell free-block ownership (>50% inside frame), expand frames, track offsets, and build mask sets
  const cornellBlockResolution = useMemo(() => {
    if (!isCornell || rawPositionedPairs.placed.length === 0) {
      return resolveCornellBlocksAndPairs(rawPositionedPairs.placed, [], page.cornell?.notesHidden);
    }
    const tableHeights: Record<string, number> = {};
    const floatHeights: Record<string, number> = {};
    const rootEl = pageRef.current;
    if (rootEl) {
      for (const tbl of page.tables ?? []) {
        const el = rootEl.querySelector(`[data-table-id="${tbl.id}"]`) as HTMLElement | null;
        if (el && el.offsetHeight > 0) tableHeights[tbl.id] = el.offsetHeight;
      }
      for (const fl of page.floats ?? []) {
        const el = rootEl.querySelector(`[data-float-id="${fl.id}"]`) as HTMLElement | null;
        if (el && el.offsetHeight > 0) floatHeights[fl.id] = el.offsetHeight;
      }
    }
    const blocks = collectPageCornellBlockRects(page, {tables: tableHeights, floats: floatHeights});
    return resolveCornellBlocksAndPairs(
      rawPositionedPairs.placed,
      blocks,
      page.cornell?.notesHidden,
      {lineHeightPx: A5_LINE_HEIGHT_PX, maxBottomPx: writingHeightPx},
    );
  }, [
    isCornell,
    rawPositionedPairs.placed,
    page,
    writingHeightPx,
    cueMeasureTick,
  ]);

  const positionedPairs = useMemo(
    () => ({placed: cornellBlockResolution.pairs, orphaned: rawPositionedPairs.orphaned}),
    [cornellBlockResolution.pairs, rawPositionedPairs.orphaned],
  );

  // Live adjacency flags (uses resizePreview so borders separate/merge cleanly during drag)
  const pairFrameAdjacency = useMemo(
    () =>
      getCornellPairAdjacencyFlags(
        positionedPairs.placed.map((p) => ({
          top: p.frameTop,
          bottom: resizePreview?.cueId === p.cue.id ? resizePreview.bottomPx : p.frameBottom,
        })),
      ),
    [positionedPairs.placed, resizePreview],
  );

  const pairCueAdjacency = useMemo(
    () =>
      getCornellPairAdjacencyFlags(
        positionedPairs.placed.map((p) => {
          const effBottom =
            resizePreview?.cueId === p.cue.id ? resizePreview.bottomPx : p.frameBottom;
          const frameH = Math.max(A5_LINE_HEIGHT_PX, effBottom - p.frameTop);
          const cueH = Math.max(frameH, cueHeights.get(p.cue.id) ?? 0);
          return {
            top: p.cueRenderY,
            bottom: p.cueRenderY + cueH,
          };
        }),
      ),
    [positionedPairs.placed, resizePreview, cueHeights],
  );

  placedCornellPairsRef.current = positionedPairs.placed;
  maskedIdsRef.current = {
    images: cornellBlockResolution.maskedImageIds,
    graphs: cornellBlockResolution.maskedGraphIds,
    tables: cornellBlockResolution.maskedTableIds,
    floats: cornellBlockResolution.maskedFloatIds,
  };

  // Immediately deselect / blur any block belonging to a pair that just became masked
  useEffect(() => {
    if (!isCornell) return;
    if (selectedImageId && cornellBlockResolution.maskedImageIds.has(selectedImageId)) {
      onSelectImage(page.id, null);
    }
    if (selectedGraphId && cornellBlockResolution.maskedGraphIds.has(selectedGraphId)) {
      onSelectGraph(page.id, null);
    }
    if (
      selectedTable?.pageId === page.id &&
      cornellBlockResolution.maskedTableIds.has(selectedTable.tableId)
    ) {
      onSelectTable(null);
      if (activeTableCell?.pageId === page.id && activeTableCell.tableId === selectedTable.tableId) {
        onFocusTableCell(null);
      }
    }
    if (
      activeTableCell?.pageId === page.id &&
      cornellBlockResolution.maskedTableIds.has(activeTableCell.tableId)
    ) {
      onFocusTableCell(null);
    }
    if (
      selectedFloat?.pageId === page.id &&
      cornellBlockResolution.maskedFloatIds.has(selectedFloat.floatId)
    ) {
      onSelectFloat(null);
    }
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && pageRef.current?.contains(activeEl)) {
      const tblWrap = activeEl.closest<HTMLElement>('[data-table-id]');
      const tblId = tblWrap?.getAttribute('data-table-id');
      if (tblId && cornellBlockResolution.maskedTableIds.has(tblId)) {
        activeEl.blur();
      }
      const flWrap = activeEl.closest<HTMLElement>('[data-float-id]');
      const flId = flWrap?.getAttribute('data-float-id');
      if (flId && cornellBlockResolution.maskedFloatIds.has(flId)) {
        activeEl.blur();
      }
    }
  }, [
    isCornell,
    page.id,
    selectedImageId,
    selectedGraphId,
    selectedTable,
    activeTableCell,
    selectedFloat,
    cornellBlockResolution.maskedImageIds,
    cornellBlockResolution.maskedGraphIds,
    cornellBlockResolution.maskedTableIds,
    cornellBlockResolution.maskedFloatIds,
    onSelectImage,
    onSelectGraph,
    onSelectTable,
    onFocusTableCell,
    onSelectFloat,
  ]);

  const hasLinkedPairs = positionedPairs.placed.length > 0;
  const anyPairHidden = positionedPairs.placed.some((p) =>
    isCueAnswerHidden(p.cue, page.cornell?.notesHidden),
  );

  return (
    <article
      ref={pageRef}
      data-page-id={page.id}
      data-paper-style={paperStyle}
      className={`notebook-sheet ${paperClass} ${spreadClass} ${showRedMargin && !isCornell ? '' : 'no-margin'} ${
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
        maskedIds={isCornell ? cornellBlockResolution.maskedImageIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.imageOffsetYById : undefined}
        getAssetUrl={getAssetUrl}
        onSelectImage={(imgId) => onSelectImage(page.id, imgId)}
        onStartMove={(e, img) => startDrag('move', e, img)}
      />

      {/* Below-text floating graphs layer (z-index: 1) */}
      <PageGraphVisuals
        graphs={pageGraphs}
        layer="below"
        previewRect={graphPreviewRect}
        maskedIds={isCornell ? cornellBlockResolution.maskedGraphIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.graphOffsetYById : undefined}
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

      {/* Toggleable red vertical margin line (hidden in Cornell, which has its own cue divider) */}
      {showRedMargin && !isCornell && <div className="notebook-margin-line" aria-hidden="true" />}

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
          paddingLeft: isCornell ? '18px' : showRedMargin ? '78px' : '36px',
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

      {/* Fixed 30-line writing surface (810px total; split 24+6 lines in Cornell mode) */}
      {isCornell ? (
        <div
          className="ntb-cornell-layout relative z-[2] flex shrink-0 flex-col"
          style={{height: `${A5_CONTENT_HEIGHT_PX}px`}}
        >
          {/* Top split: left Cue column (170px) + right Notes editor (450px), 24 × 27px = 648px */}
          <div
            className="relative flex w-full shrink-0"
            style={{height: `${CORNELL_GEOMETRY.bodyHeightPx}px`}}
            onMouseLeave={() => {
              setHoveredNotesPairKey(null);
              setHoveredNotesBlockIdx(null);
            }}
          >
            {/* Left Cue / Questions column */}
            <div
              className="ntb-cornell-cue-col relative shrink-0 overflow-y-auto"
              style={{width: `${CORNELL_GEOMETRY.cueWidthPx}px`}}
              onMouseMove={(e) => {
                if (relinkingCueId || uncuedNoteBlocks.length === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const scaleY = rect.height > 0 ? rect.height / CORNELL_GEOMETRY.bodyHeightPx : 1;
                const y = (e.clientY - rect.top) / scaleY + e.currentTarget.scrollTop;
                const matched = uncuedNoteBlocks.find(
                  (b) => y >= b.topPx - 4 && y <= b.bottomPx + 4,
                );
                const nextIdx = matched ? matched.index : null;
                if (nextIdx !== null) {
                  setHoveredNotesBlockIdx((prev) => (prev === nextIdx ? prev : nextIdx));
                } else if (!(e.target as HTMLElement).closest('button')) {
                  setHoveredNotesBlockIdx((prev) => (prev === null ? prev : null));
                }
              }}
              onMouseDown={(e) => {
                // Clicking empty area in cue column creates an anchored question on the corresponding line
                if ((e.target as HTMLElement).closest('textarea, button')) return;
                e.stopPropagation();
              }}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('textarea, button')) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const scaleY = rect.height > 0 ? rect.height / CORNELL_GEOMETRY.bodyHeightPx : 1;
                const clickY = (e.clientY - rect.top) / scaleY + e.currentTarget.scrollTop;
                handleAddCueAtY(clickY);
              }}
              title="Bấm vào dòng để gắn câu hỏi / từ khóa theo dòng ghi bên phải"
            >
              <div
                ref={cueHeaderRef}
                className="sticky top-0 z-[4] flex h-[27px] items-center justify-between bg-[var(--paper-bg)]/95 px-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--paper-header-muted)] backdrop-blur-[1px]"
              >
                <span>Câu hỏi / Từ khóa</span>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAddCueQuick();
                  }}
                  className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--accent)] hover:bg-[var(--chrome-hover)]"
                  title="Thêm câu hỏi gắn dòng"
                  aria-label="Thêm câu hỏi"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>

              {/* Anchored cue cards aligned and height-matched with their snapped right-side answer frame */}
              <div
                className="pointer-events-none absolute inset-x-0 top-0"
                style={{height: `${CORNELL_GEOMETRY.bodyHeightPx}px`}}
              >
                {positionedPairs.placed.map(({cue, pairKey, frameTop, frameBottom, cueRenderY}, idx) => {
                  const isActive = activePairKey === pairKey;
                  const isHidden = isCueAnswerHidden(cue, page.cornell?.notesHidden);
                  const isResizing = resizePreview?.cueId === cue.id;
                  const effectiveBottom = isResizing ? resizePreview.bottomPx : frameBottom;
                  const frameHeight = Math.max(A5_LINE_HEIGHT_PX, effectiveBottom - frameTop);
                  const isReviewMode = anyPairHidden;
                  const cueAdj = pairCueAdjacency[idx];
                  return (
                    <div
                      key={cue.id}
                      ref={(el) => {
                        if (el) cueCardRefs.current.set(cue.id, el);
                        else cueCardRefs.current.delete(cue.id);
                      }}
                      className={`ntb-cornell-cue-card group pointer-events-auto flex flex-col justify-start px-1.5 py-0.5 ${
                        isActive ? 'is-active' : ''
                      } ${cue.isContinuation ? 'is-continuation' : ''} ${
                        isHidden ? 'is-hidden-answer' : ''
                      } ${isReviewMode ? 'is-review-mode' : ''} ${
                        cueAdj?.touchingPrev ? 'is-touching-prev' : ''
                      } ${cueAdj?.touchingNext ? 'is-touching-next' : ''}`}
                      style={{
                        top: `${cueRenderY}px`,
                        minHeight: `${frameHeight}px`,
                      }}
                      onMouseEnter={() => setActiveCueAnchorId(pairKey)}
                      onMouseLeave={() =>
                        setActiveCueAnchorId((prev) => (prev === pairKey ? null : prev))
                      }
                      onFocus={() => setActiveCueAnchorId(pairKey)}
                      onBlur={() =>
                        setActiveCueAnchorId((prev) => (prev === pairKey ? null : prev))
                      }
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        // In review mode, clicking a question toggles open/close for its exact answer frame
                        if (isReviewMode || isHidden) {
                          e.stopPropagation();
                          handleToggleSinglePairHidden(pairKey);
                        }
                      }}
                    >
                      <div className="flex items-start gap-1">
                        {cue.isContinuation ? (
                          <div
                            className="ntb-cornell-cue-cont-text min-w-0 flex-1 break-words text-[12.5px] leading-[19px]"
                            style={{fontFamily: 'var(--notebook-default-font)'}}
                          >
                            {cue.text || 'Câu hỏi'} <span className="italic opacity-80">(tiếp)</span>
                          </div>
                        ) : (
                          <textarea
                            data-cornell-cue-id={cue.id}
                            rows={1}
                            value={cue.text}
                            placeholder="Câu hỏi..."
                            onMouseDown={(e) => {
                              if (isReviewMode || isHidden) return;
                              e.stopPropagation();
                            }}
                            onChange={(e) => {
                              const ta = e.target;
                              ta.style.height = 'auto';
                              ta.style.height = `${Math.max(19, ta.scrollHeight)}px`;
                              const nextText = ta.value;
                              onUpdateCornell?.(
                                page.id,
                                {
                                  cues: (page.cornell?.cues ?? []).map((item) =>
                                    item.id === cue.id ? {...item, text: nextText} : item,
                                  ),
                                },
                                `cornell-cue:${page.id}:${cue.id}`,
                              );
                              setCueMeasureTick((n) => n + 1);
                            }}
                            readOnly={isReviewMode || isHidden}
                            className={`min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[13px] leading-[19px] text-[var(--paper-ink)] outline-none placeholder:italic placeholder:text-[var(--text-muted)] ${
                              isReviewMode || isHidden ? 'cursor-pointer' : ''
                            }`}
                            style={{fontFamily: 'var(--notebook-default-font)'}}
                            aria-label="Câu hỏi gắn dòng"
                          />
                        )}
                        <div
                          className={`ntb-cornell-cue-actions ${
                            isHidden ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
                          }`}
                        >
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleSinglePairHidden(pairKey);
                            }}
                            className={`ntb-cornell-cue-action-btn ${isHidden ? 'is-eye-active' : ''}`}
                            title={isHidden ? 'Mở đáp án này' : 'Che riêng đáp án này'}
                            aria-label={isHidden ? 'Mở đáp án này' : 'Che riêng đáp án này'}
                            aria-pressed={isHidden}
                          >
                            {isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          </button>
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCueAnchorId((prev) => (prev === pairKey ? null : prev));
                              onUpdateCornell?.(page.id, {
                                cues: unlinkCornellCue(
                                  page.cornell?.cues ?? [],
                                  cue.id,
                                  Math.round(cueRenderY),
                                ),
                              });
                              setCueMeasureTick((n) => n + 1);
                            }}
                            className={`ntb-cornell-cue-action-btn ${
                              isHidden ? 'hidden group-hover:inline-flex group-focus-within:inline-flex' : ''
                            }`}
                            title="Hủy liên kết (giữ nguyên chữ hai bên)"
                            aria-label="Hủy liên kết"
                          >
                            <Unlink className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCueAnchorId((prev) => (prev === pairKey ? null : prev));
                              onUpdateCornell?.(page.id, {
                                cues: (page.cornell?.cues ?? []).filter((item) => item.id !== cue.id),
                              });
                              setCueMeasureTick((n) => n + 1);
                            }}
                            className={`ntb-cornell-cue-action-btn is-danger ${
                              isHidden ? 'hidden group-hover:inline-flex group-focus-within:inline-flex' : ''
                            }`}
                            title="Xóa câu hỏi này"
                            aria-label="Xóa câu hỏi"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Unlinked cues kept right where they were when user clicked "Hủy liên kết" */}
                {positionedPairs.orphaned
                  .filter((cue) => cue.unlinked && typeof cue.unlinkedTopPx === 'number')
                  .map((cue) => {
                    const isRelinking = relinkingCueId === cue.id;
                    return (
                      <div
                        key={cue.id}
                        className={`ntb-cornell-cue-card is-unlinked group pointer-events-auto flex flex-col justify-start px-1.5 py-0.5 ${
                          isRelinking ? 'is-relinking' : ''
                        }`}
                        style={{
                          top: `${cue.unlinkedTopPx}px`,
                          minHeight: `${A5_LINE_HEIGHT_PX}px`,
                        }}
                      >
                        <div className="flex items-start gap-1">
                          <textarea
                            data-cornell-cue-id={cue.id}
                            rows={1}
                            value={cue.text}
                            placeholder="Câu hỏi..."
                            onMouseDown={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const ta = e.target;
                              ta.style.height = 'auto';
                              ta.style.height = `${Math.max(19, ta.scrollHeight)}px`;
                              const nextText = ta.value;
                              onUpdateCornell?.(
                                page.id,
                                {
                                  cues: (page.cornell?.cues ?? []).map((item) =>
                                    item.id === cue.id ? {...item, text: nextText} : item,
                                  ),
                                },
                                `cornell-cue:${page.id}:${cue.id}`,
                              );
                              setCueMeasureTick((n) => n + 1);
                            }}
                            className="min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[13px] leading-[19px] text-[var(--paper-ink)] outline-none placeholder:italic placeholder:text-[var(--text-muted)]"
                            style={{fontFamily: 'var(--notebook-default-font)'}}
                            aria-label="Câu hỏi chưa liên kết"
                          />
                          <div
                            className={`ntb-cornell-cue-actions ${
                              isRelinking ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
                            }`}
                          >
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isRelinking) {
                                  setRelinkingCueId(null);
                                } else {
                                  setRelinkingCueId(cue.id);
                                  onToast('Bấm vào dòng đáp án bên phải để gắn lại (Esc hủy).');
                                }
                              }}
                              className="ntb-cornell-cue-action-btn"
                              title="Gắn lại vào đoạn ghi chú bên phải"
                              aria-label="Gắn lại câu hỏi"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (relinkingCueId === cue.id) setRelinkingCueId(null);
                                onUpdateCornell?.(page.id, {
                                  cues: (page.cornell?.cues ?? []).filter((item) => item.id !== cue.id),
                                });
                                setCueMeasureTick((n) => n + 1);
                              }}
                              className="ntb-cornell-cue-action-btn is-danger"
                              title="Xóa câu hỏi này"
                              aria-label="Xóa câu hỏi"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                {/* Hover/cursor "+" button aligned with an uncued note block on the right */}
                {(() => {
                  if (relinkingCueId || uncuedNoteBlocks.length === 0) return null;
                  const targetIdx =
                    hoveredNotesBlockIdx !== null ? hoveredNotesBlockIdx : cursorNotesBlockIdx;
                  if (targetIdx === null) return null;
                  const block = uncuedNoteBlocks.find((b) => b.index === targetIdx);
                  if (!block) return null;
                  const btnTop = Math.max(cueHeaderHeight + 2, block.topPx + 4);
                  const collidesWithUnlinked = positionedPairs.orphaned.some(
                    (cue) =>
                      cue.unlinked &&
                      typeof cue.unlinkedTopPx === 'number' &&
                      Math.abs(cue.unlinkedTopPx - btnTop) < 24,
                  );
                  if (collidesWithUnlinked) return null;
                  return (
                    <button
                      type="button"
                      className="ntb-cornell-inline-add-btn"
                      style={{top: `${btnTop}px`}}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        addCueAtNodePos(block.nodePos);
                      }}
                      title="Tạo khung câu hỏi cho đoạn này"
                      aria-label="Tạo khung câu hỏi cho đoạn này"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  );
                })()}

                {/* Legacy unlinked / orphaned cues (without in-place unlinkedTopPx) or legacy plain cueText */}
                {(() => {
                  const trayOrphans = positionedPairs.orphaned.filter(
                    (cue) => !(cue.unlinked && typeof cue.unlinkedTopPx === 'number'),
                  );
                  if (trayOrphans.length === 0 && (page.cornell?.cueText ?? '').length === 0) {
                    return null;
                  }
                  return (
                    <div
                      ref={orphanTrayRef}
                      className="pointer-events-auto absolute bottom-1 left-1 right-1 max-h-[140px] space-y-1 overflow-y-auto rounded-b border-t border-dashed border-[var(--chrome-border)] bg-[var(--paper-bg)]/95 px-1.5 pb-1 pt-1"
                    >
                      {trayOrphans.length > 0 && (
                        <div className="text-[9.5px] font-medium text-[var(--text-muted)]">
                          Chưa gắn dòng
                        </div>
                      )}
                      {trayOrphans.map((cue) => {
                        const isRelinking = relinkingCueId === cue.id;
                        return (
                          <div
                            key={cue.id}
                            className={`group flex items-start gap-1 rounded px-1 py-0.5 ${
                              isRelinking ? 'bg-amber-500/15 ring-1 ring-amber-500/60' : ''
                            }`}
                          >
                            <textarea
                              data-cornell-cue-id={cue.id}
                              rows={1}
                              value={cue.text}
                              placeholder="Câu hỏi..."
                              onMouseDown={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const ta = e.target;
                                ta.style.height = 'auto';
                                ta.style.height = `${Math.max(18, ta.scrollHeight)}px`;
                                const nextText = ta.value;
                                onUpdateCornell?.(
                                  page.id,
                                  {
                                    cues: (page.cornell?.cues ?? []).map((item) =>
                                      item.id === cue.id ? {...item, text: nextText} : item,
                                    ),
                                  },
                                  `cornell-cue:${page.id}:${cue.id}`,
                                );
                                setCueMeasureTick((n) => n + 1);
                              }}
                              className="min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[12px] leading-[18px] text-[var(--paper-ink)] outline-none"
                              style={{fontFamily: 'var(--notebook-default-font)'}}
                            />
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isRelinking) {
                                  setRelinkingCueId(null);
                                } else {
                                  setRelinkingCueId(cue.id);
                                  onToast('Bấm vào dòng đáp án bên phải để gắn lại (Esc hủy).');
                                }
                              }}
                              className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--accent)]"
                              title="Gắn lại vào đoạn ghi chú bên phải"
                              aria-label="Gắn lại câu hỏi"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (relinkingCueId === cue.id) setRelinkingCueId(null);
                                onUpdateCornell?.(page.id, {
                                  cues: (page.cornell?.cues ?? []).filter((item) => item.id !== cue.id),
                                });
                                setCueMeasureTick((n) => n + 1);
                              }}
                              className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--surface-danger-ink)]"
                              title="Xóa câu hỏi"
                              aria-label="Xóa câu hỏi"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                      {(page.cornell?.cueText ?? '').length > 0 && (
                        <textarea
                          value={page.cornell?.cueText ?? ''}
                          placeholder="Ghi chú câu hỏi..."
                          rows={2}
                          onMouseDown={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateCornell?.(
                              page.id,
                              {cueText: e.target.value},
                              `cornell-cue-legacy:${page.id}`,
                            )
                          }
                          className="w-full resize-none bg-transparent px-1 text-[13px] leading-[20px] text-[var(--paper-ink)] outline-none"
                          style={{fontFamily: 'var(--notebook-default-font)'}}
                          aria-label="Ghi chú câu hỏi Cornell"
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Right Notes writing area (450px wide, 24 × 27px = 648px) */}
            <div className="relative min-w-0 flex-1">
              {/* Single active recall button: Che đáp án (masks all frames; clicking again reveals all; free notes stay visible) */}
              {hasLinkedPairs ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSetAllPairsHidden(!anyPairHidden);
                  }}
                  className={`ntb-cornell-toggle-btn absolute right-2 top-0.5 z-[11] ${
                    anyPairHidden ? 'is-active' : ''
                  }`}
                  title={
                    anyPairHidden
                      ? 'Mở hết mọi khung đáp án (ghi chú tự do không bị che)'
                      : 'Che mọi khung đáp án để tự ôn (ghi chú tự do không bị che)'
                  }
                  aria-pressed={anyPairHidden}
                >
                  {anyPairHidden ? (
                    <Eye className="h-3 w-3" />
                  ) : (
                    <EyeOff className="h-3 w-3 text-[var(--accent)]" />
                  )}
                  <span>{anyPairHidden ? 'Mở hết' : 'Che đáp án'}</span>
                </button>
              ) : (
                page.cornell?.notesHidden && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleCornellNotesHidden?.(page.id);
                    }}
                    className="ntb-cornell-toggle-btn absolute right-2 top-0.5 z-[11]"
                    title="Hiện lại cột ghi"
                  >
                    <Eye className="h-3 w-3 text-[var(--accent)]" />
                    <span>Mở hết</span>
                  </button>
                )
              )}

              {/* Snapped pair frames rendered behind text */}
              <div className="pointer-events-none absolute inset-0 z-[1]" aria-hidden="true">
                {positionedPairs.placed.map(({cue, pairKey, frameTop, frameBottom}, idx) => {
                  const isResizing = resizePreview?.cueId === cue.id;
                  const effectiveBottom = isResizing ? resizePreview.bottomPx : frameBottom;
                  const heightPx = Math.max(A5_LINE_HEIGHT_PX, effectiveBottom - frameTop);
                  const frameAdj = pairFrameAdjacency[idx];
                  return (
                    <div
                      key={`frame-${cue.id}`}
                      className={`ntb-cornell-pair-frame ${
                        activePairKey === pairKey ? 'is-active' : ''
                      } ${cue.isContinuation ? 'is-continuation' : ''} ${
                        frameAdj?.touchingPrev ? 'is-touching-prev' : ''
                      } ${frameAdj?.touchingNext ? 'is-touching-next' : ''}`}
                      style={{
                        top: `${frameTop}px`,
                        height: `${heightPx}px`,
                      }}
                    />
                  );
                })}
              </div>

              <div
                ref={linedAreaRef}
                className={`notebook-lined-area ntb-cornell-notes-area h-full w-full shrink-0 ${
                  relinkingCueId ? 'is-relink-mode' : ''
                }`}
                style={{
                  height: `${CORNELL_GEOMETRY.bodyHeightPx}px`,
                  paddingLeft: `${CORNELL_GEOMETRY.notesPadLeftPx}px`,
                  paddingRight: `${CORNELL_GEOMETRY.notesPadRightPx}px`,
                }}
                onMouseMove={(e) => {
                  const target = e.target as HTMLElement | null;
                  const blockEl = target?.closest<HTMLElement>('[data-block-id]');
                  const bid = blockEl?.getAttribute('data-block-id') ?? '';
                  const pKey = bid ? blockToPairKeyMap.get(bid) ?? null : null;
                  setHoveredNotesPairKey((prev) => (prev === pKey ? prev : pKey));

                  if (editor && !editor.isDestroyed && linedAreaRef.current) {
                    const dom = editor.view.dom as HTMLElement;
                    const children = Array.from(dom.children);
                    let idx: number | null = null;
                    if (blockEl) {
                      const foundIdx = children.indexOf(blockEl);
                      if (foundIdx >= 0) idx = foundIdx;
                    }
                    if (idx === null) {
                      const linedRect = linedAreaRef.current.getBoundingClientRect();
                      const scaleY = linedRect.height > 0 ? linedRect.height / writingHeightPx : 1;
                      const y = (e.clientY - linedRect.top) / scaleY;
                      const matched = uncuedNoteBlocks.find(
                        (b) => y >= b.topPx - 4 && y <= b.bottomPx + 4,
                      );
                      if (matched) idx = matched.index;
                    }
                    setHoveredNotesBlockIdx((prev) => (prev === idx ? prev : idx));
                  }
                }}
                onMouseLeave={() => setHoveredNotesPairKey(null)}
                onMouseDown={(e) => {
                  if (relinkingCueId) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  handlePointerDown(e);
                }}
                onClick={(e) => {
                  if (relinkingCueId) {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const scaleY = rect.height > 0 ? rect.height / writingHeightPx : 1;
                    const clickY = (e.clientY - rect.top) / scaleY;
                    const nodePos = findNodePosClosestToY(clickY);
                    if (nodePos !== null) relinkCueToNodePos(relinkingCueId, nodePos);
                    return;
                  }
                  handleEditorClick(e);
                }}
                onContextMenu={(e) => {
                  if (!editor || editor.isDestroyed) return;
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('.ntb-table-wrap, .ntb-float-block, .ntb-math-inline, .ntb-math-block, button, input, select, textarea')) return;
                  e.preventDefault();
                  onActivate(pageIndex, editor);
                  onOpenEditorContextMenu(page.id, editor, e.clientX, e.clientY);
                }}
              >
                <EditorContent editor={editor} />
              </div>

              {/* Draggable bottom-edge handles above editor text and masks so shared border belongs to upper frame */}
              <div className="pointer-events-none absolute inset-0 z-[10]" aria-hidden="true">
                {positionedPairs.placed.map(({cue, frameTop, frameBottom}) => {
                  if (isCueAnswerHidden(cue, page.cornell?.notesHidden)) return null;
                  const isResizing = resizePreview?.cueId === cue.id;
                  const effectiveBottom = isResizing ? resizePreview.bottomPx : frameBottom;
                  const heightPx = Math.max(A5_LINE_HEIGHT_PX, effectiveBottom - frameTop);
                  return (
                    <div
                      key={`resize-${cue.id}`}
                      className={`ntb-cornell-resize-handle ${isResizing ? 'is-dragging' : ''}`}
                      style={{top: `${frameTop + heightPx}px`}}
                      title="Kéo để thay đổi độ dài khung đáp án"
                      onMouseDown={(e) =>
                        handleStartFrameResize(e, cue.id, frameTop, effectiveBottom)
                      }
                    />
                  );
                })}
              </div>

              {/* Per-pair active recall masks: ONLY cover linked answer frames */}
              {positionedPairs.placed.map(({cue, pairKey, frameTop, frameBottom}, idx) => {
                if (!isCueAnswerHidden(cue, page.cornell?.notesHidden)) return null;
                const isActive = activePairKey === pairKey;
                const frameAdj = pairFrameAdjacency[idx];
                return (
                  <button
                    key={`mask-${cue.id}`}
                    type="button"
                    className={`ntb-cornell-answer-mask ${isActive ? 'is-active' : ''} ${
                      frameAdj?.touchingPrev ? 'is-touching-prev' : ''
                    } ${frameAdj?.touchingNext ? 'is-touching-next' : ''}`}
                    style={{
                      top: `${frameTop}px`,
                      height: `${Math.max(A5_LINE_HEIGHT_PX, frameBottom - frameTop)}px`,
                    }}
                    onMouseEnter={() => setHoveredNotesPairKey(pairKey)}
                    onMouseLeave={() =>
                      setHoveredNotesPairKey((prev) => (prev === pairKey ? null : prev))
                    }
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleSinglePairHidden(pairKey);
                    }}
                    title="Bấm để mở đáp án của cặp này"
                    aria-label="Mở đáp án"
                  >
                    <EyeOff className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate">Đáp án đã che — bấm để mở</span>
                  </button>
                );
              })}

              {/* Legacy fallback curtain only for older files with notesHidden=true and zero pairs */}
              {!hasLinkedPairs && page.cornell?.notesHidden && (
                <div
                  className="ntb-cornell-notes-mask absolute inset-0 z-[10] flex flex-col items-center justify-center gap-2 text-center"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onToggleCornellNotesHidden?.(page.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggleCornellNotesHidden?.(page.id);
                    }
                  }}
                >
                  <EyeOff className="h-5 w-5 opacity-70" />
                  <span className="text-xs font-medium">Đã che cột ghi để ôn tập</span>
                  <span className="text-[11px] opacity-75">Bấm để hiện lại nội dung</span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Summary box (6 × 27px = 162px) */}
          <div
            className="ntb-cornell-summary-box relative flex shrink-0 flex-col border-t border-[var(--paper-rule-header)] px-4 pb-1 pt-1"
            style={{height: `${CORNELL_GEOMETRY.summaryHeightPx}px`}}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <span className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--paper-header-muted)]">
              Tóm tắt
            </span>
            <textarea
              value={page.cornell?.summaryText ?? ''}
              placeholder="Tóm tắt ý chính của trang..."
              onChange={(e) =>
                onUpdateCornell?.(
                  page.id,
                  {summaryText: e.target.value},
                  `cornell-summary:${page.id}`,
                )
              }
              className="w-full flex-1 resize-none bg-transparent text-[16px] leading-[27px] text-[var(--paper-ink)] outline-none placeholder:italic placeholder:text-[var(--text-muted)]"
              style={{fontFamily: 'var(--notebook-default-font)'}}
              aria-label="Tóm tắt trang Cornell"
            />
          </div>
        </div>
      ) : (
        <div
          ref={linedAreaRef}
          className="notebook-lined-area shrink-0"
          onMouseDown={handlePointerDown}
          onClick={handleEditorClick}
          onContextMenu={(e) => {
            if (!editor || editor.isDestroyed) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('.ntb-table-wrap, .ntb-float-block, .ntb-math-inline, .ntb-math-block, button, input, select, textarea')) return;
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
      )}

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
        maskedIds={isCornell ? cornellBlockResolution.maskedImageIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.imageOffsetYById : undefined}
        getAssetUrl={getAssetUrl}
        onSelectImage={(imgId) => onSelectImage(page.id, imgId)}
        onStartMove={(e, img) => startDrag('move', e, img)}
      />

      {/* Above-text floating graphs layer (z-index: 5) */}
      <PageGraphVisuals
        graphs={pageGraphs}
        layer="above"
        previewRect={graphPreviewRect}
        maskedIds={isCornell ? cornellBlockResolution.maskedGraphIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.graphOffsetYById : undefined}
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
        onUpdateTableGeometry={handleCommitTableGeometry}
        onUpdateCellContent={onUpdateTableCellContent}
        onInsertRow={onInsertTableRow}
        onInsertCol={onInsertTableCol}
        onDeleteRow={onDeleteTableRow}
        onDeleteCol={onDeleteTableCol}
        onDeleteTable={onDeleteTable}
        onTabAppendRow={onTabAppendTableRow}
        onToggleRedactionId={onToggleRedactionId}
        onSelectionTick={onSelectionTick}
        tableCellSelection={tableCellSelection}
        onSelectCellRange={onSelectTableCellRange}
        onTableContextAction={onTableContextAction}
        maskedIds={isCornell ? cornellBlockResolution.maskedTableIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.tableOffsetYById : undefined}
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
        onUpdateFloatGeometry={handleCommitFloatGeometry}
        onUpdateCodeFloat={onUpdateCodeFloat}
        onEditMathFloat={onEditMathFloat}
        onDockFloatToFlow={onDockFloatToFlow}
        onDeleteFloat={onDeleteFloat}
        maskedIds={isCornell ? cornellBlockResolution.maskedFloatIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.floatOffsetYById : undefined}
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
      {selectedImage && !(isCornell && cornellBlockResolution.maskedImageIds.has(selectedImage.id)) && (
        <SelectedImageOverlay
          image={
            isCornell && cornellBlockResolution.imageOffsetYById.has(selectedImage.id)
              ? {
                  ...selectedImage,
                  y:
                    selectedImage.y +
                    (cornellBlockResolution.imageOffsetYById.get(selectedImage.id) ?? 0) /
                      A5_PAGE_HEIGHT_PX,
                }
              : selectedImage
          }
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
      {selectedGraph && !(isCornell && cornellBlockResolution.maskedGraphIds.has(selectedGraph.id)) && (
        <SelectedGraphOverlay
          graph={
            isCornell && cornellBlockResolution.graphOffsetYById.has(selectedGraph.id)
              ? {
                  ...selectedGraph,
                  y:
                    selectedGraph.y +
                    (cornellBlockResolution.graphOffsetYById.get(selectedGraph.id) ?? 0) /
                      A5_PAGE_HEIGHT_PX,
                }
              : selectedGraph
          }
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
