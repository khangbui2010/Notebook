import type {Editor, JSONContent} from '@tiptap/react';
import {FilePlus2} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  NotebookEditor,
  type PendingFocusTarget,
} from './components/editor/NotebookEditor';
import {PaginationBar} from './components/editor/PaginationBar';
import {Toolbar} from './components/editor/Toolbar';
import {PageViewport} from './components/layout/PageViewport';
import {DeletePageModal} from './components/modals/DeletePageModal';
import {InstallGuideModal} from './components/modals/InstallGuideModal';
import {NewNotebookModal} from './components/modals/NewNotebookModal';
import {UnsavedChangesModal} from './components/modals/UnsavedChangesModal';
import {StartScreen} from './components/screens/StartScreen';
import {
  useNotebookHistory,
  type NotebookHistorySnapshot,
} from './hooks/useNotebookHistory';
import {usePWAInstall} from './hooks/usePWAInstall';
import {usePWAUpdate} from './hooks/usePWAUpdate';
import {
  openNtbFile,
  registerFileLaunchConsumer,
  saveNtbFile,
  type OpenedNotebookResult,
} from './services/fileFormat/fileAccess';
import {getStoredDrafts, saveActiveDraft} from './services/storage/indexedDb';
import {
  createBlankPage,
  createNewNotebook,
  isPageEmpty,
  type NotebookDocument,
  type NotebookLayoutMode,
  type NotebookPage,
  type StoredDraftRecord,
} from './types/notebook';

type PendingAction = 'home' | 'new' | 'open' | null;

function collectRedactionIds(contents: Array<JSONContent | null | undefined>): string[] {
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
  for (const content of contents) walk(content);
  return Array.from(ids);
}

