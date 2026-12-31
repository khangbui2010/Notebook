import {
  collectReferencedAssetIds,
  normalizeLegacyDraftDocument,
  type DraftKind,
  type NotebookDocument,
  type StoredAssetBlob,
  type StoredDraftRecord,
  type StoredNotebookDraftGroup,
} from '../../types/notebook';

const DB_NAME = 'vo-ghi-chep-db';
const DB_VERSION = 3;
const STORE_DRAFTS = 'drafts';
const STORE_ASSETS = 'assets';
const STORE_FILE_HANDLES = 'fileHandles';

const BACKUP_ROTATE_INTERVAL_MS = 30_000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, {keyPath: 'key'});
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_FILE_HANDLES)) {
        db.createObjectStore(STORE_FILE_HANDLES, {keyPath: 'notebookId'});
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Không thể mở cơ sở dữ liệu cục bộ.'));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Cơ sở dữ liệu cục bộ đang bị khóa bởi một cửa sổ khác.'));
    };
  });

  return dbPromise;
}

function getDraftKind(key: string): DraftKind | null {
  if (key === 'active' || key.startsWith('active:')) return 'active';
  if (key === 'backup' || key.startsWith('backup:')) return 'backup';
  return null;
}

function activeKeyFor(notebookId: string): string {
  return `active:${notebookId}`;
}

function backupKeyFor(notebookId: string): string {
  return `backup:${notebookId}`;
}

function parseTimestamp(iso: string | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function collectAssetIdsFromRawDocument(rawDoc: unknown, target: Set<string>): void {
  const normalized = normalizeLegacyDraftDocument(rawDoc);
  if (normalized) {
    for (const id of collectReferencedAssetIds(normalized.pages)) {
      target.add(id);
    }
  }

  // Defensive scan in case a stored record has a partially malformed shape
  if (typeof rawDoc === 'object' && rawDoc !== null) {
    const pages = (rawDoc as {pages?: unknown}).pages;
    if (Array.isArray(pages)) {
      for (const page of pages) {
        if (typeof page !== 'object' || page === null) continue;
        const images = (page as {images?: unknown}).images;
        if (!Array.isArray(images)) continue;
        for (const img of images) {
          if (typeof img !== 'object' || img === null) continue;
          const assetId = (img as {assetId?: unknown}).assetId;
          if (typeof assetId === 'string' && assetId) {
            target.add(assetId);
          }
        }
      }
    }
  }
}

function normalizeStoredRecord(raw: unknown): StoredDraftRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.key !== 'string') return null;

  const kind = getDraftKind(record.key);
  if (!kind) return null;

  const normalizedDoc = normalizeLegacyDraftDocument(record.document);
  if (!normalizedDoc) return null;

  return {
    key: record.key,
    kind,
    notebookId: normalizedDoc.meta.id,
    document: normalizedDoc,
    fileName: typeof record.fileName === 'string' ? record.fileName : null,
    savedAt: typeof record.savedAt === 'string' ? record.savedAt : new Date().toISOString(),
    isDirtyFromFile: Boolean(record.isDirtyFromFile),
  };
}

function pickPreferredRecord(
  current: StoredDraftRecord | null,
  candidate: StoredDraftRecord,
): StoredDraftRecord {
  if (!current) return candidate;
  const currentTime = parseTimestamp(current.savedAt);
  const candidateTime = parseTimestamp(candidate.savedAt);
  if (candidateTime > currentTime) return candidate;
  if (candidateTime === currentTime) {
    // Prefer namespaced per-notebook key over legacy key on exact tie
    const currentIsLegacy = current.key === 'active' || current.key === 'backup';
    const candidateIsLegacy = candidate.key === 'active' || candidate.key === 'backup';
    if (currentIsLegacy && !candidateIsLegacy) return candidate;
  }
  return current;
}

/**
 * Returns all saved notebook drafts grouped by `meta.id`, preserving legacy
 * `active` / `backup` entries so no previously auto-saved notebook is hidden or lost.
 */
