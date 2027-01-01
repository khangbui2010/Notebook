import {toCanvas} from 'html-to-image';
import JSZip from 'jszip';

export type ExportImageScope = 'current' | 'range' | 'all';
export type ExportImageFormat = 'png' | 'jpg';
export type ExportImageScale = 1 | 2 | 3;

export interface ExportImagesOptions {
  scope: ExportImageScope;
  fromPage: number; // 1-based inclusive
  toPage: number; // 1-based inclusive
  format: ExportImageFormat;
  scale: ExportImageScale;
}

export interface ImageExportEntry {
  filename: string;
  blob: Blob;
}

/**
 * Validates and resolves the 1-based inclusive page numbers to export.
 */
export function resolveExportPageRange(
  scope: ExportImageScope,
  totalPages: number,
  currentPageNumber: number,
  fromInput?: string,
  toInput?: string,
): {ok: true; fromPage: number; toPage: number; pages: number[]} | {ok: false; error: string} {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = Math.max(1, Math.min(safeTotal, Math.floor(currentPageNumber)));

  if (scope === 'current') {
    return {ok: true, fromPage: safeCurrent, toPage: safeCurrent, pages: [safeCurrent]};
  }

  if (scope === 'all') {
    const pages: number[] = [];
    for (let i = 1; i <= safeTotal; i += 1) pages.push(i);
    return {ok: true, fromPage: 1, toPage: safeTotal, pages};
  }

  const fromNum = Number.parseInt((fromInput ?? '').trim(), 10);
  const toNum = Number.parseInt((toInput ?? '').trim(), 10);

  if (!Number.isFinite(fromNum) || !Number.isFinite(toNum)) {
    return {ok: false, error: 'Vui lòng nhập số trang hợp lệ.'};
  }
  if (fromNum < 1 || toNum < 1 || fromNum > safeTotal || toNum > safeTotal) {
    return {ok: false, error: `Số trang phải nằm trong khoảng từ 1 đến ${safeTotal}.`};
  }
  if (fromNum > toNum) {
    return {ok: false, error: 'Trang bắt đầu không được lớn hơn trang kết thúc.'};
  }

  const pages: number[] = [];
  for (let i = fromNum; i <= toNum; i += 1) pages.push(i);
  return {ok: true, fromPage: fromNum, toPage: toNum, pages};
}

/**
 * Converts a notebook name to a clean filesystem-safe base name.
 */
export function sanitizeExportBaseName(name: string): string {
  const stripped = (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9-_ ]+/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
  return stripped || 'vo-ghi-chep';
}

export function formatPageNumberPadded(pageNumber: number, totalPages: number): string {
  const width = Math.max(2, String(Math.max(1, totalPages)).length);
  return String(Math.max(1, Math.floor(pageNumber))).padStart(width, '0');
}

export function buildExportImageFilename(
  notebookName: string,
  pageNumber: number,
  totalPages: number,
  format: ExportImageFormat,
): string {
  const base = sanitizeExportBaseName(notebookName);
  const pageStr = formatPageNumberPadded(pageNumber, totalPages);
  return `${base}-trang-${pageStr}.${format}`;
}

export function buildExportZipFilename(
  notebookName: string,
  pageNumbers: number[],
  totalPages: number,
  format: ExportImageFormat,
): string {
  const base = sanitizeExportBaseName(notebookName);
  if (pageNumbers.length === 0) return `${base}-trang-${format}.zip`;
  const first = formatPageNumberPadded(pageNumbers[0], totalPages);
  const last = formatPageNumberPadded(pageNumbers[pageNumbers.length - 1], totalPages);
  if (pageNumbers.length === totalPages && totalPages > 1) {
    return `${base}-tat-ca-${pageNumbers.length}-trang-${format}.zip`;
  }
  return `${base}-trang-${first}-${last}-${format}.zip`;
}

/**
 * Packs multiple exported page images into a single offline .zip archive.
 */
export async function buildZipFromImageEntries(entries: ImageExportEntry[]): Promise<Blob> {
  const zip = new JSZip();
  for (const entry of entries) {
    const buffer = await entry.blob.arrayBuffer();
    zip.file(entry.filename, buffer, {compression: 'STORE'});
  }
  return zip.generateAsync({type: 'blob'});
}

/**
 * Waits for web fonts, all embedded images, and layout paint frames inside `rootEl`
 * so exported page images never miss custom handwritten fonts or photos.
 */
export async function waitForExportAssetsReady(rootEl: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.ready?.then === 'function') {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if fonts.ready rejects
    }
  }

  const imgs = Array.from(rootEl.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, {once: true});
          img.addEventListener('error', done, {once: true});
        });
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore decode failures for broken/already-decoded images
        }
      }
    }),
  );

  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, format: ExportImageFormat): Promise<Blob> {
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const quality = format === 'jpg' ? 0.92 : undefined;
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không thể tạo tệp ảnh từ trang.'));
      },
      mime,
      quality,
    );
  });
}

/**
 * Captures a single clean static notebook sheet element to a PNG or JPG Blob at 1x/2x/3x.
 * Runs 100% offline with html-to-image.
 */
export async function captureSheetToBlob(
  sheetEl: HTMLElement,
  format: ExportImageFormat,
  scale: ExportImageScale,
): Promise<Blob> {
  const isBlank = sheetEl.classList.contains('paper-blank');
  const backgroundColor = isBlank ? '#f8f4ea' : '#fffdf7';

  const canvas = await toCanvas(sheetEl, {
    pixelRatio: scale,
    cacheBust: false,
    skipFonts: false,
    backgroundColor,
    width: sheetEl.offsetWidth || 620,
    height: sheetEl.offsetHeight || 877,
    style: {
      margin: '0',
      boxShadow: 'none',
      transform: 'none',
    },
  });

  if (format === 'jpg') {
    const flattened = document.createElement('canvas');
    flattened.width = canvas.width;
    flattened.height = canvas.height;
    const ctx = flattened.getContext('2d');
    if (ctx) {
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, flattened.width, flattened.height);
      ctx.drawImage(canvas, 0, 0);
      return canvasToBlob(flattened, 'jpg');
    }
  }

  return canvasToBlob(canvas, format);
}

/**
 * Triggers a browser file download without opening a popup or window.open.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}
