import {Extension} from '@tiptap/core';
import {EditorContent, useEditor, type Editor, type JSONContent} from '@tiptap/react';
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Columns2,
  GripHorizontal,
  Heading,
  Merge,
  Rows2,
  Split,
  Trash2,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {createPortal} from 'react-dom';
import {createNotebookTableCellExtensions} from '../../editor/extensions';
import {
  deserializePresetMarks,
  presetMarksPluginKey,
  serializePresetMarks,
  type PresetMarkJson,
} from '../../editor/extensions/presetMarks';
import {
  createSearchHighlightMetaForCell,
  searchHighlightPluginKey,
} from '../../editor/extensions/searchHighlight';
import {LARGE_FONT_SIZE_THRESHOLD} from '../../editor/fonts';
import {
  findNormalizedRanges,
  normalizeViSearch,
  type SearchMatch,
} from '../../editor/search/notebookSearch';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createEmptyContent,
  getTableRowHeightsPx,
  TABLE_AREA_TOP_PX,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookPageTable,
  type NotebookPageTableCell,
} from '../../types/notebook';
import {
  canMergeRect,
  canSplitCell,
  computeContentMinRowHeights,
  computeMoveTablePosition,
  expandSelectionToMerges,
  findAnchorCoord,
  getCellSpan,
  getColDividerSegments,
  getNormalizedSelectionRect,
  getReadableCellInkColor,
  getRowDividerSegments,
  mergeRowHeightsWithCustom,
  normalizeRowLinesForStorage,
  resizeSingleColumnWidth,
  resizeSingleRowHeight,
  resizeTableColumnsFromLeft,
  resizeTableRowsFromBottom,
  resizeTableRowsFromTop,
  scaleTableColumnsProportionally,
  scaleTableRowsFromTop,
  scaleTableRowsProportionally,
  snapTableYToLine,
  type NormalizedTableRect,
  type TableCellCoord,
  type TableSelectionRange,
} from '../../utils/tableOps';

export interface TableGeometryLayout {
  colLefts: number[];
  rowTops: number[];
  totalWidth: number;
  totalHeight: number;
}

/**
 * Shared absolute-coordinate layout helper for merged/spanning cells.
 * Reused by both interactive FloatingTable and PrintDocument PDF export.
 */
export function computeTableGeometryLayout(
  colWidths: number[],
  rowHeights: number[],
): TableGeometryLayout {
  const colLefts: number[] = [];
  let cx = 0;
  for (let c = 0; c < colWidths.length; c += 1) {
    colLefts.push(cx);
    cx += colWidths[c] ?? TABLE_MIN_COL_WIDTH_PX;
  }
  const rowTops: number[] = [];
  let ry = 0;
  for (let r = 0; r < rowHeights.length; r += 1) {
    rowTops.push(ry);
    ry += rowHeights[r] ?? A5_LINE_HEIGHT_PX;
  }
  return {colLefts, rowTops, totalWidth: cx, totalHeight: ry};
}

function getNextVisibleCell(
  table: NotebookPageTable,
  fromRow: number,
  fromCol: number,
  direction: 1 | -1,
): TableCellCoord | null {
  const rowCount = table.rows.length;
  const colCount = table.colWidths.length;
  const startIdx = fromRow * colCount + fromCol;
  const total = rowCount * colCount;
  for (let i = startIdx + direction; i >= 0 && i < total; i += direction) {
    const r = Math.floor(i / colCount);
    const c = i % colCount;
    const cell = table.rows[r]?.[c];
    if (cell && !cell.mergedInto) {
      return {row: r, col: c};
    }
  }
  return null;
}

export interface ActiveTableCellTarget {
  pageId: string;
  tableId: string;
  rowIndex: number;
  colIndex: number;
  focusEdge?: 'start' | 'end';
}

export interface SelectedTableTarget {
  pageId: string;
  tableId: string;
}

interface ContextMenuState {
  tableId: string;
  rowIndex: number;
  colIndex: number;
  x: number;
  y: number;
}

interface PageTableLayerProps {
  tables: NotebookPageTable[];
  pageId: string;
  pageIndex: number;
  syncNonce: number;
  activeCell: ActiveTableCellTarget | null;
  selectedTable: SelectedTableTarget | null;
  tableCellSelection?: TableSelectionRange | null;
  flashingTableId?: string | null;
  maskedIds?: ReadonlySet<string>;
  offsetYById?: ReadonlyMap<string, number>;
  revealedIds: Set<string>;
  searchQuery: string;
  activeSearchMatch: SearchMatch | null;
  presetMarksRef: React.MutableRefObject<PresetMarkJson[] | null>;
  onActivateCellEditor: (pageIndex: number, editor: Editor) => void;
  onFocusCell: (target: ActiveTableCellTarget) => void;
  onSelectTable: (target: SelectedTableTarget | null) => void;
  onSelectCellRange?: (
    target: {pageId: string; tableId: string; range: TableSelectionRange} | null,
  ) => void;
  onTableContextAction?: (
    action: 'merge' | 'split' | 'toggleHeaderRow' | 'distributeCols',
    pageId: string,
    tableId: string,
  ) => void;
  onUpdateTableGeometry: (
    pageId: string,
    tableId: string,
    next: {x: number; y: number; colWidths: number[]; rowLines?: number[]; rowHeights?: number[]},
  ) => void;
  onUpdateCellContent: (
    pageId: string,
    tableId: string,
    rowIndex: number,
    colIndex: number,
    content: JSONContent,
    coalesceKey?: string,
  ) => void;
  onInsertRow: (
    pageId: string,
    tableId: string,
    atIndex: number,
    currentTableHeight: number,
  ) => void;
  onInsertCol: (pageId: string, tableId: string, atIndex: number) => void;
  onDeleteRow: (pageId: string, tableId: string, rowIndex: number) => void;
  onDeleteCol: (pageId: string, tableId: string, colIndex: number) => void;
  onDeleteTable: (pageId: string, tableId: string) => void;
  onTabAppendRow: (
    pageId: string,
    tableId: string,
    currentTableHeight: number,
  ) => void;
  onToggleRedactionId: (id: string) => void;
  onSelectionTick: () => void;
  onToast: (message: string) => void;
}

function extractFontSizePx(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/(\d+(?:\.\d+)?)\s*px/i);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function paragraphNeedsDoubleSpan(node: JSONContent): boolean {
  if (!Array.isArray(node.content)) return false;
  for (const child of node.content) {
    if (Array.isArray(child.marks)) {
      for (const mark of child.marks) {
        if (mark.type === 'textStyle') {
          const size = extractFontSizePx(mark.attrs?.fontSize);
          if (size !== null && size >= LARGE_FONT_SIZE_THRESHOLD) return true;
        }
      }
    }
  }
  return false;
}

