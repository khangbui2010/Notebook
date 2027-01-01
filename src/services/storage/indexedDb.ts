import {
  collectReferencedAssetIds,
  normalizeLegacyDraftDocument,
  sanitizeTableRowLines,
  TRASH_RETENTION_DAYS,
  type DraftKind,
  type NotebookDocument,
  type StoredAssetBlob,
  type StoredDraftRecord,
  type StoredNotebookDraftGroup,
  type StoredTrashRecord,
} from '../../types/notebook';

const DB_NAME = 'vo-ghi-chep-db';
const DB_VERSION = 4;
const STORE_DRAFTS = 'drafts';
const STORE_ASSETS = 'assets';
const STORE_FILE_HANDLES = 'fileHandles';
const STORE_TRASH = 'trash';

const BACKUP_ROTATE_INTERVAL_MS = 30_000;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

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
      if (!db.objectStoreNames.contains(STORE_TRASH)) {
        db.createObjectStore(STORE_TRASH, {keyPath: 'notebookId'});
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
    const tx = db.transaction([STORE_DRAFTS, STORE_ASSETS, STORE_TRASH], 'readwrite');
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const assetsObjStore = tx.objectStore(STORE_ASSETS);
    const trashObjStore = tx.objectStore(STORE_TRASH);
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

      const normalizedDocument: NotebookDocument = {
        ...document,
        pages: document.pages.map((pg) => {
          if (!pg.tables || pg.tables.length === 0) return pg;
          return {
            ...pg,
            tables: pg.tables.map((tbl) => {
              const normalizedLines = sanitizeTableRowLines(
                tbl.rowLines,
                tbl.rowHeights,
                tbl.rows.length,
              );
              const {rowHeights: _legacyHeights, rowLines: _oldLines, ...rest} = tbl;
              return normalizedLines ? {...rest, rowLines: normalizedLines} : rest;
            }),
          };
        }),
      };

      const nextActive: StoredDraftRecord = {
        key: activeKey,
        kind: 'active',
        notebookId,
        document: normalizedDocument,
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

      // Also keep every image blob referenced by any notebook currently in Trash
      const trashAllReq = trashObjStore.getAll();
      trashAllReq.onsuccess = () => {
        const trashRecords = Array.isArray(trashAllReq.result) ? trashAllReq.result : [];
        for (const tRaw of trashRecords) {
          if (typeof tRaw !== 'object' || tRaw === null) continue;
          const tRec = tRaw as {document?: unknown; backupDocument?: unknown};
          collectAssetIdsFromRawDocument(tRec.document, keepIds);
          if (tRec.backupDocument) collectAssetIdsFromRawDocument(tRec.backupDocument, keepIds);
        }

        // Prune only truly orphaned blobs no longer referenced by any draft, backup, or trash item
        const keysReq = assetsObjStore.getAllKeys();
        keysReq.onsuccess = () => {
          for (const key of keysReq.result) {
            if (typeof key === 'string' && !keepIds.has(key)) {
              assetsObjStore.delete(key);
            }
          }
        };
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

function normalizeTrashRecord(raw: unknown): StoredTrashRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const doc = normalizeLegacyDraftDocument(obj.document);
  if (!doc) return null;
  const backupDoc = obj.backupDocument
    ? normalizeLegacyDraftDocument(obj.backupDocument)
    : null;
  const now = new Date().toISOString();
  return {
    notebookId: doc.meta.id,
    document: doc,
    backupDocument: backupDoc,
    backupSavedAt: typeof obj.backupSavedAt === 'string' ? obj.backupSavedAt : null,
    fileName: typeof obj.fileName === 'string' ? obj.fileName : null,
    isDirtyFromFile: Boolean(obj.isDirtyFromFile),
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : now,
    deletedAt: typeof obj.deletedAt === 'string' ? obj.deletedAt : now,
  };
}

/**
 * Purges trash records older than 30 days (NEVER touches `.ntb` files on disk)
 * and safely garbage-collects only unreferenced image blobs.
 */
export async function purgeExpiredTrash(): Promise<string[]> {
  try {
    const db = await openDatabase();
    const expiredIds: string[] = [];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_TRASH, STORE_DRAFTS, STORE_ASSETS, STORE_FILE_HANDLES],
        'readwrite',
      );
      const trashStore = tx.objectStore(STORE_TRASH);
      const draftStore = tx.objectStore(STORE_DRAFTS);
      const assetsStore = tx.objectStore(STORE_ASSETS);
      const handlesStore = tx.objectStore(STORE_FILE_HANDLES);

      const trashReq = trashStore.getAll();
      const draftsReq = draftStore.getAll();

      trashReq.onsuccess = () => {
        const now = Date.now();
        const records = Array.isArray(trashReq.result) ? trashReq.result : [];
        const survivingTrash: StoredTrashRecord[] = [];

        for (const raw of records) {
          const rec = normalizeTrashRecord(raw);
          if (!rec) continue;
          const deletedMs = parseTimestamp(rec.deletedAt);
          if (deletedMs > 0 && now - deletedMs >= TRASH_RETENTION_MS) {
            expiredIds.push(rec.notebookId);
            trashStore.delete(rec.notebookId);
            handlesStore.delete(rec.notebookId);
          } else {
            survivingTrash.push(rec);
          }
        }

        if (expiredIds.length === 0) return;

        // Recompute keepIds strictly from all remaining drafts + surviving trash
        const keepIds = new Set<string>();
        for (const t of survivingTrash) {
          collectAssetIdsFromRawDocument(t.document, keepIds);
          if (t.backupDocument) collectAssetIdsFromRawDocument(t.backupDocument, keepIds);
        }

        const runGc = () => {
          const draftRows = Array.isArray(draftsReq.result) ? draftsReq.result : [];
          for (const d of draftRows) {
            if (typeof d === 'object' && d !== null) {
              collectAssetIdsFromRawDocument((d as {document?: unknown}).document, keepIds);
            }
          }
          const keysReq = assetsStore.getAllKeys();
          keysReq.onsuccess = () => {
            for (const key of keysReq.result) {
              if (typeof key === 'string' && !keepIds.has(key)) {
                assetsStore.delete(key);
              }
            }
          };
        };

        if (draftsReq.readyState === 'done') runGc();
        else draftsReq.onsuccess = runGc;
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    return expiredIds;
  } catch {
    return [];
  }
}

export async function getTrashRecords(): Promise<StoredTrashRecord[]> {
  try {
    const db = await openDatabase();
    return await new Promise<StoredTrashRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_TRASH, 'readonly');
      const req = tx.objectStore(STORE_TRASH).getAll();
      let result: StoredTrashRecord[] = [];
      req.onsuccess = () => {
        const rawList = Array.isArray(req.result) ? req.result : [];
        result = rawList
          .map(normalizeTrashRecord)
          .filter((item): item is StoredTrashRecord => item !== null)
          .sort((a, b) => parseTimestamp(b.deletedAt) - parseTimestamp(a.deletedAt));
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return [];
  }
}

/**
 * Moves a notebook's active & backup drafts into Trash inside one atomic transaction.
 * Never deletes its image blobs, never touches other notebooks, and never deletes `.ntb` files on disk.
 * Keeps `fileHandles` intact so restoring OR optional permanent disk removal still works.
 */
export async function moveNotebookToTrash(notebookId: string): Promise<boolean> {
  if (!notebookId) return false;
  const db = await openDatabase();
  let moved = false;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_DRAFTS, STORE_TRASH], 'readwrite');
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const trashStore = tx.objectStore(STORE_TRASH);

    const getAllReq = draftStore.getAll();
    getAllReq.onsuccess = () => {
      const rows = Array.isArray(getAllReq.result) ? getAllReq.result : [];
      let activeRec: StoredDraftRecord | null = null;
      let backupRec: StoredDraftRecord | null = null;
      const keysToDelete: string[] = [];

      for (const raw of rows) {
        const rec = normalizeStoredRecord(raw);
        if (!rec || rec.notebookId !== notebookId) continue;
        keysToDelete.push(rec.key);
        if (rec.kind === 'active') {
          activeRec = pickPreferredRecord(activeRec, rec);
        } else {
          backupRec = pickPreferredRecord(backupRec, rec);
        }
      }

      const primary = activeRec ?? backupRec;
      if (!primary) return;

      const trashRecord: StoredTrashRecord = {
        notebookId,
        document: primary.document,
        backupDocument: activeRec && backupRec ? backupRec.document : null,
        backupSavedAt: activeRec && backupRec ? backupRec.savedAt : null,
        fileName: primary.fileName,
        isDirtyFromFile: activeRec ? activeRec.isDirtyFromFile : false,
        savedAt: primary.savedAt,
        deletedAt: new Date().toISOString(),
      };

      trashStore.put(trashRecord);
      for (const key of keysToDelete) {
        draftStore.delete(key);
      }
      moved = true;
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Không thể chuyển vở vào thùng rác.'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch chuyển vào thùng rác bị hủy.'));
  });

  return moved;
}

