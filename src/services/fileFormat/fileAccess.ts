import {
  NTB_FILE_EXTENSION,
  NTB_MIME_TYPE,
  type NotebookDocument,
  type NotebookViewState,
  type StoredAssetBlob,
} from '../../types/notebook';
import {
  packNotebookToNtb,
  readNotebookIdFromNtbFile,
  sanitizeNtbFileName,
  unpackNotebookFromNtb,
} from './ntbCodec';

export interface OpenedNotebookResult {
  document: NotebookDocument;
  assets: Map<string, StoredAssetBlob>;
  fileName: string;
  fileHandle: FileSystemFileHandle | null;
  lastModified: number | null;
  viewState?: NotebookViewState | null;
}

export type SaveConflictReason = 'modified' | 'backup';

export interface SaveNotebookOptions {
  forceSaveAs?: boolean;
  lastKnownModified?: number | null;
  requireBackupConfirm?: boolean;
  skipOverwriteCheck?: boolean;
  viewState?: NotebookViewState | null;
}

export interface SaveNotebookResult {
  saved: boolean;
  fileName: string;
  fileHandle: FileSystemFileHandle | null;
  lastModified: number | null;
  usedFallbackDownload: boolean;
  fallbackReason?: string;
  conflict?: SaveConflictReason;
  diskLastModified?: number | null;
  cancelled?: boolean;
  errorMessage?: string;
}

export function supportsFileSystemAccess(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showOpenFilePicker === 'function' &&
    typeof window.showSaveFilePicker === 'function'
  );
}

function getErrorName(error: unknown): string {
  if (error instanceof DOMException) return error.name;
  if (typeof error === 'object' && error !== null) {
    const name = (error as {name?: unknown}).name;
    if (typeof name === 'string') return name;
  }
  return '';
}

function isAbortError(error: unknown): boolean {
  return getErrorName(error) === 'AbortError';
}

function describeHandleError(error: unknown, fileName: string): string {
  const name = getErrorName(error);
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return `Chưa có quyền ghi vào tệp "${fileName}". Hãy bấm Lưu lại và chọn Cho phép, hoặc dùng Lưu thành (Ctrl+Shift+S).`;
    case 'NotFoundError':
      return `Không tìm thấy tệp "${fileName}" (tệp có thể đã bị di chuyển hoặc xóa). Hãy dùng Lưu thành (Ctrl+Shift+S) để lưu ra tệp khác.`;
    case 'NoModificationAllowedError':
      return `Tệp "${fileName}" đang bị khóa bởi ứng dụng khác nên chưa thể ghi đè.`;
    case 'NotReadableError':
      return `Không thể đọc tệp "${fileName}" trên đĩa. Hãy kiểm tra quyền truy cập tệp hoặc dùng Lưu thành (Ctrl+Shift+S).`;
    case 'QuotaExceededError':
      return `Ổ đĩa không đủ dung lượng trống để lưu tệp "${fileName}".`;
    default:
      if (error instanceof Error && error.message) {
        return `Không thể ghi vào tệp "${fileName}": ${error.message}`;
      }
      return `Không thể ghi vào tệp "${fileName}". Vui lòng thử lại hoặc dùng Lưu thành (Ctrl+Shift+S).`;
  }
}

function describePackError(error: unknown, fileName: string): string {
  const detail = error instanceof Error && error.message ? error.message : 'Lỗi không xác định.';
  return `Không thể đóng gói tệp "${fileName}": ${detail}`;
}

async function ensureHandleWritePermission(
  handle: FileSystemFileHandle,
): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const current = await handle.queryPermission({mode: 'readwrite'});
      if (current === 'granted') return true;
    }
    if (typeof handle.requestPermission === 'function') {
      const requested = await handle.requestPermission({mode: 'readwrite'});
      return requested === 'granted';
    }
    // If browser exposes createWritable without permission methods, let createWritable decide
    return true;
  } catch {
    return false;
  }
}

export function supportsHandleRemove(
  handle: FileSystemFileHandle | null | undefined,
): boolean {
  if (!handle) return false;
  return typeof (handle as FileSystemFileHandle & {remove?: unknown}).remove === 'function';
}