function renderTextWithSearch(
  text: string,
  needle: string,
  keyPrefix: string,
  matchState: {
    pos: number;
    activeFrom: number | null;
    activeTo: number | null;
  },
): React.ReactNode {
  const startPos = matchState.pos;
  matchState.pos += text.length;

  if (!needle) return text;
  const ranges = findNormalizedRanges(text, needle);
  if (ranges.length === 0) return text;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < ranges.length; i += 1) {
    const r = ranges[i];
    if (r.start > cursor) {
      parts.push(text.slice(cursor, r.start));
    }
    const absFrom = startPos + r.start;
    const absTo = startPos + r.end;
    const isActive =
      matchState.activeFrom === absFrom && matchState.activeTo === absTo;
    parts.push(
      <span
        key={`${keyPrefix}-s${i}`}
        className={
          isActive
            ? 'ntb-search-match ntb-search-match-active'
            : 'ntb-search-match'
        }
      >
        {text.slice(r.start, r.end)}
      </span>,
    );
    cursor = r.end;
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

/**
 * Shared lightweight rich-text renderer for inactive table cells and PrintDocument.
 */
export function renderStaticTableCellNodes(
  content: JSONContent | null | undefined,
  options: {
    revealedIds?: Set<string>;
    revealAllRedactions?: boolean;
    searchQuery?: string;
    activeMatchFrom?: number | null;
    activeMatchTo?: number | null;
  } = {},
): React.ReactNode {
  const blocks = Array.isArray(content?.content) ? content.content : [];
  if (blocks.length === 0) {
    return <p />;
  }

  const needle = options.searchQuery ? normalizeViSearch(options.searchQuery) : '';
  const matchState = {
    pos: 0,
    activeFrom: options.activeMatchFrom ?? null,
    activeTo: options.activeMatchTo ?? null,
  };

  return blocks.map((block, bIdx) => {
    if (block.type !== 'paragraph') return null;
    // ProseMirror paragraph open token
    matchState.pos += 1;

    const doubleSpan = paragraphNeedsDoubleSpan(block);
    const children = Array.isArray(block.content)
      ? block.content.map((child, cIdx) => {
          const key = `tc-${bIdx}-${cIdx}`;
          if (child.type === 'hardBreak') {
            matchState.pos += 1;
            return <br key={key} />;
          }
          if (child.type !== 'text' || typeof child.text !== 'string') {
            return null;
          }

          let el: React.ReactNode = renderTextWithSearch(
            child.text,
            needle,
            key,
            matchState,
          );
          const marks = Array.isArray(child.marks) ? child.marks : [];

          for (let i = 0; i < marks.length; i += 1) {
            const mark = marks[i];
            const markKey = `${key}-m${i}`;
            switch (mark.type) {
              case 'bold':
                el = <strong key={markKey}>{el}</strong>;
                break;
              case 'italic':
                el = <em key={markKey}>{el}</em>;
                break;
              case 'underline':
                el = <u key={markKey}>{el}</u>;
                break;
              case 'textStyle': {
                const style: React.CSSProperties = {};
                if (typeof mark.attrs?.fontFamily === 'string' && mark.attrs.fontFamily) {
                  style.fontFamily = mark.attrs.fontFamily;
                }
                if (typeof mark.attrs?.fontSize === 'string' && mark.attrs.fontSize) {
                  style.fontSize = mark.attrs.fontSize;
                }
                if (typeof mark.attrs?.color === 'string' && mark.attrs.color) {
                  style.color = mark.attrs.color;
                }
                el = (
                  <span key={markKey} style={style}>
                    {el}
                  </span>
                );
                break;
              }
              case 'highlight': {
                const color =
                  typeof mark.attrs?.color === 'string' && mark.attrs.color
                    ? mark.attrs.color
                    : '#fef08a';
                el = (
                  <mark key={markKey} style={{backgroundColor: color}}>
                    {el}
                  </mark>
                );
                break;
              }
              case 'redaction': {
                const id =
                  typeof mark.attrs?.id === 'string' && mark.attrs.id
                    ? mark.attrs.id
                    : undefined;
                const isRevealed =
                  Boolean(options.revealAllRedactions) ||
                  Boolean(id && options.revealedIds?.has(id));
                el = (
                  <span
                    key={markKey}
                    data-redaction-id={id}
                    className={
                      isRevealed
                        ? 'ntb-redaction ntb-redaction-revealed'
                        : 'ntb-redaction'
                    }
                  >
                    {el}
                  </span>
                );
                break;
              }
              default:
                break;
            }
          }
          return <React.Fragment key={key}>{el}</React.Fragment>;
        })
      : null;

    // ProseMirror paragraph close token
    matchState.pos += 1;

    return (
      <p key={`p-${bIdx}`} data-line-span={doubleSpan ? '2' : undefined}>
        {children && children.length > 0 ? children : null}
      </p>
    );
  });
}

function createTableCellTabExtension(
  onTabRef: React.MutableRefObject<() => boolean>,
  onShiftTabRef: React.MutableRefObject<() => boolean>,
) {
  return Extension.create({
    name: 'tableCellTabNav',
    priority: 1000,
    addKeyboardShortcuts() {
      return {
        Tab: () => {
          if (this.editor.view.composing) return false;
          return onTabRef.current();
        },
        'Shift-Tab': () => {
          if (this.editor.view.composing) return false;
          return onShiftTabRef.current();
        },
      };
    },
  });
}

interface ActiveTableCellEditorProps {
  cell: NotebookPageTableCell;
  pageId: string;
  pageIndex: number;
  tableId: string;
  rowIndex: number;
  colIndex: number;
  focusEdge: 'start' | 'end';
  syncNonce: number;
  searchQuery: string;
  activeSearchMatch: SearchMatch | null;
  presetMarksRef: React.MutableRefObject<PresetMarkJson[] | null>;
  onActivateCellEditor: (pageIndex: number, editor: Editor) => void;
  onUpdateCellContent: (
    pageId: string,
    tableId: string,
    rowIndex: number,
    colIndex: number,
    content: JSONContent,
    coalesceKey?: string,
  ) => void;
  onTab: () => boolean;
  onShiftTab: () => boolean;
  onToggleRedactionId: (id: string) => void;
  onSelectionTick: () => void;
}

const ActiveTableCellEditor: React.FC<ActiveTableCellEditorProps> = ({
  cell,
  pageId,
  pageIndex,
  tableId,
  rowIndex,
  colIndex,
  focusEdge,
  syncNonce,
  searchQuery,
  activeSearchMatch,
  presetMarksRef,
  onActivateCellEditor,
  onUpdateCellContent,
  onTab,
  onShiftTab,
  onToggleRedactionId,
  onSelectionTick,
}) => {
  const pendingImeUpdateRef = useRef(false);
  const lastSyncNonceRef = useRef(syncNonce);
  const lastCellIdRef = useRef(cell.id);
  const pointerDownPosRef = useRef<{x: number; y: number} | null>(null);

  const onTabRef = useRef(onTab);
  onTabRef.current = onTab;
  const onShiftTabRef = useRef(onShiftTab);
  onShiftTabRef.current = onShiftTab;

  const latestPropsRef = useRef({
    pageId,
    pageIndex,
    tableId,
    rowIndex,
    colIndex,
    presetMarksRef,
    onActivateCellEditor,
    onUpdateCellContent,
    onSelectionTick,
  });
  latestPropsRef.current = {
    pageId,
    pageIndex,
    tableId,
    rowIndex,
    colIndex,
    presetMarksRef,
    onActivateCellEditor,
    onUpdateCellContent,
    onSelectionTick,
  };

  const extensions = useMemo(
    () => [
      createTableCellTabExtension(onTabRef, onShiftTabRef),
      ...createNotebookTableCellExtensions(),
    ],
    [],
  );

  const editor = useEditor({
    extensions,
    content: cell.content ?? createEmptyContent(),
    editorProps: {
      attributes: {
        spellcheck: 'false',
        autocomplete: 'off',
        autocorrect: 'off',
        autocapitalize: 'off',
        'aria-label': `Ô hàng ${rowIndex + 1}, cột ${colIndex + 1}`,
      },
    },
    immediatelyRender: true,
    onFocus: ({editor: ed}) => {
      const p = latestPropsRef.current;
      p.onActivateCellEditor(p.pageIndex, ed);

      if (
        !ed.view.composing &&
        ed.state.selection.empty &&
        ed.state.selection.$from.parent.content.size === 0 &&
        !ed.state.storedMarks &&
        p.presetMarksRef.current &&
        p.presetMarksRef.current.length > 0
      ) {
        const restored = deserializePresetMarks(p.presetMarksRef.current, ed.schema);
        if (restored.length > 0) {
          ed.view.dispatch(
            ed.state.tr
              .setStoredMarks(restored)
              .setMeta(presetMarksPluginKey, {action: 'sync'}),
          );
        }
      }
      p.onSelectionTick();
    },
    onUpdate: ({editor: ed}) => {
      if (ed.view.composing) {
        pendingImeUpdateRef.current = true;
        return;
      }
      const p = latestPropsRef.current;
      p.onUpdateCellContent(
        p.pageId,
        p.tableId,
        p.rowIndex,
        p.colIndex,
        ed.getJSON(),
        `table:${p.tableId}:${p.rowIndex}:${p.colIndex}`,
      );
    },
    onSelectionUpdate: ({editor: ed}) => {
      if (ed.view.composing) return;
      latestPropsRef.current.onSelectionTick();
    },
    onTransaction: ({editor: ed, transaction}) => {
      if (ed.view.composing) return;
      const p = latestPropsRef.current;
      if (transaction.storedMarksSet && ed.state.selection.empty) {
        p.presetMarksRef.current =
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
        p.presetMarksRef.current = null;
      }
      if (
        transaction.docChanged ||
        transaction.selectionSet ||
        transaction.storedMarksSet
      ) {
        p.onSelectionTick();
      }
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    onActivateCellEditor(pageIndex, editor);
    window.requestAnimationFrame(() => {
      if (!editor.isDestroyed) {
        try {
          editor.view.dom.focus({preventScroll: true});
        } catch {
          // Ignore focus errors in edge environments
        }
        editor.commands.focus(focusEdge, {scrollIntoView: false});
      }
    });
  }, [editor, pageIndex, onActivateCellEditor, focusEdge]);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const handleCompositionEnd = () => {
      window.setTimeout(() => {
        if (editor.isDestroyed) return;
        if (pendingImeUpdateRef.current) {
          pendingImeUpdateRef.current = false;
          const p = latestPropsRef.current;
          p.onUpdateCellContent(
            p.pageId,
            p.tableId,
            p.rowIndex,
            p.colIndex,
            editor.getJSON(),
            `table:${p.tableId}:${p.rowIndex}:${p.colIndex}`,
          );
        }
        latestPropsRef.current.onSelectionTick();
      }, 0);
    };
    dom.addEventListener('compositionend', handleCompositionEnd);
    return () => {
      dom.removeEventListener('compositionend', handleCompositionEnd);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    const cellChanged = lastCellIdRef.current !== cell.id;
    const syncChanged = lastSyncNonceRef.current !== syncNonce;
    if (!cellChanged && !syncChanged) return;

    lastCellIdRef.current = cell.id;
    lastSyncNonceRef.current = syncNonce;
    if (editor.view.composing) return;

    const prevSel = editor.state.selection;
    editor.commands.setContent(cell.content ?? createEmptyContent(), {
      emitUpdate: false,
    });
    if (!cellChanged && syncChanged) {
      const maxPos = editor.state.doc.content.size;
      const safePos = Math.max(1, Math.min(maxPos - 1, prevSel.from));
      try {
        editor.commands.setTextSelection(safePos);
      } catch {
        // Ignore if doc changed drastically
      }
    }
  }, [editor, cell.id, cell.content, syncNonce]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const meta = createSearchHighlightMetaForCell(
      searchQuery,
      activeSearchMatch,
      pageId,
      tableId,
      rowIndex,
      colIndex,
    );
    editor.view.dispatch(editor.state.tr.setMeta(searchHighlightPluginKey, meta));
  }, [editor, searchQuery, activeSearchMatch, pageId, tableId, rowIndex, colIndex, syncNonce]);

  return (
    <div
      onMouseDown={(e) => {
        pointerDownPosRef.current = {x: e.clientX, y: e.clientY};
      }}
      onClick={(e) => {
        const start = pointerDownPosRef.current;
        pointerDownPosRef.current = null;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) {
          return;
        }
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return;
        const target = e.target as HTMLElement | null;
        const redactionEl = target?.closest('.ntb-redaction') as HTMLElement | null;
        if (!redactionEl) return;
        const id = redactionEl.getAttribute('data-redaction-id');
        if (id) onToggleRedactionId(id);
      }}
    >
      <EditorContent editor={editor} />
    </div>
  );
};