/**
 * Restores a notebook from Trash back onto the bookshelf without affecting other notebooks.
 */
export async function restoreNotebookFromTrash(notebookId: string): Promise<boolean> {
  if (!notebookId) return false;
  const db = await openDatabase();
  let restored = false;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_DRAFTS, STORE_TRASH], 'readwrite');
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const trashStore = tx.objectStore(STORE_TRASH);

    const req = trashStore.get(notebookId);
    req.onsuccess = () => {
      const rec = normalizeTrashRecord(req.result);
      if (!rec) return;

      const restoredActive: StoredDraftRecord = {
        key: activeKeyFor(notebookId),
        kind: 'active',
        notebookId,
        document: rec.document,
        fileName: rec.fileName,
        savedAt: rec.savedAt,
        isDirtyFromFile: rec.isDirtyFromFile,
      };
      draftStore.put(restoredActive);

      if (rec.backupDocument) {
        const restoredBackup: StoredDraftRecord = {
          key: backupKeyFor(notebookId),
          kind: 'backup',
          notebookId,
          document: rec.backupDocument,
          fileName: rec.fileName,
          savedAt: rec.backupSavedAt ?? rec.savedAt,
          isDirtyFromFile: true,
        };
        draftStore.put(restoredBackup);
      }

      trashStore.delete(notebookId);
      restored = true;
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Không thể khôi phục vở từ thùng rác.'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch khôi phục bị hủy.'));
  });

  return restored;
}

