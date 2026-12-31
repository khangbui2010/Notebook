import {
  normalizeLegacyDraftDocument,
  type NotebookDocument,
  type StoredDraftRecord,
} from '../../types/notebook';

const DB_NAME = 'vo-ghi-chep-db';
const DB_VERSION = 1;
const STORE_DRAFTS = 'drafts';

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

/**
 * Saves the active draft to IndexedDB while keeping one previous snapshot
 * in the `backup` slot. Rotates backup either when forced (e.g. before opening
 * a different notebook) or when the existing backup is older than 30s.
 */
export async function saveActiveDraft(
  document: NotebookDocument,
  fileName: string | null,
  isDirtyFromFile: boolean,
  forceRotateBackup = false,
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      const store = tx.objectStore(STORE_DRAFTS);
      const nowIso = new Date().toISOString();

      const getActiveReq = store.get('active');
      const getBackupReq = store.get('backup');

      getActiveReq.onsuccess = () => {
        const previousActive = getActiveReq.result as StoredDraftRecord | undefined;

        getBackupReq.onsuccess = () => {
          const currentBackup = getBackupReq.result as StoredDraftRecord | undefined;

          if (previousActive) {
            const isDifferentNotebook = previousActive.document.meta.id !== document.meta.id;
            const backupAge = currentBackup
              ? Date.now() - Date.parse(currentBackup.savedAt)
              : Number.POSITIVE_INFINITY;

            if (forceRotateBackup || isDifferentNotebook || backupAge >= BACKUP_ROTATE_INTERVAL_MS) {
              const rotatedBackup: StoredDraftRecord = {
                ...previousActive,
                key: 'backup',
              };
              store.put(rotatedBackup);
            }
          }

          const nextActive: StoredDraftRecord = {
            key: 'active',
            document,
            fileName,
            savedAt: nowIso,
            isDirtyFromFile,
          };
          store.put(nextActive);
        };
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Silently tolerate quota or private-mode IndexedDB errors; user still has .ntb file save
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
    // Ignore storage errors
  }
}