export async function getStoredDrafts(): Promise<StoredNotebookDraftGroup[]> {
  try {
    const db = await openDatabase();
    return await new Promise<StoredNotebookDraftGroup[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const store = tx.objectStore(STORE_DRAFTS);
      const reqAll = store.getAll();

      let groups: StoredNotebookDraftGroup[] = [];

      reqAll.onsuccess = () => {
        const grouped = new Map<string, StoredNotebookDraftGroup>();
        const records = Array.isArray(reqAll.result) ? reqAll.result : [];

        for (const raw of records) {
          const record = normalizeStoredRecord(raw);
          if (!record) continue;

          const existing = grouped.get(record.notebookId) ?? {
            notebookId: record.notebookId,
            active: null,
            backup: null,
          };

          if (record.kind === 'active') {
            existing.active = pickPreferredRecord(existing.active, record);
          } else {
            existing.backup = pickPreferredRecord(existing.backup, record);
          }

          grouped.set(record.notebookId, existing);
        }

        groups = Array.from(grouped.values()).sort((a, b) => {
          const timeA = Math.max(
            parseTimestamp(a.active?.savedAt),
            parseTimestamp(a.backup?.savedAt),
          );
          const timeB = Math.max(
            parseTimestamp(b.active?.savedAt),
            parseTimestamp(b.backup?.savedAt),
          );
          return timeB - timeA;
        });
      };

      tx.oncomplete = () => resolve(groups);
      tx.onerror = () => reject(tx.error ?? new Error('Không thể đọc danh sách bản nháp.'));
      tx.onabort = () => reject(tx.error ?? new Error('Giao dịch đọc bản nháp bị hủy.'));
    });
  } catch {
    return [];
  }
}

export async function loadAssetsFromDb(assetIds: Set<string>): Promise<Map<string, StoredAssetBlob>> {
  const result = new Map<string, StoredAssetBlob>();
  if (assetIds.size === 0) return result;

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readonly');
      const store = tx.objectStore(STORE_ASSETS);

      for (const id of assetIds) {
        const req = store.get(id);
        req.onsuccess = () => {
          const item = req.result as StoredAssetBlob | undefined;
          if (item && item.blob instanceof Blob && item.id) {
            result.set(item.id, item);
          }
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Ignore storage read errors gracefully
  }

  return result;
}

/**
 * Persists a notebook's active draft (`active:<meta.id>`) and rotates its own backup
 * (`backup:<meta.id>`), never overwriting other notebooks or legacy `active`/`backup` records.
 * Retains every image blob still referenced by any saved draft or backup.
 * Throws on any IndexedDB / quota error so callers can notify the user.
 */
export async function saveActiveDraft(
  document: NotebookDocument,
  fileName: string | null,
  isDirtyFromFile: boolean,
  forceRotateBackup = false,
  assetStore?: Map<string, StoredAssetBlob>,
): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_DRAFTS, STORE_ASSETS], 'readwrite');
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const assetsObjStore = tx.objectStore(STORE_ASSETS);
    const nowIso = new Date().toISOString();
    const notebookId = document.meta.id;
    const activeKey = activeKeyFor(notebookId);
    const backupKey = backupKeyFor(notebookId);

    const getAllReq = draftStore.getAll();

    getAllReq.onsuccess = () => {
      const allRawRecords = Array.isArray(getAllReq.result) ? getAllReq.result : [];
      let previousActive: StoredDraftRecord | null = null;
      let currentBackup: StoredDraftRecord | null = null;

      for (const raw of allRawRecords) {
        const normalized = normalizeStoredRecord(raw);
        if (!normalized) continue;
        if (normalized.notebookId !== notebookId) continue;

        if (normalized.key === activeKey) {
          previousActive = normalized;
        } else if (normalized.key === 'active' && !previousActive) {
          previousActive = normalized;
        }

        if (normalized.key === backupKey) {
          currentBackup = normalized;
        } else if (normalized.key === 'backup' && !currentBackup) {
          currentBackup = normalized;
        }
      }

      let didRotateBackup = false;
      let nextBackup: StoredDraftRecord | null = currentBackup;

      if (previousActive) {
        const backupAge = currentBackup
          ? Date.now() - parseTimestamp(currentBackup.savedAt)
          : Number.POSITIVE_INFINITY;

        if (
          forceRotateBackup ||
          !Number.isFinite(backupAge) ||
          backupAge >= BACKUP_ROTATE_INTERVAL_MS
        ) {
          nextBackup = {
            ...previousActive,
            key: backupKey,
            kind: 'backup',
            notebookId,
          };
          draftStore.put(nextBackup);
          didRotateBackup = true;
        }
      }

      const nextActive: StoredDraftRecord = {
        key: activeKey,
        kind: 'active',
        notebookId,
        document,
        fileName,
        savedAt: nowIso,
        isDirtyFromFile,
      };
      draftStore.put(nextActive);

      // Persist raw image blobs referenced by the saved notebook (zero base64)
      const activeAssetIds = collectReferencedAssetIds(document.pages);
      if (assetStore) {
        for (const id of activeAssetIds) {
          const asset = assetStore.get(id);
          if (asset) {
            assetsObjStore.put(asset);
          }
        }
      }

      // Keep every image blob referenced by ANY draft or backup (including legacy entries)
      const keepIds = new Set<string>(activeAssetIds);
      if (nextBackup) {
        collectAssetIdsFromRawDocument(nextBackup.document, keepIds);
      }

      for (const raw of allRawRecords) {
        if (typeof raw !== 'object' || raw === null) continue;
        const rec = raw as Record<string, unknown>;
        const recKey = typeof rec.key === 'string' ? rec.key : '';
        if (recKey === activeKey) continue;
        if (didRotateBackup && recKey === backupKey) continue;
        collectAssetIdsFromRawDocument(rec.document, keepIds);
      }

      // Prune only truly orphaned blobs no longer referenced by any stored draft/backup
      const keysReq = assetsObjStore.getAllKeys();
      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          if (typeof key === 'string' && !keepIds.has(key)) {
            assetsObjStore.delete(key);
          }
        }
      };
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Không thể lưu bản nháp vào IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch lưu tự động đã bị hủy.'));
  });
}