export default function App() {
  const {isInstallable, isInstalled, install} = usePWAInstall();
  const {hasUpdate, applyUpdate} = usePWAUpdate();
  const history = useNotebookHistory();

  const [notebook, setNotebook] = useState<NotebookDocument | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);
  const [pendingFocus, setPendingFocus] = useState<PendingFocusTarget | null>(null);

  const [fileHandle, setFileHandle] = useState<FileSystemFileHandle | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [activeDraft, setActiveDraft] = useState<StoredDraftRecord | null>(null);
  const [backupDraft, setBackupDraft] = useState<StoredDraftRecord | null>(null);

  const [showNewModal, setShowNewModal] = useState(false);
  const [showDeletePageModal, setShowDeletePageModal] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [selectionTick, setSelectionTick] = useState(0);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  const notebookRef = useRef<NotebookDocument | null>(null);
  const currentPageIndexRef = useRef(0);
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const fileNameRef = useRef<string | null>(null);
  const isDirtyRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const initialLaunchFileRef = useRef<OpenedNotebookResult | null>(null);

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

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const refreshDrafts = useCallback(async () => {
    const stored = await getStoredDrafts();
    setActiveDraft(stored.active);
    setBackupDraft(stored.backup);
  }, []);

  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts]);

  const scheduleAutosave = useCallback(
    (doc: NotebookDocument, dirtyFlag: boolean, forceRotate = false) => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = window.setTimeout(() => {
        void saveActiveDraft(doc, fileNameRef.current, dirtyFlag, forceRotate).then(() => {
          void refreshDrafts();
        });
      }, 900);
    },
    [refreshDrafts],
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

  // Open a notebook into the app cleanly
  const loadNotebook = useCallback(
    async (
      doc: NotebookDocument,
      nextHandle: FileSystemFileHandle | null,
      nextFileName: string | null,
      markDirty: boolean,
    ) => {
      if (notebookRef.current && notebookRef.current.meta.id !== doc.meta.id) {
        await saveActiveDraft(
          notebookRef.current,
          fileNameRef.current,
          isDirtyRef.current,
          true,
        );
      }

      history.resetHistory();
      setNotebook(doc);
      notebookRef.current = doc;
      setCurrentPageIndex(0);
      currentPageIndexRef.current = 0;
      setActiveEditor(null);
      setFileHandle(nextHandle);
      fileHandleRef.current = nextHandle;
      setFileName(nextFileName);
      fileNameRef.current = nextFileName;
      setIsDirty(markDirty);
      isDirtyRef.current = markDirty;
      setRevealedIds(new Set());
      setSyncNonce((n) => n + 1);
      if (doc.pages[0]) {
        setPendingFocus({pageId: doc.pages[0].id, position: 'start'});
      }

      await saveActiveDraft(doc, nextFileName, markDirty, false);
      await refreshDrafts();
    },
    [history, refreshDrafts],
  );

  // If a .ntb file launched the app via Windows double-click (launchQueue)
  useEffect(() => {
    registerFileLaunchConsumer(
      (result) => {
        void loadNotebook(result.document, result.fileHandle, result.fileName, false);
        showToast(`Đã mở tệp ${result.fileName}`);
      },
      (errMsg) => showToast(errMsg),
    );
    if (initialLaunchFileRef.current) {
      const pending = initialLaunchFileRef.current;
      initialLaunchFileRef.current = null;
      void loadNotebook(pending.document, pending.fileHandle, pending.fileName, false);
    }
  }, [loadNotebook, showToast]);

  // Warn before closing tab/window while edits are unsaved to .ntb
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Sync window title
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

  // Regular typing change inside a single page (never re-renders editor content via setContent)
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
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  // Automatic A5 overflow split (typing past line 17, pasting long text, or increasing font size)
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

      // Record full pre-split snapshot so ONE Ctrl+Z cleanly undoes the entire split/paste
      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], content: chunks[0]};

      const overflowChunks = chunks.slice(1);
      let targetPageIndex = idx;
      let targetPageId = pageId;
      let focusPos: PendingFocusTarget['position'] = 'end';

      // Smooth typing at end of page N when page N+1 already exists and is blank -> flow straight into it
      if (
        !isPaste &&
        overflowChunks.length === 1 &&
        idx + 1 < nextPages.length &&
        isPageEmpty(nextPages[idx + 1].content)
      ) {
        nextPages[idx + 1] = {
          ...nextPages[idx + 1],
          content: overflowChunks[0],
        };
        targetPageIndex = idx + 1;
        targetPageId = nextPages[idx + 1].id;
        focusPos = isPageEmpty(overflowChunks[0]) ? 'start' : 'end';
      } else {
        // Insert new A5 pages immediately after current page (never overwrites subsequent pages!)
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

  // Notebook-level Undo / Redo (works across page switches, splits, adds, deletes!)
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

      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setCurrentPageIndex(safeIdx);
      currentPageIndexRef.current = safeIdx;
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
    async (forceSaveAs = false): Promise<boolean> => {
      const current = notebookRef.current;
      if (!current) return false;

      const toSave: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
      };

      try {
        const result = await saveNtbFile(
          toSave,
          fileHandleRef.current,
          fileNameRef.current,
          forceSaveAs,
        );
        if (!result.saved) return false;

        setNotebook(toSave);
        notebookRef.current = toSave;
        setFileHandle(result.fileHandle);
        fileHandleRef.current = result.fileHandle;
        setFileName(result.fileName);
        fileNameRef.current = result.fileName;
        setIsDirty(false);
        isDirtyRef.current = false;

        await saveActiveDraft(toSave, result.fileName, false, true);
        await refreshDrafts();

        showToast(
          result.usedFallbackDownload
            ? `Đã tải xuống tệp ${result.fileName}`
            : `Đã lưu tệp ${result.fileName}`,
        );
        return true;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Không thể lưu tệp .ntb. Vui lòng thử lại.',
        );
        return false;
      }
    },
    [refreshDrafts, showToast],
  );

  const performOpenFile = useCallback(async () => {
    try {
      const result = await openNtbFile();
      if (!result) return;
      await loadNotebook(result.document, result.fileHandle, result.fileName, false);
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
        setNotebook(null);
        notebookRef.current = null;
        setActiveEditor(null);
        setFileHandle(null);
        fileHandleRef.current = null;
        setFileName(null);
        fileNameRef.current = null;
        setIsDirty(false);
        isDirtyRef.current = false;
        history.resetHistory();
        void refreshDrafts();
      } else if (action === 'new') {
        setShowNewModal(true);
      } else if (action === 'open') {
        void performOpenFile();
      }
    },
    [history, performOpenFile, refreshDrafts],
  );

  const executePendingAction = useCallback(
    (action: PendingAction) => {
      setPendingAction(null);
      if (action === 'home') {
        setNotebook(null);
        notebookRef.current = null;
        setActiveEditor(null);
        setFileHandle(null);
        fileHandleRef.current = null;
        setFileName(null);
        fileNameRef.current = null;
        setIsDirty(false);
        isDirtyRef.current = false;
        history.resetHistory();
        void refreshDrafts();
      } else if (action === 'new') {
        setShowNewModal(true);
      } else if (action === 'open') {
        void performOpenFile();
      }
    },
    [history, performOpenFile, refreshDrafts],
  );

  // Page navigation helpers
  const layoutMode: NotebookLayoutMode = notebook?.meta.pageSettings.layoutMode ?? 'single';

  const jumpToPage = useCallback((index: number, focus = false) => {
    const doc = notebookRef.current;
    if (!doc) return;
    const clamped = Math.max(0, Math.min(doc.pages.length - 1, index));
    setCurrentPageIndex(clamped);
    currentPageIndexRef.current = clamped;
    if (focus) {
      setPendingFocus({pageId: doc.pages[clamped].id, position: 'start'});
    }
  }, []);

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
    notebookRef.current = nextDoc;
    setNotebook(nextDoc);
    setCurrentPageIndex(insertAt);
    currentPageIndexRef.current = insertAt;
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
    notebookRef.current = nextDoc;
    setNotebook(nextDoc);
    setCurrentPageIndex(nextIdx);
    currentPageIndexRef.current = nextIdx;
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
      const nextState = !nextPages[idx].bookmarked;
      nextPages[idx] = {...nextPages[idx], bookmarked: nextState};

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  // Global keyboard shortcuts: Ctrl+S, Ctrl+O, Ctrl+Z, Ctrl+Y, PageUp, PageDown
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (showNewModal || showDeletePageModal || pendingAction !== null) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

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

      if (notebookRef.current && mod && key === 'z') {
        const target = event.target as HTMLElement | null;
        if (target?.tagName === 'INPUT') return;
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if (notebookRef.current && mod && key === 'y') {
        const target = event.target as HTMLElement | null;
        if (target?.tagName === 'INPUT') return;
        event.preventDefault();
        handleRedo();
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
    handleSave,
    handleUndo,
    handleRedo,
    handlePrevPage,
    handleNextPage,
    requestAction,
    showNewModal,
    showDeletePageModal,
    pendingAction,
  ]);

  const handleCreateNotebook = useCallback(
    (name: string, coverColor: string) => {
      setShowNewModal(false);
      const doc = createNewNotebook(name, coverColor);
      void loadNotebook(doc, null, null, true);
    },
    [loadNotebook],
  );

  const handleResumeDraft = useCallback(
    (draft: StoredDraftRecord) => {
      void loadNotebook(
        draft.document,
        null,
        draft.fileName,
        draft.key === 'backup' ? true : draft.isDirtyFromFile,
      ).then(() => {
        showToast(
          draft.key === 'backup'
            ? 'Đã khôi phục từ bản dự phòng'
            : `Đã mở lại "${draft.document.meta.name}"`,
        );
      });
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

  // Determine the 1 or 2 visible pages to mount (keeps 300+ page notebooks silky smooth!)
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
    () => collectRedactionIds(visibleEntries.map((item) => item.page.content)),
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
          activeDraft={activeDraft}
          backupDraft={backupDraft}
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
          onResumeDraft={handleResumeDraft}
        />
      ) : (
        <div className="flex h-full flex-col bg-[var(--desk-bg)]">
          <Toolbar
            editor={activeEditor}
            notebookName={notebook.meta.name}
            coverColor={notebook.meta.coverColor}
            fileName={fileName}
            isDirty={isDirty}
            showRedMargin={notebook.meta.pageSettings.showRedMargin}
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
            onToggleRedMargin={handleToggleRedMargin}
            onToggleAllRedactions={handleToggleAllRedactions}
            onToggleRedactionMark={handleToggleRedactionMark}
            onInstall={() => {
              void install();
            }}
            onShowInstallGuide={() => setShowInstallGuide(true)}
            onApplyUpdate={applyUpdate}
          />

          <PageViewport layoutMode={layoutMode}>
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
                pendingFocus={pendingFocus}
                onConsumeFocus={handleConsumeFocus}
                onActivate={handleActivatePage}
                onPageContentChange={handlePageContentChange}
                onPageOverflow={handlePageOverflow}
                onToggleBookmark={handleToggleBookmark}
                onToggleRedactionId={handleToggleRedactionId}
                onRenameNotebook={handleRenameNotebook}
                onSelectionTick={handleSelectionTick}
              />
            ))}

            {/* Quiet end-sheet placeholder when 2-page spread has an odd total page count */}
            {layoutMode === 'spread' && visibleEntries.length === 1 && (
              <div className="notebook-sheet notebook-sheet-right flex flex-col items-center justify-center bg-[#f8f4ea] text-center">
                <p className="text-sm text-[var(--text-secondary)]">Trang cuối của vở</p>
                <button
                  type="button"
                  onClick={handleAddPage}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--chrome-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
                >
                  <FilePlus2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Thêm trang tiếp theo</span>
                </button>
              </div>
            )}
          </PageViewport>

          <PaginationBar
            pages={notebook.pages}
            currentPageIndex={currentPageIndex}
            layoutMode={layoutMode}
            onPrevPage={handlePrevPage}
            onNextPage={handleNextPage}
            onJumpToPage={(idx) => jumpToPage(idx, true)}
            onChangeLayoutMode={handleChangeLayoutMode}
            onAddPage={handleAddPage}
            onRequestDeletePage={() => {
              if (notebook.pages.length > 1) {
                setShowDeletePageModal(true);
              }
            }}
          />
        </div>
      )}

      {/* Modals */}
      <NewNotebookModal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        onCreate={handleCreateNotebook}
      />

      <DeletePageModal
        open={showDeletePageModal}
        pageNumber={currentPageIndex + 1}
        hasContent={!isPageEmpty(currentPageObj?.content)}
        onConfirm={handleConfirmDeletePage}
        onCancel={() => setShowDeletePageModal(false)}
      />

      <UnsavedChangesModal
        open={pendingAction !== null}
        notebookName={notebook?.meta.name ?? ''}
        onSaveAndContinue={async () => {
          const action = pendingAction;
          const saved = await handleSave(false);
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

      <InstallGuideModal
        open={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />

      {/* Quiet Vietnamese feedback toast */}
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
