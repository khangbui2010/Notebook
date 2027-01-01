import type {JSONContent} from '@tiptap/react';

export const NTB_FORMAT_VERSION = 2;
export const NTB_FILE_EXTENSION = '.ntb';
export const NTB_MIME_TYPE = 'application/x-ntb-notebook';

/**
 * Fixed page geometry: 620 × 877px with 30 ruled lines of 27px each (810px writing area).
 */
export const A5_PAGE_WIDTH_PX = 620;
export const A5_PAGE_HEIGHT_PX = 877;
export const A5_LINE_HEIGHT_PX = 27;
export const A5_LINES_PER_PAGE = 30;
export const A5_CONTENT_HEIGHT_PX = A5_LINE_HEIGHT_PX * A5_LINES_PER_PAGE; // 810px

/**
 * Vertical offset from the inside top of `.notebook-sheet` to the start of the
 * 30-line writing area (4px cover strip + 32px header + 5px gap = 41px).
 */
export const TABLE_AREA_TOP_PX = 41;
export const TABLE_MIN_COL_WIDTH_PX = 44;
export const TABLE_SIDE_PAD_PX = 4;
export const TABLE_MAX_WIDTH_PX = A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX * 2; // 612px
export const FLOAT_MIN_WIDTH_PX = 140;
export const FLOAT_MAX_WIDTH_PX = TABLE_MAX_WIDTH_PX;

export type NotebookTheme = 'light'; // Future: | 'dark'
export type NotebookLayoutMode = 'single' | 'spread';
export type NotebookPaperStyle = 'lined' | 'cornell' | 'blank';
export type NotebookLineSpacing = 27;
export type NotebookImageLayer = 'above' | 'below';

export type NotebookTableBorderStyle = 'all' | 'outer' | 'none';
export type NotebookTableHAlign = 'left' | 'center' | 'right';
export type NotebookTableVAlign = 'top' | 'middle' | 'bottom';

export interface CornellCueItem {
  id: string;
  anchorBlockId: string;
  anchorBlockIds?: string[];
  endBlockId?: string;
  pairId?: string;
  isContinuation?: boolean;
  unlinked?: boolean;
  unlinkedTopPx?: number;
  answerHidden?: boolean;
  text: string;
}

export interface NotebookPageCornell {
  cueText: string;
  cues?: CornellCueItem[];
  summaryText: string;
  notesHidden?: boolean;
}

export interface NotebookPageSettings {
  showRedMargin: boolean;
  lineSpacing: number;
  linesPerPage: number;
  pageSize: 'A5';
  defaultFontFamily: string;
  defaultFontSize: number;
  layoutMode: NotebookLayoutMode;
  paperStyle?: NotebookPaperStyle;
  theme?: NotebookTheme;
}

export interface NotebookAssetEntry {
  id: string;
  path: string; // e.g. "assets/<hash>.webp"
  mimeType: 'image/webp' | 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  byteSize: number;
  createdAt: string;
}

/**
 * Runtime binary representation of an asset stored in memory / IndexedDB / .ntb zip.
 * Stored as raw Blob — never base64 encoded.
 */
export interface StoredAssetBlob extends NotebookAssetEntry {
  blob: Blob;
}

/**
 * Free-positioned image on an A5 page.
 * All position/size fields are ratios (0..1) relative to the A5 page box so
 * 1-page and 2-page spread modes render identically.
 */
export interface CornellBlockAttachment {
  cornellPairId?: string;
  cornellAnchorBlockId?: string;
  cornellOffsetY?: number;
}

export interface NotebookPageImage extends CornellBlockAttachment {
  id: string;
  assetId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  layer: NotebookImageLayer;
}

export interface NotebookPageIndexEntry {
  id: string;
  file: string; // e.g. "pages/page-abc123.json"
  title?: string;
  bookmarked?: boolean;
  bookmarkName?: string;
  bookmarkDescription?: string;
}

export interface NotebookPageTableCell {
  id: string;
  content: JSONContent;
  colSpan?: number;
  rowSpan?: number;
  mergedInto?: string;
  bgColor?: string;
  textAlign?: NotebookTableHAlign;
  verticalAlign?: NotebookTableVAlign;
}

/**
 * Free-positioned table anchored to the 620 × 877 writing area coordinate grid.
 * `x` is px from page left edge; `y` is px from top of the 30-line writing area (snapped to 27px).
 */
export interface NotebookPageTable extends CornellBlockAttachment {
  id: string;
  x: number;
  y: number;
  colWidths: number[];
  /** Integer number of ruled lines (1, 2, 3...) per row. Omitted when all rows are 1 line. */
  rowLines?: number[];
  /** @deprecated Legacy pixel row heights kept only for reading older notebooks. */
  rowHeights?: number[];
  rows: NotebookPageTableCell[][];
  headerRow?: boolean;
  borderStyle?: NotebookTableBorderStyle;
  borderColor?: string;
  borderWidth?: number;
}

export type GraphMode = 'network' | 'function';

export interface GraphWeightDef {
  id: string;
  name: string;
  visible: boolean;
}

export interface GraphNode {
  id: string;
  label: string;
  x: number; // 0..1 normalized inside graph canvas
  y: number; // 0..1 normalized inside graph canvas
  color?: string;
  weights?: Record<string, string>;
  labelOffsetX?: number; // px offset relative to 540x340 base canvas
  labelOffsetY?: number;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  weight?: string; // legacy single-weight field kept for older readers
  color?: string;
  weights?: Record<string, string>;
  labelOffsetX?: number; // px offset relative to 540x340 base canvas
  labelOffsetY?: number;
}

