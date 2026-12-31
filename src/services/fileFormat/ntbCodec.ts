import type {JSONContent} from '@tiptap/react';
import JSZip from 'jszip';
import {NOTEBOOK_FONTS} from '../../editor/fonts';
import {
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  createBlankPage,
  createEmptyContent,
  createPageId,
  DEFAULT_PAGE_SETTINGS,
  NTB_FORMAT_VERSION,
  type NotebookDocument,
  type NotebookMeta,
  type NotebookPage,
  type NotebookPageIndexEntry,
} from '../../types/notebook';

const MANIFEST_ENTRY = 'manifest.json';
const LEGACY_CONTENT_ENTRY = 'content.json';
const PAGES_FOLDER = 'pages';
const ASSETS_FOLDER = 'assets';

// Security limits when opening untrusted .ntb ZIP archives
const MAX_ARCHIVE_COMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_JSON_ENTRY_BYTES = 2 * 1024 * 1024; // 2 MB per JSON file
const MAX_ZIP_ENTRIES = 2000;
const MAX_PAGES = 1000;
const MAX_JSON_DEPTH = 20;
const MAX_NODES_PER_PAGE = 6000;
const MAX_TEXT_LENGTH_PER_NODE = 50_000;

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_PAGE_PATH_RE = /^pages\/[a-zA-Z0-9._-]{1,80}\.json$/;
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

