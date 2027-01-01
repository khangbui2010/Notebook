import type {JSONContent} from '@tiptap/react';
import JSZip from 'jszip';
import {ALLOWED_CODE_LANGUAGES} from '../../editor/extensions/codeBlock';
import {NOTEBOOK_FONTS} from '../../editor/fonts';
import {detectImageMimeFromBytes, type AllowedImageMime} from '../images/imageProcessor';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  A5_PAGE_WIDTH_PX,
  collectReferencedAssetIds,
  createBlankPage,
  createEmptyCell,
  createEmptyContent,
  createImageInstanceId,
  createPageId,
  createTableCellId,
  createTableId,
  DEFAULT_PAGE_SETTINGS,
  migratePageTitlesToToc,
  NTB_FORMAT_VERSION,
  sanitizeCornellBlockAttachment,
  sanitizeOptionalPaperStyle,
  sanitizePageCornell,
  sanitizePageFloat,
  sanitizePageGraph,
  sanitizePaperStyle,
  sanitizeTableCellStyleFields,
  sanitizeTableRowLines,
  sanitizeTableStyleFields,
  sanitizeTocItems,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookAssetEntry,
  type NotebookDocument,
  type NotebookImageLayer,
  type NotebookMeta,
  type NotebookPage,
  type NotebookPageFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageIndexEntry,
  type NotebookPageTable,
  type NotebookPageTableCell,
  type NotebookViewState,
  type StoredAssetBlob,
  type TocItem,
} from '../../types/notebook';
import {normalizeTableMerges} from '../../utils/tableOps';
import {sanitizeNotebookViewState} from '../../utils/viewState';

const MANIFEST_ENTRY = 'manifest.json';
const VIEW_STATE_ENTRY = 'view.json';
const LEGACY_CONTENT_ENTRY = 'content.json';
const PAGES_FOLDER = 'pages';
const ASSETS_FOLDER = 'assets';

// Security limits when opening untrusted .ntb ZIP archives
const MAX_ARCHIVE_COMPRESSED_BYTES = 100 * 1024 * 1024; // 100 MB (allows photo notebooks)
const MAX_TOTAL_UNCOMPRESSED_BYTES = 150 * 1024 * 1024; // 150 MB total budget
const MAX_JSON_ENTRY_BYTES = 2 * 1024 * 1024; // 2 MB per JSON file
const MAX_IMAGE_ENTRY_BYTES = 15 * 1024 * 1024; // 15 MB per image file
const MAX_ZIP_ENTRIES = 2500;
const MAX_PAGES = 1000;
const MAX_IMAGES_PER_PAGE = 50;
const MAX_TABLES_PER_PAGE = 20;
const MAX_GRAPHS_PER_PAGE = 20;
const MAX_FLOATS_PER_PAGE = 30;
const MAX_TABLE_ROWS = 30;
const MAX_TABLE_COLS = 12;
const MAX_JSON_DEPTH = 20;
const MAX_NODES_PER_PAGE = 6000;
const MAX_TEXT_LENGTH_PER_NODE = 50_000;
const MAX_LATEX_LENGTH = 4000;

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_PAGE_PATH_RE = /^pages\/[a-zA-Z0-9._-]{1,80}\.json$/;
const SAFE_ASSET_PATH_RE = /^assets\/[a-zA-Z0-9._-]{1,96}\.(?:webp|png|jpe?g)$/i;
const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_RGB_COLOR_RE =
  /^rgba?\(\s*(?:\d{1,3}\s*,\s*){2}\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/;
const SAFE_FONT_SIZE_RE = /^(\d{1,2}(?:\.\d{1,2})?)px$/;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const ALLOWED_FONT_VALUES = new Set(
  NOTEBOOK_FONTS.flatMap((f) => [
    f.cssFamily.toLowerCase(),
    f.label.toLowerCase(),
    f.id.toLowerCase(),
    `"${f.label.toLowerCase()}"`,
  ]),
);

const ALLOWED_IMAGE_MIMES = new Set<AllowedImageMime>([
  'image/webp',
  'image/png',
  'image/jpeg',
]);

interface ManifestFileShape extends NotebookMeta {
  pages?: NotebookPageIndexEntry[];
  toc?: TocItem[];
}

export interface UnpackedNotebookResult {
  document: NotebookDocument;
  assets: Map<string, StoredAssetBlob>;
  viewState?: NotebookViewState | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeSafePath(entryName: string): boolean {
  if (!entryName || entryName.length > 200) return false;
  if (entryName.includes('\0') || entryName.includes('\\')) return false;
  if (entryName.startsWith('/') || /^[a-zA-Z]:/.test(entryName)) return false;
  const parts = entryName.split('/');
  return parts.every((p) => p !== '..' && p !== '.');
}

function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => {
    if (FORBIDDEN_KEYS.has(key)) {
      return undefined;
    }
    return value;
  });
}

function sanitizeColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (SAFE_HEX_COLOR_RE.test(trimmed) || SAFE_RGB_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function sanitizeMetaText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLen);
  return cleaned || undefined;
}

