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

export type NotebookTheme = 'light'; // Future: | 'dark'
export type NotebookLayoutMode = 'single' | 'spread';
export type NotebookLineSpacing = 27;
export type NotebookImageLayer = 'above' | 'below';

export interface NotebookPageSettings {
  showRedMargin: boolean;
  lineSpacing: number;
  linesPerPage: number;
  pageSize: 'A5';
  defaultFontFamily: string;
  defaultFontSize: number;
  layoutMode: NotebookLayoutMode;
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
export interface NotebookPageImage {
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
}

/**
 * Free-positioned table anchored to the 620 × 877 writing area coordinate grid.
 * `x` is px from page left edge; `y` is px from top of the 30-line writing area (snapped to 27px).
 */
export interface NotebookPageTable {
  id: string;
  x: number;
  y: number;
  colWidths: number[];
  rows: NotebookPageTableCell[][];
}

export interface NotebookPage {
  id: string;
  bookmarked: boolean;
  title?: string;
  bookmarkName?: string;
  bookmarkDescription?: string;
  content: JSONContent;
  images?: NotebookPageImage[];
  tables?: NotebookPageTable[];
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

export interface NotebookViewState {
  pageIndex: number;
  pageId?: string;
  cursorPos: number;
  layoutMode: NotebookLayoutMode;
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

export function createBlankPage(id?: string): NotebookPage {
  return {
    id: id ?? createPageId(),
    bookmarked: false,
    content: createEmptyContent(),
    images: [],
    tables: [],
  };
}

export function isPageEmpty(
  content: JSONContent | null | undefined,
  images?: NotebookPageImage[],
  tables?: NotebookPageTable[],
): boolean {
  if (Array.isArray(images) && images.length > 0) return false;
  if (Array.isArray(tables) && tables.length > 0) return false;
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

  return {id, assetId, x, y, width, height, layer};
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
          return {id: cellId, content};
        }
        return createEmptyCell();
      }),
    );

  if (rows.length === 0) return null;

  const rawX = typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : TABLE_SIDE_PAD_PX;
  const rawY = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : 0;
  const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - finalTotalW);
  const maxY = Math.max(0, A5_CONTENT_HEIGHT_PX - A5_LINE_HEIGHT_PX);
  const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(rawX)));
  const y = Math.max(0, Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX));

  return {id, x, y, colWidths, rows};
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
        return {
          id: typeof p.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(p.id) ? p.id : createPageId(),
          bookmarked,
          ...(title ? {title} : {}),
          ...(bookmarkName ? {bookmarkName} : {}),
          ...(bookmarkDescription ? {bookmarkDescription} : {}),
          content:
            typeof p.content === 'object' && p.content !== null && (p.content as JSONContent).type === 'doc'
              ? (p.content as JSONContent)
              : createEmptyContent(),
          images,
          tables,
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