export async function clearStoredDraft(key: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      tx.objectStore(STORE_DRAFTS).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Ignore errors
  }
}

export interface StoredFileHandleRecord {
  notebookId: string;
  handle: FileSystemFileHandle;
  fileName: string;
  lastKnownModified: number | null;
  updatedAt: string;
}

/**
 * Persists a notebook's FileSystemFileHandle keyed by `meta.id` so reopening
 * from drafts can write straight back to the same `.ntb` file on disk.
 */
export async function saveFileHandleForNotebook(
  notebookId: string,
  handle: FileSystemFileHandle,
  fileName: string,
  lastKnownModified: number | null,
): Promise<void> {
  if (!notebookId) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILE_HANDLES, 'readwrite');
      const record: StoredFileHandleRecord = {
        notebookId,
        handle,
        fileName,
        lastKnownModified,
        updatedAt: new Date().toISOString(),
      };
      tx.objectStore(STORE_FILE_HANDLES).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Gracefully ignore if browser blocks structured cloning of FileSystemFileHandle
  }
}

export async function loadFileHandleForNotebook(
  notebookId: string,
): Promise<StoredFileHandleRecord | null> {
  if (!notebookId) return null;
  try {
    const db = await openDatabase();
    return await new Promise<StoredFileHandleRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_FILE_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_FILE_HANDLES).get(notebookId);
      let result: StoredFileHandleRecord | null = null;
      req.onsuccess = () => {
        const raw = req.result as StoredFileHandleRecord | undefined;
        if (
          raw &&
          raw.notebookId === notebookId &&
          raw.handle &&
          typeof raw.handle.createWritable === 'function'
        ) {
          result = {
            notebookId: raw.notebookId,
            handle: raw.handle,
            fileName: typeof raw.fileName === 'string' ? raw.fileName : (raw.handle.name ?? ''),
            lastKnownModified:
              typeof raw.lastKnownModified === 'number' && Number.isFinite(raw.lastKnownModified)
                ? raw.lastKnownModified
                : null,
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
          };
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return null;
  }
}

export async function clearFileHandleForNotebook(notebookId: string): Promise<void> {
  if (!notebookId) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILE_HANDLES, 'readwrite');
      tx.objectStore(STORE_FILE_HANDLES).delete(notebookId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Ignore errors
  }
}
