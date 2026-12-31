import {
  collectReferencedAssetIds,
  normalizeLegacyDraftDocument,
  type NotebookDocument,
  type StoredAssetBlob,
  type StoredDraftRecord,
} from '../../types/notebook';

const DB_NAME = 'vo-ghi-chep-db';
const DB_VERSION = 2;
const STORE_DRAFTS = 'drafts';
const STORE_ASSETS = 'assets';

const BACKUP_ROTATE_INTERVAL_MS = 30_000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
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
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Không thể mở cơ sở dữ liệu cục bộ.'));
  });

  return dbPromise;
}

function normalizeStoredRecord(raw: unknown, key: 'active' | 'backup'): StoredDraftRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const normalizedDoc = normalizeLegacyDraftDocument(record.document);
  if (!normalizedDoc) return null;
  return {
    key,
    document: normalizedDoc,
    fileName: typeof record.fileName === 'string' ? record.fileName : null,
    savedAt: typeof record.savedAt === 'string' ? record.savedAt : new Date().toISOString(),
    isDirtyFromFile: Boolean(record.isDirtyFromFile),
  };
}

export async function getStoredDrafts(): Promise<{
  active: StoredDraftRecord | null;
  backup: StoredDraftRecord | null;
}> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const store = tx.objectStore(STORE_DRAFTS);
      const reqActive = store.get('active');
      const reqBackup = store.get('backup');

      let active: StoredDraftRecord | null = null;
      let backup: StoredDraftRecord | null = null;

      reqActive.onsuccess = () => {
        active = normalizeStoredRecord(reqActive.result, 'active');
      };
      reqBackup.onsuccess = () => {
        backup = normalizeStoredRecord(reqBackup.result, 'backup');
      };
      tx.oncomplete = () => resolve({active, backup});
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return {active: null, backup: null};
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
    });
  } catch {
    // Ignore storage read errors gracefully
  }

  return result;
}

/**
 * Persists active draft + referenced raw image Blobs in IndexedDB (no base64),
 * rotates previous active snapshot into `backup`, and prunes unreferenced blobs
 * that are no longer used by either `active` or `backup`.
 */
export async function saveActiveDraft(
  document: NotebookDocument,
  fileName: string | null,
  isDirtyFromFile: boolean,
  forceRotateBackup = false,
  assetStore?: Map<string, StoredAssetBlob>,
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DRAFTS, STORE_ASSETS], 'readwrite');
      const draftStore = tx.objectStore(STORE_DRAFTS);
      const assetsObjStore = tx.objectStore(STORE_ASSETS);
      const nowIso = new Date().toISOString();

      const getActiveReq = draftStore.get('active');
      const getBackupReq = draftStore.get('backup');

      getActiveReq.onsuccess = () => {
        const previousActive = getActiveReq.result as StoredDraftRecord | undefined;

        getBackupReq.onsuccess = () => {
          const currentBackup = getBackupReq.result as StoredDraftRecord | undefined;
          let nextBackup = currentBackup ?? null;

          if (previousActive) {
            const isDifferentNotebook = previousActive.document.meta.id !== document.meta.id;
            const backupAge = currentBackup
              ? Date.now() - Date.parse(currentBackup.savedAt)
              : Number.POSITIVE_INFINITY;

            if (forceRotateBackup || isDifferentNotebook || backupAge >= BACKUP_ROTATE_INTERVAL_MS) {
              nextBackup = {
                ...previousActive,
                key: 'backup',
              };
              draftStore.put(nextBackup);
            }
          }

          const nextActive: StoredDraftRecord = {
            key: 'active',
            document,
            fileName,
            savedAt: nowIso,
            isDirtyFromFile,
          };
          draftStore.put(nextActive);

          // Persist any newly referenced raw image blobs (zero base64!)
          const keepIds = collectReferencedAssetIds(document.pages);
          if (nextBackup) {
            const backupNorm = normalizeLegacyDraftDocument(nextBackup.document);
            if (backupNorm) {
              for (const bid of collectReferencedAssetIds(backupNorm.pages)) {
                keepIds.add(bid);
              }
            }
          }

          if (assetStore) {
            for (const id of keepIds) {
              const asset = assetStore.get(id);
              if (asset) {
                assetsObjStore.put(asset);
              }
            }
          }

          // Garbage collect orphaned image blobs no longer needed by active or backup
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
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Tolerate quota or private-mode IndexedDB errors gracefully
  }
}

export async function clearStoredDraft(key: 'active' | 'backup'): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      tx.objectStore(STORE_DRAFTS).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore errors
  }
}