interface FloatingTableProps {
  table: NotebookPageTable;
  pageId: string;
  pageIndex: number;
  syncNonce: number;
  activeCell: ActiveTableCellTarget | null;
  selectedTable: SelectedTableTarget | null;
  tableCellSelection?: TableSelectionRange | null;
  isFlashing?: boolean;
  isMasked?: boolean;
  offsetYPx?: number;
  revealedIds: Set<string>;
  searchQuery: string;
  activeSearchMatch: SearchMatch | null;
  presetMarksRef: React.MutableRefObject<PresetMarkJson[] | null>;
  layerRef: React.RefObject<HTMLDivElement | null>;
  tableHeightsRef: React.MutableRefObject<Map<string, number>>;
  onActivateCellEditor: (pageIndex: number, editor: Editor) => void;
  onFocusCell: (target: ActiveTableCellTarget) => void;
  onSelectTable: (target: SelectedTableTarget | null) => void;
  onSelectCellRange?: (
    target: {pageId: string; tableId: string; range: TableSelectionRange} | null,
  ) => void;
  onDeleteTable: (pageId: string, tableId: string) => void;
  onUpdateTableGeometry: (
    pageId: string,
    tableId: string,
    next: {x: number; y: number; colWidths: number[]; rowLines?: number[]; rowHeights?: number[]},
  ) => void;
  onUpdateCellContent: (
    pageId: string,
    tableId: string,
    rowIndex: number,
    colIndex: number,
    content: JSONContent,
    coalesceKey?: string,
  ) => void;
  onTabAppendRow: (
    pageId: string,
    tableId: string,
    currentTableHeight: number,
  ) => void;
  onToggleRedactionId: (id: string) => void;
  onSelectionTick: () => void;
  onOpenContextMenu: (menu: ContextMenuState) => void;
}

