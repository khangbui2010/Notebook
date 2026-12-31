import type {JSONContent} from '@tiptap/react';

export const NTB_FORMAT_VERSION = 2;
export const NTB_FILE_EXTENSION = '.ntb';
export const NTB_MIME_TYPE = 'application/x-ntb-notebook';

/**
 * Fixed A5 page geometry at 96dpi desktop scale (148mm × 210mm ≈ 560 × 794px)
 * with an exact fixed count of ruled lines per page.
 */
export const A5_PAGE_WIDTH_PX = 560;
export const A5_PAGE_HEIGHT_PX = 794;
export const A5_LINE_HEIGHT_PX = 38;
export const A5_LINES_PER_PAGE = 17;
export const A5_CONTENT_HEIGHT_PX = A5_LINE_HEIGHT_PX * A5_LINES_PER_PAGE; // 646px

export type NotebookTheme = 'light'; // Future: | 'dark'
export type NotebookLayoutMode = 'single' | 'spread';
export type NotebookLineSpacing = 38;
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
  bookmarked?: boolean;
}

export interface NotebookPage {
  id: string;
  bookmarked: boolean;
  content: JSONContent;
  images?: NotebookPageImage[];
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

export interface NotebookDocument {
  meta: NotebookMeta;
  pages: NotebookPage[];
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

export function createBlankPage(id?: string): NotebookPage {
  return {
    id: id ?? createPageId(),
    bookmarked: false,
    content: createEmptyContent(),
    images: [],
  };
}

export function isPageEmpty(
  content: JSONContent | null | undefined,
  images?: NotebookPageImage[],
): boolean {
  if (Array.isArray(images) && images.length > 0) return false;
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

/**
 * Ensures older v1/v2 drafts (without `images` or `assets`) loaded from IndexedDB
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
        return {
          id: typeof p.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(p.id) ? p.id : createPageId(),
          bookmarked: Boolean(p.bookmarked),
          content:
            typeof p.content === 'object' && p.content !== null && (p.content as JSONContent).type === 'doc'
              ? (p.content as JSONContent)
              : createEmptyContent(),
          images,
        };
      });
    if (pages.length > 0) {
      return {meta: normalizedMeta, pages};
    }
  }

  const legacyContent =
    typeof obj.content === 'object' && obj.content !== null && (obj.content as JSONContent).type === 'doc'
      ? (obj.content as JSONContent)
      : createEmptyContent();

  return {
    meta: normalizedMeta,
    pages: [{id: createPageId(), bookmarked: false, content: legacyContent, images: []}],
  };
}
