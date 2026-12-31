import {NTB_FILE_EXTENSION, NTB_MIME_TYPE, type NotebookDocument} from '../../types/notebook';
import {packNotebookToNtb, sanitizeNtbFileName, unpackNotebookFromNtb} from './ntbCodec';

export interface OpenedNotebookResult {
  document: NotebookDocument;
  fileName: string;
  fileHandle: FileSystemFileHandle | null;
}

export interface SaveNotebookResult {
  saved: boolean;
  fileName: string;
  fileHandle: FileSystemFileHandle | null;
  usedFallbackDownload: boolean;
}

export function supportsFileSystemAccess(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showOpenFilePicker === 'function' &&
    typeof window.showSaveFilePicker === 'function'
  );
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException
      ? error.name === 'AbortError'
      : typeof error === 'object' && error !== null && (error as {name?: string}).name === 'AbortError'
  );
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
        const document = await unpackNotebookFromNtb(file, file.name);
        resolve({
          document,
          fileName: file.name,
          fileHandle: null,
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
  const document = await unpackNotebookFromNtb(file, file.name);
  return {
    document,
    fileName: file.name,
    fileHandle: handle,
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
      // If browser blocks picker (e.g. iframe policy), fall back gracefully to file input
      return await openFileViaInput();
    }
  }
  return await openFileViaInput();
}

async function writeBlobToHandle(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function saveNtbFile(
  document: NotebookDocument,
  existingHandle: FileSystemFileHandle | null,
  existingFileName: string | null,
  forceSaveAs = false,
): Promise<SaveNotebookResult> {
  const blob = await packNotebookToNtb(document);
  const suggestedName = existingFileName || sanitizeNtbFileName(document.meta.name);

  if (existingHandle && !forceSaveAs) {
    try {
      await writeBlobToHandle(existingHandle, blob);
      return {
        saved: true,
        fileName: existingHandle.name || suggestedName,
        fileHandle: existingHandle,
        usedFallbackDownload: false,
      };
    } catch (error) {
      if (isAbortError(error)) {
        return {
          saved: false,
          fileName: suggestedName,
          fileHandle: existingHandle,
          usedFallbackDownload: false,
        };
      }
      // Handle became invalid/readonly -> fall through to save picker / download
    }
  }

  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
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
      await writeBlobToHandle(handle, blob);
      return {
        saved: true,
        fileName: handle.name || suggestedName,
        fileHandle: handle,
        usedFallbackDownload: false,
      };
    } catch (error) {
      if (isAbortError(error)) {
        return {
          saved: false,
          fileName: suggestedName,
          fileHandle: existingHandle,
          usedFallbackDownload: false,
        };
      }
      // Picker unavailable inside sandboxed context -> fallback to download
      triggerDownload(blob, suggestedName);
      return {
        saved: true,
        fileName: suggestedName,
        fileHandle: null,
        usedFallbackDownload: true,
      };
    }
  }

  triggerDownload(blob, suggestedName);
  return {
    saved: true,
    fileName: suggestedName,
    fileHandle: null,
    usedFallbackDownload: true,
  };
}

/**
 * Registers the PWA Launch Handler API consumer so double-clicking a `.ntb` file
 * in Windows Explorer opens it directly inside the installed app.
 */
export function registerFileLaunchConsumer(
  onFileOpen: (result: OpenedNotebookResult) => void,
  onError: (message: string) => void,
): void {
  if (typeof window === 'undefined' || !window.launchQueue) return;

  window.launchQueue.setConsumer(async (launchParams) => {
    if (!launchParams.files || launchParams.files.length === 0) return;
    const handle = launchParams.files[0];
    try {
      const result = await openNtbFromHandle(handle);
      onFileOpen(result);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Không thể mở tệp .ntb đã chọn.');
    }
  });
}