const FloatingTable: React.FC<FloatingTableProps> = ({
  table,
  pageId,
  pageIndex,
  syncNonce,
  activeCell,
  selectedTable,
  tableCellSelection = null,
  isFlashing = false,
  isMasked = false,
  offsetYPx = 0,
  revealedIds,
  searchQuery,
  activeSearchMatch,
  presetMarksRef,
  layerRef,
  tableHeightsRef,
  onActivateCellEditor,
  onFocusCell,
  onSelectTable,
  onSelectCellRange,
  onDeleteTable,
  onUpdateTableGeometry,
  onUpdateCellContent,
  onTabAppendRow,
  onToggleRedactionId,
  onSelectionTick,
  onOpenContextMenu,
}) => {
  const [rowHeights, setRowHeights] = useState<number[]>(() =>
    getTableRowHeightsPx(table, A5_LINE_HEIGHT_PX),
  );
  const [dragPreview, setDragPreview] = useState<{
    x: number;
    y: number;
    colWidths: number[];
    rowHeights: number[];
  } | null>(null);
  const [activeResizeHandle, setActiveResizeHandle] = useState<string | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const innerMeasureRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const rowMeasureInfoRef = useRef<{
    singleRowMins: number[];
    mergedCells: Array<{row: number; rowSpan: number; naturalHeight: number}>;
    contentMinHeights: number[];
  }>({
    singleRowMins: table.rows.map(() => A5_LINE_HEIGHT_PX),
    mergedCells: [],
    contentMinHeights: table.rows.map(() => A5_LINE_HEIGHT_PX),
  });
  const lastTableRef = useRef(table);
  lastTableRef.current = table;

  const isTableActive =
    Boolean(activeCell) &&
    activeCell?.pageId === pageId &&
    activeCell?.tableId === table.id;
  const isTableSelected =
    Boolean(selectedTable) &&
    selectedTable?.pageId === pageId &&
    selectedTable?.tableId === table.id;

  const displayX = dragPreview?.x ?? table.x;
  const displayY = dragPreview?.y ?? table.y;
  const displayColWidths = dragPreview?.colWidths ?? table.colWidths;
  const displayRowHeights = dragPreview?.rowHeights ?? rowHeights;
  const totalWidth = displayColWidths.reduce((sum, w) => sum + w, 0);

  const totalTableHeight = useMemo(() => {
    let sum = 0;
    for (let r = 0; r < table.rows.length; r += 1) {
      sum += displayRowHeights[r] ?? A5_LINE_HEIGHT_PX;
    }
    return sum;
  }, [table.rows.length, displayRowHeights]);

  // Keep table height registry synced for row-add boundary checks
  useLayoutEffect(() => {
    tableHeightsRef.current.set(table.id, totalTableHeight);
    return () => {
      tableHeightsRef.current.delete(table.id);
    };
  }, [table.id, totalTableHeight, tableHeightsRef]);

  // Ensure table visual Y stays on an exact ruled line inside 810px writing area even if content grows
  const clampedDisplayY = snapTableYToLine(
    displayY,
    totalTableHeight,
    A5_LINE_HEIGHT_PX,
    A5_CONTENT_HEIGHT_PX,
  );

  const gridRef = useRef<HTMLDivElement | null>(null);
  const cellDragAnchorRef = useRef<TableCellCoord | null>(null);
  const cellDragMovedRef = useRef(false);

  // Measure natural height of every inner cell wrapper & snap each row to multiples of 27px
  // First pass handles rowSpan === 1; second pass expands the last row of taller merged cells.
  // Saved custom rowHeights are honored whenever >= the measured content minimum.
  const measureRows = useCallback(() => {
    const measuredCells: Array<{row: number; rowSpan: number; naturalHeight: number}> = [];
    const singleRowMins = table.rows.map(() => A5_LINE_HEIGHT_PX);
    const mergedCells: Array<{row: number; rowSpan: number; naturalHeight: number}> = [];

    for (let r = 0; r < table.rows.length; r += 1) {
      const row = table.rows[r];
      for (const cell of row) {
        if (!cell || cell.mergedInto) continue;
        const {rowSpan} = getCellSpan(cell);
        const el = innerMeasureRefs.current.get(cell.id);
        const naturalHeight = el ? el.offsetHeight : A5_LINE_HEIGHT_PX;
        measuredCells.push({row: r, rowSpan, naturalHeight});
        if (rowSpan > 1) {
          mergedCells.push({row: r, rowSpan, naturalHeight});
        } else {
          const needed =
            Math.max(1, Math.ceil((naturalHeight - 0.5) / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
          if (needed > singleRowMins[r]) singleRowMins[r] = needed;
        }
      }
    }

    const contentMinHeights = computeContentMinRowHeights(
      table.rows.length,
      measuredCells,
      A5_LINE_HEIGHT_PX,
    );
    rowMeasureInfoRef.current = {singleRowMins, mergedCells, contentMinHeights};

    const savedHeightsPx = getTableRowHeightsPx(table, A5_LINE_HEIGHT_PX);
    const nextHeights = mergeRowHeightsWithCustom(
      contentMinHeights,
      savedHeightsPx,
      A5_LINE_HEIGHT_PX,
    );

    setRowHeights((prev) => {
      if (
        prev.length === nextHeights.length &&
        prev.every((v, i) => v === nextHeights[i])
      ) {
        return prev;
      }
      return nextHeights;
    });
  }, [table.rows, table.rowLines, table.rowHeights]);

  useLayoutEffect(() => {
    measureRows();
  }, [measureRows, displayColWidths, table.rows, table.rowLines, table.rowHeights, syncNonce]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureRows();
    });
    for (const el of innerMeasureRefs.current.values()) {
      ro.observe(el);
    }
    return () => ro.disconnect();
  }, [table.rows, measureRows]);

  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };
  }, []);

  const attachDragTracking = useCallback(
    (
      startClientX: number,
      startClientY: number,
      onRecompute: (clientX: number, clientY: number) => void,
      onFinish: (clientX: number, clientY: number) => void,
      options?: {cursor?: string; onCancel?: () => void},
    ) => {
      const layerEl = layerRef.current;
      if (!layerEl) return;

      cleanupDragRef.current?.();

      const AUTO_SCROLL_EDGE_PX = 48;
      const AUTO_SCROLL_MAX_SPEED_PX = 18;
      const prevBodyCursor = document.body.style.cursor;
      if (options?.cursor) {
        document.body.style.cursor = options.cursor;
      }

      let lastClientX = startClientX;
      let lastClientY = startClientY;
      let autoScrollRaf: number | null = null;
      let wheelRaf: number | null = null;
      let disposed = false;

      const findScrollContainer = (el: HTMLElement | null): HTMLElement | null => {
        let curr = el?.parentElement ?? null;
        while (curr) {
          const style = window.getComputedStyle(curr);
          const overflowY = style.overflowY;
          if (
            (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
            curr.scrollHeight > curr.clientHeight
          ) {
            return curr;
          }
          curr = curr.parentElement;
        }
        return null;
      };

      const getAutoScrollStep = (scrollEl: HTMLElement, clientY: number): number => {
        const maxScrollTop = scrollEl.scrollHeight - scrollEl.clientHeight;
        if (maxScrollTop <= 0) return 0;

        const rect = scrollEl.getBoundingClientRect();
        if (clientY < rect.top + AUTO_SCROLL_EDGE_PX && scrollEl.scrollTop > 0) {
          const ratio = Math.min(
            1,
            Math.max(0, (rect.top + AUTO_SCROLL_EDGE_PX - clientY) / AUTO_SCROLL_EDGE_PX),
          );
          return -Math.max(1, Math.ceil(ratio * AUTO_SCROLL_MAX_SPEED_PX));
        }
        if (clientY > rect.bottom - AUTO_SCROLL_EDGE_PX && scrollEl.scrollTop < maxScrollTop) {
          const ratio = Math.min(
            1,
            Math.max(0, (clientY - (rect.bottom - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX),
          );
          return Math.max(1, Math.ceil(ratio * AUTO_SCROLL_MAX_SPEED_PX));
        }
        return 0;
      };

      const runRecompute = () => {
        if (disposed) return;
        onRecompute(lastClientX, lastClientY);
      };

      const stopAutoScroll = () => {
        if (autoScrollRaf !== null) {
          cancelAnimationFrame(autoScrollRaf);
          autoScrollRaf = null;
        }
      };

      const tickAutoScroll = () => {
        autoScrollRaf = null;
        if (disposed) return;
        const scrollEl = findScrollContainer(layerRef.current);
        if (!scrollEl) return;
        const step = getAutoScrollStep(scrollEl, lastClientY);
        if (step === 0) return;

        const prevTop = scrollEl.scrollTop;
        scrollEl.scrollTop += step;
        if (scrollEl.scrollTop !== prevTop) {
          runRecompute();
          autoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }
      };

      const ensureAutoScroll = () => {
        if (disposed || autoScrollRaf !== null) return;
        const scrollEl = findScrollContainer(layerRef.current);
        if (!scrollEl) return;
        if (getAutoScrollStep(scrollEl, lastClientY) !== 0) {
          autoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }
      };

      const scheduleWheelRecompute = () => {
        if (wheelRaf !== null) return;
        wheelRaf = requestAnimationFrame(() => {
          wheelRaf = null;
          runRecompute();
          ensureAutoScroll();
        });
      };

      const handleMove = (ev: PointerEvent) => {
        lastClientX = ev.clientX;
        lastClientY = ev.clientY;
        runRecompute();
        ensureAutoScroll();
      };

      const handleScrollOrResize = () => {
        runRecompute();
        ensureAutoScroll();
      };

      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          runRecompute();
          ensureAutoScroll();
        });
        let curr: HTMLElement | null = layerEl;
        for (let depth = 0; curr && depth < 6; depth += 1) {
          resizeObserver.observe(curr);
          curr = curr.parentElement;
        }
      }

      const detach = () => {
        if (disposed) return;
        disposed = true;
        stopAutoScroll();
        if (wheelRaf !== null) {
          cancelAnimationFrame(wheelRaf);
          wheelRaf = null;
        }
        resizeObserver?.disconnect();
        if (options?.cursor) {
          document.body.style.cursor = prevBodyCursor;
        }
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleCancel);
        window.removeEventListener('keydown', handleKeyDown, true);
        window.removeEventListener('scroll', handleScrollOrResize, true);
        window.removeEventListener('wheel', scheduleWheelRecompute, true);
        window.removeEventListener('resize', handleScrollOrResize);
        if (cleanupDragRef.current === detach) {
          cleanupDragRef.current = null;
        }
      };

      const handleUp = () => {
        runRecompute();
        const finalX = lastClientX;
        const finalY = lastClientY;
        detach();
        onFinish(finalX, finalY);
      };

      const handleCancel = () => {
        detach();
        options?.onCancel?.();
      };

      const handleKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          detach();
          options?.onCancel?.();
        }
      };

      cleanupDragRef.current = detach;
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleCancel);
      window.addEventListener('keydown', handleKeyDown, true);
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('wheel', scheduleWheelRecompute, {capture: true, passive: true});
      window.addEventListener('resize', handleScrollOrResize);
    },
    [layerRef],
  );

  const startMoveTable = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const layerEl = layerRef.current;
    if (!layerEl) return;
    const startRect = layerEl.getBoundingClientRect();
    if (startRect.width <= 0 || startRect.height <= 0) return;

    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = table.x;
    const startY = clampedDisplayY;
    const colWidths = [...table.colWidths];
    const baseRowHeights = [...rowHeights];
    const tblW = colWidths.reduce((s, w) => s + w, 0);
    const tblH = totalTableHeight;

    const startLogicalX =
      ((startClientX - startRect.left) / startRect.width) * A5_PAGE_WIDTH_PX;
    const startLogicalY =
      ((startClientY - startRect.top) / startRect.height) * A5_CONTENT_HEIGHT_PX;
    const grabOffsetX = startLogicalX - startX;
    const grabOffsetY = startLogicalY - startY;

    let lastX = startX;
    let lastY = startY;
    let didMove = false;

    onSelectTable({pageId, tableId: table.id});

    attachDragTracking(
      startClientX,
      startClientY,
      (clientX, clientY) => {
        const currentLayerEl = layerRef.current;
        if (!currentLayerEl) return;
        const rect = currentLayerEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const logicalX = ((clientX - rect.left) / rect.width) * A5_PAGE_WIDTH_PX;
        const logicalY = ((clientY - rect.top) / rect.height) * A5_CONTENT_HEIGHT_PX;
        // Snap Y directly to ruled lines during drag (never drift mid-line)
        const {x: nextX, y: nextY} = computeMoveTablePosition(
          logicalX - grabOffsetX,
          logicalY - grabOffsetY,
          tblW,
          tblH,
          A5_LINE_HEIGHT_PX,
          A5_CONTENT_HEIGHT_PX,
          A5_PAGE_WIDTH_PX,
          TABLE_SIDE_PAD_PX,
        );

        if (
          Math.hypot(clientX - startClientX, clientY - startClientY) > 3 ||
          Math.abs(nextX - startX) > 1 ||
          nextY !== startY
        ) {
          didMove = true;
        }

        if (nextX !== lastX || nextY !== lastY) {
          lastX = nextX;
          lastY = nextY;
          setDragPreview({x: lastX, y: lastY, colWidths, rowHeights: baseRowHeights});
        }
      },
      () => {
        setDragPreview(null);
        if (!didMove) return;

        const snappedY = snapTableYToLine(
          lastY,
          tblH,
          A5_LINE_HEIGHT_PX,
          A5_CONTENT_HEIGHT_PX,
        );
        if (lastX === startX && snappedY === startY) return;

        onUpdateTableGeometry(pageId, table.id, {
          x: lastX,
          y: snappedY,
          colWidths,
        });
      },
      {
        cursor: 'grabbing',
        onCancel: () => setDragPreview(null),
      },
    );
  };

  const startResizeColumn = (
    e: React.PointerEvent<HTMLDivElement>,
    colIndex: number,
  ) => {
    if (e.button !== 0) return;
    const layerEl = layerRef.current;
    if (!layerEl) return;
    const startRect = layerEl.getBoundingClientRect();
    if (startRect.width <= 0 || startRect.height <= 0) return;

    e.preventDefault();
    e.stopPropagation();

    const baseColWidths = [...table.colWidths];
    const baseRowHeights = [...rowHeights];
    const tableX = table.x;
    const tableY = clampedDisplayY;
    let colLeftLogicalX = tableX;
    for (let i = 0; i < colIndex; i += 1) {
      colLeftLogicalX += baseColWidths[i];
    }
    const colRightLogicalX = colLeftLogicalX + baseColWidths[colIndex];
    const startLogicalX =
      ((e.clientX - startRect.left) / startRect.width) * A5_PAGE_WIDTH_PX;
    const grabOffsetX = startLogicalX - colRightLogicalX;

    let latestWidths = baseColWidths;
    const handleKey = `col-${colIndex}`;
    setActiveResizeHandle(handleKey);

    attachDragTracking(
      e.clientX,
      e.clientY,
      (clientX) => {
        const currentLayerEl = layerRef.current;
        if (!currentLayerEl) return;
        const rect = currentLayerEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const logicalX = ((clientX - rect.left) / rect.width) * A5_PAGE_WIDTH_PX;
        const targetW = logicalX - grabOffsetX - colLeftLogicalX;
        const nextWidths = resizeSingleColumnWidth(baseColWidths, colIndex, targetW, tableX);
        if (nextWidths[colIndex] === latestWidths[colIndex]) return;

        latestWidths = nextWidths;
        setDragPreview({x: tableX, y: tableY, colWidths: latestWidths, rowHeights: baseRowHeights});
      },
      () => {
        setActiveResizeHandle(null);
        setDragPreview(null);
        if (latestWidths.some((w, i) => w !== baseColWidths[i])) {
          onUpdateTableGeometry(pageId, table.id, {
            x: tableX,
            y: tableY,
            colWidths: latestWidths,
          });
        }
      },
      {
        cursor: 'col-resize',
        onCancel: () => {
          setActiveResizeHandle(null);
          setDragPreview(null);
        },
      },
    );
  };

  const startResizeRow = (
    e: React.PointerEvent<HTMLDivElement>,
    rowIndex: number,
  ) => {
    if (e.button !== 0) return;
    const layerEl = layerRef.current;
    if (!layerEl) return;
    const startRect = layerEl.getBoundingClientRect();
    if (startRect.width <= 0 || startRect.height <= 0) return;

    e.preventDefault();
    e.stopPropagation();

    const baseColWidths = [...table.colWidths];
    const baseRowHeights = [...rowHeights];
    const {singleRowMins, mergedCells} = rowMeasureInfoRef.current;
    const tableX = table.x;
    const tableY = clampedDisplayY;
    let rowTopLogicalY = tableY;
    for (let i = 0; i < rowIndex; i += 1) {
      rowTopLogicalY += baseRowHeights[i];
    }
    const rowBottomLogicalY = rowTopLogicalY + baseRowHeights[rowIndex];
    const startLogicalY =
      ((e.clientY - startRect.top) / startRect.height) * A5_CONTENT_HEIGHT_PX;
    const grabOffsetY = startLogicalY - rowBottomLogicalY;

    let latestHeights = baseRowHeights;
    const handleKey = `row-${rowIndex}`;
    setActiveResizeHandle(handleKey);

    attachDragTracking(
      e.clientX,
      e.clientY,
      (_clientX, clientY) => {
        const currentLayerEl = layerRef.current;
        if (!currentLayerEl) return;
        const rect = currentLayerEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const logicalY = ((clientY - rect.top) / rect.height) * A5_CONTENT_HEIGHT_PX;
        const targetH = logicalY - grabOffsetY - rowTopLogicalY;
        const nextHeights = resizeSingleRowHeight(
          baseRowHeights,
          singleRowMins,
          rowIndex,
          targetH,
          tableY,
          mergedCells,
          A5_LINE_HEIGHT_PX,
          A5_CONTENT_HEIGHT_PX,
        );
        if (nextHeights[rowIndex] === latestHeights[rowIndex]) return;

        latestHeights = nextHeights;
        setDragPreview({x: tableX, y: tableY, colWidths: baseColWidths, rowHeights: latestHeights});
      },
      () => {
        setActiveResizeHandle(null);
        setDragPreview(null);
        if (latestHeights.some((h, i) => h !== baseRowHeights[i])) {
          onUpdateTableGeometry(pageId, table.id, {
            x: tableX,
            y: tableY,
            colWidths: baseColWidths,
            rowLines: normalizeRowLinesForStorage(latestHeights, {lineH: A5_LINE_HEIGHT_PX}),
          });
        }
      },
      {
        cursor: 'row-resize',
        onCancel: () => {
          setActiveResizeHandle(null);
          setDragPreview(null);
        },
      },
    );
  };

  type OuterResizeMode =
    | 'left'
    | 'right'
    | 'top'
    | 'bottom'
    | 'nw'
    | 'ne'
    | 'sw'
    | 'corner';

  const startResizeTableOuter = (
    e: React.PointerEvent<HTMLDivElement>,
    mode: OuterResizeMode,
  ) => {
    if (e.button !== 0) return;
    const layerEl = layerRef.current;
    if (!layerEl) return;
    const startRect = layerEl.getBoundingClientRect();
    if (startRect.width <= 0 || startRect.height <= 0) return;

    e.preventDefault();
    e.stopPropagation();
    onSelectTable({pageId, tableId: table.id});

    const baseColWidths = [...table.colWidths];
    const baseRowHeights = [...rowHeights];
    const {singleRowMins, mergedCells} = rowMeasureInfoRef.current;
    const startX = table.x;
    const startY = clampedDisplayY;
    const startTotalW = baseColWidths.reduce((s, w) => s + w, 0);
    const startTotalH = baseRowHeights.reduce((s, h) => s + h, 0);
    const anchorRightX = startX + startTotalW;
    const anchorBottomY = startY + startTotalH;

    const startLogicalX =
      ((e.clientX - startRect.left) / startRect.width) * A5_PAGE_WIDTH_PX;
    const startLogicalY =
      ((e.clientY - startRect.top) / startRect.height) * A5_CONTENT_HEIGHT_PX;

    const affectsLeft = mode === 'left' || mode === 'nw' || mode === 'sw';
    const affectsRight = mode === 'right' || mode === 'ne' || mode === 'corner';
    const affectsTop = mode === 'top' || mode === 'nw' || mode === 'ne';
    const affectsBottom = mode === 'bottom' || mode === 'sw' || mode === 'corner';

    const grabOffsetX = affectsLeft
      ? startLogicalX - startX
      : affectsRight
        ? startLogicalX - anchorRightX
        : 0;
    const grabOffsetY = affectsTop
      ? startLogicalY - startY
      : affectsBottom
        ? startLogicalY - anchorBottomY
        : 0;

    let latestX = startX;
    let latestY = startY;
    let latestWidths = baseColWidths;
    let latestHeights = baseRowHeights;
    const cursor =
      mode === 'left' || mode === 'right'
        ? 'ew-resize'
        : mode === 'top' || mode === 'bottom'
          ? 'ns-resize'
          : mode === 'nw' || mode === 'corner'
            ? 'nwse-resize'
            : 'nesw-resize';
    setActiveResizeHandle(`edge-${mode}`);

    attachDragTracking(
      e.clientX,
      e.clientY,
      (clientX, clientY) => {
        const currentLayerEl = layerRef.current;
        if (!currentLayerEl) return;
        const rect = currentLayerEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        let nextX = latestX;
        let nextY = latestY;
        let nextWidths = latestWidths;
        let nextHeights = latestHeights;

        if (affectsRight) {
          const logicalX = ((clientX - rect.left) / rect.width) * A5_PAGE_WIDTH_PX;
          const targetTotalW = logicalX - grabOffsetX - startX;
          nextWidths = scaleTableColumnsProportionally(baseColWidths, targetTotalW, startX);
          nextX = startX;
        } else if (affectsLeft) {
          const logicalX = ((clientX - rect.left) / rect.width) * A5_PAGE_WIDTH_PX;
          const targetLeftX = logicalX - grabOffsetX;
          const res = resizeTableColumnsFromLeft(baseColWidths, targetLeftX, anchorRightX);
          nextX = res.x;
          nextWidths = res.colWidths;
        }

        if (affectsBottom) {
          const logicalY = ((clientY - rect.top) / rect.height) * A5_CONTENT_HEIGHT_PX;
          const targetTotalH = logicalY - grabOffsetY - startY;
          nextHeights =
            mode === 'bottom'
              ? resizeTableRowsFromBottom(
                  baseRowHeights,
                  singleRowMins,
                  targetTotalH,
                  startY,
                  mergedCells,
                  A5_LINE_HEIGHT_PX,
                  A5_CONTENT_HEIGHT_PX,
                )
              : scaleTableRowsProportionally(
                  baseRowHeights,
                  singleRowMins,
                  targetTotalH,
                  startY,
                  mergedCells,
                  A5_LINE_HEIGHT_PX,
                  A5_CONTENT_HEIGHT_PX,
                );
          nextY = startY;
        } else if (affectsTop) {
          const logicalY = ((clientY - rect.top) / rect.height) * A5_CONTENT_HEIGHT_PX;
          const targetTopY = logicalY - grabOffsetY;
          const res =
            mode === 'top'
              ? resizeTableRowsFromTop(
                  baseRowHeights,
                  singleRowMins,
                  targetTopY,
                  anchorBottomY,
                  mergedCells,
                  A5_LINE_HEIGHT_PX,
                )
              : scaleTableRowsFromTop(
                  baseRowHeights,
                  singleRowMins,
                  targetTopY,
                  anchorBottomY,
                  mergedCells,
                  A5_LINE_HEIGHT_PX,
                );
          nextY = res.y;
          nextHeights = res.rowHeights;
        }

        const xChanged = nextX !== latestX;
        const yChanged = nextY !== latestY;
        const wChanged = nextWidths.some((w, i) => w !== latestWidths[i]);
        const hChanged = nextHeights.some((h, i) => h !== latestHeights[i]);
        if (!xChanged && !yChanged && !wChanged && !hChanged) return;

        latestX = nextX;
        latestY = nextY;
        latestWidths = nextWidths;
        latestHeights = nextHeights;
        setDragPreview({
          x: latestX,
          y: latestY,
          colWidths: latestWidths,
          rowHeights: latestHeights,
        });
      },
      () => {
        setActiveResizeHandle(null);
        setDragPreview(null);
        const xChanged = latestX !== startX;
        const yChanged = latestY !== startY;
        const wChanged = latestWidths.some((w, i) => w !== baseColWidths[i]);
        const hChanged = latestHeights.some((h, i) => h !== baseRowHeights[i]);
        if (xChanged || yChanged || wChanged || hChanged) {
          onUpdateTableGeometry(pageId, table.id, {
            x: latestX,
            y: latestY,
            colWidths: latestWidths,
            ...(hChanged
              ? {rowLines: normalizeRowLinesForStorage(latestHeights, {lineH: A5_LINE_HEIGHT_PX})}
              : {}),
          });
        }
      },
      {
        cursor,
        onCancel: () => {
          setActiveResizeHandle(null);
          setDragPreview(null);
        },
      },
    );
  };

  const handleCellTab = (rowIndex: number, colIndex: number): boolean => {
    const tbl = lastTableRef.current;
    const next = getNextVisibleCell(tbl, rowIndex, colIndex, 1);
    if (next) {
      onFocusCell({
        pageId,
        tableId: tbl.id,
        rowIndex: next.row,
        colIndex: next.col,
        focusEdge: 'end',
      });
      onSelectCellRange?.({
        pageId,
        tableId: tbl.id,
        range: {anchor: next, focus: next},
      });
      return true;
    }
    onTabAppendRow(pageId, tbl.id, totalTableHeight);
    return true;
  };

  const handleCellShiftTab = (rowIndex: number, colIndex: number): boolean => {
    const tbl = lastTableRef.current;
    const prev = getNextVisibleCell(tbl, rowIndex, colIndex, -1);
    if (prev) {
      onFocusCell({
        pageId,
        tableId: tbl.id,
        rowIndex: prev.row,
        colIndex: prev.col,
        focusEdge: 'end',
      });
      onSelectCellRange?.({
        pageId,
        tableId: tbl.id,
        range: {anchor: prev, focus: prev},
      });
      return true;
    }
    return true;
  };

  const handleBelowCorner = clampedDisplayY < 24;
  const handleInsideCorner =
    handleBelowCorner && clampedDisplayY + totalTableHeight > A5_CONTENT_HEIGHT_PX - 26;
  const showHandle =
    isHovered || isTableActive || isTableSelected || dragPreview !== null;

  // Precompute cumulative column & row offsets for resize divider handles
  const colRightOffsets: number[] = [];
  let runningX = 0;
  for (let c = 0; c < displayColWidths.length; c += 1) {
    runningX += displayColWidths[c];
    colRightOffsets.push(runningX);
  }
  const rowBottomOffsets: number[] = [];
  let runningY = 0;
  for (let r = 0; r < displayRowHeights.length; r += 1) {
    runningY += displayRowHeights[r] ?? A5_LINE_HEIGHT_PX;
    rowBottomOffsets.push(runningY);
  }

  const layout = computeTableGeometryLayout(displayColWidths, displayRowHeights);
  const borderStyle = table.borderStyle ?? 'all';
  const borderColor = table.borderColor ?? undefined;
  const borderWidth = table.borderWidth ?? 1;

  const selectionRect: NormalizedTableRect | null = tableCellSelection
    ? getNormalizedSelectionRect(table, tableCellSelection)
    : null;
  const isMultiCellSelected =
    selectionRect !== null &&
    (selectionRect.r2 > selectionRect.r1 || selectionRect.c2 > selectionRect.c1);

  const handleCellPointerEnter = (r: number, c: number) => {
    const anchor = cellDragAnchorRef.current;
    if (!anchor || !onSelectCellRange) return;
    if (anchor.row !== r || anchor.col !== c) {
      cellDragMovedRef.current = true;
      onSelectCellRange({
        pageId,
        tableId: table.id,
        range: {anchor, focus: {row: r, col: c}},
      });
    }
  };

  useEffect(() => {
    const clearDrag = () => {
      cellDragAnchorRef.current = null;
      cellDragMovedRef.current = false;
    };
    window.addEventListener('pointerup', clearDrag);
    window.addEventListener('pointercancel', clearDrag);
    return () => {
      window.removeEventListener('pointerup', clearDrag);
      window.removeEventListener('pointercancel', clearDrag);
    };
  }, []);

  const gridStyle: React.CSSProperties = {
    position: 'relative',
    width: `${layout.totalWidth}px`,
    height: `${layout.totalHeight}px`,
    ...(borderColor ? ({'--ntb-table-border-color': borderColor} as React.CSSProperties) : {}),
    ...(borderWidth !== 1
      ? ({'--ntb-table-border-width': `${borderWidth}px`} as React.CSSProperties)
      : {}),
  };

  return (
    <div
      data-table-id={table.id}
      aria-hidden={isMasked || undefined}
      className={`ntb-table-wrap absolute ${
        isMasked ? 'pointer-events-none' : 'pointer-events-auto'
      } ${
        isTableActive ? 'is-active' : ''
      } ${isTableSelected ? 'is-selected' : ''} ${dragPreview ? 'is-dragging' : ''} ${
        isFlashing ? 'ntb-insert-flash rounded-[2px]' : ''
      }`}
      style={{
        left: `${displayX}px`,
        top: `${dragPreview ? clampedDisplayY : clampedDisplayY + offsetYPx}px`,
        width: `${totalWidth}px`,
        visibility: isMasked ? 'hidden' : 'visible',
      }}
      onMouseEnter={() => {
        if (!isMasked) setIsHovered(true);
      }}
      onMouseLeave={() => setIsHovered(false)}
      onMouseDown={(e) => {
        if (isMasked) return;
        // Prevent NotebookEditor article onMouseDown from clobbering activeEditor back to page body
        e.stopPropagation();
      }}
    >
      {/* Floating table controls: corner drag handle + Delete table button */}
      <div
        className={`ntb-table-controls absolute z-[5] flex items-center gap-1 transition-opacity ${
          handleInsideCorner
            ? 'left-1 top-1'
            : handleBelowCorner
              ? '-left-px top-full mt-1.5'
              : '-left-px bottom-full mb-1.5'
        } ${showHandle ? 'opacity-100' : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100'}`}
      >
        <button
          type="button"
          onPointerDown={startMoveTable}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="ntb-table-drag-handle inline-flex h-[20px] items-center gap-1 rounded px-1.5 text-[10px] font-medium whitespace-nowrap"
          title="Bấm chọn khung bảng (nhấn Delete để xóa) hoặc kéo để di chuyển"
          aria-label="Kéo để di chuyển bảng"
        >
          <GripHorizontal className="h-3 w-3" strokeWidth={2} />
          <span>Kéo bảng</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDeleteTable(pageId, table.id);
          }}
          className="ntb-table-delete-btn inline-flex h-[20px] items-center gap-1 rounded px-1.5 text-[10px] font-medium whitespace-nowrap"
          title="Xóa cả bảng (có thể hoàn tác bằng Ctrl+Z)"
          aria-label="Xóa bảng"
        >
          <Trash2 className="h-3 w-3" strokeWidth={2} />
          <span>Xóa bảng</span>
        </button>
      </div>

      {/* Column select strips (top edge) */}
      {onSelectCellRange &&
        showHandle &&
        displayColWidths.map((colW, colIdx) => (
          <button
            key={`col-sel-${colIdx}`}
            type="button"
            data-col-select={colIdx}
            className="ntb-table-col-select"
            style={{left: `${layout.colLefts[colIdx]}px`, width: `${colW}px`}}
            title={`Chọn cả cột ${colIdx + 1}`}
            aria-label={`Chọn cột ${colIdx + 1}`}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelectTable({pageId, tableId: table.id});
              onSelectCellRange({
                pageId,
                tableId: table.id,
                range: {
                  anchor: {row: 0, col: colIdx},
                  focus: {row: table.rows.length - 1, col: colIdx},
                },
              });
            }}
          />
        ))}

      {/* Row select strips (left edge) */}
      {onSelectCellRange &&
        showHandle &&
        displayRowHeights.map((rowH, rowIdx) => (
          <button
            key={`row-sel-${rowIdx}`}
            type="button"
            data-row-select={rowIdx}
            className="ntb-table-row-select"
            style={{top: `${layout.rowTops[rowIdx]}px`, height: `${rowH}px`}}
            title={`Chọn cả hàng ${rowIdx + 1}`}
            aria-label={`Chọn hàng ${rowIdx + 1}`}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelectTable({pageId, tableId: table.id});
              onSelectCellRange({
                pageId,
                tableId: table.id,
                range: {
                  anchor: {row: rowIdx, col: 0},
                  focus: {row: rowIdx, col: table.colWidths.length - 1},
                },
              });
            }}
          />
        ))}

      {/* Merged-capable positioned grid */}
      <div
        ref={gridRef}
        className={`ntb-table-grid border-${borderStyle}`}
        style={gridStyle}
      >
        {table.rows.map((row, rowIndex) =>
          row.map((cell, colIndex) => {
            if (!cell || cell.mergedInto) return null;
            const {colSpan, rowSpan} = getCellSpan(cell);
            const cEnd = Math.min(displayColWidths.length - 1, colIndex + colSpan - 1);
            const rEnd = Math.min(table.rows.length - 1, rowIndex + rowSpan - 1);
            let cellW = 0;
            for (let cc = colIndex; cc <= cEnd; cc += 1) {
              cellW += displayColWidths[cc] ?? TABLE_MIN_COL_WIDTH_PX;
            }
            let cellH = 0;
            for (let rr = rowIndex; rr <= rEnd; rr += 1) {
              cellH += displayRowHeights[rr] ?? A5_LINE_HEIGHT_PX;
            }

            const isCellFocused =
              isTableActive &&
              !isMultiCellSelected &&
              activeCell?.rowIndex === rowIndex &&
              activeCell?.colIndex === colIndex;
            const isCellSelected =
              selectionRect !== null &&
              rowIndex <= selectionRect.r2 &&
              rEnd >= selectionRect.r1 &&
              colIndex <= selectionRect.c2 &&
              cEnd >= selectionRect.c1;
            const isCellActiveSearchMatch =
              Boolean(activeSearchMatch) &&
              activeSearchMatch?.pageId === pageId &&
              activeSearchMatch?.tableId === table.id &&
              activeSearchMatch?.rowIndex === rowIndex &&
              activeSearchMatch?.colIndex === colIndex;
            const isHeaderCell = Boolean(table.headerRow && rowIndex === 0);
            const isRightEdge = cEnd === displayColWidths.length - 1;
            const isBottomEdge = rEnd === table.rows.length - 1;
            const readableInk = getReadableCellInkColor(cell.bgColor);
            const justifyContent =
              cell.verticalAlign === 'middle'
                ? 'center'
                : cell.verticalAlign === 'bottom'
                  ? 'flex-end'
                  : 'flex-start';

            const borderRightVal =
              borderStyle === 'all' && !isRightEdge
                ? `${borderWidth}px solid ${borderColor ?? 'var(--table-border)'}`
                : 'none';
            const borderBottomVal =
              borderStyle === 'all' && !isBottomEdge
                ? `${borderWidth}px solid ${borderColor ?? 'var(--table-border)'}`
                : 'none';

            return (
              <div
                key={cell.id}
                data-cell-coord={`${rowIndex}:${colIndex}`}
                data-cell-bg={cell.bgColor ? 'true' : undefined}
                className={`ntb-table-cell ${
                  isCellFocused ? 'is-cell-focused' : ''
                } ${isCellSelected && (isMultiCellSelected || !isCellFocused) ? 'is-cell-selected' : ''} ${
                  isHeaderCell ? 'ntb-table-header-cell' : ''
                } ${isCellActiveSearchMatch ? 'is-cell-search-active' : ''}`}
                style={{
                  position: 'absolute',
                  left: `${layout.colLefts[colIndex]}px`,
                  top: `${layout.rowTops[rowIndex]}px`,
                  width: `${cellW}px`,
                  height: `${cellH}px`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent,
                  textAlign: cell.textAlign ?? 'left',
                  backgroundColor: cell.bgColor ?? undefined,
                  color: readableInk,
                  ...(borderRightVal !== 'none'
                    ? ({'--ntb-cell-border-r': borderRightVal} as React.CSSProperties)
                    : {}),
                  ...(borderBottomVal !== 'none'
                    ? ({'--ntb-cell-border-b': borderBottomVal} as React.CSSProperties)
                    : {}),
                }}
                onPointerEnter={() => handleCellPointerEnter(rowIndex, colIndex)}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  if (e.shiftKey && onSelectCellRange && tableCellSelection) {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectCellRange({
                      pageId,
                      tableId: table.id,
                      range: {
                        anchor: tableCellSelection.anchor,
                        focus: {row: rowIndex, col: colIndex},
                      },
                    });
                    return;
                  }
                  if (onSelectCellRange) {
                    cellDragAnchorRef.current = {row: rowIndex, col: colIndex};
                    cellDragMovedRef.current = false;
                    onSelectCellRange({
                      pageId,
                      tableId: table.id,
                      range: {
                        anchor: {row: rowIndex, col: colIndex},
                        focus: {row: rowIndex, col: colIndex},
                      },
                    });
                  }
                  if (!isCellFocused) {
                    onFocusCell({
                      pageId,
                      tableId: table.id,
                      rowIndex,
                      colIndex,
                      focusEdge: 'end',
                    });
                  }
                }}
                onClick={(e) => {
                  if (isCellFocused) return;
                  const sel = window.getSelection();
                  if (sel && !sel.isCollapsed) return;
                  const target = e.target as HTMLElement | null;
                  const redactionEl = target?.closest(
                    '.ntb-redaction',
                  ) as HTMLElement | null;
                  if (redactionEl) {
                    e.stopPropagation();
                    const id = redactionEl.getAttribute('data-redaction-id');
                    if (id) onToggleRedactionId(id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onSelectCellRange) {
                    const insideCurrent =
                      selectionRect !== null &&
                      rowIndex <= selectionRect.r2 &&
                      rEnd >= selectionRect.r1 &&
                      colIndex <= selectionRect.c2 &&
                      cEnd >= selectionRect.c1;
                    if (!insideCurrent) {
                      onSelectCellRange({
                        pageId,
                        tableId: table.id,
                        range: {
                          anchor: {row: rowIndex, col: colIndex},
                          focus: {row: rowIndex, col: colIndex},
                        },
                      });
                    }
                  }
                  onOpenContextMenu({
                    tableId: table.id,
                    rowIndex,
                    colIndex,
                    x: e.clientX,
                    y: e.clientY,
                  });
                }}
              >
                <div
                  ref={(node) => {
                    if (node) innerMeasureRefs.current.set(cell.id, node);
                    else innerMeasureRefs.current.delete(cell.id);
                  }}
                  className="ntb-table-cell-measure"
                  style={readableInk ? {color: readableInk} : undefined}
                >
                  {isCellFocused ? (
                    <ActiveTableCellEditor
                      cell={cell}
                      pageId={pageId}
                      pageIndex={pageIndex}
                      tableId={table.id}
                      rowIndex={rowIndex}
                      colIndex={colIndex}
                      focusEdge={activeCell?.focusEdge ?? 'end'}
                      syncNonce={syncNonce}
                      searchQuery={searchQuery}
                      activeSearchMatch={activeSearchMatch}
                      presetMarksRef={presetMarksRef}
                      onActivateCellEditor={onActivateCellEditor}
                      onUpdateCellContent={onUpdateCellContent}
                      onTab={() => handleCellTab(rowIndex, colIndex)}
                      onShiftTab={() => handleCellShiftTab(rowIndex, colIndex)}
                      onToggleRedactionId={onToggleRedactionId}
                      onSelectionTick={onSelectionTick}
                    />
                  ) : (
                    <div className="ntb-table-cell-static">
                      {renderStaticTableCellNodes(cell.content, {
                        revealedIds,
                        searchQuery,
                        activeMatchFrom: isCellActiveSearchMatch
                          ? activeSearchMatch?.from ?? null
                          : null,
                        activeMatchTo: isCellActiveSearchMatch
                          ? activeSearchMatch?.to ?? null
                          : null,
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          }),
        )}
      </div>

      {/* Internal vertical column resize handles (skip horizontally merged spans) */}
      {colRightOffsets.slice(0, -1).map((offsetX, colIdx) => {
        const segments = getColDividerSegments(
          table,
          colIdx,
          layout.rowTops,
          displayRowHeights,
        );
        return segments.map((seg, sIdx) => (
          <div
            key={`col-resizer-${colIdx}-${sIdx}`}
            data-resize-handle={`col-${colIdx}`}
            className={`ntb-table-col-resizer ${
              activeResizeHandle === `col-${colIdx}` ? 'is-active' : ''
            }`}
            style={{
              left: `${offsetX - 4}px`,
              top: `${seg.top}px`,
              height: `${seg.height}px`,
            }}
            onPointerDown={(e) => startResizeColumn(e, colIdx)}
            aria-hidden="true"
          />
        ));
      })}

      {/* Internal horizontal row resize handles (skip vertically merged spans) */}
      {rowBottomOffsets.slice(0, -1).map((offsetY, rowIdx) => {
        const segments = getRowDividerSegments(
          table,
          rowIdx,
          layout.colLefts,
          displayColWidths,
        );
        return segments.map((seg, sIdx) => (
          <div
            key={`row-resizer-${rowIdx}-${sIdx}`}
            data-resize-handle={`row-${rowIdx}`}
            className={`ntb-table-row-resizer ${
              activeResizeHandle === `row-${rowIdx}` ? 'is-active' : ''
            }`}
            style={{
              top: `${offsetY - 4}px`,
              left: `${seg.left}px`,
              width: `${seg.width}px`,
            }}
            onPointerDown={(e) => startResizeRow(e, rowIdx)}
            aria-hidden="true"
          />
        ));
      })}

      {/* Outer edges: resize table along all 4 sides */}
      <div
        data-resize-handle="edge-left"
        className={`ntb-table-edge-left ${
          activeResizeHandle === 'edge-left' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'left')}
        aria-hidden="true"
      />
      <div
        data-resize-handle="edge-right"
        className={`ntb-table-edge-right ${
          activeResizeHandle === 'edge-right' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'right')}
        aria-hidden="true"
      />
      <div
        data-resize-handle="edge-top"
        className={`ntb-table-edge-top ${
          activeResizeHandle === 'edge-top' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'top')}
        aria-hidden="true"
      />
      <div
        data-resize-handle="edge-bottom"
        className={`ntb-table-edge-bottom ${
          activeResizeHandle === 'edge-bottom' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'bottom')}
        aria-hidden="true"
      />

      {/* Outer corners: resize width & height together */}
      <div
        data-resize-handle="edge-nw"
        className={`ntb-table-corner-resizer is-nw ${
          activeResizeHandle === 'edge-nw' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'nw')}
        aria-hidden="true"
      />
      <div
        data-resize-handle="edge-ne"
        className={`ntb-table-corner-resizer is-ne ${
          activeResizeHandle === 'edge-ne' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'ne')}
        aria-hidden="true"
      />
      <div
        data-resize-handle="edge-sw"
        className={`ntb-table-corner-resizer is-sw ${
          activeResizeHandle === 'edge-sw' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'sw')}
        aria-hidden="true"
      />
      <div
        data-resize-handle="edge-corner"
        className={`ntb-table-corner-resizer is-se ${
          activeResizeHandle === 'edge-corner' ? 'is-active' : ''
        }`}
        onPointerDown={(e) => startResizeTableOuter(e, 'corner')}
        aria-hidden="true"
      />
    </div>
  );
};

export const PageTableLayer: React.FC<PageTableLayerProps> = ({
  tables,
  pageId,
  pageIndex,
  syncNonce,
  activeCell,
  selectedTable,
  tableCellSelection = null,
  flashingTableId = null,
  maskedIds,
  offsetYById,
  revealedIds,
  searchQuery,
  activeSearchMatch,
  presetMarksRef,
  onActivateCellEditor,
  onFocusCell,
  onSelectTable,
  onSelectCellRange,
  onTableContextAction,
  onUpdateTableGeometry,
  onUpdateCellContent,
  onInsertRow,
  onInsertCol,
  onDeleteRow,
  onDeleteCol,
  onDeleteTable,
  onTabAppendRow,
  onToggleRedactionId,
  onSelectionTick,
}) => {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const tableHeightsRef = useRef<Map<string, number>>(new Map());
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const handleOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  if (tables.length === 0) return null;

  const menuTable = contextMenu
    ? tables.find((t) => t.id === contextMenu.tableId) ?? null
    : null;

  const menuLeft = contextMenu
    ? Math.max(8, Math.min(window.innerWidth - 216, contextMenu.x))
    : 0;
  const menuTop = contextMenu
    ? Math.max(8, Math.min(window.innerHeight - 280, contextMenu.y))
    : 0;

  return (
    <div
      ref={layerRef}
      className="pointer-events-none absolute left-0 right-0 overflow-hidden"
      style={{
        top: `${TABLE_AREA_TOP_PX}px`,
        height: `${A5_CONTENT_HEIGHT_PX}px`,
        zIndex: 6,
      }}
    >
      {tables.map((table) => (
        <FloatingTable
          key={table.id}
          table={table}
          pageId={pageId}
          pageIndex={pageIndex}
          syncNonce={syncNonce}
          activeCell={activeCell}
          selectedTable={selectedTable}
          tableCellSelection={tableCellSelection}
          isFlashing={flashingTableId === table.id}
          isMasked={maskedIds?.has(table.id) ?? false}
          offsetYPx={offsetYById?.get(table.id) ?? 0}
          revealedIds={revealedIds}
          searchQuery={searchQuery}
          activeSearchMatch={activeSearchMatch}
          presetMarksRef={presetMarksRef}
          layerRef={layerRef}
          tableHeightsRef={tableHeightsRef}
          onActivateCellEditor={onActivateCellEditor}
          onFocusCell={onFocusCell}
          onSelectTable={onSelectTable}
          onSelectCellRange={onSelectCellRange}
          onDeleteTable={onDeleteTable}
          onUpdateTableGeometry={onUpdateTableGeometry}
          onUpdateCellContent={onUpdateCellContent}
          onTabAppendRow={onTabAppendRow}
          onToggleRedactionId={onToggleRedactionId}
          onSelectionTick={onSelectionTick}
          onOpenContextMenu={setContextMenu}
        />
      ))}

      {contextMenu &&
        menuTable &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[120] w-56 rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-1.5 shadow-xl"
            style={{left: `${menuLeft}px`, top: `${menuTop}px`}}
            role="menu"
            aria-label="Thao tác bảng"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const h =
                  tableHeightsRef.current.get(menuTable.id) ??
                  menuTable.rows.length * A5_LINE_HEIGHT_PX;
                onInsertRow(pageId, menuTable.id, contextMenu.rowIndex, h);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
            >
              <ArrowUpToLine className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Thêm hàng lên trên</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const h =
                  tableHeightsRef.current.get(menuTable.id) ??
                  menuTable.rows.length * A5_LINE_HEIGHT_PX;
                onInsertRow(pageId, menuTable.id, contextMenu.rowIndex + 1, h);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
            >
              <ArrowDownToLine className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Thêm hàng xuống dưới</span>
            </button>

            <div className="my-1 h-px bg-[var(--chrome-border)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onInsertCol(pageId, menuTable.id, contextMenu.colIndex);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
            >
              <ArrowLeftToLine className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Thêm cột bên trái</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onInsertCol(pageId, menuTable.id, contextMenu.colIndex + 1);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
            >
              <ArrowRightToLine className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Thêm cột bên phải</span>
            </button>

            <div className="my-1 h-px bg-[var(--chrome-border)]" />

            <button
              type="button"
              role="menuitem"
              disabled={menuTable.rows.length <= 1}
              onClick={() => {
                onDeleteRow(pageId, menuTable.id, contextMenu.rowIndex);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Rows2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Xóa hàng</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={menuTable.colWidths.length <= 1}
              onClick={() => {
                onDeleteCol(pageId, menuTable.id, contextMenu.colIndex);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Columns2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Xóa cột</span>
            </button>

            {onTableContextAction && (() => {
              const ctxRect = tableCellSelection
                ? expandSelectionToMerges(menuTable, {
                    r1: tableCellSelection.anchor.row,
                    c1: tableCellSelection.anchor.col,
                    r2: tableCellSelection.focus.row,
                    c2: tableCellSelection.focus.col,
                  })
                : {
                    r1: contextMenu.rowIndex,
                    c1: contextMenu.colIndex,
                    r2: contextMenu.rowIndex,
                    c2: contextMenu.colIndex,
                  };
              const canMerge = canMergeRect(menuTable, ctxRect);
              const anchorCoord = findAnchorCoord(
                menuTable,
                contextMenu.rowIndex,
                contextMenu.colIndex,
              );
              const canSplit = anchorCoord
                ? canSplitCell(menuTable, anchorCoord)
                : false;
              return (
                <>
                  <div className="my-1 h-px bg-[var(--chrome-border)]" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!canMerge}
                    onClick={() => {
                      onTableContextAction('merge', pageId, menuTable.id);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Merge className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Gộp ô đã chọn</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!canSplit}
                    onClick={() => {
                      onTableContextAction('split', pageId, menuTable.id);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Split className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Tách ô</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onTableContextAction('toggleHeaderRow', pageId, menuTable.id);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                  >
                    <Heading className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>
                      {menuTable.headerRow ? 'Tắt hàng tiêu đề đậm' : 'Hàng tiêu đề in đậm'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={menuTable.colWidths.length <= 1}
                    onClick={() => {
                      onTableContextAction('distributeCols', pageId, menuTable.id);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Columns2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Chia đều độ rộng cột</span>
                  </button>
                </>
              );
            })()}

            <div className="my-1 h-px bg-[var(--chrome-border)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDeleteTable(pageId, menuTable.id);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs font-medium text-[var(--surface-danger-ink)] hover:bg-[var(--surface-danger-bg)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa bảng</span>
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
};
