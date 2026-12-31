import {getSchema} from '@tiptap/core';
import type {Editor, JSONContent} from '@tiptap/react';
import {FilePlus2} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  NotebookEditor,
  type PendingFocusTarget,
} from './components/editor/NotebookEditor';
import {PaginationBar} from './components/editor/PaginationBar';
import type {
  ActiveTableCellTarget,
  SelectedTableTarget,
} from './components/editor/PageTableLayer';
import {SearchBar} from './components/editor/SearchBar';
import {Toolbar} from './components/editor/Toolbar';
import {PageViewport} from './components/layout/PageViewport';
import {DeletePageModal} from './components/modals/DeletePageModal';
import {
  ExportPdfModal,
  type ExportPdfOptions,
} from './components/modals/ExportPdfModal';
import {InstallGuideModal} from './components/modals/InstallGuideModal';
import {MathEditorModal} from './components/modals/MathEditorModal';
import {NewNotebookModal} from './components/modals/NewNotebookModal';
import {OverwriteConfirmModal} from './components/modals/OverwriteConfirmModal';
import {ShortcutsModal} from './components/modals/ShortcutsModal';
import {UnsavedChangesModal} from './components/modals/UnsavedChangesModal';
import {
  PrintDocument,
  type PrintJobOptions,
} from './components/print/PrintDocument';
import {StartScreen} from './components/screens/StartScreen';
import {createNotebookExtensions} from './editor/extensions';
import {DEFAULT_FONT_SIZE, FONT_SIZES, HIGHLIGHT_COLORS} from './editor/fonts';
import type {MathEditEventDetail} from './editor/extensions/math';
import type {PresetMarkJson} from './editor/extensions/presetMarks';
import {splitDocIntoA5Pages} from './editor/pagination/overflowEngine';
import {findAllMatchesInNotebook} from './editor/search/notebookSearch';
import {
  useNotebookHistory,
  type NotebookHistorySnapshot,
} from './hooks/useNotebookHistory';
import {usePageFlip} from './hooks/usePageFlip';
import {usePWAInstall} from './hooks/usePWAInstall';
import {usePWAUpdate} from './hooks/usePWAUpdate';
import {useTheme} from './hooks/useTheme';
import {
  openNtbFile,
  registerFileLaunchConsumer,
  saveNtbFile,
  type OpenedNotebookResult,
  type SaveConflictReason,
} from './services/fileFormat/fileAccess';
import {
  createInitialImagePlacement,
  extractImageFilesFromDataTransfer,
  processImageFile,
} from './services/images/imageProcessor';
import {
  getStoredDrafts,
  loadAssetsFromDb,
  loadFileHandleForNotebook,
  saveActiveDraft,
  saveFileHandleForNotebook,
} from './services/storage/indexedDb';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  collectReferencedAssetIds,
  createBlankPage,
  createEmptyCell,
  createNewNotebook,
  createNewTable,
  isPageEmpty,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookDocument,
  type NotebookLayoutMode,
  type NotebookPage,
  type NotebookPageImage,
  type StoredAssetBlob,
  type StoredDraftRecord,
  type StoredNotebookDraftGroup,
} from './types/notebook';

type PendingAction = 'home' | 'new' | 'open' | null;

function collectRedactionIds(pages: NotebookPage[]): string[] {
  const ids = new Set<string>();
  const walk = (node: JSONContent | null | undefined) => {
    if (!node) return;
    if (Array.isArray(node.marks)) {
      for (const mark of node.marks) {
        if (mark.type === 'redaction') {
          const id = mark.attrs?.id;
          if (typeof id === 'string' && id) {
            ids.add(id);
          }
        }
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) walk(child);
    }
  };
  for (const page of pages) {
    walk(page.content);
    if (Array.isArray(page.tables)) {
      for (const table of page.tables) {
        for (const row of table.rows) {
          for (const cell of row) {
            walk(cell.content);
          }
        }
      }
    }
  }
  return Array.from(ids);
}