export interface GraphNetworkData {
  directed: boolean;
  indexBase?: 0 | 1;
  weightDefs?: GraphWeightDef[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphFunctionSeries {
  id: string;
  expr: string;
  latex?: string;
  color: string;
  visible: boolean;
}

export interface GraphFunctionData {
  functions: GraphFunctionSeries[];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface NotebookPageGraph extends CornellBlockAttachment {
  id: string;
  x: number; // ratio 0..1 relative to 620 × 877 page box
  y: number;
  width: number;
  height: number;
  layer: NotebookImageLayer;
  mode: GraphMode;
  title?: string;
  network: GraphNetworkData;
  plot: GraphFunctionData;
}

export interface NotebookPageCodeFloat extends CornellBlockAttachment {
  id: string;
  kind: 'code';
  x: number; // px from page left edge
  y: number; // px from top of 30-line writing area (snapped to 27px)
  width: number; // px
  language: string;
  code: string;
}

export interface NotebookPageMathFloat extends CornellBlockAttachment {
  id: string;
  kind: 'math';
  x: number;
  y: number;
  width: number;
  latex: string;
}

export type NotebookPageFloat = NotebookPageCodeFloat | NotebookPageMathFloat;

export interface NotebookPage {
  id: string;
  bookmarked: boolean;
  title?: string;
  bookmarkName?: string;
  bookmarkDescription?: string;
  paperStyle?: NotebookPaperStyle;
  cornell?: NotebookPageCornell;
  content: JSONContent;
  images?: NotebookPageImage[];
  tables?: NotebookPageTable[];
  graphs?: NotebookPageGraph[];
  floats?: NotebookPageFloat[];
}

export interface NotebookMeta {
  id: string;
  name: string;
  coverColor: string;
  formatVersion: number;
  createdAt: string;
  updatedAt: string;
  pageSettings: NotebookPageSettings;
  assets?: NotebookAssetEntry[];
}

export interface TocItem {
  id: string;
  title: string;
  parentId: string | null;
  anchorBlockId?: string;
  anchorPageId?: string;
  anchorPageNumber?: number;
}

export interface NotebookDocument {
  meta: NotebookMeta;
  pages: NotebookPage[];
  toc?: TocItem[];
}

export type DraftKind = 'active' | 'backup';

export interface StoredDraftRecord {
  key: string; // e.g. "active:<notebookId>", "backup:<notebookId>", or legacy "active" | "backup"
  kind: DraftKind;
  notebookId: string;
  document: NotebookDocument;
  fileName: string | null;
  savedAt: string;
  isDirtyFromFile: boolean;
}

export interface StoredNotebookDraftGroup {
  notebookId: string;
  active: StoredDraftRecord | null;
  backup: StoredDraftRecord | null;
}

export const TRASH_RETENTION_DAYS = 30;

export interface StoredTrashRecord {
  notebookId: string;
  document: NotebookDocument;
  backupDocument: NotebookDocument | null;
  backupSavedAt: string | null;
  fileName: string | null;
  isDirtyFromFile: boolean;
  savedAt: string;
  deletedAt: string;
}

export type NotebookRibbonTab = 'file' | 'home' | 'insert' | 'view' | 'table';
export type NotebookSidebarTab = 'toc' | 'bookmarks';

export interface NotebookPresetMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface NotebookViewState {
  pageIndex: number;
  pageId?: string;
  cursorPos: number;
  scrollLeft?: number;
  scrollTop?: number;
  layoutMode: NotebookLayoutMode;
  fitToScreen?: boolean;
  manualZoom?: number;
  ribbonTab?: NotebookRibbonTab;
  sidebarOpen?: boolean;
  sidebarTab?: NotebookSidebarTab;
  collapsedTocIds?: string[];
  pageFlipEnabled?: boolean;
  codeWordWrap?: boolean;
  codeAutocomplete?: boolean;
  presetMarks?: NotebookPresetMark[] | null;
  lastHighlightColor?: string;
  updatedAt: string;
}

export const DEFAULT_PAGE_SETTINGS: NotebookPageSettings = {
  showRedMargin: true,
  lineSpacing: A5_LINE_HEIGHT_PX,
  linesPerPage: A5_LINES_PER_PAGE,
  pageSize: 'A5',
  defaultFontFamily: 'Patrick Hand',
  defaultFontSize: 20,
  layoutMode: 'single',
  paperStyle: 'lined',
  theme: 'light',
};

export function createPageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function createImageInstanceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `img-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createTocItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `toc-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `toc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createBlockId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `blk-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyContent(): JSONContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
      },
    ],
  };
}

export function createTableId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tbl-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `tbl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createTableCellId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cell-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `cell-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyCell(): NotebookPageTableCell {
  return {
    id: createTableCellId(),
    content: createEmptyContent(),
  };
}

export function createNewTable(rowCount: number, colCount: number): NotebookPageTable {
  const safeRows = Math.max(1, Math.min(20, Math.floor(rowCount)));
  const safeCols = Math.max(1, Math.min(10, Math.floor(colCount)));

  const preferredColW = 112;
  const rawTotal = safeCols * preferredColW;
  const maxDefaultW = Math.min(TABLE_MAX_WIDTH_PX, 540);
  const colW =
    rawTotal <= maxDefaultW
      ? preferredColW
      : Math.max(TABLE_MIN_COL_WIDTH_PX, Math.floor(maxDefaultW / safeCols));
  const colWidths = Array.from({length: safeCols}, () => colW);
  const totalW = colWidths.reduce((sum, w) => sum + w, 0);

  const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - totalW, Math.round((A5_PAGE_WIDTH_PX - totalW) / 2)));
  const y = A5_LINE_HEIGHT_PX * 2; // Line 3 by default, snapped cleanly to 27px grid

  const rows: NotebookPageTableCell[][] = Array.from({length: safeRows}, () =>
    Array.from({length: safeCols}, () => createEmptyCell()),
  );

  return {
    id: createTableId(),
    x,
    y,
    colWidths,
    rows,
  };
}