function sanitizeFontFamily(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return null;
  if (/[;{}()<>\\/*]|url|expression|javascript/i.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (ALLOWED_FONT_VALUES.has(lower)) return trimmed;

  for (const font of NOTEBOOK_FONTS) {
    const base = font.id.replace(/-/g, ' ');
    if (lower.includes(base)) {
      return font.cssFamily;
    }
  }
  return NOTEBOOK_FONTS[0].cssFamily;
}

function sanitizeFontSize(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(SAFE_FONT_SIZE_RE);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed)) return null;
  const clamped = Math.max(12, Math.min(48, Math.round(parsed)));
  return `${clamped}px`;
}

function sanitizeMarks(rawMarks: unknown): NonNullable<JSONContent['marks']> | undefined {
  if (!Array.isArray(rawMarks)) return undefined;
  const result: NonNullable<JSONContent['marks']> = [];

  for (const rawMark of rawMarks) {
    if (!isRecord(rawMark) || typeof rawMark.type !== 'string') continue;

    switch (rawMark.type) {
      case 'bold':
      case 'italic':
      case 'underline':
        result.push({type: rawMark.type});
        break;
      case 'textStyle': {
        const attrs: Record<string, string> = {};
        if (isRecord(rawMark.attrs)) {
          const color = sanitizeColor(rawMark.attrs.color);
          if (color) attrs.color = color;
          const fontFamily = sanitizeFontFamily(rawMark.attrs.fontFamily);
          if (fontFamily) attrs.fontFamily = fontFamily;
          const fontSize = sanitizeFontSize(rawMark.attrs.fontSize);
          if (fontSize) attrs.fontSize = fontSize;
        }
        if (Object.keys(attrs).length > 0) {
          result.push({type: 'textStyle', attrs});
        }
        break;
      }
      case 'highlight': {
        const color = isRecord(rawMark.attrs) ? sanitizeColor(rawMark.attrs.color) : null;
        result.push({
          type: 'highlight',
          attrs: {color: color ?? '#FDE68A'},
        });
        break;
      }
      case 'redaction': {
        const rawId = isRecord(rawMark.attrs) ? rawMark.attrs.id : null;
        const id =
          typeof rawId === 'string' && SAFE_ID_RE.test(rawId)
            ? rawId
            : `r-${createPageId().slice(0, 8)}`;
        result.push({type: 'redaction', attrs: {id}});
        break;
      }
      default:
        break;
    }
  }

  return result.length > 0 ? result : undefined;
}

export function sanitizeNotebookContent(rawContent: unknown): JSONContent {
  let nodeCount = 0;

  const walkNode = (node: unknown, depth: number): JSONContent | null => {
    if (depth > MAX_JSON_DEPTH || nodeCount >= MAX_NODES_PER_PAGE) return null;
    if (!isRecord(node) || typeof node.type !== 'string') return null;

    nodeCount += 1;

    switch (node.type) {
      case 'text': {
        if (typeof node.text !== 'string' || node.text.length === 0) return null;
        const safeText =
          node.text.length > MAX_TEXT_LENGTH_PER_NODE
            ? node.text.slice(0, MAX_TEXT_LENGTH_PER_NODE)
            : node.text;
        const marks = sanitizeMarks(node.marks);
        return marks ? {type: 'text', text: safeText, marks} : {type: 'text', text: safeText};
      }
      case 'hardBreak':
        return {type: 'hardBreak'};
      case 'mathInline': {
        const rawLatex = isRecord(node.attrs) && typeof node.attrs.latex === 'string'
          ? node.attrs.latex
          : '';
        const latex = rawLatex.replace(/\0/g, '').slice(0, MAX_LATEX_LENGTH).trim();
        if (!latex) return null;
        const attrs: Record<string, unknown> = {latex};
        if (isRecord(node.attrs)) {
          const fontFamily = sanitizeFontFamily(node.attrs.fontFamily);
          if (fontFamily) attrs.fontFamily = fontFamily;
          const fontSize = sanitizeFontSize(node.attrs.fontSize);
          if (fontSize) attrs.fontSize = fontSize;
          const color = sanitizeColor(node.attrs.color);
          if (color) attrs.color = color;
          if (node.attrs.bold === true) attrs.bold = true;
          if (node.attrs.italic === true) attrs.italic = true;
          if (node.attrs.underline === true) attrs.underline = true;
          const highlight = sanitizeColor(node.attrs.highlight);
          if (highlight) attrs.highlight = highlight;
        }
        return {type: 'mathInline', attrs};
      }
      case 'mathBlock': {
        const rawLatex = isRecord(node.attrs) && typeof node.attrs.latex === 'string'
          ? node.attrs.latex
          : '';
        const latex = rawLatex.replace(/\0/g, '').slice(0, MAX_LATEX_LENGTH).trim();
        if (!latex) return null;
        const attrs: Record<string, unknown> = {latex};
        if (isRecord(node.attrs)) {
          const rawBlockId = node.attrs.blockId;
          if (typeof rawBlockId === 'string' && SAFE_ID_RE.test(rawBlockId)) {
            attrs.blockId = rawBlockId;
          }
          const fontFamily = sanitizeFontFamily(node.attrs.fontFamily);
          if (fontFamily) attrs.fontFamily = fontFamily;
          const fontSize = sanitizeFontSize(node.attrs.fontSize);
          if (fontSize) attrs.fontSize = fontSize;
          const color = sanitizeColor(node.attrs.color);
          if (color) attrs.color = color;
          if (node.attrs.bold === true) attrs.bold = true;
          if (node.attrs.italic === true) attrs.italic = true;
          if (node.attrs.underline === true) attrs.underline = true;
          const highlight = sanitizeColor(node.attrs.highlight);
          if (highlight) attrs.highlight = highlight;
        }
        return {type: 'mathBlock', attrs};
      }
      case 'codeBlock': {
        const rawLang = isRecord(node.attrs) && typeof node.attrs.language === 'string'
          ? node.attrs.language.toLowerCase()
          : 'plaintext';
        const language = ALLOWED_CODE_LANGUAGES.has(rawLang) ? rawLang : 'plaintext';
        const rawBlockId = isRecord(node.attrs) ? node.attrs.blockId : null;
        const attrs: Record<string, unknown> = {language};
        if (typeof rawBlockId === 'string' && SAFE_ID_RE.test(rawBlockId)) {
          attrs.blockId = rawBlockId;
        }
        const children: JSONContent[] = [];
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            if (
              !isRecord(child) ||
              child.type !== 'text' ||
              typeof child.text !== 'string' ||
              child.text.length === 0
            ) {
              continue;
            }
            const safeText =
              child.text.length > MAX_TEXT_LENGTH_PER_NODE
                ? child.text.slice(0, MAX_TEXT_LENGTH_PER_NODE)
                : child.text;
            children.push({type: 'text', text: safeText});
          }
        }
        const block: JSONContent = {type: 'codeBlock', attrs};
        if (children.length > 0) block.content = children;
        return block;
      }
      case 'paragraph': {
        const rawIndent = isRecord(node.attrs) ? node.attrs.indent : 0;
        const indent =
          typeof rawIndent === 'number' && Number.isFinite(rawIndent)
            ? Math.max(0, Math.min(8, Math.floor(rawIndent)))
            : 0;
        const rawBlockId = isRecord(node.attrs) ? node.attrs.blockId : null;
        const blockId =
          typeof rawBlockId === 'string' && SAFE_ID_RE.test(rawBlockId)
            ? rawBlockId
            : null;
        const children: JSONContent[] = [];
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            const safeChild = walkNode(child, depth + 1);
            if (
              safeChild &&
              (safeChild.type === 'text' ||
                safeChild.type === 'hardBreak' ||
                safeChild.type === 'mathInline')
            ) {
              children.push(safeChild);
            }
          }
        }
        const result: JSONContent = {type: 'paragraph'};
        const attrs: Record<string, unknown> = {};
        if (indent > 0) attrs.indent = indent;
        if (blockId) attrs.blockId = blockId;
        if (Object.keys(attrs).length > 0) result.attrs = attrs;
        if (children.length > 0) result.content = children;
        return result;
      }
      case 'doc': {
        const children: JSONContent[] = [];
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            const safeChild = walkNode(child, depth + 1);
            if (
              safeChild?.type === 'paragraph' ||
              safeChild?.type === 'mathBlock' ||
              safeChild?.type === 'codeBlock'
            ) {
              children.push(safeChild);
            }
          }
        }
        return {
          type: 'doc',
          content: children.length > 0 ? children : [{type: 'paragraph'}],
        };
      }
      default:
        return null;
    }
  };

  if (!isRecord(rawContent) || rawContent.type !== 'doc') {
    return createEmptyContent();
  }

  return walkNode(rawContent, 0) ?? createEmptyContent();
}

function sanitizePageImages(
  rawImages: unknown,
  validAssetIds: Set<string>,
): NotebookPageImage[] {
  if (!Array.isArray(rawImages)) return [];
  const results: NotebookPageImage[] = [];

  for (const item of rawImages) {
    if (results.length >= MAX_IMAGES_PER_PAGE) break;
    if (!isRecord(item)) continue;

    const rawAssetId = typeof item.assetId === 'string' ? item.assetId : '';
    if (!SAFE_ID_RE.test(rawAssetId) || !validAssetIds.has(rawAssetId)) continue;

    const rawId = typeof item.id === 'string' ? item.id : '';
    const id = SAFE_ID_RE.test(rawId) ? rawId : createImageInstanceId();

    const num = (v: unknown, fb: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : fb;

    const width = Math.max(0.04, Math.min(1, num(item.width, 0.45)));
    const height = Math.max(0.03, Math.min(1, num(item.height, 0.25)));
    const x = Math.max(0, Math.min(1 - width, num(item.x, 0.15)));
    const y = Math.max(0, Math.min(1 - height, num(item.y, 0.15)));
    const layer: NotebookImageLayer = item.layer === 'below' ? 'below' : 'above';

    results.push({
      id,
      assetId: rawAssetId,
      x,
      y,
      width,
      height,
      layer,
      ...sanitizeCornellBlockAttachment(item),
    });
  }

  return results;
}

function sanitizePageTables(rawTables: unknown): NotebookPageTable[] {
  if (!Array.isArray(rawTables)) return [];
  const results: NotebookPageTable[] = [];

  for (const item of rawTables) {
    if (results.length >= MAX_TABLES_PER_PAGE) break;
    if (!isRecord(item)) continue;

    if (!Array.isArray(item.colWidths) || item.colWidths.length === 0) continue;
    if (!Array.isArray(item.rows) || item.rows.length === 0) continue;

    const colCount = Math.min(MAX_TABLE_COLS, item.colWidths.length);
    const colWidths = item.colWidths.slice(0, colCount).map((w) =>
      typeof w === 'number' && Number.isFinite(w)
        ? Math.max(TABLE_MIN_COL_WIDTH_PX, Math.min(TABLE_MAX_WIDTH_PX, Math.round(w)))
        : 100,
    );

    const totalW = colWidths.reduce((sum, w) => sum + w, 0);
    if (totalW > TABLE_MAX_WIDTH_PX) {
      const scale = TABLE_MAX_WIDTH_PX / totalW;
      for (let i = 0; i < colWidths.length; i += 1) {
        colWidths[i] = Math.max(TABLE_MIN_COL_WIDTH_PX, Math.floor(colWidths[i] * scale));
      }
    }
    const finalTotalW = colWidths.reduce((sum, w) => sum + w, 0);

    const rows: NotebookPageTableCell[][] = item.rows
      .slice(0, MAX_TABLE_ROWS)
      .filter((r): r is unknown[] => Array.isArray(r))
      .map((row) =>
        Array.from({length: colCount}, (_, cIdx) => {
          const rawCell = row[cIdx];
          if (!isRecord(rawCell)) return createEmptyCell();
          const cellId =
            typeof rawCell.id === 'string' && SAFE_ID_RE.test(rawCell.id)
              ? rawCell.id
              : createTableCellId();
          const cellContent = sanitizeNotebookContent(rawCell.content);
          // Restrict cell top-level nodes to paragraphs only
          const paragraphs = Array.isArray(cellContent.content)
            ? cellContent.content.filter((n) => n.type === 'paragraph')
            : [];
          const cellStyle = sanitizeTableCellStyleFields(rawCell);
          return {
            id: cellId,
            content: {
              type: 'doc',
              content: paragraphs.length > 0 ? paragraphs : [{type: 'paragraph'}],
            },
            ...cellStyle,
          };
        }),
      );

    if (rows.length === 0) continue;

    const rawId = typeof item.id === 'string' ? item.id : '';
    const id = SAFE_ID_RE.test(rawId) ? rawId : createTableId();
    const rowLines = sanitizeTableRowLines(item.rowLines, item.rowHeights, rows.length);
    const totalRowH = rowLines
      ? rowLines.reduce((s, n) => s + n, 0) * A5_LINE_HEIGHT_PX
      : rows.length * A5_LINE_HEIGHT_PX;
    const rawX = typeof item.x === 'number' && Number.isFinite(item.x) ? item.x : TABLE_SIDE_PAD_PX;
    const rawY = typeof item.y === 'number' && Number.isFinite(item.y) ? item.y : 0;
    const maxX = Math.max(TABLE_SIDE_PAD_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - finalTotalW);
    const maxY = Math.max(
      0,
      Math.floor((A5_CONTENT_HEIGHT_PX - Math.min(A5_CONTENT_HEIGHT_PX, totalRowH)) / A5_LINE_HEIGHT_PX) *
        A5_LINE_HEIGHT_PX,
    );
    const x = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, Math.round(rawX)));
    const y = Math.max(0, Math.min(maxY, Math.round(rawY / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX));
    const tableStyle = sanitizeTableStyleFields(item);

    results.push(
      normalizeTableMerges({
        id,
        x,
        y,
        colWidths,
        ...(rowLines ? {rowLines} : {}),
        rows,
        ...tableStyle,
        ...sanitizeCornellBlockAttachment(item),
      }),
    );
  }

  return results;
}

interface JSZipInternalStream {
  on(event: 'data', cb: (chunk: Uint8Array) => void): JSZipInternalStream;
  on(event: 'error', cb: (err: Error) => void): JSZipInternalStream;
  on(event: 'end', cb: () => void): JSZipInternalStream;
  resume(): void;
  pause?: () => void;
}

interface JSZipStreamableObject extends JSZip.JSZipObject {
  internalStream?: (type: 'uint8array') => JSZipInternalStream;
}

async function readEntryBytesWithLimit(
  entry: JSZip.JSZipObject,
  maxEntryBytes: number,
  budget: {remainingBytes: number},
  tooLargeMessage: string,
): Promise<Uint8Array> {
  const streamable = entry as JSZipStreamableObject;

  if (typeof streamable.internalStream !== 'function') {
    const data = await entry.async('uint8array');
    if (data.byteLength > maxEntryBytes) {
      throw new Error(tooLargeMessage);
    }
    budget.remainingBytes -= data.byteLength;
    if (budget.remainingBytes < 0) {
      throw new Error('Tổng dung lượng giải nén của tệp .ntb vượt quá giới hạn an toàn (150 MB).');
    }
    return data;
  }

  const internalStream = streamable.internalStream('uint8array');
  const chunks: Uint8Array[] = [];
  let total = 0;
  let aborted = false;

  await new Promise<void>((resolve, reject) => {
    internalStream
      .on('data', (chunk: Uint8Array) => {
        if (aborted) return;
        total += chunk.byteLength;
        budget.remainingBytes -= chunk.byteLength;
        if (total > maxEntryBytes) {
          aborted = true;
          internalStream.pause?.();
          reject(new Error(tooLargeMessage));
          return;
        }
        if (budget.remainingBytes < 0) {
          aborted = true;
          internalStream.pause?.();
          reject(
            new Error('Tổng dung lượng giải nén của tệp .ntb vượt quá giới hạn an toàn (150 MB).'),
          );
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (err: Error) => {
        if (!aborted) reject(err);
      })
      .on('end', () => {
        if (!aborted) resolve();
      })
      .resume();
  });

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

async function readEntryTextWithLimit(
  entry: JSZip.JSZipObject,
  maxEntryBytes: number,
  budget: {remainingBytes: number},
): Promise<string> {
  const bytes = await readEntryBytesWithLimit(
    entry,
    maxEntryBytes,
    budget,
    'Một trang trong tệp .ntb vượt quá dung lượng cho phép (2 MB).',
  );
  return new TextDecoder('utf-8', {fatal: false}).decode(bytes);
}

/**
 * Serializes a NotebookDocument into a `.ntb` v2 ZIP archive:
 * - manifest.json            (metadata, cover color, version, page index, referenced assets)
 * - pages/page-<id>.json     (TipTap JSON + page image placements, ZERO base64)
 * - assets/<hash>.<ext>      (raw binary image files, deduplicated & garbage-collected)
 */
export async function packNotebookToNtb(
  doc: NotebookDocument,
  assetStore: Map<string, StoredAssetBlob>,
  viewState?: NotebookViewState | null,
): Promise<Blob> {
  const zip = new JSZip();

  // Only include binary assets that are actually referenced by at least one page.
  // Duplicate image instances on the same or multiple pages share one assetId.
  const referencedIds = collectReferencedAssetIds(doc.pages);
  const packedAssetIds = new Set<string>();
  const manifestAssets: NotebookAssetEntry[] = [];
  const assetsFolder = zip.folder(ASSETS_FOLDER);

  for (const assetId of referencedIds) {
    const asset = assetStore.get(assetId);
    if (!asset || !SAFE_ASSET_PATH_RE.test(asset.path)) continue;
    const fileNameOnly = asset.path.slice(`${ASSETS_FOLDER}/`.length);
    assetsFolder?.file(fileNameOnly, asset.blob, {binary: true});
    packedAssetIds.add(assetId);
    manifestAssets.push({
      id: asset.id,
      path: asset.path,
      mimeType: asset.mimeType,
      width: asset.width,
      height: asset.height,
      byteSize: asset.byteSize,
      createdAt: asset.createdAt,
    });
  }

  const usedPageIds = new Set<string>();
  const pagesIndex: NotebookPageIndexEntry[] = doc.pages.map((page) => {
    let safeId = SAFE_ID_RE.test(page.id) ? page.id : createPageId();
    while (usedPageIds.has(safeId)) {
      safeId = createPageId();
    }
    usedPageIds.add(safeId);
    const file = `${PAGES_FOLDER}/page-${safeId}.json`;
    const activeImages = (page.images ?? []).filter((img) => packedAssetIds.has(img.assetId));
    const activeTables = page.tables ?? [];
    const activeGraphs = page.graphs ?? [];
    const activeFloats = page.floats ?? [];

    // Keep TipTap `type: 'doc'` + `content` intact at root level for backwards compatibility,
    // attaching `images`, `tables`, `graphs`, and `floats` cleanly only when present.
    const payload: Record<string, unknown> = {...page.content};
    if (page.paperStyle) payload.paperStyle = page.paperStyle;
    if (
      page.cornell &&
      (page.cornell.cueText ||
        page.cornell.summaryText ||
        page.cornell.notesHidden ||
        (Array.isArray(page.cornell.cues) && page.cornell.cues.length > 0))
    ) {
      payload.cornell = page.cornell;
    }
    if (activeImages.length > 0) payload.images = activeImages;
    if (activeTables.length > 0) {
      payload.tables = activeTables.map((tbl) => {
        const normalizedLines = sanitizeTableRowLines(tbl.rowLines, tbl.rowHeights, tbl.rows.length);
        const {rowHeights: _legacyHeights, rowLines: _oldLines, ...rest} = tbl;
        return normalizedLines ? {...rest, rowLines: normalizedLines} : rest;
      });
    }
    if (activeGraphs.length > 0) payload.graphs = activeGraphs;
    if (activeFloats.length > 0) payload.floats = activeFloats;
    zip.file(file, JSON.stringify(payload));

    const bookmarked = Boolean(page.bookmarked);
    const title = sanitizeMetaText(page.title, 120);
    const bookmarkName = bookmarked ? sanitizeMetaText(page.bookmarkName, 120) : undefined;
    const bookmarkDescription = bookmarked
      ? sanitizeMetaText(page.bookmarkDescription, 400)
      : undefined;

    const entry: NotebookPageIndexEntry = {
      id: safeId,
      file,
      bookmarked,
    };
    if (title) entry.title = title;
    if (bookmarkName) entry.bookmarkName = bookmarkName;
    if (bookmarkDescription) entry.bookmarkDescription = bookmarkDescription;
    return entry;
  });

  const manifest: ManifestFileShape = {
    ...doc.meta,
    formatVersion: NTB_FORMAT_VERSION,
    updatedAt: new Date().toISOString(),
    pageSettings: {
      ...doc.meta.pageSettings,
      pageSize: 'A5',
      linesPerPage: A5_LINES_PER_PAGE,
      lineSpacing: A5_LINE_HEIGHT_PX,
    },
    assets: manifestAssets,
    pages: pagesIndex,
    toc: sanitizeTocItems(doc.toc ?? []),
  };

  zip.file(MANIFEST_ENTRY, JSON.stringify(manifest, null, 2));

  if (viewState) {
    const cleanView = sanitizeNotebookViewState(viewState, {
      fallbackUpdatedAt: new Date().toISOString(),
    });
    if (cleanView) {
      zip.file(VIEW_STATE_ENTRY, JSON.stringify(cleanView, null, 2));
    }
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/x-ntb-notebook',
    compression: 'DEFLATE',
    compressionOptions: {level: 5},
  });
}

function getInputByteLength(input: Blob | ArrayBuffer | Uint8Array): number {
  if (input instanceof Blob) return input.size;
  return input.byteLength;
}

/**
 * Opens, validates, strictly bounds decompression size, verifies binary image
 * magic bytes, and sanitizes a `.ntb` archive (fully compatible with old `.ntb`
 * files that contain no images).
 */
export async function unpackNotebookFromNtb(
  input: Blob | ArrayBuffer | Uint8Array,
  fallbackName?: string,
): Promise<UnpackedNotebookResult> {
  if (getInputByteLength(input) > MAX_ARCHIVE_COMPRESSED_BYTES) {
    throw new Error('Tệp .ntb quá lớn (tối đa 100 MB).');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch {
    throw new Error('Tệp không đúng định dạng vở ghi chép (.ntb) hoặc đã bị hỏng.');
  }

  const allEntries = Object.keys(zip.files);
  if (allEntries.length > MAX_ZIP_ENTRIES) {
    throw new Error('Tệp .ntb chứa quá nhiều mục bên trong và không thể mở.');
  }

  for (const name of allEntries) {
    const entry = zip.files[name];
    if (!sanitizeSafePath(name)) {
      throw new Error('Tệp .ntb chứa đường dẫn không hợp lệ nên đã bị chặn.');
    }
    if (entry.unsafeOriginalName && !sanitizeSafePath(entry.unsafeOriginalName)) {
      throw new Error('Tệp .ntb chứa đường dẫn không hợp lệ nên đã bị chặn.');
    }
  }

  const manifestEntry = zip.file(MANIFEST_ENTRY);
  if (!manifestEntry || manifestEntry.dir) {
    throw new Error('Tệp .ntb thiếu thông tin vở (manifest.json).');
  }

  const budget = {remainingBytes: MAX_TOTAL_UNCOMPRESSED_BYTES};

  let rawMeta: unknown;
  try {
    const manifestText = await readEntryTextWithLimit(manifestEntry, MAX_JSON_ENTRY_BYTES, budget);
    rawMeta = safeJsonParse(manifestText);
  } catch (err) {
    if (err instanceof Error && (err.message.includes('giới hạn') || err.message.includes('dung lượng'))) {
      throw err;
    }
    throw new Error('Không thể đọc thông tin vở (manifest.json) trong tệp .ntb.');
  }

  if (!isRecord(rawMeta)) {
    throw new Error('Cấu trúc thông tin vở (manifest.json) không hợp lệ.');
  }

  const version =
    typeof rawMeta.formatVersion === 'number' && Number.isInteger(rawMeta.formatVersion)
      ? rawMeta.formatVersion
      : 1;
  if (version < 1) {
    throw new Error('Phiên bản định dạng tệp .ntb không hợp lệ.');
  }
  if (version > NTB_FORMAT_VERSION) {
    throw new Error(
      `Tệp này dùng định dạng phiên bản ${version}, mới hơn ứng dụng hiện tại. Vui lòng cập nhật ứng dụng.`,
    );
  }

  const rawSettings = isRecord(rawMeta.pageSettings) ? rawMeta.pageSettings : {};
  const now = new Date().toISOString();
  const cleanFallback = fallbackName?.replace(/\.ntb$/i, '').trim() || 'Vở đã mở';

  const safeName =
    typeof rawMeta.name === 'string' && rawMeta.name.trim()
      ? rawMeta.name.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120)
      : cleanFallback.slice(0, 120);

  // Load optional view.json working state (corrupt or unexpected values are safely ignored)
  let viewState: NotebookViewState | null = null;
  const viewEntry = zip.file(VIEW_STATE_ENTRY);
  if (viewEntry && !viewEntry.dir) {
    try {
      const viewText = await readEntryTextWithLimit(viewEntry, MAX_JSON_ENTRY_BYTES, budget);
      const parsedView = safeJsonParse(viewText);
      viewState = sanitizeNotebookViewState(parsedView);
    } catch {
      viewState = null;
    }
  }

  // Load & validate binary image assets from `assets/` (if any exist)
  const assetMap = new Map<string, StoredAssetBlob>();
  const validManifestAssets: NotebookAssetEntry[] = [];

  if (Array.isArray(rawMeta.assets)) {
    for (const rawAsset of rawMeta.assets) {
      if (!isRecord(rawAsset)) continue;
      const assetId = typeof rawAsset.id === 'string' ? rawAsset.id : '';
      const assetPath = typeof rawAsset.path === 'string' ? rawAsset.path : '';
      const declaredMime = typeof rawAsset.mimeType === 'string' ? rawAsset.mimeType : '';

      if (!SAFE_ID_RE.test(assetId) || !SAFE_ASSET_PATH_RE.test(assetPath)) continue;
      if (!ALLOWED_IMAGE_MIMES.has(declaredMime as AllowedImageMime)) continue;
      if (assetMap.has(assetId)) continue;

      const assetZipEntry = zip.file(assetPath);
      if (!assetZipEntry || assetZipEntry.dir) continue;

      const bytes = await readEntryBytesWithLimit(
        assetZipEntry,
        MAX_IMAGE_ENTRY_BYTES,
        budget,
        'Một ảnh trong tệp .ntb vượt quá dung lượng cho phép (15 MB).',
      );
      const detectedMime = detectImageMimeFromBytes(bytes);
      // Verify actual binary magic bytes match JPG, PNG, or WebP
      if (!detectedMime) continue;

      const blob = new Blob([bytes.slice().buffer], {type: detectedMime});
      const width =
        typeof rawAsset.width === 'number' && Number.isFinite(rawAsset.width) && rawAsset.width > 0
          ? Math.round(rawAsset.width)
          : 0;
      const height =
        typeof rawAsset.height === 'number' && Number.isFinite(rawAsset.height) && rawAsset.height > 0
          ? Math.round(rawAsset.height)
          : 0;
      const createdAt =
        typeof rawAsset.createdAt === 'string' ? rawAsset.createdAt.slice(0, 40) : now;

      const stored: StoredAssetBlob = {
        id: assetId,
        path: assetPath,
        mimeType: detectedMime,
        width,
        height,
        byteSize: blob.size,
        createdAt,
        blob,
      };
      assetMap.set(assetId, stored);
      validManifestAssets.push({
        id: stored.id,
        path: stored.path,
        mimeType: stored.mimeType,
        width: stored.width,
        height: stored.height,
        byteSize: stored.byteSize,
        createdAt: stored.createdAt,
      });
    }
  }

  const validAssetIds = new Set(assetMap.keys());

  const meta: NotebookMeta = {
    id:
      typeof rawMeta.id === 'string' && SAFE_ID_RE.test(rawMeta.id)
        ? rawMeta.id
        : createPageId(),
    name: safeName || 'Vở đã mở',
    coverColor:
      typeof rawMeta.coverColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawMeta.coverColor)
        ? rawMeta.coverColor
        : '#2A5182',
    formatVersion: NTB_FORMAT_VERSION,
    createdAt: typeof rawMeta.createdAt === 'string' ? rawMeta.createdAt.slice(0, 40) : now,
    updatedAt: typeof rawMeta.updatedAt === 'string' ? rawMeta.updatedAt.slice(0, 40) : now,
    pageSettings: {
      showRedMargin:
        typeof rawSettings.showRedMargin === 'boolean'
          ? rawSettings.showRedMargin
          : DEFAULT_PAGE_SETTINGS.showRedMargin,
      lineSpacing: A5_LINE_HEIGHT_PX,
      linesPerPage: A5_LINES_PER_PAGE,
      pageSize: 'A5',
      defaultFontFamily:
        typeof rawSettings.defaultFontFamily === 'string'
          ? sanitizeFontFamily(rawSettings.defaultFontFamily) ??
            DEFAULT_PAGE_SETTINGS.defaultFontFamily
          : DEFAULT_PAGE_SETTINGS.defaultFontFamily,
      defaultFontSize:
        typeof rawSettings.defaultFontSize === 'number' &&
        Number.isFinite(rawSettings.defaultFontSize)
          ? Math.max(12, Math.min(48, Math.round(rawSettings.defaultFontSize)))
          : DEFAULT_PAGE_SETTINGS.defaultFontSize,
      layoutMode: rawSettings.layoutMode === 'spread' ? 'spread' : 'single',
      paperStyle: sanitizePaperStyle(rawSettings.paperStyle),
      theme: 'light',
    },
    assets: validManifestAssets,
  };

  if (Array.isArray(rawMeta.pages) && rawMeta.pages.length > 0) {
    if (rawMeta.pages.length > MAX_PAGES) {
      throw new Error(`Số trang trong tệp .ntb vượt quá giới hạn (${MAX_PAGES} trang).`);
    }

    const seenIds = new Set<string>();
    const pageIdHistory: Array<{rawId: string; finalId: string}> = [];
    const pages: NotebookPage[] = [];

    for (const rawEntry of rawMeta.pages) {
      if (!isRecord(rawEntry)) {
        throw new Error('Danh sách trang trong manifest.json bị lỗi.');
      }

      const rawFile = typeof rawEntry.file === 'string' ? rawEntry.file : '';
      if (!SAFE_PAGE_PATH_RE.test(rawFile)) {
        throw new Error('Đường dẫn tệp trang trong .ntb không hợp lệ.');
      }

      const pageZipEntry = zip.file(rawFile);
      if (!pageZipEntry || pageZipEntry.dir) {
        throw new Error(`Thiếu dữ liệu trang "${rawFile}" trong tệp .ntb.`);
      }

      let parsedPage: unknown;
      try {
        const text = await readEntryTextWithLimit(pageZipEntry, MAX_JSON_ENTRY_BYTES, budget);
        parsedPage = safeJsonParse(text);
      } catch (err) {
        if (err instanceof Error && (err.message.includes('giới hạn') || err.message.includes('dung lượng'))) {
          throw err;
        }
        throw new Error(`Không thể đọc dữ liệu JSON của trang "${rawFile}".`);
      }

      const rawId = typeof rawEntry.id === 'string' ? rawEntry.id : '';
      let pageId = SAFE_ID_RE.test(rawId) ? rawId : createPageId();
      while (seenIds.has(pageId)) {
        pageId = createPageId();
      }
      seenIds.add(pageId);
      pageIdHistory.push({rawId, finalId: pageId});

      const pageImages = isRecord(parsedPage)
        ? sanitizePageImages(parsedPage.images, validAssetIds)
        : [];
      const pageTables = isRecord(parsedPage) ? sanitizePageTables(parsedPage.tables) : [];
      const pageGraphs: NotebookPageGraph[] =
        isRecord(parsedPage) && Array.isArray(parsedPage.graphs)
          ? parsedPage.graphs
              .slice(0, MAX_GRAPHS_PER_PAGE)
              .map(sanitizePageGraph)
              .filter((item): item is NotebookPageGraph => item !== null)
          : [];
      const pageFloats: NotebookPageFloat[] =
        isRecord(parsedPage) && Array.isArray(parsedPage.floats)
          ? parsedPage.floats
              .slice(0, MAX_FLOATS_PER_PAGE)
              .map(sanitizePageFloat)
              .filter((item): item is NotebookPageFloat => item !== null)
          : [];

      const bookmarked = Boolean(rawEntry.bookmarked);
      const title = sanitizeMetaText(rawEntry.title, 120);
      const bookmarkName = bookmarked
        ? sanitizeMetaText(rawEntry.bookmarkName, 120)
        : undefined;
      const bookmarkDescription = bookmarked
        ? sanitizeMetaText(rawEntry.bookmarkDescription, 400)
        : undefined;

      const pagePaperStyle = isRecord(parsedPage)
        ? sanitizeOptionalPaperStyle(parsedPage.paperStyle)
        : undefined;
      const pageCornell = isRecord(parsedPage)
        ? sanitizePageCornell(parsedPage.cornell)
        : undefined;

      pages.push({
        id: pageId,
        bookmarked,
        ...(title ? {title} : {}),
        ...(bookmarkName ? {bookmarkName} : {}),
        ...(bookmarkDescription ? {bookmarkDescription} : {}),
        ...(pagePaperStyle ? {paperStyle: pagePaperStyle} : {}),
        ...(pageCornell ? {cornell: pageCornell} : {}),
        content: sanitizeNotebookContent(parsedPage),
        images: pageImages,
        tables: pageTables,
        graphs: pageGraphs,
        floats: pageFloats,
      });
    }

    const finalPages = pages.length > 0 ? pages : [createBlankPage()];
    const hasExplicitToc = Array.isArray(rawMeta.toc);
    const toc = hasExplicitToc
      ? sanitizeTocItems(rawMeta.toc).map((item) => {
          if (item.anchorPageId && typeof item.anchorPageNumber === 'number') {
            const pageMeta = pageIdHistory[item.anchorPageNumber - 1];
            if (pageMeta && pageMeta.rawId === item.anchorPageId && pageMeta.finalId !== item.anchorPageId) {
              return {...item, anchorPageId: pageMeta.finalId};
            }
          }
          return item;
        })
      : migratePageTitlesToToc(finalPages);

    return {
      document: {
        meta,
        pages: finalPages,
        toc,
      },
      assets: assetMap,
      viewState,
    };
  }

  // Legacy v1 .ntb migration (single content.json, no images)
  const legacyEntry = zip.file(LEGACY_CONTENT_ENTRY);
  if (!legacyEntry || legacyEntry.dir) {
    throw new Error('Tệp .ntb không có dữ liệu trang nào (thiếu pages/ hoặc content.json).');
  }

  let rawLegacyContent: unknown;
  try {
    const text = await readEntryTextWithLimit(legacyEntry, MAX_JSON_ENTRY_BYTES, budget);
    rawLegacyContent = safeJsonParse(text);
  } catch (err) {
    if (err instanceof Error && (err.message.includes('giới hạn') || err.message.includes('dung lượng'))) {
      throw err;
    }
    throw new Error('Không thể đọc dữ liệu content.json trong tệp .ntb.');
  }

  return {
    document: {
      meta,
      pages: [
        {
          id: createPageId(),
          bookmarked: false,
          content: sanitizeNotebookContent(rawLegacyContent),
          images: [],
        },
      ],
    },
    assets: assetMap,
    viewState,
  };
}

export function sanitizeNtbFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.ntb$/i, '');
  return `${cleaned || 'vo-ghi-chep'}.ntb`;
}

/**
 * Lightweight manifest-only check that reads `meta.id` from a `.ntb` file
 * without decompressing pages or binary image assets.
 */
export async function readNotebookIdFromNtbFile(file: Blob): Promise<string | null> {
  try {
    const zip = await JSZip.loadAsync(file);
    const manifestEntry = zip.file(MANIFEST_ENTRY);
    if (!manifestEntry || manifestEntry.dir) return null;
    const budget = {remainingBytes: MAX_JSON_ENTRY_BYTES};
    const text = await readEntryTextWithLimit(manifestEntry, MAX_JSON_ENTRY_BYTES, budget);
    const parsed = safeJsonParse(text);
    if (!isRecord(parsed) || typeof parsed.id !== 'string' || !parsed.id.trim()) {
      return null;
    }
    return parsed.id.trim();
  } catch {
    return null;
  }
}
