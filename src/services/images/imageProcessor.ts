import {
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createImageInstanceId,
  type NotebookPageImage,
  type StoredAssetBlob,
} from '../../types/notebook';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const MAX_INPUT_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_LONG_EDGE_PX = 1600;
const WEBP_QUALITY = 0.8;

/**
 * Inspects binary magic bytes to verify the file is truly JPEG, PNG, or WebP.
 * Blocks disguised SVG, HTML, or executable files regardless of extension/MIME claim.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" ???? "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function mimeToExt(mime: AllowedImageMime): 'jpg' | 'png' | 'webp' {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  return 'webp';
}

async function computeSha256Id(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
    const hashBytes = new Uint8Array(hashBuffer);
    let hex = '';
    for (let i = 0; i < 16; i += 1) {
      hex += hashBytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  // Fallback deterministic FNV-1a-like checksum for non-secure contexts
  const bytes = new Uint8Array(buf);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}${bytes.length.toString(16).padStart(8, '0')}`;
}

async function decodeImageDimensions(blob: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  dispose: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: 'from-image',
    });
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      dispose: () => bitmap.close(),
    };
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      dispose: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: AllowedImageMime,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Validates, resizes (max long edge 1600px), converts to WebP 80% preserving
 * transparency (replaces original only when smaller, or when resized down),
 * and deduplicates via SHA-256 content hash.
 */
export async function processImageFile(file: File | Blob): Promise<StoredAssetBlob> {
  if (file.size === 0) {
    throw new Error('Tệp ảnh rỗng.');
  }
  if (file.size > MAX_INPUT_IMAGE_BYTES) {
    throw new Error('Tệp ảnh quá lớn (tối đa 25 MB).');
  }

  const headerBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(headerBytes);
  if (!detectedMime) {
    throw new Error('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.');
  }

  const originalBlob =
    file.type === detectedMime ? file : new Blob([await file.arrayBuffer()], {type: detectedMime});

  const decoded = await decodeImageDimensions(originalBlob);
  let targetW = decoded.width;
  let targetH = decoded.height;
  let finalBlob: Blob = originalBlob;
  let finalMime: AllowedImageMime = detectedMime;

  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error('Kích thước ảnh không hợp lệ.');
    }

    const longEdge = Math.max(decoded.width, decoded.height);
    const needsResize = longEdge > MAX_LONG_EDGE_PX;

    if (needsResize) {
      const scale = MAX_LONG_EDGE_PX / longEdge;
      targetW = Math.max(1, Math.round(decoded.width * scale));
      targetH = Math.max(1, Math.round(decoded.height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', {alpha: true});

    if (ctx) {
      // Keep canvas transparent (never fill background) to preserve PNG/WebP alpha
      ctx.clearRect(0, 0, targetW, targetH);
      decoded.draw(ctx, targetW, targetH);

      const webpBlob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY);

      if (needsResize) {
        // When resizing down, prefer WebP if available and not larger than resized original format
        let chosen = webpBlob;
        let chosenMime: AllowedImageMime = 'image/webp';
        if (detectedMime !== 'image/webp') {
          const sameMimeBlob = await canvasToBlob(canvas, detectedMime, 0.86);
          if (sameMimeBlob && (!chosen || sameMimeBlob.size < chosen.size)) {
            chosen = sameMimeBlob;
            chosenMime = detectedMime;
          }
        }
        if (chosen && chosen.size < originalBlob.size) {
          finalBlob = chosen;
          finalMime = chosenMime;
        } else if (chosen) {
          // Resized image still enforces the 1600px max long edge requirement
          finalBlob = chosen;
          finalMime = chosenMime;
        }
      } else if (webpBlob && webpBlob.size < originalBlob.size) {
        // Replace original ONLY if the converted WebP is strictly smaller
        finalBlob = webpBlob;
        finalMime = 'image/webp';
      } else {
        targetW = decoded.width;
        targetH = decoded.height;
      }
    }
  } finally {
    decoded.dispose();
  }

  const assetId = await computeSha256Id(finalBlob);
  const ext = mimeToExt(finalMime);

  return {
    id: assetId,
    path: `assets/${assetId}.${ext}`,
    mimeType: finalMime,
    width: targetW,
    height: targetH,
    byteSize: finalBlob.size,
    createdAt: new Date().toISOString(),
    blob: finalBlob,
  };
}

/**
 * Computes initial placement ratios on an A5 page centered near the drop point
 * (or page center when inserted from toolbar/paste), preserving exact aspect ratio
 * and clamping strictly inside [0..1].
 */
export function createInitialImagePlacement(
  asset: StoredAssetBlob,
  dropRatio?: {x: number; y: number},
): NotebookPageImage {
  const aspect = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 4 / 3;
  // Default width ≈ 48% of A5 page width (~269px), capped so height <= 45% of page height
  let widthPx = Math.min(A5_PAGE_WIDTH_PX * 0.48, asset.width > 0 ? asset.width : 260);
  let heightPx = widthPx / aspect;

  const maxInitHeightPx = A5_PAGE_HEIGHT_PX * 0.45;
  if (heightPx > maxInitHeightPx) {
    heightPx = maxInitHeightPx;
    widthPx = heightPx * aspect;
  }

  const minWidthPx = Math.min(80, A5_PAGE_WIDTH_PX * 0.5);
  if (widthPx < minWidthPx) {
    widthPx = minWidthPx;
    heightPx = Math.min(A5_PAGE_HEIGHT_PX * 0.8, widthPx / aspect);
  }

  const width = Math.max(0.05, Math.min(0.96, widthPx / A5_PAGE_WIDTH_PX));
  const height = Math.max(0.04, Math.min(0.96, heightPx / A5_PAGE_HEIGHT_PX));

  const centerX = dropRatio ? dropRatio.x : 0.5;
  const centerY = dropRatio ? dropRatio.y : 0.4;

  const x = Math.max(0, Math.min(1 - width, centerX - width / 2));
  const y = Math.max(0, Math.min(1 - height, centerY - height / 2));

  return {
    id: createImageInstanceId(),
    assetId: asset.id,
    x: Number(x.toFixed(5)),
    y: Number(y.toFixed(5)),
    width: Number(width.toFixed(5)),
    height: Number(height.toFixed(5)),
    layer: 'above',
  };
}

export function extractImageFilesFromDataTransfer(
  transfer: DataTransfer | null | undefined,
): File[] {
  if (!transfer) return [];
  const results: File[] = [];

  if (transfer.items && transfer.items.length > 0) {
    for (let i = 0; i < transfer.items.length; i += 1) {
      const item = transfer.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) results.push(file);
      }
    }
  }

  if (results.length === 0 && transfer.files && transfer.files.length > 0) {
    for (let i = 0; i < transfer.files.length; i += 1) {
      const file = transfer.files[i];
      if (
        file.type.startsWith('image/') ||
        /\.(jpe?g|png|webp)$/i.test(file.name)
      ) {
        results.push(file);
      }
    }
  }

  return results;
}