export function createGraphId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `grp-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createFloatId(kind: 'code' | 'math'): string {
  const prefix = kind === 'code' ? 'fcd' : 'fmt';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultGraphData(): Pick<NotebookPageGraph, 'mode' | 'title' | 'network' | 'plot'> {
  return {
    mode: 'function',
    title: '',
    network: {
      directed: false,
      weightDefs: [{id: 'w-1', name: 'w', visible: true}],
      nodes: [
        {id: 'n-1', label: 'A', x: 0.25, y: 0.35},
        {id: 'n-2', label: 'B', x: 0.72, y: 0.3},
        {id: 'n-3', label: 'C', x: 0.5, y: 0.75},
      ],
      edges: [
        {id: 'e-1', from: 'n-1', to: 'n-2', weight: '4', weights: {'w-1': '4'}},
        {id: 'e-2', from: 'n-2', to: 'n-3', weight: '2', weights: {'w-1': '2'}},
        {id: 'e-3', from: 'n-1', to: 'n-3', weight: '5', weights: {'w-1': '5'}},
      ],
    },
    plot: {
      functions: [
        {id: 'f-1', expr: 'sin(x)', latex: '\\sin\\left(x\\right)', color: '#1d4ed8', visible: true},
      ],
      xMin: -8,
      xMax: 8,
      yMin: -5,
      yMax: 5,
    },
  };
}

export function createNewGraph(
  data: Pick<NotebookPageGraph, 'mode' | 'title' | 'network' | 'plot'>,
): NotebookPageGraph {
  const width = 0.62;
  const height = 0.34;
  return {
    id: createGraphId(),
    x: Number(((1 - width) / 2).toFixed(4)),
    y: 0.16,
    width,
    height,
    layer: 'above',
    ...data,
  };
}

export function createNewCodeFloat(
  language = 'javascript',
  code = '',
  opts?: {x?: number; y?: number; width?: number},
): NotebookPageCodeFloat {
  const width = Math.max(
    FLOAT_MIN_WIDTH_PX,
    Math.min(FLOAT_MAX_WIDTH_PX, Math.round(opts?.width ?? 460)),
  );
  const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - width);
  const defaultX = Math.round((A5_PAGE_WIDTH_PX - width) / 2);
  const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(opts?.x ?? defaultX)));
  const maxY = Math.max(0, A5_CONTENT_HEIGHT_PX - A5_LINE_HEIGHT_PX * 2);
  const rawY = opts?.y ?? A5_LINE_HEIGHT_PX * 2;
  const y = Math.max(0, Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX));
  return {
    id: createFloatId('code'),
    kind: 'code',
    x,
    y,
    width,
    language,
    code,
  };
}

export function createNewMathFloat(
  latex: string,
  opts?: {x?: number; y?: number; width?: number},
): NotebookPageMathFloat {
  const width = Math.max(
    FLOAT_MIN_WIDTH_PX,
    Math.min(FLOAT_MAX_WIDTH_PX, Math.round(opts?.width ?? 360)),
  );
  const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - width);
  const defaultX = Math.round((A5_PAGE_WIDTH_PX - width) / 2);
  const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(opts?.x ?? defaultX)));
  const maxY = Math.max(0, A5_CONTENT_HEIGHT_PX - A5_LINE_HEIGHT_PX * 2);
  const rawY = opts?.y ?? A5_LINE_HEIGHT_PX * 2;
  const y = Math.max(0, Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX));
  return {
    id: createFloatId('math'),
    kind: 'math',
    x,
    y,
    width,
    latex,
  };
}

export function createBlankPage(
  id?: string,
  paperStyle?: NotebookPaperStyle,
): NotebookPage {
  return {
    id: id ?? createPageId(),
    bookmarked: false,
    ...(paperStyle && paperStyle !== 'lined' ? {paperStyle} : {}),
    content: createEmptyContent(),
    images: [],
    tables: [],
    graphs: [],
    floats: [],
  };
}

export function isPageEmpty(
  content: JSONContent | null | undefined,
  images?: NotebookPageImage[],
  tables?: NotebookPageTable[],
  graphs?: NotebookPageGraph[],
  floats?: NotebookPageFloat[],
  cornell?: NotebookPageCornell,
): boolean {
  if (Array.isArray(images) && images.length > 0) return false;
  if (Array.isArray(tables) && tables.length > 0) return false;
  if (Array.isArray(graphs) && graphs.length > 0) return false;
  if (Array.isArray(floats) && floats.length > 0) return false;
  if (
    cornell &&
    (cornell.cueText.trim().length > 0 ||
      cornell.summaryText.trim().length > 0 ||
      (Array.isArray(cornell.cues) && cornell.cues.some((c) => c.text.trim().length > 0)))
  ) {
    return false;
  }
  if (!content || !Array.isArray(content.content) || content.content.length === 0) {
    return true;
  }
  for (const node of content.content) {
    if (node.type === 'hardBreak' || node.type === 'mathBlock' || node.type === 'codeBlock') {
      return false;
    }
    if (Array.isArray(node.content) && node.content.length > 0) {
      for (const child of node.content) {
        if (child.type === 'text' && typeof child.text === 'string' && child.text.length > 0) {
          return false;
        }
        if (child.type && child.type !== 'text') {
          return false;
        }
      }
    }
  }
  return true;
}

export function collectReferencedAssetIds(pages: NotebookPage[]): Set<string> {
  const ids = new Set<string>();
  for (const page of pages) {
    if (!Array.isArray(page.images)) continue;
    for (const img of page.images) {
      if (img.assetId) ids.add(img.assetId);
    }
  }
  return ids;
}

export function createNewNotebook(name: string, coverColor: string): NotebookDocument {
  const now = new Date().toISOString();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ntb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    meta: {
      id,
      name: name.trim() || 'Vở ghi chép mới',
      coverColor,
      formatVersion: NTB_FORMAT_VERSION,
      createdAt: now,
      updatedAt: now,
      pageSettings: {...DEFAULT_PAGE_SETTINGS},
      assets: [],
    },
    pages: [createBlankPage()],
    toc: [],
  };
}

export function sanitizeCornellBlockAttachment(raw: unknown): CornellBlockAttachment {
  if (typeof raw !== 'object' || raw === null) return {};
  const obj = raw as Record<string, unknown>;
  const safeIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  const out: CornellBlockAttachment = {};
  if (typeof obj.cornellPairId === 'string' && safeIdRe.test(obj.cornellPairId)) {
    out.cornellPairId = obj.cornellPairId;
  }
  if (typeof obj.cornellAnchorBlockId === 'string' && safeIdRe.test(obj.cornellAnchorBlockId)) {
    out.cornellAnchorBlockId = obj.cornellAnchorBlockId;
  }
  if (typeof obj.cornellOffsetY === 'number' && Number.isFinite(obj.cornellOffsetY)) {
    out.cornellOffsetY = Math.max(0, Math.min(A5_CONTENT_HEIGHT_PX, Math.round(obj.cornellOffsetY)));
  }
  return out;
}

function sanitizeImageRatios(raw: unknown): NotebookPageImage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.id)
    ? obj.id
    : createImageInstanceId();
  const assetId = typeof obj.assetId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.assetId)
    ? obj.assetId
    : null;
  if (!assetId) return null;

  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;

  const width = Math.max(0.05, Math.min(1, num(obj.width, 0.45)));
  const height = Math.max(0.04, Math.min(1, num(obj.height, 0.25)));
  const x = Math.max(0, Math.min(1 - width, num(obj.x, 0.15)));
  const y = Math.max(0, Math.min(1 - height, num(obj.y, 0.15)));
  const layer: NotebookImageLayer = obj.layer === 'below' ? 'below' : 'above';

  return {id, assetId, x, y, width, height, layer, ...sanitizeCornellBlockAttachment(obj)};
}

const SAFE_COLOR_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_COLOR_RGB_RE =
  /^rgba?\(\s*(?:\d{1,3}\s*,\s*){2}\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/;

export function sanitizeSafeCssColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (SAFE_COLOR_HEX_RE.test(trimmed) || SAFE_COLOR_RGB_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function sanitizePaperStyle(raw: unknown): NotebookPaperStyle {
  if (raw === 'cornell' || raw === 'blank' || raw === 'lined') return raw;
  return 'lined';
}

export function sanitizeOptionalPaperStyle(raw: unknown): NotebookPaperStyle | undefined {
  if (raw === 'cornell' || raw === 'blank' || raw === 'lined') return raw;
  return undefined;
}

export function sanitizePageCornell(raw: unknown): NotebookPageCornell | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const obj = raw as Record<string, unknown>;
  const safeIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  const cleanStr = (v: unknown, maxLen: number) =>
    typeof v === 'string'
      ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, maxLen)
      : '';
  const cueText = cleanStr(obj.cueText, 8000);
  const summaryText = cleanStr(obj.summaryText, 8000);
  const notesHidden = obj.notesHidden === true;

  const cues: CornellCueItem[] = [];
  if (Array.isArray(obj.cues)) {
    const seen = new Set<string>();
    for (const rawCue of obj.cues.slice(0, 100)) {
      if (typeof rawCue !== 'object' || rawCue === null) continue;
      const c = rawCue as Record<string, unknown>;
      const unlinked = c.unlinked === true;
      const rawAnchorIds: string[] = [];
      if (Array.isArray(c.anchorBlockIds)) {
        const idSeen = new Set<string>();
        for (const aid of c.anchorBlockIds.slice(0, 64)) {
          if (typeof aid === 'string' && safeIdRe.test(aid) && !idSeen.has(aid)) {
            idSeen.add(aid);
            rawAnchorIds.push(aid);
          }
        }
      }
      const singleAnchor =
        typeof c.anchorBlockId === 'string' && safeIdRe.test(c.anchorBlockId)
          ? c.anchorBlockId
          : '';
      const anchorBlockId = unlinked ? '' : singleAnchor || rawAnchorIds[0] || '';
      if (!unlinked && !anchorBlockId) continue;

      const anchorBlockIds =
        !unlinked && rawAnchorIds.length > 1 ? rawAnchorIds : undefined;
      const rawEndBlockId =
        !unlinked && typeof c.endBlockId === 'string' && safeIdRe.test(c.endBlockId)
          ? c.endBlockId
          : '';
      const endBlockId = rawEndBlockId || undefined;
      const rawId = typeof c.id === 'string' && safeIdRe.test(c.id) ? c.id : '';
      const id = rawId && !seen.has(rawId) ? rawId : `cue-${createBlockId().slice(4)}`;
      seen.add(id);
      const rawPairId = typeof c.pairId === 'string' && safeIdRe.test(c.pairId) ? c.pairId : '';
      const pairId = rawPairId && rawPairId !== id ? rawPairId : undefined;
      const isContinuation = !unlinked && c.isContinuation === true ? true : undefined;
      const answerHidden = !unlinked && c.answerHidden === true ? true : undefined;
      const unlinkedTopPx =
        unlinked &&
        typeof c.unlinkedTopPx === 'number' &&
        Number.isFinite(c.unlinkedTopPx)
          ? Math.max(0, Math.min(A5_LINE_HEIGHT_PX * 24, Math.round(c.unlinkedTopPx)))
          : undefined;
      const text = cleanStr(c.text, 1000);
      cues.push({
        id,
        anchorBlockId,
        ...(anchorBlockIds ? {anchorBlockIds} : {}),
        ...(endBlockId ? {endBlockId} : {}),
        ...(pairId ? {pairId} : {}),
        ...(isContinuation ? {isContinuation: true} : {}),
        ...(unlinked ? {unlinked: true} : {}),
        ...(unlinkedTopPx !== undefined ? {unlinkedTopPx} : {}),
        ...(answerHidden ? {answerHidden: true} : {}),
        text,
      });
    }
  }

  if (!cueText && !summaryText && !notesHidden && cues.length === 0) return undefined;
  return {
    cueText,
    ...(cues.length > 0 ? {cues} : {}),
    summaryText,
    ...(notesHidden ? {notesHidden: true} : {}),
  };
}

export function sanitizeTableCellStyleFields(
  cellObj: Record<string, unknown>,
): Pick<
  NotebookPageTableCell,
  'colSpan' | 'rowSpan' | 'mergedInto' | 'bgColor' | 'textAlign' | 'verticalAlign'
> {
  const safeIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  const out: Pick<
    NotebookPageTableCell,
    'colSpan' | 'rowSpan' | 'mergedInto' | 'bgColor' | 'textAlign' | 'verticalAlign'
  > = {};
  if (typeof cellObj.colSpan === 'number' && Number.isInteger(cellObj.colSpan) && cellObj.colSpan > 1) {
    out.colSpan = Math.min(12, cellObj.colSpan);
  }
  if (typeof cellObj.rowSpan === 'number' && Number.isInteger(cellObj.rowSpan) && cellObj.rowSpan > 1) {
    out.rowSpan = Math.min(30, cellObj.rowSpan);
  }
  if (typeof cellObj.mergedInto === 'string' && safeIdRe.test(cellObj.mergedInto)) {
    out.mergedInto = cellObj.mergedInto;
  }
  const bgColor = sanitizeSafeCssColor(cellObj.bgColor);
  if (bgColor) out.bgColor = bgColor;
  if (cellObj.textAlign === 'left' || cellObj.textAlign === 'center' || cellObj.textAlign === 'right') {
    out.textAlign = cellObj.textAlign;
  }
  if (
    cellObj.verticalAlign === 'top' ||
    cellObj.verticalAlign === 'middle' ||
    cellObj.verticalAlign === 'bottom'
  ) {
    out.verticalAlign = cellObj.verticalAlign;
  }
  return out;
}

export function sanitizeTableStyleFields(
  obj: Record<string, unknown>,
): Pick<NotebookPageTable, 'headerRow' | 'borderStyle' | 'borderColor' | 'borderWidth'> {
  const out: Pick<NotebookPageTable, 'headerRow' | 'borderStyle' | 'borderColor' | 'borderWidth'> = {};
  if (obj.headerRow === true) out.headerRow = true;
  if (obj.borderStyle === 'all' || obj.borderStyle === 'outer' || obj.borderStyle === 'none') {
    out.borderStyle = obj.borderStyle;
  }
  const borderColor = sanitizeSafeCssColor(obj.borderColor);
  if (borderColor) out.borderColor = borderColor;
  if (typeof obj.borderWidth === 'number' && Number.isFinite(obj.borderWidth)) {
    out.borderWidth = Math.max(1, Math.min(4, Math.round(obj.borderWidth)));
  }
  return out;
}

/**
 * Converts a pixel height to a positive integer number of ruled lines, always rounding UP
 * so odd/fractional heights never clip content.
 */
export function pxToLineCountCeil(
  heightPx: number,
  lineH: number = A5_LINE_HEIGHT_PX,
): number {
  if (!Number.isFinite(heightPx) || heightPx <= 0) return 1;
  return Math.max(1, Math.ceil((heightPx - 1e-6) / lineH));
}

/**
 * Sanitizes persisted custom table row line counts (`rowLines`) or legacy pixel heights (`rowHeights`).
 * - Every entry is a positive integer number of lines (odd/fractional values round UP).
 * - Clamps total lines to maxLines (30 lines = 810px) so tables never exceed the page.
 * - Returns undefined when absent or when every row equals the default 1 line.
 */
export function sanitizeTableRowLines(
  rawLines: unknown,
  rawLegacyHeights: unknown,
  rowCount: number,
  lineH: number = A5_LINE_HEIGHT_PX,
  maxContentH: number = A5_CONTENT_HEIGHT_PX,
): number[] | undefined {
  if (rowCount <= 0) return undefined;
  const maxLines = Math.max(rowCount, Math.floor(maxContentH / lineH));

  let lines: number[] | null = null;
  if (Array.isArray(rawLines)) {
    lines = Array.from({length: rowCount}, (_, i) => {
      const val = rawLines[i];
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
        return 1;
      }
      return Math.min(maxLines, Math.max(1, Math.ceil(val - 1e-6)));
    });
  } else if (Array.isArray(rawLegacyHeights)) {
    lines = Array.from({length: rowCount}, (_, i) => {
      const val = rawLegacyHeights[i];
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
        return 1;
      }
      return Math.min(maxLines, pxToLineCountCeil(val, lineH));
    });
  }

  if (!lines) return undefined;

  let total = lines.reduce((sum, n) => sum + n, 0);
  if (total > maxLines) {
    let guard = 0;
    while (total > maxLines && guard < 1000) {
      guard += 1;
      let tallestIdx = -1;
      let tallestN = 1;
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        if (lines[i] > tallestN) {
          tallestN = lines[i];
          tallestIdx = i;
        }
      }
      if (tallestIdx === -1) break;
      lines[tallestIdx] -= 1;
      total -= 1;
    }
  }

  return lines.some((n) => n !== 1) ? lines : undefined;
}

/**
 * Returns the integer number of ruled lines for every row of a table.
 */
export function getTableRowLines(
  table: Pick<NotebookPageTable, 'rows' | 'rowLines' | 'rowHeights'>,
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] {
  const rowCount = table.rows.length;
  const sanitized = sanitizeTableRowLines(table.rowLines, table.rowHeights, rowCount, lineH);
  return sanitized ?? Array.from({length: rowCount}, () => 1);
}

/**
 * Returns the pixel height (exact multiple of lineH) for every row of a table.
 */
export function getTableRowHeightsPx(
  table: Pick<NotebookPageTable, 'rows' | 'rowLines' | 'rowHeights'>,
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] {
  return getTableRowLines(table, lineH).map((n) => n * lineH);
}

/**
 * Sanitizes persisted custom table row heights.
 * - Rounds every entry UP to a positive multiple of A5_LINE_HEIGHT_PX (27px).
 * - Clamps total height to A5_CONTENT_HEIGHT_PX (810px) so tables stay on-page.
 * - Returns undefined when absent or when every row equals the default 27px height.
 */
export function sanitizeTableRowHeights(
  raw: unknown,
  rowCount: number,
): number[] | undefined {
  const lines = sanitizeTableRowLines(undefined, raw, rowCount, A5_LINE_HEIGHT_PX, A5_CONTENT_HEIGHT_PX);
  return lines ? lines.map((n) => n * A5_LINE_HEIGHT_PX) : undefined;
}

function sanitizeDraftTable(raw: unknown): NotebookPageTable | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const id =
    typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.id)
      ? obj.id
      : createTableId();
  if (!Array.isArray(obj.colWidths) || obj.colWidths.length === 0) return null;
  if (!Array.isArray(obj.rows) || obj.rows.length === 0) return null;

  const colWidths = obj.colWidths
    .slice(0, 12)
    .map((w) =>
      typeof w === 'number' && Number.isFinite(w)
        ? Math.max(TABLE_MIN_COL_WIDTH_PX, Math.min(TABLE_MAX_WIDTH_PX, Math.round(w)))
        : 100,
    );
  const totalW = colWidths.reduce((s, w) => s + w, 0);
  if (totalW > TABLE_MAX_WIDTH_PX) {
    const scale = TABLE_MAX_WIDTH_PX / totalW;
    for (let i = 0; i < colWidths.length; i += 1) {
      colWidths[i] = Math.max(TABLE_MIN_COL_WIDTH_PX, Math.floor(colWidths[i] * scale));
    }
  }
  const finalTotalW = colWidths.reduce((s, w) => s + w, 0);

  const rows: NotebookPageTableCell[][] = obj.rows
    .slice(0, 30)
    .filter((r): r is unknown[] => Array.isArray(r))
    .map((r) =>
      Array.from({length: colWidths.length}, (_, cIdx) => {
        const rawCell = r[cIdx];
        if (typeof rawCell === 'object' && rawCell !== null) {
          const cellObj = rawCell as Record<string, unknown>;
          const cellId =
            typeof cellObj.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(cellObj.id)
              ? cellObj.id
              : createTableCellId();
          const content =
            typeof cellObj.content === 'object' &&
            cellObj.content !== null &&
            (cellObj.content as JSONContent).type === 'doc'
              ? (cellObj.content as JSONContent)
              : createEmptyContent();
          const extras = sanitizeTableCellStyleFields(cellObj);
          return {id: cellId, content, ...extras};
        }
        return createEmptyCell();
      }),
    );

  if (rows.length === 0) return null;

  const rowLines = sanitizeTableRowLines(obj.rowLines, obj.rowHeights, rows.length);
  const totalRowH = rowLines
    ? rowLines.reduce((s, n) => s + n, 0) * A5_LINE_HEIGHT_PX
    : rows.length * A5_LINE_HEIGHT_PX;
  const rawX = typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : TABLE_SIDE_PAD_PX;
  const rawY = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : 0;
  const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - finalTotalW);
  const maxY = Math.max(
    0,
    Math.floor((A5_CONTENT_HEIGHT_PX - Math.min(A5_CONTENT_HEIGHT_PX, totalRowH)) / A5_LINE_HEIGHT_PX) *
      A5_LINE_HEIGHT_PX,
  );
  const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(rawX)));
  const y = Math.max(0, Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX));
  const tableStyle = sanitizeTableStyleFields(obj);

  return {
    id,
    x,
    y,
    colWidths,
    ...(rowLines ? {rowLines} : {}),
    rows,
    ...tableStyle,
    ...sanitizeCornellBlockAttachment(obj),
  };
}

export function sanitizePageGraph(raw: unknown): NotebookPageGraph | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const safeIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  const id = typeof obj.id === 'string' && safeIdRe.test(obj.id) ? obj.id : createGraphId();
  const num = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fb;

  const width = Math.max(0.14, Math.min(1, num(obj.width, 0.62)));
  const height = Math.max(0.1, Math.min(1, num(obj.height, 0.34)));
  const x = Math.max(0, Math.min(1 - width, num(obj.x, (1 - width) / 2)));
  const y = Math.max(0, Math.min(1 - height, num(obj.y, 0.16)));
  const layer: NotebookImageLayer = obj.layer === 'below' ? 'below' : 'above';
  const mode: GraphMode = obj.mode === 'network' ? 'network' : 'function';
  const title =
    typeof obj.title === 'string'
      ? obj.title.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120)
      : '';

  const fallback = createDefaultGraphData();
  const rawNet =
    typeof obj.network === 'object' && obj.network !== null
      ? (obj.network as Record<string, unknown>)
      : null;

  const hexRe = /^#[0-9a-fA-F]{6}$/;
  const sanitizeWeightsMap = (rawMap: unknown, allowedIds: Set<string>): Record<string, string> | undefined => {
    if (typeof rawMap !== 'object' || rawMap === null) return undefined;
    const out: Record<string, string> = {};
    let hasAny = false;
    for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
      if (!safeIdRe.test(k) || !allowedIds.has(k)) continue;
      const str =
        typeof v === 'string'
          ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32)
          : typeof v === 'number' && Number.isFinite(v)
            ? String(v)
            : '';
      if (str) {
        out[k] = str;
        hasAny = true;
      }
    }
    return hasAny ? out : undefined;
  };

  const weightDefs: GraphWeightDef[] = [];
  const weightDefIds = new Set<string>();
  if (rawNet && Array.isArray(rawNet.weightDefs)) {
    for (const rawDef of rawNet.weightDefs.slice(0, 12)) {
      if (typeof rawDef !== 'object' || rawDef === null) continue;
      const d = rawDef as Record<string, unknown>;
      const wid = typeof d.id === 'string' && safeIdRe.test(d.id) ? d.id : `w-${weightDefs.length + 1}`;
      if (weightDefIds.has(wid)) continue;
      const wname =
        typeof d.name === 'string'
          ? d.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20) || `w${weightDefs.length + 1}`
          : `w${weightDefs.length + 1}`;
      weightDefIds.add(wid);
      weightDefs.push({id: wid, name: wname, visible: d.visible !== false});
    }
  }

  const ensureLegacyWeightDef = (): string => {
    if (weightDefs.length > 0) return weightDefs[0].id;
    const wid = 'w-1';
    weightDefIds.add(wid);
    weightDefs.push({id: wid, name: 'w', visible: true});
    return wid;
  };

  const clampOffset = (v: unknown): number | undefined => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    const rounded = Number(Math.max(-400, Math.min(400, v)).toFixed(2));
    return rounded === 0 ? undefined : rounded;
  };

  const nodes: GraphNode[] = [];
  const nodeIdSet = new Set<string>();
  if (rawNet && Array.isArray(rawNet.nodes)) {
    for (const rawNode of rawNet.nodes.slice(0, 80)) {
      if (typeof rawNode !== 'object' || rawNode === null) continue;
      const n = rawNode as Record<string, unknown>;
      const nid = typeof n.id === 'string' && safeIdRe.test(n.id) ? n.id : `n-${nodes.length + 1}`;
      if (nodeIdSet.has(nid)) continue;
      nodeIdSet.add(nid);
      const label =
        typeof n.label === 'string'
          ? n.label.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24) || nid
          : nid;
      const color = typeof n.color === 'string' && hexRe.test(n.color) ? n.color : undefined;
      const weights = sanitizeWeightsMap(n.weights, weightDefIds);
      const labelOffsetX = clampOffset(n.labelOffsetX);
      const labelOffsetY = clampOffset(n.labelOffsetY);
      nodes.push({
        id: nid,
        label,
        x: Number(Math.max(-10, Math.min(10, num(n.x, 0.5))).toFixed(4)),
        y: Number(Math.max(-10, Math.min(10, num(n.y, 0.5))).toFixed(4)),
        ...(color ? {color} : {}),
        ...(weights ? {weights} : {}),
        ...(labelOffsetX !== undefined ? {labelOffsetX} : {}),
        ...(labelOffsetY !== undefined ? {labelOffsetY} : {}),
      });
    }
  }

  const edges: GraphEdge[] = [];
  const edgeIdSet = new Set<string>();
  if (rawNet && Array.isArray(rawNet.edges)) {
    for (const rawEdge of rawNet.edges.slice(0, 200)) {
      if (typeof rawEdge !== 'object' || rawEdge === null) continue;
      const e = rawEdge as Record<string, unknown>;
      const from = typeof e.from === 'string' ? e.from : '';
      const to = typeof e.to === 'string' ? e.to : '';
      if (!nodeIdSet.has(from) || !nodeIdSet.has(to)) continue;
      let eid = typeof e.id === 'string' && safeIdRe.test(e.id) ? e.id : `e-${edges.length + 1}`;
      while (edgeIdSet.has(eid)) eid = `e-${edges.length + 1}-${Math.random().toString(36).slice(2, 5)}`;
      edgeIdSet.add(eid);
      const label =
        typeof e.label === 'string'
          ? e.label.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32)
          : '';
      const legacyWeight =
        typeof e.weight === 'string'
          ? e.weight.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32)
          : typeof e.weight === 'number' && Number.isFinite(e.weight)
            ? String(e.weight)
            : '';
      const color = typeof e.color === 'string' && hexRe.test(e.color) ? e.color : undefined;
      let weights = sanitizeWeightsMap(e.weights, weightDefIds);
      if (!weights && legacyWeight) {
        const defId = ensureLegacyWeightDef();
        weights = {[defId]: legacyWeight};
      }
      const labelOffsetX = clampOffset(e.labelOffsetX);
      const labelOffsetY = clampOffset(e.labelOffsetY);
      edges.push({
        id: eid,
        from,
        to,
        ...(label ? {label} : {}),
        ...(legacyWeight ? {weight: legacyWeight} : {}),
        ...(color ? {color} : {}),
        ...(weights ? {weights} : {}),
        ...(labelOffsetX !== undefined ? {labelOffsetX} : {}),
        ...(labelOffsetY !== undefined ? {labelOffsetY} : {}),
      });
    }
  }

  const indexBase: 0 | 1 | undefined =
    rawNet?.indexBase === 0 ? 0 : rawNet?.indexBase === 1 ? 1 : undefined;

  const network: GraphNetworkData = rawNet
    ? {
        directed: Boolean(rawNet.directed),
        ...(indexBase !== undefined ? {indexBase} : {}),
        ...(weightDefs.length > 0 ? {weightDefs} : {}),
        nodes,
        edges,
      }
    : fallback.network;

  const rawPlot =
    typeof obj.plot === 'object' && obj.plot !== null
      ? (obj.plot as Record<string, unknown>)
      : null;

  const functions: GraphFunctionSeries[] = [];
  if (rawPlot && Array.isArray(rawPlot.functions)) {
    for (const rawFn of rawPlot.functions.slice(0, 12)) {
      if (typeof rawFn !== 'object' || rawFn === null) continue;
      const f = rawFn as Record<string, unknown>;
      const fid = typeof f.id === 'string' && safeIdRe.test(f.id) ? f.id : `f-${functions.length + 1}`;
      const expr = typeof f.expr === 'string' ? f.expr.replace(/\0/g, '').slice(0, 1200) : '';
      const latex =
        typeof f.latex === 'string' ? f.latex.replace(/\0/g, '').slice(0, 600) : undefined;
      const color = typeof f.color === 'string' && hexRe.test(f.color) ? f.color : '#1d4ed8';
      const visible = f.visible !== false;
      functions.push({id: fid, expr, ...(latex !== undefined ? {latex} : {}), color, visible});
    }
  }

  let xMin = num(rawPlot?.xMin, fallback.plot.xMin);
  let xMax = num(rawPlot?.xMax, fallback.plot.xMax);
  let yMin = num(rawPlot?.yMin, fallback.plot.yMin);
  let yMax = num(rawPlot?.yMax, fallback.plot.yMax);
  if (!(xMax > xMin)) {
    xMin = -8;
    xMax = 8;
  }
  if (!(yMax > yMin)) {
    yMin = -5;
    yMax = 5;
  }

  const plot: GraphFunctionData = rawPlot
    ? {
        functions: functions.length > 0 ? functions : fallback.plot.functions,
        xMin: Math.max(-1e5, Math.min(1e5, xMin)),
        xMax: Math.max(-1e5, Math.min(1e5, xMax)),
        yMin: Math.max(-1e5, Math.min(1e5, yMin)),
        yMax: Math.max(-1e5, Math.min(1e5, yMax)),
      }
    : fallback.plot;

  return {
    id,
    x,
    y,
    width,
    height,
    layer,
    mode,
    ...(title ? {title} : {}),
    network,
    plot,
    ...sanitizeCornellBlockAttachment(obj),
  };
}

export function sanitizePageFloat(raw: unknown): NotebookPageFloat | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const safeIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  if (obj.kind !== 'code' && obj.kind !== 'math') return null;

  const id =
    typeof obj.id === 'string' && safeIdRe.test(obj.id) ? obj.id : createFloatId(obj.kind);
  const rawW = typeof obj.width === 'number' && Number.isFinite(obj.width) ? obj.width : 420;
  const width = Math.max(FLOAT_MIN_WIDTH_PX, Math.min(FLOAT_MAX_WIDTH_PX, Math.round(rawW)));
  const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - width);
  const rawX = typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : TABLE_SIDE_PAD_PX;
  const rawY = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : 0;
  const maxY = Math.max(0, A5_CONTENT_HEIGHT_PX - A5_LINE_HEIGHT_PX * 2);
  const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(rawX)));
  const y = Math.max(0, Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX));

  const attachment = sanitizeCornellBlockAttachment(obj);
  if (obj.kind === 'code') {
    const language =
      typeof obj.language === 'string' && /^[a-z0-9_-]{1,32}$/i.test(obj.language)
        ? obj.language.toLowerCase()
        : 'plaintext';
    const code = typeof obj.code === 'string' ? obj.code.replace(/\0/g, '').slice(0, 50_000) : '';
    return {id, kind: 'code', x, y, width, language, code, ...attachment};
  }

  const latex = typeof obj.latex === 'string' ? obj.latex.replace(/\0/g, '').slice(0, 4000) : '';
  return {id, kind: 'math', x, y, width, latex, ...attachment};
}

function cleanTocText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeTocItems(raw: unknown): TocItem[] {
  if (!Array.isArray(raw)) return [];
  const safeIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  const seenIds = new Set<string>();
  const items: TocItem[] = [];

  for (const entry of raw) {
    if (items.length >= 1000) break;
    if (typeof entry !== 'object' || entry === null) continue;
    const obj = entry as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' && safeIdRe.test(obj.id) ? obj.id : createTocItemId();
    let id = rawId;
    while (seenIds.has(id)) {
      id = createTocItemId();
    }
    seenIds.add(id);

    const title = cleanTocText(obj.title, 160) || 'Mục chưa đặt tên';
    const parentId =
      typeof obj.parentId === 'string' && safeIdRe.test(obj.parentId) && obj.parentId !== id
        ? obj.parentId
        : null;
    const anchorBlockId =
      typeof obj.anchorBlockId === 'string' && safeIdRe.test(obj.anchorBlockId)
        ? obj.anchorBlockId
        : undefined;
    const anchorPageId =
      typeof obj.anchorPageId === 'string' && safeIdRe.test(obj.anchorPageId)
        ? obj.anchorPageId
        : undefined;
    const anchorPageNumber =
      typeof obj.anchorPageNumber === 'number' &&
      Number.isInteger(obj.anchorPageNumber) &&
      obj.anchorPageNumber >= 1
        ? obj.anchorPageNumber
        : undefined;

    items.push({
      id,
      title,
      parentId,
      ...(anchorBlockId ? {anchorBlockId} : {}),
      ...(anchorPageId ? {anchorPageId} : {}),
      ...(anchorPageNumber ? {anchorPageNumber} : {}),
    });
  }

  // Repair dangling parentIds and break any potential cycles safely
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const item of items) {
    if (item.parentId && !byId.has(item.parentId)) {
      item.parentId = null;
      continue;
    }
    const visited = new Set<string>([item.id]);
    let curr = item.parentId;
    while (curr) {
      if (visited.has(curr)) {
        item.parentId = null;
        break;
      }
      visited.add(curr);
      curr = byId.get(curr)?.parentId ?? null;
    }
  }

  return items;
}

export function migratePageTitlesToToc(pages: NotebookPage[]): TocItem[] {
  const migrated: TocItem[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const cleanTitle = cleanTocText(page.title, 160);
    if (!cleanTitle) continue;
    migrated.push({
      id: createTocItemId(),
      title: cleanTitle,
      parentId: null,
      anchorPageId: page.id,
      anchorPageNumber: i + 1,
    });
  }
  return migrated;
}

/**
 * Ensures older v1/v2 drafts (without `images`, `assets`, or `toc`) loaded from IndexedDB
 * seamlessly upgrade into the current multi-page structure.
 */
export function normalizeLegacyDraftDocument(raw: unknown): NotebookDocument | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.meta !== 'object' || obj.meta === null) return null;

  const meta = obj.meta as Record<string, unknown>;
  const rawSettings =
    typeof meta.pageSettings === 'object' && meta.pageSettings !== null
      ? (meta.pageSettings as Record<string, unknown>)
      : {};

  const now = new Date().toISOString();
  const normalizedMeta: NotebookMeta = {
    id: typeof meta.id === 'string' && meta.id ? meta.id : createPageId(),
    name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : 'Vở ghi chép',
    coverColor:
      typeof meta.coverColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(meta.coverColor)
        ? meta.coverColor
        : '#2A5182',
    formatVersion: NTB_FORMAT_VERSION,
    createdAt: typeof meta.createdAt === 'string' ? meta.createdAt : now,
    updatedAt: typeof meta.updatedAt === 'string' ? meta.updatedAt : now,
    pageSettings: {
      showRedMargin:
        typeof rawSettings.showRedMargin === 'boolean'
          ? rawSettings.showRedMargin
          : DEFAULT_PAGE_SETTINGS.showRedMargin,
      lineSpacing: A5_LINE_HEIGHT_PX,
      linesPerPage: A5_LINES_PER_PAGE,
      pageSize: 'A5',
      defaultFontFamily:
        typeof rawSettings.defaultFontFamily === 'string' && rawSettings.defaultFontFamily
          ? rawSettings.defaultFontFamily
          : DEFAULT_PAGE_SETTINGS.defaultFontFamily,
      defaultFontSize:
        typeof rawSettings.defaultFontSize === 'number'
          ? Math.max(12, Math.min(48, rawSettings.defaultFontSize))
          : DEFAULT_PAGE_SETTINGS.defaultFontSize,
      layoutMode: rawSettings.layoutMode === 'spread' ? 'spread' : 'single',
      paperStyle: sanitizePaperStyle(rawSettings.paperStyle),
      theme: 'light',
    },
    assets: Array.isArray(meta.assets) ? (meta.assets as NotebookAssetEntry[]) : [],
  };

  if (Array.isArray(obj.pages) && obj.pages.length > 0) {
    const pages: NotebookPage[] = obj.pages
      .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
      .map((p) => {
        const images = Array.isArray(p.images)
          ? p.images
              .map(sanitizeImageRatios)
              .filter((item): item is NotebookPageImage => item !== null)
          : [];
        const tables = Array.isArray(p.tables)
          ? p.tables
              .map(sanitizeDraftTable)
              .filter((item): item is NotebookPageTable => item !== null)
          : [];
        const graphs = Array.isArray(p.graphs)
          ? p.graphs
              .map(sanitizePageGraph)
              .filter((item): item is NotebookPageGraph => item !== null)
          : [];
        const floats = Array.isArray(p.floats)
          ? p.floats
              .map(sanitizePageFloat)
              .filter((item): item is NotebookPageFloat => item !== null)
          : [];
        const cleanOptText = (raw: unknown, maxLen: number): string | undefined => {
          if (typeof raw !== 'string') return undefined;
          const cleaned = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, maxLen);
          return cleaned || undefined;
        };
        const bookmarked = Boolean(p.bookmarked);
        const title = cleanOptText(p.title, 120);
        const bookmarkName = bookmarked ? cleanOptText(p.bookmarkName, 120) : undefined;
        const bookmarkDescription = bookmarked
          ? cleanOptText(p.bookmarkDescription, 400)
          : undefined;
        const paperStyle = sanitizeOptionalPaperStyle(p.paperStyle);
        const cornell = sanitizePageCornell(p.cornell);
        return {
          id: typeof p.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(p.id) ? p.id : createPageId(),
          bookmarked,
          ...(title ? {title} : {}),
          ...(bookmarkName ? {bookmarkName} : {}),
          ...(bookmarkDescription ? {bookmarkDescription} : {}),
          ...(paperStyle ? {paperStyle} : {}),
          ...(cornell ? {cornell} : {}),
          content:
            typeof p.content === 'object' && p.content !== null && (p.content as JSONContent).type === 'doc'
              ? (p.content as JSONContent)
              : createEmptyContent(),
          images,
          tables,
          graphs,
          floats,
        };
      });
    if (pages.length > 0) {
      const hasExplicitToc = Array.isArray(obj.toc);
      const toc = hasExplicitToc
        ? sanitizeTocItems(obj.toc)
        : migratePageTitlesToToc(pages);
      return {meta: normalizedMeta, pages, toc};
    }
  }

  const legacyContent =
    typeof obj.content === 'object' && obj.content !== null && (obj.content as JSONContent).type === 'doc'
      ? (obj.content as JSONContent)
      : createEmptyContent();

  return {
    meta: normalizedMeta,
    pages: [{id: createPageId(), bookmarked: false, content: legacyContent, images: []}],
    toc: [],
  };
}