interface ManifestFileShape extends NotebookMeta {
  pages?: NotebookPageIndexEntry[];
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

function sanitizeFontFamily(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return null;
  // Block any CSS injection characters
  if (/[;{}()<>\\/*]|url|expression|javascript/i.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (ALLOWED_FONT_VALUES.has(lower)) return trimmed;

  // Match against our bundled Vietnamese font names safely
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
        // Unknown / unsafe mark types are strictly dropped
        break;
    }
  }

  return result.length > 0 ? result : undefined;
}

/**
 * Strictly sanitizes untrusted TipTap JSON against an explicit allowlist of
 * safe nodes, marks, and attributes. Strips any unknown nodes, scripts, raw HTML,
 * or unexpected attributes.
 */
export function sanitizeNotebookContent(rawContent: unknown): JSONContent {
  let nodeCount = 0;

  const walkNode = (node: unknown, depth: number): JSONContent | null => {
    if (depth > MAX_JSON_DEPTH || nodeCount >= MAX_NODES_PER_PAGE) return null;
    if (!isRecord(node) || typeof node.type !== 'string') return null;

    nodeCount += 1;

    switch (node.type) {
      case 'text': {
        if (typeof node.text !== 'string') return null;
        const safeText =
          node.text.length > MAX_TEXT_LENGTH_PER_NODE
            ? node.text.slice(0, MAX_TEXT_LENGTH_PER_NODE)
            : node.text;
        const marks = sanitizeMarks(node.marks);
        return marks ? {type: 'text', text: safeText, marks} : {type: 'text', text: safeText};
      }
      case 'hardBreak':
        return {type: 'hardBreak'};
      case 'paragraph': {
        const rawIndent = isRecord(node.attrs) ? node.attrs.indent : 0;
        const indent =
          typeof rawIndent === 'number' && Number.isFinite(rawIndent)
            ? Math.max(0, Math.min(8, Math.floor(rawIndent)))
            : 0;
        const children: JSONContent[] = [];
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            const safeChild = walkNode(child, depth + 1);
            if (safeChild && (safeChild.type === 'text' || safeChild.type === 'hardBreak')) {
              children.push(safeChild);
            }
          }
        }
        const result: JSONContent = {type: 'paragraph'};
        if (indent > 0) result.attrs = {indent};
        if (children.length > 0) result.content = children;
        return result;
      }
      case 'doc': {
        const children: JSONContent[] = [];
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            const safeChild = walkNode(child, depth + 1);
            if (safeChild?.type === 'paragraph') {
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
        // Reject unknown node types (script, iframe, raw HTML, etc.)
        return null;
    }
  };

  if (!isRecord(rawContent) || rawContent.type !== 'doc') {
    return createEmptyContent();
  }

  return walkNode(rawContent, 0) ?? createEmptyContent();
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

/**
 * Reads a ZIP entry as UTF-8 text while enforcing strict per-entry and cumulative
 * uncompressed byte limits to defeat zip bombs even if archive headers lie.
 */
async function readEntryTextWithLimit(
  entry: JSZip.JSZipObject,
  maxEntryBytes: number,
  budget: {remainingBytes: number},
): Promise<string> {
  const streamable = entry as JSZipStreamableObject;

  if (typeof streamable.internalStream !== 'function') {
    const data = await entry.async('uint8array');
    if (data.byteLength > maxEntryBytes) {
      throw new Error('Một trang trong tệp .ntb vượt quá dung lượng cho phép (2 MB).');
    }
    budget.remainingBytes -= data.byteLength;
    if (budget.remainingBytes < 0) {
      throw new Error(
        'Tổng dung lượng giải nén của tệp .ntb vượt quá giới hạn an toàn (50 MB).',
      );
    }
    return new TextDecoder('utf-8', {fatal: false}).decode(data);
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
          reject(new Error('Một trang trong tệp .ntb vượt quá dung lượng cho phép (2 MB).'));
          return;
        }
        if (budget.remainingBytes < 0) {
          aborted = true;
          internalStream.pause?.();
          reject(
            new Error(
              'Tổng dung lượng giải nén của tệp .ntb vượt quá giới hạn an toàn (50 MB).',
            ),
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

  return new TextDecoder('utf-8', {fatal: false}).decode(combined);
}

/**
 * Serializes a NotebookDocument into a `.ntb` v2 ZIP archive:
 * - manifest.json            (metadata, cover color, version, page index, settings)
 * - pages/page-<id>.json     (one separate JSON file per A5 page)
 * - assets/                  (reserved folder for future embedded images)
 */
export async function packNotebookToNtb(doc: NotebookDocument): Promise<Blob> {
  const zip = new JSZip();

  const pagesIndex: NotebookPageIndexEntry[] = doc.pages.map((page) => {
    const safeId = SAFE_ID_RE.test(page.id) ? page.id : createPageId();
    const file = `${PAGES_FOLDER}/page-${safeId}.json`;
    zip.file(file, JSON.stringify(page.content));
    return {
      id: safeId,
      file,
      bookmarked: Boolean(page.bookmarked),
    };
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
    pages: pagesIndex,
  };

  zip.file(MANIFEST_ENTRY, JSON.stringify(manifest, null, 2));
  zip.folder(ASSETS_FOLDER);

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/x-ntb-notebook',
    compression: 'DEFLATE',
    compressionOptions: {level: 6},
  });
}

function getInputByteLength(input: Blob | ArrayBuffer | Uint8Array): number {
  if (input instanceof Blob) return input.size;
  return input.byteLength;
}

/**
 * Opens, validates, strictly bounds decompression size, and sanitizes a `.ntb`
 * archive (supports v2 per-page JSON and migrates legacy v1 single content.json).
 */
export async function unpackNotebookFromNtb(
  input: Blob | ArrayBuffer | Uint8Array,
  fallbackName?: string,
): Promise<NotebookDocument> {
  if (getInputByteLength(input) > MAX_ARCHIVE_COMPRESSED_BYTES) {
    throw new Error('Tệp .ntb quá lớn (tối đa 25 MB).');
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
      theme: 'light',
    },
    assets: [],
  };

  // Load v2 per-page JSON files
  if (Array.isArray(rawMeta.pages) && rawMeta.pages.length > 0) {
    if (rawMeta.pages.length > MAX_PAGES) {
      throw new Error(`Số trang trong tệp .ntb vượt quá giới hạn (${MAX_PAGES} trang).`);
    }

    const seenIds = new Set<string>();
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

      pages.push({
        id: pageId,
        bookmarked: Boolean(rawEntry.bookmarked),
        content: sanitizeNotebookContent(parsedPage),
      });
    }

    return {
      meta,
      pages: pages.length > 0 ? pages : [createBlankPage()],
    };
  }

  // Fallback migration for legacy v1 .ntb archives containing single content.json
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
    meta,
    pages: [
      {
        id: createPageId(),
        bookmarked: false,
        content: sanitizeNotebookContent(rawLegacyContent),
      },
    ],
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