/**
 * Permanently removes a notebook from Trash, removes its stored file handle,
 * and deletes ONLY image blobs no longer referenced by any other draft or trash item.
 */
export async function permanentlyDeleteFromTrash(notebookId: string): Promise<void> {
  if (!notebookId) return;
  const db = await openDatabase();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORE_TRASH, STORE_DRAFTS, STORE_ASSETS, STORE_FILE_HANDLES],
      'readwrite',
    );
    const trashStore = tx.objectStore(STORE_TRASH);
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const assetsStore = tx.objectStore(STORE_ASSETS);
    const handlesStore = tx.objectStore(STORE_FILE_HANDLES);

    trashStore.delete(notebookId);
    handlesStore.delete(notebookId);

    const keepIds = new Set<string>();
    const draftsReq = draftStore.getAll();
    const trashReq = trashStore.getAll();

    const maybeRunGc = () => {
      if (draftsReq.readyState !== 'done' || trashReq.readyState !== 'done') return;
      const drafts = Array.isArray(draftsReq.result) ? draftsReq.result : [];
      for (const raw of drafts) {
        if (typeof raw === 'object' && raw !== null) {
          collectAssetIdsFromRawDocument((raw as {document?: unknown}).document, keepIds);
        }
      }
      const trashes = Array.isArray(trashReq.result) ? trashReq.result : [];
      for (const raw of trashes) {
        if (typeof raw === 'object' && raw !== null) {
          const obj = raw as {notebookId?: unknown; document?: unknown; backupDocument?: unknown};
          if (obj.notebookId === notebookId) continue;
          collectAssetIdsFromRawDocument(obj.document, keepIds);
          if (obj.backupDocument) collectAssetIdsFromRawDocument(obj.backupDocument, keepIds);
        }
      }

      const keysReq = assetsStore.getAllKeys();
      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          if (typeof key === 'string' && !keepIds.has(key)) {
            assetsStore.delete(key);
          }
        }
      };
    };

    draftsReq.onsuccess = maybeRunGc;
    trashReq.onsuccess = maybeRunGc;

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Không thể xóa vĩnh viễn vở.'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch xóa vĩnh viễn bị hủy.'));
  });
}