export default function App() {
  const {isInstallable, isInstalled, install} = usePWAInstall();
  const {hasUpdate, applyUpdate} = usePWAUpdate();
  const {preference: themePreference, setPreference: setThemePreference} = useTheme();
  const pageFlip = usePageFlip();
  const {triggerFlip: triggerPageFlip, clearFlip: clearPageFlip} = pageFlip;
  const history = useNotebookHistory();

  const [notebook, setNotebook] = useState<NotebookDocument | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);
  const [pendingFocus, setPendingFocus] = useState<PendingFocusTarget | null>(null);
  const [selectedImage, setSelectedImage] = useState<{
    pageId: string;
    imageId: string;
  } | null>(null);
  const [activeTableCell, setActiveTableCell] = useState<ActiveTableCellTarget | null>(null);
  const [selectedTable, setSelectedTable] = useState<SelectedTableTarget | null>(null);
  const [, setAssetUrlVersion] = useState(0);

  const [fileHandle, setFileHandle] = useState<FileSystemFileHandle | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [draftGroups, setDraftGroups] = useState<StoredNotebookDraftGroup[]>([]);
  const [autosaveFailed, setAutosaveFailed] = useState(false);

  const [showNewModal, setShowNewModal] = useState(false);
  const [showDeletePageModal, setShowDeletePageModal] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showExportPdfModal, setShowExportPdfModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [overwriteModal, setOverwriteModal] = useState<{
    reason: SaveConflictReason;
    fileName: string;
    diskLastModified: number | null;
    continueAction: PendingAction;
  } | null>(null);
  const [printJob, setPrintJob] = useState<PrintJobOptions | null>(null);
  const [mathModal, setMathModal] = useState<{
    open: boolean;
    editor: Editor | null;
    editPos: number | null;
    initialLatex: string;
    initialMode: 'inline' | 'block';
  }>({
    open: false,
    editor: null,
    editPos: null,
    initialLatex: '',
    initialMode: 'inline',
  });
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchActiveIndex, setSearchActiveIndex] = useState(0);
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);

  const [selectionTick, setSelectionTick] = useState(0);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [fitToScreen, setFitToScreen] = useState(true);
  const [fitZoom, setFitZoom] = useState(1);
  const [manualZoom, setManualZoom] = useState(1);

  const effectiveZoom = fitToScreen ? fitZoom : manualZoom;

  const notebookRef = useRef<NotebookDocument | null>(null);
  const currentPageIndexRef = useRef(0);
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const fileNameRef = useRef<string | null>(null);
  const lastKnownFileModifiedRef = useRef<number | null>(null);
  const needsOverwriteConfirmFromBackupRef = useRef(false);
  const isDirtyRef = useRef(false);
  const selectedImageRef = useRef<{pageId: string; imageId: string} | null>(null);
  const activeTableCellRef = useRef<ActiveTableCellTarget | null>(null);
  const selectedTableRef = useRef<SelectedTableTarget | null>(null);
  const presetMarksRef = useRef<PresetMarkJson[] | null>(null);
  const lastHighlightColorRef = useRef<string>(HIGHLIGHT_COLORS[0].value);
  const assetStoreRef = useRef<Map<string, StoredAssetBlob>>(new Map());
  const assetUrlsRef = useRef<Map<string, string>>(new Map());
  const autosaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const initialLaunchFileRef = useRef<OpenedNotebookResult | null>(null);
  const docRevisionRef = useRef(0);

  useEffect(() => {
    notebookRef.current = notebook;
  }, [notebook]);

  useEffect(() => {
    currentPageIndexRef.current = currentPageIndex;
  }, [currentPageIndex]);

  useEffect(() => {
    fileHandleRef.current = fileHandle;
  }, [fileHandle]);

  useEffect(() => {
    fileNameRef.current = fileName;
  }, [fileName]);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    selectedImageRef.current = selectedImage;
  }, [selectedImage]);

  useEffect(() => {
    activeTableCellRef.current = activeTableCell;
  }, [activeTableCell]);

  useEffect(() => {
    selectedTableRef.current = selectedTable;
  }, [selectedTable]);

  const revokeAllAssetUrls = useCallback(() => {
    for (const url of assetUrlsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    assetUrlsRef.current.clear();
  }, []);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => revokeAllAssetUrls();
  }, [revokeAllAssetUrls]);

  const getAssetUrl = useCallback((assetId: string): string | null => {
    const existing = assetUrlsRef.current.get(assetId);
    if (existing) return existing;
    const stored = assetStoreRef.current.get(assetId);
    if (!stored) return null;
    const url = URL.createObjectURL(stored.blob);
    assetUrlsRef.current.set(assetId, url);
    return url;
  }, []);

  const replaceAssetStore = useCallback(
    (nextAssets: Map<string, StoredAssetBlob>) => {
      revokeAllAssetUrls();
      assetStoreRef.current = new Map(nextAssets);
      setAssetUrlVersion((v) => v + 1);
    },
    [revokeAllAssetUrls],
  );

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const refreshDrafts = useCallback(async () => {
    const groups = await getStoredDrafts();
    setDraftGroups(groups);
  }, []);

  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts]);

  const cancelPendingAutosave = useCallback(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  }, []);

  // Clear pending timers on unmount
  useEffect(() => {
    return () => {
      cancelPendingAutosave();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [cancelPendingAutosave]);

  const persistDraftSafely = useCallback(
    async (
      doc: NotebookDocument,
      targetFileName: string | null,
      dirtyFlag: boolean,
      forceRotate = false,
      silentOnError = false,
    ): Promise<boolean> => {
      try {
        await saveActiveDraft(
          doc,
          targetFileName,
          dirtyFlag,
          forceRotate,
          assetStoreRef.current,
        );
        setAutosaveFailed(false);
        void refreshDrafts();
        return true;
      } catch {
        setAutosaveFailed(true);
        if (!silentOnError) {
          showToast('Tự lưu thất bại');
        }
        return false;
      }
    },
    [refreshDrafts, showToast],
  );

  const scheduleAutosave = useCallback(
    (doc: NotebookDocument, dirtyFlag: boolean, forceRotate = false) => {
      cancelPendingAutosave();
      autosaveTimerRef.current = window.setTimeout(() => {
        autosaveTimerRef.current = null;
        const latest = notebookRef.current;
        if (!latest || latest.meta.id !== doc.meta.id) return;
        void persistDraftSafely(
          latest,
          fileNameRef.current,
          dirtyFlag || isDirtyRef.current,
          forceRotate,
        );
      }, 900);
    },
    [cancelPendingAutosave, persistDraftSafely],
  );

  const captureSnapshot = useCallback((): NotebookHistorySnapshot | null => {
    const doc = notebookRef.current;
    if (!doc) return null;
    return {
      pages: doc.pages,
      activePageIndex: currentPageIndexRef.current,
      notebookName: doc.meta.name,
    };
  }, []);

  const loadNotebook = useCallback(
    async (
      doc: NotebookDocument,
      nextAssets: Map<string, StoredAssetBlob>,
      nextHandle: FileSystemFileHandle | null,
      nextFileName: string | null,
      markDirty: boolean,
      options?: {lastModified?: number | null; fromBackup?: boolean},
    ) => {
      cancelPendingAutosave();

      if (notebookRef.current && notebookRef.current.meta.id !== doc.meta.id) {
        await persistDraftSafely(
          notebookRef.current,
          fileNameRef.current,
          isDirtyRef.current,
          true,
        );
      }

      // Reflow any page whose content exceeds the current 620x877 (30 x 27px = 810px) geometry
      // without dropping text or images.
      let normalizedDoc = doc;
      try {
        const schema = getSchema(createNotebookExtensions());
        let didReflow = false;
        const reflowedPages: NotebookPage[] = [];
        for (const pg of doc.pages) {
          const chunks = splitDocIntoA5Pages(
            pg.content,
            schema,
            doc.meta.pageSettings.showRedMargin,
          );
          if (chunks.length > 1) {
            didReflow = true;
            chunks.forEach((chunk, chunkIdx) => {
              reflowedPages.push({
                id: chunkIdx === 0 ? pg.id : createBlankPage().id,
                bookmarked: chunkIdx === 0 ? pg.bookmarked : false,
                content: chunk,
                images: chunkIdx === 0 ? pg.images : [],
                tables: chunkIdx === 0 ? (pg.tables ?? []) : [],
              });
            });
          } else {
            reflowedPages.push(pg);
          }
        }
        if (didReflow) {
          normalizedDoc = {
            ...doc,
            pages: reflowedPages,
          };
        }
      } catch {
        // Fallback safely to original document if offscreen measurement is unavailable
      }

      const nextLastModified = options?.lastModified ?? null;
      const fromBackup = Boolean(options?.fromBackup);

      docRevisionRef.current += 1;
      replaceAssetStore(nextAssets);
      history.resetHistory();
      setNotebook(normalizedDoc);
      notebookRef.current = normalizedDoc;
      setCurrentPageIndex(0);
      currentPageIndexRef.current = 0;
      setActiveEditor(null);
      setSelectedImage(null);
      setActiveTableCell(null);
      setSelectedTable(null);
      setFileHandle(nextHandle);
      fileHandleRef.current = nextHandle;
      setFileName(nextFileName);
      fileNameRef.current = nextFileName;
      lastKnownFileModifiedRef.current = nextLastModified;
      needsOverwriteConfirmFromBackupRef.current = fromBackup;
      setOverwriteModal(null);
      setIsDirty(markDirty);
      isDirtyRef.current = markDirty;
      setRevealedIds(new Set());
      presetMarksRef.current = null;
      setSearchOpen(false);
      setSearchQuery('');
      setSearchActiveIndex(0);
      setShowExportPdfModal(false);
      setPrintJob(null);
      clearPageFlip();
      setSyncNonce((n) => n + 1);
      if (normalizedDoc.pages[0]) {
        setPendingFocus({pageId: normalizedDoc.pages[0].id, position: 'start'});
      }

      if (nextHandle && !fromBackup) {
        void saveFileHandleForNotebook(
          normalizedDoc.meta.id,
          nextHandle,
          nextFileName || nextHandle.name,
          nextLastModified,
        );
      }

      await persistDraftSafely(normalizedDoc, nextFileName, markDirty, false);
    },
    [cancelPendingAutosave, clearPageFlip, history, persistDraftSafely, replaceAssetStore],
  );

  useEffect(() => {
    registerFileLaunchConsumer(
      (result) => {
        void loadNotebook(
          result.document,
          result.assets,
          result.fileHandle,
          result.fileName,
          false,
          {lastModified: result.lastModified, fromBackup: false},
        );
        showToast(`Đã mở tệp ${result.fileName}`);
      },
      (errMsg) => showToast(errMsg),
    );
    if (initialLaunchFileRef.current) {
      const pending = initialLaunchFileRef.current;
      initialLaunchFileRef.current = null;
      void loadNotebook(
        pending.document,
        pending.assets,
        pending.fileHandle,
        pending.fileName,
        false,
        {lastModified: pending.lastModified, fromBackup: false},
      );
    }
  }, [loadNotebook, showToast]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    if (notebook) {
      document.title = `${isDirty ? '* ' : ''}${notebook.meta.name} — Vở Ghi Chép`;
    } else {
      document.title = 'Vở Ghi Chép';
    }
  }, [notebook, isDirty]);

  const handleActivatePage = useCallback((pageIndex: number, ed: Editor) => {
    setCurrentPageIndex(pageIndex);
    currentPageIndexRef.current = pageIndex;
    setActiveEditor(ed);
    setSelectionTick((t) => t + 1);
  }, []);

  const handleSelectionTick = useCallback(() => {
    setSelectionTick((t) => t + 1);
  }, []);

  const handleConsumeFocus = useCallback(() => {
    setPendingFocus(null);
  }, []);

  const handleSelectImage = useCallback((pageId: string, imageId: string | null) => {
    if (!imageId) {
      setSelectedImage((prev) => (prev && prev.pageId === pageId ? null : prev));
      return;
    }
    setActiveTableCell(null);
    setSelectedTable(null);
    setSelectedImage({pageId, imageId});
  }, []);

  const handleFocusTableCell = useCallback((target: ActiveTableCellTarget | null) => {
    setActiveTableCell(target);
    if (target) {
      setSelectedImage(null);
      setSelectedTable(null);
      const doc = notebookRef.current;
      if (doc) {
        const idx = doc.pages.findIndex((p) => p.id === target.pageId);
        if (idx !== -1) {
          setCurrentPageIndex(idx);
          currentPageIndexRef.current = idx;
        }
      }
    }
  }, []);

  const handleSelectTable = useCallback((target: SelectedTableTarget | null) => {
    setSelectedTable(target);
    if (target) {
      setSelectedImage(null);
      setActiveTableCell(null);
      const doc = notebookRef.current;
      if (doc) {
        const idx = doc.pages.findIndex((p) => p.id === target.pageId);
        if (idx !== -1) {
          setCurrentPageIndex(idx);
          currentPageIndexRef.current = idx;
        }
      }
    }
  }, []);

  const handleInsertTable = useCallback(
    (rows: number, cols: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = currentPageIndexRef.current;
      const targetPage = current.pages[idx];
      if (!targetPage) return;

      const existing = targetPage.tables ?? [];
      if (existing.length >= 20) {
        showToast('Mỗi trang chỉ hỗ trợ tối đa 20 bảng.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const newTable = createNewTable(rows, cols);
      // Slight cascade offset when inserting multiple tables on the same page
      if (existing.length > 0) {
        const tableH = newTable.rows.length * A5_LINE_HEIGHT_PX;
        const totalW = newTable.colWidths.reduce((s, w) => s + w, 0);
        const offsetSteps = existing.length % 5;
        const maxX = Math.max(
          TABLE_SIDE_PAD_PX,
          A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - totalW,
        );
        const maxY = Math.max(
          0,
          Math.floor((A5_CONTENT_HEIGHT_PX - tableH) / A5_LINE_HEIGHT_PX) *
            A5_LINE_HEIGHT_PX,
        );
        newTable.x = Math.min(maxX, newTable.x + offsetSteps * 14);
        newTable.y = Math.min(maxY, newTable.y + offsetSteps * A5_LINE_HEIGHT_PX);
      }

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...targetPage,
        tables: [...existing, newTable],
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSelectedImage(null);
      setActiveTableCell({
        pageId: targetPage.id,
        tableId: newTable.id,
        rowIndex: 0,
        colIndex: 0,
        focusEdge: 'start',
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleUpdateTableGeometry = useCallback(
    (
      pageId: string,
      tableId: string,
      next: {x: number; y: number; colWidths: number[]},
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      if (!tables.some((t) => t.id === tableId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        tables: tables.map((t) =>
          t.id === tableId
            ? {...t, x: next.x, y: next.y, colWidths: next.colWidths}
            : t,
        ),
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleUpdateTableCellContent = useCallback(
    (
      pageId: string,
      tableId: string,
      rowIndex: number,
      colIndex: number,
      content: JSONContent,
      coalesceKey?: string,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      const tIdx = tables.findIndex((t) => t.id === tableId);
      if (tIdx === -1) return;
      const table = tables[tIdx];
      if (!table.rows[rowIndex]?.[colIndex]) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap, coalesceKey);

      const nextRows = table.rows.map((row, r) =>
        r === rowIndex
          ? row.map((cell, c) => (c === colIndex ? {...cell, content} : cell))
          : row,
      );
      const nextTables = tables.slice();
      nextTables[tIdx] = {...table, rows: nextRows};

      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], tables: nextTables};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleInsertTableRow = useCallback(
    (
      pageId: string,
      tableId: string,
      atIndex: number,
      currentTableHeight: number,
      focusInsertedFirstCell = false,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      const tIdx = tables.findIndex((t) => t.id === tableId);
      if (tIdx === -1) return;
      const table = tables[tIdx];

      if (table.rows.length >= 30) {
        showToast('Bảng đã đạt số hàng tối đa của trang (30 hàng).');
        return;
      }

      const nextHeight = currentTableHeight + A5_LINE_HEIGHT_PX;
      if (nextHeight > A5_CONTENT_HEIGHT_PX) {
        showToast('Bảng đã đạt chiều cao tối đa của trang (30 dòng).');
        return;
      }

      const maxY = Math.max(
        0,
        Math.floor((A5_CONTENT_HEIGHT_PX - nextHeight) / A5_LINE_HEIGHT_PX) *
          A5_LINE_HEIGHT_PX,
      );
      const nextY = Math.min(table.y, maxY);

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const safeInsertAt = Math.max(0, Math.min(table.rows.length, atIndex));
      const newRow = table.colWidths.map(() => createEmptyCell());
      const nextRows = table.rows.slice();
      nextRows.splice(safeInsertAt, 0, newRow);

      const nextTables = tables.slice();
      nextTables[tIdx] = {...table, y: nextY, rows: nextRows};
      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], tables: nextTables};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      if (focusInsertedFirstCell) {
        setActiveTableCell({
          pageId,
          tableId,
          rowIndex: safeInsertAt,
          colIndex: 0,
          focusEdge: 'start',
        });
      }
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleTabAppendTableRow = useCallback(
    (pageId: string, tableId: string, currentTableHeight: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const page = current.pages.find((p) => p.id === pageId);
      const table = page?.tables?.find((t) => t.id === tableId);
      if (!table) return;
      handleInsertTableRow(pageId, tableId, table.rows.length, currentTableHeight, true);
    },
    [handleInsertTableRow],
  );

  const handleInsertTableCol = useCallback(
    (pageId: string, tableId: string, atIndex: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      const tIdx = tables.findIndex((t) => t.id === tableId);
      if (tIdx === -1) return;
      const table = tables[tIdx];

      if (table.colWidths.length >= 12) {
        showToast('Bảng đã đạt số cột tối đa (12 cột).');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const safeInsertAt = Math.max(0, Math.min(table.colWidths.length, atIndex));
      const newColW = 100;
      const nextColWidths = table.colWidths.slice();
      nextColWidths.splice(safeInsertAt, 0, newColW);

      let totalW = nextColWidths.reduce((s, w) => s + w, 0);
      if (totalW > TABLE_MAX_WIDTH_PX) {
        const scale = TABLE_MAX_WIDTH_PX / totalW;
        for (let i = 0; i < nextColWidths.length; i += 1) {
          nextColWidths[i] = Math.max(
            TABLE_MIN_COL_WIDTH_PX,
            Math.floor(nextColWidths[i] * scale),
          );
        }
        // Trim any residual overflow from rounding down to min width
        let residual = nextColWidths.reduce((s, w) => s + w, 0) - TABLE_MAX_WIDTH_PX;
        for (let i = nextColWidths.length - 1; i >= 0 && residual > 0; i -= 1) {
          const reducible = nextColWidths[i] - TABLE_MIN_COL_WIDTH_PX;
          if (reducible > 0) {
            const take = Math.min(reducible, residual);
            nextColWidths[i] -= take;
            residual -= take;
          }
        }
        totalW = nextColWidths.reduce((s, w) => s + w, 0);
      }

      const maxX = Math.max(
        TABLE_SIDE_PAD_PX,
        A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - totalW,
      );
      const nextX = Math.max(TABLE_SIDE_PAD_PX, Math.min(maxX, table.x));

      const nextRows = table.rows.map((row) => {
        const copy = row.slice();
        copy.splice(safeInsertAt, 0, createEmptyCell());
        return copy;
      });

      const nextTables = tables.slice();
      nextTables[tIdx] = {
        ...table,
        x: nextX,
        colWidths: nextColWidths,
        rows: nextRows,
      };
      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], tables: nextTables};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleDeleteTableRow = useCallback(
    (pageId: string, tableId: string, rowIndex: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      const tIdx = tables.findIndex((t) => t.id === tableId);
      if (tIdx === -1) return;
      const table = tables[tIdx];
      if (table.rows.length <= 1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextRows = table.rows.filter((_, r) => r !== rowIndex);
      const nextTables = tables.slice();
      nextTables[tIdx] = {...table, rows: nextRows};
      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], tables: nextTables};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setActiveTableCell((prev) => {
        if (!prev || prev.pageId !== pageId || prev.tableId !== tableId) return prev;
        const safeRow = Math.min(nextRows.length - 1, prev.rowIndex);
        return {...prev, rowIndex: safeRow};
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleDeleteTableCol = useCallback(
    (pageId: string, tableId: string, colIndex: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      const tIdx = tables.findIndex((t) => t.id === tableId);
      if (tIdx === -1) return;
      const table = tables[tIdx];
      if (table.colWidths.length <= 1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextColWidths = table.colWidths.filter((_, c) => c !== colIndex);
      const nextRows = table.rows.map((row) => row.filter((_, c) => c !== colIndex));
      const nextTables = tables.slice();
      nextTables[tIdx] = {...table, colWidths: nextColWidths, rows: nextRows};
      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], tables: nextTables};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setActiveTableCell((prev) => {
        if (!prev || prev.pageId !== pageId || prev.tableId !== tableId) return prev;
        const safeCol = Math.min(nextColWidths.length - 1, prev.colIndex);
        return {...prev, colIndex: safeCol};
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleDeleteTable = useCallback(
    (pageId: string, tableId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const tables = current.pages[idx].tables ?? [];
      if (!tables.some((t) => t.id === tableId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        tables: tables.filter((t) => t.id !== tableId),
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setActiveTableCell((prev) =>
        prev && prev.pageId === pageId && prev.tableId === tableId ? null : prev,
      );
      setSelectedTable((prev) =>
        prev && prev.pageId === pageId && prev.tableId === tableId ? null : prev,
      );
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast('Đã xóa bảng. Nhấn Ctrl+Z để hoàn tác.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  // Insert one or more images (toolbar button, drag-and-drop, or Ctrl+V paste)
  const handleInsertImageFiles = useCallback(
    async (pageId: string, files: File[], dropRatio?: {x: number; y: number}) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const addedPlacements: NotebookPageImage[] = [];
      let dedupedCount = 0;

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        try {
          const processed = await processImageFile(file);
          if (assetStoreRef.current.has(processed.id)) {
            dedupedCount += 1;
          } else {
            assetStoreRef.current.set(processed.id, processed);
          }

          const offsetRatio = dropRatio
            ? {
                x: Math.min(0.92, dropRatio.x + i * 0.03),
                y: Math.min(0.92, dropRatio.y + i * 0.03),
              }
            : files.length > 1
              ? {x: 0.48 + i * 0.03, y: 0.36 + i * 0.03}
              : undefined;

          addedPlacements.push(createInitialImagePlacement(processed, offsetRatio));
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Không thể chèn tệp ảnh đã chọn.',
          );
        }
      }

      if (addedPlacements.length === 0) return;

      const latest = notebookRef.current;
      if (!latest) return;
      const latestIdx = latest.pages.findIndex((p) => p.id === pageId);
      if (latestIdx === -1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = latest.pages.slice();
      const targetPage = nextPages[latestIdx];
      nextPages[latestIdx] = {
        ...targetPage,
        images: [...(targetPage.images ?? []), ...addedPlacements],
      };

      const nextDoc: NotebookDocument = {
        ...latest,
        meta: {...latest.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setAssetUrlVersion((v) => v + 1);
      setSelectedImage({
        pageId,
        imageId: addedPlacements[addedPlacements.length - 1].id,
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);

      if (dedupedCount > 0 && addedPlacements.length === 1) {
        showToast('Đã chèn ảnh (tự dùng lại bản đã lưu để không trùng).');
      }
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleUpdateImageGeometry = useCallback(
    (
      pageId: string,
      imageId: string,
      next: Pick<NotebookPageImage, 'x' | 'y' | 'width' | 'height'>,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const imgs = current.pages[idx].images ?? [];
      if (!imgs.some((img) => img.id === imageId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        images: imgs.map((img) => (img.id === imageId ? {...img, ...next} : img)),
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleToggleImageLayer = useCallback(
    (pageId: string, imageId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const imgs = current.pages[idx].images ?? [];
      if (!imgs.some((img) => img.id === imageId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        images: imgs.map((img) =>
          img.id === imageId
            ? {...img, layer: img.layer === 'above' ? 'below' : 'above'}
            : img,
        ),
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleDeleteImage = useCallback(
    (pageId: string, imageId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const imgs = current.pages[idx].images ?? [];
      if (!imgs.some((img) => img.id === imageId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        images: imgs.filter((img) => img.id !== imageId),
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSelectedImage((prev) =>
        prev && prev.pageId === pageId && prev.imageId === imageId ? null : prev,
      );
      setIsDirty(true);
      isDirtyRef.current = true;
      // Keep binary blob in `assetStoreRef` during session so Ctrl+Z restores it immediately;
      // saving to .ntb & IndexedDB GC automatically excludes unreferenced blobs.
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handlePageContentChange = useCallback(
    (pageId: string, content: JSONContent, coalesceKey?: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap, coalesceKey);

      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], content};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handlePageOverflow = useCallback(
    (
      pageId: string,
      chunks: JSONContent[],
      moveCursorToNext: boolean,
      isPaste: boolean,
    ) => {
      const current = notebookRef.current;
      if (!current || chunks.length < 2) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], content: chunks[0]};

      const overflowChunks = chunks.slice(1);
      let targetPageIndex = idx;
      let targetPageId = pageId;
      let focusPos: PendingFocusTarget['position'] = 'end';

      if (
        !isPaste &&
        overflowChunks.length === 1 &&
        idx + 1 < nextPages.length &&
        isPageEmpty(
          nextPages[idx + 1].content,
          nextPages[idx + 1].images,
          nextPages[idx + 1].tables,
        )
      ) {
        nextPages[idx + 1] = {
          ...nextPages[idx + 1],
          content: overflowChunks[0],
        };
        targetPageIndex = idx + 1;
        targetPageId = nextPages[idx + 1].id;
        focusPos = isPageEmpty(overflowChunks[0]) ? 'start' : 'end';
      } else {
        const insertedPages: NotebookPage[] = overflowChunks.map((chunk) => ({
          ...createBlankPage(),
          content: chunk,
        }));
        nextPages.splice(idx + 1, 0, ...insertedPages);

        if (isPaste) {
          targetPageIndex = idx + insertedPages.length;
          targetPageId = insertedPages[insertedPages.length - 1].id;
          focusPos = 'end';
        } else if (moveCursorToNext) {
          targetPageIndex = idx + 1;
          targetPageId = insertedPages[0].id;
          focusPos = isPageEmpty(overflowChunks[0]) ? 'start' : 'end';
        }
      }

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      setSyncNonce((n) => n + 1);

      if (moveCursorToNext || isPaste) {
        setCurrentPageIndex(targetPageIndex);
        currentPageIndexRef.current = targetPageIndex;
        setPendingFocus({pageId: targetPageId, position: focusPos});
      }

      if (isPaste && overflowChunks.length >= 1) {
        showToast(
          `Đã tự động chia nội dung dán sang ${overflowChunks.length} trang mới.`,
        );
      }

      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const applyHistorySnapshot = useCallback(
    (snapshot: NotebookHistorySnapshot) => {
      const current = notebookRef.current;
      if (!current) return;

      const safeIdx = Math.max(0, Math.min(snapshot.pages.length - 1, snapshot.activePageIndex));
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {
          ...current.meta,
          name: snapshot.notebookName,
          updatedAt: new Date().toISOString(),
        },
        pages: snapshot.pages,
      };

      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setCurrentPageIndex(safeIdx);
      currentPageIndexRef.current = safeIdx;
      setSelectedImage(null);
      setActiveTableCell(null);
      setSelectedTable(null);
      setIsDirty(true);
      isDirtyRef.current = true;
      setSyncNonce((n) => n + 1);

      const targetPage = snapshot.pages[safeIdx];
      if (targetPage) {
        setPendingFocus({pageId: targetPage.id, position: 'end'});
      }

      scheduleAutosave(nextDoc, true);
    },
    [scheduleAutosave],
  );

  const handleUndo = useCallback(() => {
    const snap = captureSnapshot();
    if (!snap) return;
    const prev = history.undo(snap);
    if (prev) applyHistorySnapshot(prev);
  }, [applyHistorySnapshot, captureSnapshot, history]);

  const handleRedo = useCallback(() => {
    const snap = captureSnapshot();
    if (!snap) return;
    const next = history.redo(snap);
    if (next) applyHistorySnapshot(next);
  }, [applyHistorySnapshot, captureSnapshot, history]);

  const handleSave = useCallback(
    async (
      forceSaveAs = false,
      saveOptions?: {
        skipOverwriteCheck?: boolean;
        pendingActionAfterSave?: PendingAction;
      },
    ): Promise<boolean> => {
      const current = notebookRef.current;
      if (!current) return false;

      const savedNotebookId = current.meta.id;
      const savedRevision = docRevisionRef.current;
      const toSave: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
      };

      try {
        const result = await saveNtbFile(
          toSave,
          assetStoreRef.current,
          fileHandleRef.current,
          fileNameRef.current,
          {
            forceSaveAs,
            lastKnownModified: lastKnownFileModifiedRef.current,
            requireBackupConfirm: needsOverwriteConfirmFromBackupRef.current,
            skipOverwriteCheck: saveOptions?.skipOverwriteCheck,
          },
        );

        if (result.conflict) {
          setOverwriteModal({
            reason: result.conflict,
            fileName: result.fileName,
            diskLastModified: result.diskLastModified ?? null,
            continueAction: saveOptions?.pendingActionAfterSave ?? null,
          });
          return false;
        }

        if (!result.saved) {
          if (result.errorMessage) {
            showToast(result.errorMessage);
          }
          return false;
        }

        const latestDoc = notebookRef.current;
        if (result.fileHandle) {
          void saveFileHandleForNotebook(
            savedNotebookId,
            result.fileHandle,
            result.fileName,
            result.lastModified,
          );
        }

        if (!latestDoc || latestDoc.meta.id !== savedNotebookId) {
          showToast(
            result.usedFallbackDownload
              ? `${result.fallbackReason ?? 'Trình duyệt không hỗ trợ ghi thẳng tệp'}. Đã tải xuống "${result.fileName}".`
              : `Đã lưu tệp ${result.fileName}`,
          );
          return false;
        }

        // Always cancel any pending autosave timer so it cannot overwrite the post-save state
        cancelPendingAutosave();

        const changedDuringSave = docRevisionRef.current !== savedRevision;

        setFileHandle(result.fileHandle);
        fileHandleRef.current = result.fileHandle;
        setFileName(result.fileName);
        fileNameRef.current = result.fileName;
        lastKnownFileModifiedRef.current = result.lastModified;
        needsOverwriteConfirmFromBackupRef.current = false;

        if (changedDuringSave) {
          // Preserve newer edits and stay "Chưa lưu vào tệp"
          setIsDirty(true);
          isDirtyRef.current = true;

          const autosaved = await persistDraftSafely(
            latestDoc,
            result.fileName,
            true,
            false,
            true,
          );
          showToast(
            autosaved
              ? `Đã lưu bản trước vào ${result.fileName}. Vở có thay đổi mới chưa lưu vào tệp.`
              : `Đã lưu bản trước vào ${result.fileName}. Vở có thay đổi mới và tự lưu thất bại.`,
          );
          return false;
        }

        setNotebook(toSave);
        notebookRef.current = toSave;
        setIsDirty(false);
        isDirtyRef.current = false;

        const autosaved = await persistDraftSafely(
          toSave,
          result.fileName,
          false,
          true,
          true,
        );

        if (result.usedFallbackDownload) {
          const reasonPrefix =
            result.fallbackReason ?? 'Trình duyệt không hỗ trợ ghi thẳng tệp';
          showToast(
            autosaved
              ? `${reasonPrefix}. Đã tải xuống "${result.fileName}".`
              : `${reasonPrefix}. Đã tải xuống "${result.fileName}", nhưng tự lưu thất bại.`,
          );
        } else {
          showToast(
            autosaved
              ? `Đã lưu tệp ${result.fileName}`
              : `Đã lưu tệp ${result.fileName}, nhưng tự lưu thất bại.`,
          );
        }
        return true;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Không thể lưu tệp .ntb. Vui lòng thử lại.',
        );
        return false;
      }
    },
    [cancelPendingAutosave, persistDraftSafely, showToast],
  );

  const performOpenFile = useCallback(async () => {
    try {
      const result = await openNtbFile();
      if (!result) return;
      await loadNotebook(
        result.document,
        result.assets,
        result.fileHandle,
        result.fileName,
        false,
        {lastModified: result.lastModified, fromBackup: false},
      );
      showToast(
        `Đã mở "${result.document.meta.name}" (${result.document.pages.length} trang)`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể mở tệp .ntb.');
    }
  }, [loadNotebook, showToast]);

  const requestAction = useCallback(
    (action: Exclude<PendingAction, null>) => {
      if (notebookRef.current && isDirtyRef.current) {
        setPendingAction(action);
        return;
      }
      if (action === 'home') {
        cancelPendingAutosave();
        docRevisionRef.current += 1;
        replaceAssetStore(new Map());
        setNotebook(null);
        notebookRef.current = null;
        setActiveEditor(null);
        setSelectedImage(null);
        setActiveTableCell(null);
        setSelectedTable(null);
        setOverwriteModal(null);
        setFileHandle(null);
        fileHandleRef.current = null;
        setFileName(null);
        fileNameRef.current = null;
        lastKnownFileModifiedRef.current = null;
        needsOverwriteConfirmFromBackupRef.current = false;
        setIsDirty(false);
        isDirtyRef.current = false;
        setAutosaveFailed(false);
        history.resetHistory();
        void refreshDrafts();
      } else if (action === 'new') {
        setShowNewModal(true);
      } else if (action === 'open') {
        void performOpenFile();
      }
    },
    [cancelPendingAutosave, history, performOpenFile, refreshDrafts, replaceAssetStore],
  );

  const executePendingAction = useCallback(
    (action: PendingAction) => {
      setPendingAction(null);
      if (action === 'home') {
        cancelPendingAutosave();
        docRevisionRef.current += 1;
        replaceAssetStore(new Map());
        setNotebook(null);
        notebookRef.current = null;
        setActiveEditor(null);
        setSelectedImage(null);
        setActiveTableCell(null);
        setSelectedTable(null);
        setOverwriteModal(null);
        setFileHandle(null);
        fileHandleRef.current = null;
        setFileName(null);
        fileNameRef.current = null;
        lastKnownFileModifiedRef.current = null;
        needsOverwriteConfirmFromBackupRef.current = false;
        setIsDirty(false);
        isDirtyRef.current = false;
        setAutosaveFailed(false);
        presetMarksRef.current = null;
        setSearchOpen(false);
        setSearchQuery('');
        setSearchActiveIndex(0);
        setShowExportPdfModal(false);
        setPrintJob(null);
        clearPageFlip();
        history.resetHistory();
        void refreshDrafts();
      } else if (action === 'new') {
        setShowNewModal(true);
      } else if (action === 'open') {
        void performOpenFile();
      }
    },
    [cancelPendingAutosave, clearPageFlip, history, performOpenFile, refreshDrafts, replaceAssetStore],
  );

  const layoutMode: NotebookLayoutMode = notebook?.meta.pageSettings.layoutMode ?? 'single';

  const jumpToPage = useCallback(
    (index: number, focus = false, animate = true) => {
      const doc = notebookRef.current;
      if (!doc) return;
      const clamped = Math.max(0, Math.min(doc.pages.length - 1, index));
      const prev = currentPageIndexRef.current;
      if (animate && clamped !== prev) {
        triggerPageFlip(clamped > prev ? 'next' : 'prev');
      }
      setCurrentPageIndex(clamped);
      currentPageIndexRef.current = clamped;
      setSelectedImage(null);
      setActiveTableCell(null);
      setSelectedTable(null);
      if (focus) {
        setPendingFocus({pageId: doc.pages[clamped].id, position: 'start'});
      }
    },
    [triggerPageFlip],
  );

  const handlePrevPage = useCallback(() => {
    const doc = notebookRef.current;
    if (!doc) return;
    if (doc.meta.pageSettings.layoutMode === 'spread') {
      const spreadStart = Math.floor(currentPageIndexRef.current / 2) * 2;
      jumpToPage(Math.max(0, spreadStart - 2), true);
    } else {
      jumpToPage(currentPageIndexRef.current - 1, true);
    }
  }, [jumpToPage]);

  const handleNextPage = useCallback(() => {
    const doc = notebookRef.current;
    if (!doc) return;
    if (doc.meta.pageSettings.layoutMode === 'spread') {
      const spreadStart = Math.floor(currentPageIndexRef.current / 2) * 2;
      if (spreadStart + 2 < doc.pages.length) {
        jumpToPage(spreadStart + 2, true);
      }
    } else {
      jumpToPage(currentPageIndexRef.current + 1, true);
    }
  }, [jumpToPage]);

  const handleAddPage = useCallback(() => {
    const current = notebookRef.current;
    if (!current) return;
    const snap = captureSnapshot();
    if (snap) history.recordBeforeChange(snap);

    const newPage = createBlankPage();
    const insertAt = currentPageIndexRef.current + 1;
    const nextPages = current.pages.slice();
    nextPages.splice(insertAt, 0, newPage);

    const nextDoc: NotebookDocument = {
      ...current,
      meta: {...current.meta, updatedAt: new Date().toISOString()},
      pages: nextPages,
    };
    docRevisionRef.current += 1;
    notebookRef.current = nextDoc;
    setNotebook(nextDoc);
    setCurrentPageIndex(insertAt);
    currentPageIndexRef.current = insertAt;
    setSelectedImage(null);
    setActiveTableCell(null);
    setSelectedTable(null);
    setIsDirty(true);
    isDirtyRef.current = true;
    setPendingFocus({pageId: newPage.id, position: 'start'});
    scheduleAutosave(nextDoc, true);
  }, [captureSnapshot, history, scheduleAutosave]);

  const handleConfirmDeletePage = useCallback(() => {
    setShowDeletePageModal(false);
    const current = notebookRef.current;
    if (!current || current.pages.length <= 1) return;

    const snap = captureSnapshot();
    if (snap) history.recordBeforeChange(snap);

    const deleteIdx = currentPageIndexRef.current;
    const nextPages = current.pages.filter((_, i) => i !== deleteIdx);
    const nextIdx = Math.max(0, Math.min(nextPages.length - 1, deleteIdx));

    const nextDoc: NotebookDocument = {
      ...current,
      meta: {...current.meta, updatedAt: new Date().toISOString()},
      pages: nextPages,
    };
    docRevisionRef.current += 1;
    notebookRef.current = nextDoc;
    setNotebook(nextDoc);
    setCurrentPageIndex(nextIdx);
    currentPageIndexRef.current = nextIdx;
    setSelectedImage(null);
    setActiveTableCell(null);
    setSelectedTable(null);
    setIsDirty(true);
    isDirtyRef.current = true;
    setSyncNonce((n) => n + 1);
    setPendingFocus({pageId: nextPages[nextIdx].id, position: 'start'});
    scheduleAutosave(nextDoc, true);
    showToast(`Đã xóa trang ${deleteIdx + 1}.`);
  }, [captureSnapshot, history, scheduleAutosave, showToast]);

  const handleToggleBookmark = useCallback(
    (pageId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], bookmarked: !nextPages[idx].bookmarked};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleStepFontSize = useCallback(
    (delta: 1 | -1) => {
      if (!activeEditor || activeEditor.isDestroyed) return;
      const storedMarksList =
        activeEditor.state.selection.empty && activeEditor.state.storedMarks !== null
          ? activeEditor.state.storedMarks
          : null;
      const textStyleAttrs = storedMarksList
        ? (storedMarksList.find((m) => m.type.name === 'textStyle')?.attrs ?? {})
        : activeEditor.getAttributes('textStyle');
      const raw = typeof textStyleAttrs.fontSize === 'string' ? textStyleAttrs.fontSize : '';
      const match = raw.match(/(\d+)/);
      const current = match ? Number.parseInt(match[1], 10) : DEFAULT_FONT_SIZE;

      let next = current;
      if (delta === 1) {
        const bigger = FONT_SIZES.find((sz) => sz > current);
        next = bigger ?? FONT_SIZES[FONT_SIZES.length - 1];
      } else {
        const smaller = [...FONT_SIZES].reverse().find((sz) => sz < current);
        next = smaller ?? FONT_SIZES[0];
      }

      activeEditor
        .chain()
        .focus(undefined, {scrollIntoView: false})
        .setFontSize(`${next}px`)
        .run();
    },
    [activeEditor],
  );

  const handleToggleHighlight = useCallback(() => {
    if (!activeEditor || activeEditor.isDestroyed) return;
    if (activeEditor.isActive('highlight')) {
      activeEditor
        .chain()
        .focus(undefined, {scrollIntoView: false})
        .unsetHighlight()
        .run();
    } else {
      activeEditor
        .chain()
        .focus(undefined, {scrollIntoView: false})
        .setHighlight({color: lastHighlightColorRef.current})
        .run();
    }
  }, [activeEditor]);

  const handleZoomIn = useCallback(() => {
    const current = fitToScreen ? fitZoom : manualZoom;
    const next = Math.min(2, Math.round((current + 0.1) * 100) / 100);
    setFitToScreen(false);
    setManualZoom(next);
  }, [fitToScreen, fitZoom, manualZoom]);

  const handleZoomOut = useCallback(() => {
    const current = fitToScreen ? fitZoom : manualZoom;
    const next = Math.max(0.5, Math.round((current - 0.1) * 100) / 100);
    setFitToScreen(false);
    setManualZoom(next);
  }, [fitToScreen, fitZoom, manualZoom]);

  const handleSetZoomPreset = useCallback((scale: number) => {
    const clamped = Math.max(0.5, Math.min(2, scale));
    setFitToScreen(false);
    setManualZoom(clamped);
  }, []);

  const handleEnableFitToScreen = useCallback(() => {
    setFitToScreen(true);
  }, []);

  // Global keyboard shortcuts: Ctrl+S/O/Z/Y/F/Shift+>/Shift+</Shift+H, Alt+=/C/PageUp/PageDown, PageUp/PageDown, Delete
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (
        showNewModal ||
        showDeletePageModal ||
        showExportPdfModal ||
        showShortcutsModal ||
        mathModal.open ||
        pendingAction !== null ||
        overwriteModal !== null
      )
        return;

      const target = event.target as HTMLElement | null;
      const isInputFocused =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      // Alt+= opens Math formula editor
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === '=') {
        if (!notebookRef.current || !activeEditor) return;
        event.preventDefault();
        const sel = activeEditor.state.selection as {node?: any; from: number};
        if (
          sel.node &&
          (sel.node.type.name === 'mathInline' || sel.node.type.name === 'mathBlock')
        ) {
          setMathModal({
            open: true,
            editor: activeEditor,
            editPos: sel.from,
            initialLatex: String(sel.node.attrs.latex ?? ''),
            initialMode: sel.node.type.name === 'mathBlock' ? 'block' : 'inline',
          });
        } else {
          setMathModal({
            open: true,
            editor: activeEditor,
            editPos: null,
            initialLatex: '',
            initialMode: 'inline',
          });
        }
        return;
      }

      // Alt+C toggles redaction tape ("băng che")
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'c') {
        if (!notebookRef.current || !activeEditor || isInputFocused) return;
        event.preventDefault();
        const {from, to} = activeEditor.state.selection;
        if (from === to && !activeEditor.isActive('redaction')) {
          showToast('Hãy bôi đen đoạn chữ trước khi nhấn Alt+C để che.');
          return;
        }
        activeEditor.chain().focus().toggleRedaction().run();
        return;
      }

      // Alt+PageUp / Alt+PageDown jumps 10 pages backward / forward
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === 'PageUp') {
        const current = notebookRef.current;
        if (!current) return;
        event.preventDefault();
        const target = Math.max(0, currentPageIndexRef.current - 10);
        jumpToPage(target, true);
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === 'PageDown') {
        const current = notebookRef.current;
        if (!current) return;
        event.preventDefault();
        const target = Math.min(current.pages.length - 1, currentPageIndexRef.current + 10);
        jumpToPage(target, true);
        return;
      }

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      // Ctrl+Shift+> / Ctrl+Shift+< steps font size up / down
      if (
        notebookRef.current &&
        mod &&
        event.shiftKey &&
        !event.altKey &&
        !isInputFocused &&
        (event.key === '>' || event.code === 'Period')
      ) {
        event.preventDefault();
        handleStepFontSize(1);
        return;
      }

      if (
        notebookRef.current &&
        mod &&
        event.shiftKey &&
        !event.altKey &&
        !isInputFocused &&
        (event.key === '<' || event.code === 'Comma')
      ) {
        event.preventDefault();
        handleStepFontSize(-1);
        return;
      }

      // Ctrl+Shift+H toggles highlight using last selected color
      if (notebookRef.current && mod && event.shiftKey && !event.altKey && key === 'h') {
        if (isInputFocused) return;
        event.preventDefault();
        handleToggleHighlight();
        return;
      }

      // Ctrl+Plus / Ctrl+Minus / Ctrl+0 zoom shortcuts (skip when Alt is pressed so Alt+= math is untouched)
      if (
        notebookRef.current &&
        mod &&
        !event.altKey &&
        (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd')
      ) {
        event.preventDefault();
        handleZoomIn();
        return;
      }

      if (
        notebookRef.current &&
        mod &&
        !event.altKey &&
        (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract')
      ) {
        event.preventDefault();
        handleZoomOut();
        return;
      }

      if (
        notebookRef.current &&
        mod &&
        !event.altKey &&
        (event.key === '0' || event.code === 'Numpad0')
      ) {
        event.preventDefault();
        handleEnableFitToScreen();
        return;
      }

      if (mod && key === 's') {
        if (!notebookRef.current) return;
        event.preventDefault();
        void handleSave(event.shiftKey);
        return;
      }

      if (mod && key === 'o') {
        event.preventDefault();
        requestAction('open');
        return;
      }

      if (notebookRef.current && mod && key === 'f') {
        event.preventDefault();
        setSearchOpen(true);
        setSearchFocusNonce((n) => n + 1);
        return;
      }

      if (notebookRef.current && mod && key === 'z') {
        if (isInputFocused) return;
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (notebookRef.current && mod && key === 'y') {
        if (isInputFocused) return;
        event.preventDefault();
        handleRedo();
        return;
      }

      if (
        notebookRef.current &&
        selectedImageRef.current &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !isInputFocused &&
        !target?.isContentEditable
      ) {
        event.preventDefault();
        handleDeleteImage(
          selectedImageRef.current.pageId,
          selectedImageRef.current.imageId,
        );
        return;
      }

      if (
        notebookRef.current &&
        selectedTableRef.current &&
        !activeTableCellRef.current &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !isInputFocused &&
        !target?.isContentEditable
      ) {
        event.preventDefault();
        handleDeleteTable(
          selectedTableRef.current.pageId,
          selectedTableRef.current.tableId,
        );
        return;
      }

      if (notebookRef.current && event.key === 'Escape' && selectedImageRef.current) {
        setSelectedImage(null);
        return;
      }

      if (notebookRef.current && event.key === 'Escape' && selectedTableRef.current) {
        setSelectedTable(null);
        return;
      }

      if (notebookRef.current && event.key === 'PageUp') {
        event.preventDefault();
        handlePrevPage();
        return;
      }

      if (notebookRef.current && event.key === 'PageDown') {
        event.preventDefault();
        handleNextPage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeEditor,
    handleSave,
    handleUndo,
    handleRedo,
    handleDeleteImage,
    handleDeleteTable,
    handlePrevPage,
    handleNextPage,
    handleStepFontSize,
    handleToggleHighlight,
    handleZoomIn,
    handleZoomOut,
    handleEnableFitToScreen,
    jumpToPage,
    requestAction,
    showNewModal,
    showDeletePageModal,
    showExportPdfModal,
    showShortcutsModal,
    showToast,
    mathModal.open,
    pendingAction,
    overwriteModal,
  ]);

  // Allow Ctrl+V pasting an image onto the current page even when TipTap is blurred
  useEffect(() => {
    const handleGlobalPaste = (event: ClipboardEvent) => {
      const current = notebookRef.current;
      if (
        !current ||
        showNewModal ||
        showDeletePageModal ||
        showExportPdfModal ||
        showShortcutsModal ||
        mathModal.open ||
        pendingAction !== null ||
        overwriteModal !== null
      )
        return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      const imgFiles = extractImageFilesFromDataTransfer(event.clipboardData);
      if (imgFiles.length === 0) return;
      event.preventDefault();
      const targetPage = current.pages[currentPageIndexRef.current];
      if (targetPage) {
        void handleInsertImageFiles(targetPage.id, imgFiles);
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [
    handleInsertImageFiles,
    showNewModal,
    showDeletePageModal,
    showExportPdfModal,
    showShortcutsModal,
    mathModal.open,
    pendingAction,
    overwriteModal,
  ]);

  const handleCreateNotebook = useCallback(
    (name: string, coverColor: string) => {
      setShowNewModal(false);
      const doc = createNewNotebook(name, coverColor);
      void loadNotebook(doc, new Map(), null, null, true);
    },
    [loadNotebook],
  );

  const handleResumeDraft = useCallback(
    async (draft: StoredDraftRecord) => {
      const isBackup =
        draft.kind === 'backup' || draft.key === 'backup' || draft.key.startsWith('backup:');
      const neededIds = collectReferencedAssetIds(draft.document.pages);
      const [loadedAssets, storedHandle] = await Promise.all([
        loadAssetsFromDb(neededIds),
        loadFileHandleForNotebook(draft.document.meta.id),
      ]);
      await loadNotebook(
        draft.document,
        loadedAssets,
        storedHandle?.handle ?? null,
        storedHandle?.fileName || draft.fileName,
        isBackup ? true : draft.isDirtyFromFile,
        {
          lastModified: storedHandle?.lastKnownModified ?? null,
          fromBackup: isBackup,
        },
      );
      showToast(
        isBackup
          ? storedHandle
            ? 'Đã khôi phục từ bản dự phòng. Sẽ hỏi trước khi ghi đè tệp gốc.'
            : 'Đã khôi phục từ bản dự phòng'
          : `Đã mở lại "${draft.document.meta.name}"`,
      );
    },
    [loadNotebook, showToast],
  );

  const updateMeta = useCallback(
    (
      updater: (current: NotebookDocument['meta']) => NotebookDocument['meta'],
      recordUndo = false,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      if (recordUndo) {
        const snap = captureSnapshot();
        if (snap) history.recordBeforeChange(snap);
      }
      const next: NotebookDocument = {
        ...current,
        meta: {
          ...updater(current.meta),
          updatedAt: new Date().toISOString(),
        },
      };
      docRevisionRef.current += 1;
      setNotebook(next);
      notebookRef.current = next;
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(next, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleToggleRedMargin = useCallback(() => {
    updateMeta((meta) => ({
      ...meta,
      pageSettings: {
        ...meta.pageSettings,
        showRedMargin: !meta.pageSettings.showRedMargin,
      },
    }));
  }, [updateMeta]);

  const handleChangeLayoutMode = useCallback(
    (mode: NotebookLayoutMode) => {
      updateMeta((meta) => ({
        ...meta,
        pageSettings: {
          ...meta.pageSettings,
          layoutMode: mode,
        },
      }));
    },
    [updateMeta],
  );

  const handleRenameNotebook = useCallback(
    (newName: string) => {
      updateMeta((meta) => ({...meta, name: newName}), true);
    },
    [updateMeta],
  );

  const searchSchema = useMemo(() => getSchema(createNotebookExtensions()), []);

  const searchMatches = useMemo(() => {
    if (!notebook || !searchOpen || !searchQuery) return [];
    return findAllMatchesInNotebook(notebook.pages, searchQuery, searchSchema);
  }, [notebook, searchOpen, searchQuery, searchSchema]);

  const safeSearchIndex =
    searchMatches.length === 0 ? 0 : searchActiveIndex % searchMatches.length;
  const activeSearchMatch =
    searchOpen && searchMatches.length > 0 ? searchMatches[safeSearchIndex] : null;

  // Keep active index in range when matches change
  useEffect(() => {
    if (searchActiveIndex >= searchMatches.length && searchMatches.length > 0) {
      setSearchActiveIndex(0);
    }
  }, [searchActiveIndex, searchMatches.length]);

  const handleSearchQueryChange = useCallback(
    (next: string) => {
      setSearchQuery(next);
      setSearchActiveIndex(0);
      if (notebook && next) {
        const matches = findAllMatchesInNotebook(notebook.pages, next, searchSchema);
        if (matches.length > 0) {
          jumpToPage(matches[0].pageIndex, false);
        }
      }
    },
    [notebook, searchSchema, jumpToPage],
  );

  const handleSearchPrev = useCallback(() => {
    if (searchMatches.length === 0) return;
    const nextIdx = (safeSearchIndex - 1 + searchMatches.length) % searchMatches.length;
    setSearchActiveIndex(nextIdx);
    jumpToPage(searchMatches[nextIdx].pageIndex, false);
  }, [searchMatches, safeSearchIndex, jumpToPage]);

  const handleSearchNext = useCallback(() => {
    if (searchMatches.length === 0) return;
    const nextIdx = (safeSearchIndex + 1) % searchMatches.length;
    setSearchActiveIndex(nextIdx);
    jumpToPage(searchMatches[nextIdx].pageIndex, false);
  }, [searchMatches, safeSearchIndex, jumpToPage]);

  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setSearchActiveIndex(0);
  }, []);

  const visibleEntries = useMemo(() => {
    if (!notebook) return [];
    const safeIdx = Math.max(0, Math.min(notebook.pages.length - 1, currentPageIndex));
    if (layoutMode === 'spread') {
      const leftIdx = Math.floor(safeIdx / 2) * 2;
      const items: Array<{page: NotebookPage; index: number; pos: 'left' | 'right'}> = [
        {page: notebook.pages[leftIdx], index: leftIdx, pos: 'left'},
      ];
      if (leftIdx + 1 < notebook.pages.length) {
        items.push({
          page: notebook.pages[leftIdx + 1],
          index: leftIdx + 1,
          pos: 'right',
        });
      }
      return items;
    }
    return [{page: notebook.pages[safeIdx], index: safeIdx, pos: 'single' as const}];
  }, [notebook, currentPageIndex, layoutMode]);

  const visibleRedactionIds = useMemo(
    () => collectRedactionIds(visibleEntries.map((item) => item.page)),
    [visibleEntries],
  );

  const allRedactionsRevealed =
    visibleRedactionIds.length > 0 &&
    visibleRedactionIds.every((id) => revealedIds.has(id));

  const handleToggleRedactionId = useCallback((id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleAllRedactions = useCallback(() => {
    if (allRedactionsRevealed) {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleRedactionIds) next.delete(id);
        return next;
      });
    } else {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleRedactionIds) next.add(id);
        return next;
      });
    }
  }, [allRedactionsRevealed, visibleRedactionIds]);

  const handleOpenInsertMath = useCallback(
    (mode: 'inline' | 'block') => {
      if (!activeEditor) {
        showToast('Hãy bấm vào một trang vở trước khi chèn công thức.');
        return;
      }
      setMathModal({
        open: true,
        editor: activeEditor,
        editPos: null,
        initialLatex: '',
        initialMode: mode,
      });
    },
    [activeEditor, showToast],
  );

  const handleEditMath = useCallback(
    (_pageId: string, ed: Editor, detail: MathEditEventDetail) => {
      setMathModal({
        open: true,
        editor: ed,
        editPos: detail.pos,
        initialLatex: detail.latex,
        initialMode: detail.mode,
      });
    },
    [],
  );

  const handleSaveMath = useCallback(
    (latex: string, mode: 'inline' | 'block') => {
      const targetEditor = mathModal.editor ?? activeEditor;
      const editPos = mathModal.editPos;
      setMathModal((prev) => ({...prev, open: false}));
      if (!targetEditor || targetEditor.isDestroyed) return;

      const nodeJson: JSONContent =
        mode === 'block'
          ? {type: 'mathBlock', attrs: {latex}}
          : {type: 'mathInline', attrs: {latex}};

      if (typeof editPos === 'number') {
        const existingNode = targetEditor.state.doc.nodeAt(editPos);
        if (existingNode) {
          targetEditor
            .chain()
            .focus()
            .insertContentAt({from: editPos, to: editPos + existingNode.nodeSize}, nodeJson)
            .run();
          return;
        }
      }

      targetEditor.chain().focus().insertContent(nodeJson).run();
    },
    [activeEditor, mathModal.editor, mathModal.editPos],
  );

  const handleDeleteMath = useCallback(() => {
    const targetEditor = mathModal.editor ?? activeEditor;
    const editPos = mathModal.editPos;
    setMathModal((prev) => ({...prev, open: false}));
    if (!targetEditor || targetEditor.isDestroyed || typeof editPos !== 'number') return;
    const existingNode = targetEditor.state.doc.nodeAt(editPos);
    if (!existingNode) return;
    targetEditor
      .chain()
      .focus()
      .deleteRange({from: editPos, to: editPos + existingNode.nodeSize})
      .run();
  }, [activeEditor, mathModal.editor, mathModal.editPos]);

  const handleInsertCodeBlock = useCallback(() => {
    if (!activeEditor) {
      showToast('Hãy bấm vào một trang vở trước khi chèn khối code.');
      return;
    }
    activeEditor
      .chain()
      .focus()
      .insertContent({
        type: 'codeBlock',
        attrs: {language: 'javascript'},
      })
      .run();
  }, [activeEditor, showToast]);

  const handleToggleRedactionMark = useCallback(() => {
    if (!activeEditor) return;
    const {from, to} = activeEditor.state.selection;
    if (from === to && !activeEditor.isActive('redaction')) {
      showToast('Hãy bôi đen đoạn chữ trước khi bấm Che.');
      return;
    }
    activeEditor.chain().focus().toggleRedaction().run();
  }, [activeEditor, showToast]);

  const currentPageObj = notebook?.pages[currentPageIndex] ?? null;

  return (
    <>
      {!notebook ? (
        <StartScreen
          draftGroups={draftGroups}
          isInstalled={isInstalled}
          isInstallable={isInstallable}
          hasUpdate={hasUpdate}
          onInstall={() => {
            void install();
          }}
          onShowInstallGuide={() => setShowInstallGuide(true)}
          onApplyUpdate={applyUpdate}
          onOpenNewModal={() => setShowNewModal(true)}
          onOpenFile={() => void performOpenFile()}
          onResumeDraft={(draft) => void handleResumeDraft(draft)}
        />
      ) : (
        <div className="flex h-full flex-col bg-[var(--desk-bg)]">
          <Toolbar
            editor={activeEditor}
            notebookName={notebook.meta.name}
            coverColor={notebook.meta.coverColor}
            fileName={fileName}
            isDirty={isDirty}
            autosaveFailed={autosaveFailed}
            pages={notebook.pages}
            currentPageIndex={currentPageIndex}
            currentPageBookmarked={Boolean(currentPageObj?.bookmarked)}
            layoutMode={layoutMode}
            showRedMargin={notebook.meta.pageSettings.showRedMargin}
            pageFlipEnabled={pageFlip.enabled}
            pageFlipReducedMotion={pageFlip.prefersReducedMotion}
            themePreference={themePreference}
            fitToScreen={fitToScreen}
            zoom={effectiveZoom}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            redactionCount={visibleRedactionIds.length}
            allRedactionsRevealed={allRedactionsRevealed}
            isInstalled={isInstalled}
            isInstallable={isInstallable}
            hasUpdate={hasUpdate}
            selectionTick={selectionTick}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onBackHome={() => requestAction('home')}
            onNewNotebook={() => requestAction('new')}
            onOpenFile={() => requestAction('open')}
            onSave={() => void handleSave(false)}
            onSaveAs={() => void handleSave(true)}
            onExportPdf={() => setShowExportPdfModal(true)}
            onAddPage={handleAddPage}
            onToggleBookmark={() => {
              if (currentPageObj) handleToggleBookmark(currentPageObj.id);
            }}
            onJumpToPage={(idx) => jumpToPage(idx, true)}
            onChangeLayoutMode={handleChangeLayoutMode}
            onToggleRedMargin={handleToggleRedMargin}
            onTogglePageFlip={pageFlip.toggleEnabled}
            onChangeTheme={setThemePreference}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onSetZoomPreset={handleSetZoomPreset}
            onEnableFitToScreen={handleEnableFitToScreen}
            onToggleAllRedactions={handleToggleAllRedactions}
            onToggleRedactionMark={handleToggleRedactionMark}
            onHighlightColorPicked={(color) => {
              lastHighlightColorRef.current = color;
            }}
            onInsertMath={handleOpenInsertMath}
            onInsertCodeBlock={handleInsertCodeBlock}
            onInsertTable={handleInsertTable}
            onPickImageFiles={(files) => {
              const targetPage = notebook.pages[currentPageIndexRef.current];
              if (targetPage) {
                void handleInsertImageFiles(targetPage.id, files);
              }
            }}
            onOpenShortcuts={() => setShowShortcutsModal(true)}
            onInstall={() => {
              void install();
            }}
            onShowInstallGuide={() => setShowInstallGuide(true)}
            onApplyUpdate={applyUpdate}
          />

          <PageViewport
            layoutMode={layoutMode}
            hasTwoSheetsInSpread={layoutMode === 'spread'}
            fitToScreen={fitToScreen}
            zoom={effectiveZoom}
            flipState={pageFlip.flipState}
            onFitZoomChange={setFitZoom}
            onWheelZoom={handleSetZoomPreset}
          >
            {visibleEntries.map((item) => (
              <NotebookEditor
                key={item.page.id}
                page={item.page}
                pageIndex={item.index}
                totalPages={notebook.pages.length}
                spreadPosition={item.pos}
                isActive={item.index === currentPageIndex}
                syncNonce={syncNonce}
                notebookName={notebook.meta.name}
                coverColor={notebook.meta.coverColor}
                showRedMargin={notebook.meta.pageSettings.showRedMargin}
                revealedIds={revealedIds}
                selectedImageId={
                  selectedImage && selectedImage.pageId === item.page.id
                    ? selectedImage.imageId
                    : null
                }
                pendingFocus={pendingFocus}
                searchQuery={searchOpen ? searchQuery : ''}
                activeSearchMatch={activeSearchMatch}
                presetMarksRef={presetMarksRef}
                getAssetUrl={getAssetUrl}
                onSelectImage={handleSelectImage}
                onInsertImageFiles={(pageId, files, dropRatio) => {
                  void handleInsertImageFiles(pageId, files, dropRatio);
                }}
                onUpdateImageGeometry={handleUpdateImageGeometry}
                onToggleImageLayer={handleToggleImageLayer}
                onDeleteImage={handleDeleteImage}
                onConsumeFocus={handleConsumeFocus}
                onActivate={handleActivatePage}
                onPageContentChange={handlePageContentChange}
                onPageOverflow={handlePageOverflow}
                onToggleBookmark={handleToggleBookmark}
                onToggleRedactionId={handleToggleRedactionId}
                onEditMath={handleEditMath}
                onRenameNotebook={handleRenameNotebook}
                onSelectionTick={handleSelectionTick}
                activeTableCell={
                  activeTableCell && activeTableCell.pageId === item.page.id
                    ? activeTableCell
                    : null
                }
                selectedTable={
                  selectedTable && selectedTable.pageId === item.page.id
                    ? selectedTable
                    : null
                }
                onFocusTableCell={handleFocusTableCell}
                onSelectTable={handleSelectTable}
                onUpdateTableGeometry={handleUpdateTableGeometry}
                onUpdateTableCellContent={handleUpdateTableCellContent}
                onInsertTableRow={(pageId, tableId, atIndex, tblH) =>
                  handleInsertTableRow(pageId, tableId, atIndex, tblH, false)
                }
                onInsertTableCol={handleInsertTableCol}
                onDeleteTableRow={handleDeleteTableRow}
                onDeleteTableCol={handleDeleteTableCol}
                onDeleteTable={handleDeleteTable}
                onTabAppendTableRow={handleTabAppendTableRow}
                onToast={showToast}
              />
            ))}

            {layoutMode === 'spread' && visibleEntries.length === 1 && (
              <div className="notebook-sheet notebook-sheet-right flex flex-col items-center justify-center bg-[var(--paper-blank-bg)] text-center">
                <p className="text-sm text-[var(--text-secondary)]">Trang cuối của vở</p>
                <button
                  type="button"
                  onClick={handleAddPage}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
                >
                  <FilePlus2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Thêm trang tiếp theo</span>
                </button>
              </div>
            )}
          </PageViewport>

          <PaginationBar
            totalPages={notebook.pages.length}
            currentPageIndex={currentPageIndex}
            layoutMode={layoutMode}
            onPrevPage={handlePrevPage}
            onNextPage={handleNextPage}
            onJumpToPage={(idx) => jumpToPage(idx, true)}
            onRequestDeletePage={() => {
              if (notebook.pages.length > 1) {
                setShowDeletePageModal(true);
              }
            }}
          />

          <SearchBar
            open={searchOpen}
            query={searchQuery}
            matchCount={searchMatches.length}
            activeIndex={safeSearchIndex}
            focusNonce={searchFocusNonce}
            onQueryChange={handleSearchQueryChange}
            onPrev={handleSearchPrev}
            onNext={handleSearchNext}
            onClose={handleCloseSearch}
          />
        </div>
      )}

      <NewNotebookModal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        onCreate={handleCreateNotebook}
      />

      <DeletePageModal
        open={showDeletePageModal}
        pageNumber={currentPageIndex + 1}
        hasContent={
          !isPageEmpty(
            currentPageObj?.content,
            currentPageObj?.images,
            currentPageObj?.tables,
          )
        }
        onConfirm={handleConfirmDeletePage}
        onCancel={() => setShowDeletePageModal(false)}
      />

      <UnsavedChangesModal
        open={pendingAction !== null}
        notebookName={notebook?.meta.name ?? ''}
        onSaveAndContinue={async () => {
          const action = pendingAction;
          setPendingAction(null);
          const saved = await handleSave(false, {pendingActionAfterSave: action});
          if (saved && action) {
            executePendingAction(action);
          }
        }}
        onDiscardAndContinue={() => {
          const action = pendingAction;
          if (action) executePendingAction(action);
        }}
        onCancel={() => setPendingAction(null)}
      />

      <OverwriteConfirmModal
        open={overwriteModal !== null}
        reason={overwriteModal?.reason ?? 'modified'}
        fileName={overwriteModal?.fileName ?? ''}
        diskLastModified={overwriteModal?.diskLastModified ?? null}
        onConfirmOverwrite={async () => {
          const currentModal = overwriteModal;
          setOverwriteModal(null);
          const saved = await handleSave(false, {skipOverwriteCheck: true});
          if (saved && currentModal?.continueAction) {
            executePendingAction(currentModal.continueAction);
          }
        }}
        onSaveAsNew={async () => {
          const currentModal = overwriteModal;
          setOverwriteModal(null);
          const saved = await handleSave(true);
          if (saved && currentModal?.continueAction) {
            executePendingAction(currentModal.continueAction);
          }
        }}
        onCancel={() => setOverwriteModal(null)}
      />

      <InstallGuideModal
        open={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />

      <ShortcutsModal
        open={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      <MathEditorModal
        open={mathModal.open}
        isEditing={mathModal.editPos !== null}
        initialLatex={mathModal.initialLatex}
        initialMode={mathModal.initialMode}
        onSave={handleSaveMath}
        onDelete={mathModal.editPos !== null ? handleDeleteMath : undefined}
        onClose={() => setMathModal((prev) => ({...prev, open: false}))}
      />

      <ExportPdfModal
        open={showExportPdfModal && Boolean(notebook)}
        notebookName={notebook?.meta.name ?? ''}
        totalPages={notebook?.pages.length ?? 1}
        currentPageNumber={currentPageIndex + 1}
        onExport={(options: ExportPdfOptions) => {
          setShowExportPdfModal(false);
          setPrintJob({
            fromPage: options.fromPage,
            toPage: options.toPage,
            revealRedactions: options.revealRedactions,
          });
        }}
        onClose={() => setShowExportPdfModal(false)}
      />

      {notebook && printJob && (
        <PrintDocument
          notebook={notebook}
          job={printJob}
          getAssetUrl={getAssetUrl}
          onDone={() => setPrintJob(null)}
        />
      )}

      {toastMessage && (
        <div
          className="fixed bottom-14 right-5 z-50 rounded-lg border border-[#1e3a5f]/20 bg-[#1f242b] px-4 py-2.5 text-sm text-white shadow-lg"
          role="status"
          aria-live="polite"
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}