export interface RemoveDiskFileResult {
  removed: boolean;
  errorMessage?: string;
}

/**
 * Requests readwrite permission, verifies the file on disk actually matches
 * `expectedNotebookId`, and permanently removes it via `handle.remove()`.
 * Never deletes mismatched or unreadable files.
 */
export async function verifyAndRemoveNotebookFile(
  handle: FileSystemFileHandle,
  expectedNotebookId: string,
  displayFileName: string,
): Promise<RemoveDiskFileResult> {
  const targetName = handle.name || displayFileName || 'tệp .ntb';
  const removable = handle as FileSystemFileHandle & {remove?: () => Promise<void>};
  if (typeof removable.remove !== 'function') {
    return {
      removed: false,
      errorMessage: `Trình duyệt không hỗ trợ xóa trực tiếp tệp "${targetName}". Vở vẫn được giữ trong thùng rác.`,
    };
  }

  const hasPermission = await ensureHandleWritePermission(handle);
  if (!hasPermission) {
    return {
      removed: false,
      errorMessage: `Chưa có quyền ghi để xóa tệp "${targetName}". Vở vẫn được giữ trong thùng rác.`,
    };
  }

  let file: File;
  try {
    file = await handle.getFile();
  } catch (err) {
    const name = getErrorName(err);
    if (name === 'NotFoundError') {
      return {
        removed: false,
        errorMessage: `Không tìm thấy tệp "${targetName}" trên máy (có thể tệp đã bị di chuyển hoặc xóa trước đó). Vở vẫn được giữ trong thùng rác.`,
      };
    }
    return {
      removed: false,
      errorMessage: `Không thể đọc tệp "${targetName}" để kiểm tra trước khi xóa. Vở vẫn được giữ trong thùng rác.`,
    };
  }

  const diskMetaId = await readNotebookIdFromNtbFile(file);
  if (!diskMetaId || diskMetaId !== expectedNotebookId) {
    return {
      removed: false,
      errorMessage: `Tệp "${targetName}" trên máy không thuộc về quyển vở này (khác mã định danh) nên ứng dụng đã chặn xóa. Vở vẫn được giữ trong thùng rác.`,
    };
  }

  try {
    await removable.remove();
    return {removed: true};
  } catch (err) {
    const name = getErrorName(err);
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return {
        removed: false,
        errorMessage: `Trình duyệt từ chối quyền xóa tệp "${targetName}". Vở vẫn được giữ trong thùng rác.`,
      };
    }
    if (name === 'NoModificationAllowedError') {
      return {
        removed: false,
        errorMessage: `Tệp "${targetName}" đang được mở bởi ứng dụng khác nên chưa thể xóa. Vở vẫn được giữ trong thùng rác.`,
      };
    }
    return {
      removed: false,
      errorMessage: `Xóa tệp "${targetName}" thất bại. Vở vẫn được giữ trong thùng rác.`,
    };
  }
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openFileViaInput(): Promise<OpenedNotebookResult | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${NTB_FILE_EXTENSION},.zip`;
    input.style.display = 'none';

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };

    input.addEventListener('change', async () => {
      if (settled) return;
      settled = true;
      const file = input.files?.[0];
      cleanup();
      if (!file) {
        resolve(null);
        return;
      }
      try {
        const unpacked = await unpackNotebookFromNtb(file, file.name);
        resolve({
          document: unpacked.document,
          assets: unpacked.assets,
          fileName: file.name,
          fileHandle: null,
          lastModified: Number.isFinite(file.lastModified) ? file.lastModified : null,
          viewState: unpacked.viewState ?? null,
        });
      } catch (err) {
        reject(err);
      }
    });

    input.addEventListener('cancel', () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    });

    document.body.appendChild(input);
    input.click();
  });
}

export async function openNtbFromHandle(
  handle: FileSystemFileHandle,
): Promise<OpenedNotebookResult> {
  const file = await handle.getFile();
  const unpacked = await unpackNotebookFromNtb(file, file.name);
  return {
    document: unpacked.document,
    assets: unpacked.assets,
    fileName: file.name,
    fileHandle: handle,
    lastModified: Number.isFinite(file.lastModified) ? file.lastModified : null,
    viewState: unpacked.viewState ?? null,
  };
}

export async function openNtbFile(): Promise<OpenedNotebookResult | null> {
  if (typeof window.showOpenFilePicker === 'function') {
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        excludeAcceptAllOption: false,
        types: [
          {
            description: 'Vở ghi chép (.ntb)',
            accept: {
              [NTB_MIME_TYPE]: [NTB_FILE_EXTENSION],
              'application/zip': [NTB_FILE_EXTENSION],
            },
          },
        ],
      });
      if (!handle) return null;
      return await openNtbFromHandle(handle);
    } catch (error) {
      if (isAbortError(error)) return null;
      return await openFileViaInput();
    }
  }
  return await openFileViaInput();
}

async function writeBlobToHandle(
  handle: FileSystemFileHandle,
  blob: Blob,
): Promise<number | null> {
  const writable = await handle.createWritable();
  let closed = false;
  try {
    await writable.write(blob);
    await writable.close();
    closed = true;
  } catch (error) {
    if (!closed && typeof writable.abort === 'function') {
      try {
        await writable.abort();
      } catch {
        // Ignore abort errors so the original write error surfaces
      }
    }
    throw error;
  }
  try {
    const updated = await handle.getFile();
    return Number.isFinite(updated.lastModified) ? updated.lastModified : null;
  } catch {
    return null;
  }
}

export async function saveNtbFile(
  document: NotebookDocument,
  assetStore: Map<string, StoredAssetBlob>,
  existingHandle: FileSystemFileHandle | null,
  existingFileName: string | null,
  options: SaveNotebookOptions = {},
): Promise<SaveNotebookResult> {
  const {
    forceSaveAs = false,
    lastKnownModified = null,
    requireBackupConfirm = false,
    skipOverwriteCheck = false,
    viewState = null,
  } = options;

  const suggestedName = existingFileName || sanitizeNtbFileName(document.meta.name);

  // Direct overwrite into the attached FileSystemFileHandle (never silently downloads or switches picker)
  if (existingHandle && !forceSaveAs) {
    const targetName = existingHandle.name || suggestedName;

    // Ask for readwrite permission right when user clicks Save / presses Ctrl+S
    const hasPermission = await ensureHandleWritePermission(existingHandle);
    if (!hasPermission) {
      return {
        saved: false,
        fileName: targetName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: `Bạn chưa cấp quyền ghi cho tệp "${targetName}". Tệp chưa được lưu; hãy bấm Lưu lại và chọn Cho phép, hoặc dùng Lưu thành (Ctrl+Shift+S).`,
      };
    }

    // Check if disk file exists and whether it changed externally or we're overwriting from a backup
    let diskLastModified: number | null = null;
    try {
      const diskFile = await existingHandle.getFile();
      diskLastModified = Number.isFinite(diskFile.lastModified)
        ? diskFile.lastModified
        : null;
    } catch (error) {
      if (isAbortError(error)) {
        return {
          saved: false,
          fileName: targetName,
          fileHandle: existingHandle,
          lastModified: lastKnownModified,
          usedFallbackDownload: false,
          cancelled: true,
        };
      }
      return {
        saved: false,
        fileName: targetName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: describeHandleError(error, targetName),
      };
    }

    if (!skipOverwriteCheck) {
      if (requireBackupConfirm) {
        return {
          saved: false,
          fileName: targetName,
          fileHandle: existingHandle,
          lastModified: lastKnownModified,
          usedFallbackDownload: false,
          conflict: 'backup',
          diskLastModified,
        };
      }
      if (
        lastKnownModified !== null &&
        diskLastModified !== null &&
        diskLastModified !== lastKnownModified
      ) {
        return {
          saved: false,
          fileName: targetName,
          fileHandle: existingHandle,
          lastModified: lastKnownModified,
          usedFallbackDownload: false,
          conflict: 'modified',
          diskLastModified,
        };
      }
    }

    let blob: Blob;
    try {
      blob = await packNotebookToNtb(document, assetStore, viewState);
    } catch (error) {
      return {
        saved: false,
        fileName: targetName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: describePackError(error, targetName),
      };
    }
    try {
      const writtenModified = await writeBlobToHandle(existingHandle, blob);
      return {
        saved: true,
        fileName: targetName,
        fileHandle: existingHandle,
        lastModified: writtenModified ?? diskLastModified,
        usedFallbackDownload: false,
      };
    } catch (error) {
      if (isAbortError(error)) {
        return {
          saved: false,
          fileName: targetName,
          fileHandle: existingHandle,
          lastModified: lastKnownModified,
          usedFallbackDownload: false,
          cancelled: true,
        };
      }
      return {
        saved: false,
        fileName: targetName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: describeHandleError(error, targetName),
      };
    }
  }

  // Pick a new file using File System Access API when supported
  if (supportsFileSystemAccess()) {
    let pickedHandle: FileSystemFileHandle;
    try {
      pickedHandle = await window.showSaveFilePicker!({
        suggestedName,
        excludeAcceptAllOption: false,
        types: [
          {
            description: 'Vở ghi chép (.ntb)',
            accept: {
              [NTB_MIME_TYPE]: [NTB_FILE_EXTENSION],
            },
          },
        ],
      });
    } catch (error) {
      if (isAbortError(error)) {
        return {
          saved: false,
          fileName: suggestedName,
          fileHandle: existingHandle,
          lastModified: lastKnownModified,
          usedFallbackDownload: false,
          cancelled: true,
        };
      }
      return {
        saved: false,
        fileName: suggestedName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: describeHandleError(error, suggestedName),
      };
    }

    const pickedName = pickedHandle.name || suggestedName;
    let blob: Blob;
    try {
      blob = await packNotebookToNtb(document, assetStore, viewState);
    } catch (error) {
      return {
        saved: false,
        fileName: pickedName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: describePackError(error, pickedName),
      };
    }
    try {
      const writtenModified = await writeBlobToHandle(pickedHandle, blob);
      return {
        saved: true,
        fileName: pickedName,
        fileHandle: pickedHandle,
        lastModified: writtenModified,
        usedFallbackDownload: false,
      };
    } catch (error) {
      if (isAbortError(error)) {
        return {
          saved: false,
          fileName: pickedName,
          fileHandle: existingHandle,
          lastModified: lastKnownModified,
          usedFallbackDownload: false,
          cancelled: true,
        };
      }
      return {
        saved: false,
        fileName: pickedName,
        fileHandle: existingHandle,
        lastModified: lastKnownModified,
        usedFallbackDownload: false,
        errorMessage: describeHandleError(error, pickedName),
      };
    }
  }

  // Download fallback ONLY when the browser lacks File System Access API
  let blob: Blob;
  try {
    blob = await packNotebookToNtb(document, assetStore, viewState);
  } catch (error) {
    return {
      saved: false,
      fileName: suggestedName,
      fileHandle: null,
      lastModified: null,
      usedFallbackDownload: false,
      errorMessage: describePackError(error, suggestedName),
    };
  }
  triggerDownload(blob, suggestedName);
  return {
    saved: true,
    fileName: suggestedName,
    fileHandle: null,
    lastModified: null,
    usedFallbackDownload: true,
    fallbackReason:
      'Trình duyệt không hỗ trợ File System Access API để ghi thẳng vào tệp gốc',
  };
}

export function registerFileLaunchConsumer(
  onFileOpen: (result: OpenedNotebookResult) => void,
  onError: (message: string) => void,
  onLaunchStart?: () => void,
): void {
  if (typeof window === 'undefined' || !window.launchQueue) return;

  window.launchQueue.setConsumer(async (launchParams) => {
    if (!launchParams.files || launchParams.files.length === 0) return;
    onLaunchStart?.();
    const handle = launchParams.files[0];
    try {
      const result = await openNtbFromHandle(handle);
      onFileOpen(result);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Không thể mở tệp .ntb đã chọn.');
    }
  });
}
