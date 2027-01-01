import {getSchema} from '@tiptap/core';
import type {Editor, JSONContent} from '@tiptap/react';
import {Copy, FilePlus2, FolderTree, HelpCircle, MoveUpRight, Pencil, Trash2} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AddToTocPopup} from './components/editor/AddToTocPopup';
import {
  NotebookEditor,
  type InflowBlockContextTarget,
  type PendingFlashTarget,
  type PendingFocusTarget,
} from './components/editor/NotebookEditor';
import {PaginationBar} from './components/editor/PaginationBar';
import type {SelectedFloatTarget} from './components/editor/PageFloatLayer';
import type {
  ActiveTableCellTarget,
  SelectedTableTarget,
} from './components/editor/PageTableLayer';
import {PaperStylePickerPanel} from './components/editor/PaperStylePicker';
import {SearchBar} from './components/editor/SearchBar';
import {Toolbar} from './components/editor/Toolbar';
import {NotebookSidebar} from './components/layout/NotebookSidebar';
import {PageViewport, type PendingScrollRestore} from './components/layout/PageViewport';
import {BookmarkModal} from './components/modals/BookmarkModal';
import {ConfirmPaperStyleAllModal} from './components/modals/ConfirmPaperStyleAllModal';
import {DeletePageModal} from './components/modals/DeletePageModal';
import {DeleteTocModal} from './components/modals/DeleteTocModal';
import {
  ExportImagesModal,
} from './components/modals/ExportImagesModal';
import {
  ExportPdfModal,
  type ExportPdfOptions,
} from './components/modals/ExportPdfModal';
import {
  GraphEditorModal,
  type GraphEditorDraft,
} from './components/modals/GraphEditorModal';
import {InstallGuideModal} from './components/modals/InstallGuideModal';
import {MathEditorModal} from './components/modals/MathEditorModal';
import {NewNotebookModal} from './components/modals/NewNotebookModal';
import {OverwriteConfirmModal} from './components/modals/OverwriteConfirmModal';
import {PermanentDeleteModal} from './components/modals/PermanentDeleteModal';
import {ShortcutsModal} from './components/modals/ShortcutsModal';
import {TrashNotebookModal} from './components/modals/TrashNotebookModal';
import {UnsavedChangesModal} from './components/modals/UnsavedChangesModal';
import {ImageExportRunner} from './components/print/ImageExportRunner';
import {
  PrintDocument,
  type PrintJobOptions,
} from './components/print/PrintDocument';
import type {ExportImagesOptions} from './services/export/exportImages';
import {StartScreen} from './components/screens/StartScreen';
import {
  NotebookCodePrefsContext,
  type NotebookCodePrefsContextValue,
} from './editor/code/CodePrefsContext';
import {
  AUTOCOMPLETE_PREF_KEY,
  readBoolPref,
  WORD_WRAP_PREF_KEY,
} from './editor/code/codeConfig';
import {createNotebookExtensions} from './editor/extensions';
import {DEFAULT_FONT_SIZE, FONT_SIZES, HIGHLIGHT_COLORS} from './editor/fonts';
import type {MathContextMenuEventDetail, MathEditEventDetail} from './editor/extensions/math';
import {
  applyMathOrSelectionValueFormat,
  extractFontSizePx,
  getSelectedMathState,
  sanitizeMathFormatAttrs,
} from './editor/extensions/mathFormat';
import {serializePresetMarks, type PresetMarkJson} from './editor/extensions/presetMarks';
import {
  splitDocIntoA5Pages,
  splitDocIntoA5PagesWithSplits,
} from './editor/pagination/overflowEngine';
import {
  estimateFloatHeightPx,
  estimateTableHeightPx,
  findInsertBlockElement,
  getPreferredInsertY,
  prefersReducedMotion,
  ratioRectToWritingArea,
  resolveSmartPlacement,
  scrollElementIntoViewport,
  writingAreaYToRatioY,
  type FlashingInsertTarget,
  type PendingInsertEffect,
  type PlacedRect,
} from './editor/placement/smartPlacement';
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
  supportsHandleRemove,
  verifyAndRemoveNotebookFile,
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
  getTrashRecords,
  loadAssetsFromDb,
  loadFileHandleForNotebook,
  moveNotebookToTrash,
  permanentlyDeleteFromTrash,
  purgeExpiredTrash,
  restoreNotebookFromTrash,
  saveActiveDraft,
  saveFileHandleForNotebook,
} from './services/storage/indexedDb';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  collectReferencedAssetIds,
  createBlankPage,
  createBlockId,
  createEmptyCell,
  createNewCodeFloat,
  createNewGraph,
  createNewMathFloat,
  createNewNotebook,
  createNewTable,
  createTocItemId,
  getTableRowLines,
  isPageEmpty,
  migratePageTitlesToToc,
  sanitizeTableRowLines,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookDocument,
  type NotebookLayoutMode,
  type NotebookPage,
  type NotebookPageCodeFloat,
  type NotebookPageCornell,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageMathFloat,
  type NotebookPageTable,
  type NotebookPaperStyle,
  type NotebookRibbonTab,
  type NotebookSidebarTab,
  type NotebookTableBorderStyle,
  type NotebookViewState,
  type StoredAssetBlob,
  type StoredDraftRecord,
  type CornellBlockAttachment,
  type StoredNotebookDraftGroup,
  type StoredTrashRecord,
  type TocItem,
} from './types/notebook';
import {
  applyPaperStyleToDocument,
  CORNELL_GEOMETRY,
  getPaperWritingHeightPx,
  remapCornellCuesAcrossPages,
  remapTocAfterPageReflow,
  resolvePagePaperStyle,
  type ApplyPaperStyleResult,
  type PaperStyleScope,
} from './utils/paperStyles';
import {
  createCornellPairCue,
  distributeCornellBlocksAcrossPages,
  findCueForEndAtBlockIndex,
  findOverlappingCue,
  fitNewFloatToCornellNotes,
  fitNewGraphToCornellNotes,
  fitNewImageToCornellNotes,
  fitNewTableToCornellNotes,
  resolveCornellCueRanges,
  setCueEndBlock,
  type CornellMidSplitContinuation,
} from './utils/cornellPairs';

function applyCornellAttachment<T extends CornellBlockAttachment>(
  base: T,
  next: CornellBlockAttachment,
): T {
  const out = {...base};
  if ('cornellPairId' in next) {
    if (next.cornellPairId) out.cornellPairId = next.cornellPairId;
    else delete out.cornellPairId;
  }
  if ('cornellAnchorBlockId' in next) {
    if (next.cornellAnchorBlockId) out.cornellAnchorBlockId = next.cornellAnchorBlockId;
    else delete out.cornellAnchorBlockId;
  }
  if ('cornellOffsetY' in next) {
    if (typeof next.cornellOffsetY === 'number') out.cornellOffsetY = next.cornellOffsetY;
    else delete out.cornellOffsetY;
  }
  return out;
}

function collectTopLevelBlockIds(content: JSONContent | null | undefined): string[] {
  const ids: string[] = [];
  if (!content || !Array.isArray(content.content)) return ids;
  for (const node of content.content) {
    const id = node.attrs?.blockId;
    if (typeof id === 'string' && id) ids.push(id);
  }
  return ids;
}
import {
  applyCellStyleToRect,
  distributeTableColWidths,
  expandSelectionToMerges,
  findAnchorCoord,
  mergeTableCells,
  normalizeTableMerges,
  splitTableCell,
  TABLE_TEMPLATES,
  updateTableStyleOptions,
  type TableCellStylePatch,
  type TableSelectionRange,
} from './utils/tableOps';
import {
  collectAllBlockIdsInPages,
  collectSubtreeIds,
  extractCollapsedIdsFromStorage,
  getLastTocParentId,
  getNonRedactedTextForToc,
  moveTocItem as moveTocItemInArray,
  saveCollapsedIdsToStorage,
  saveLastTocParentId,
  type ResolvedTocLocation,
} from './utils/tocTree';
import {
  clearNotebookViewState,
  getLastOpenNotebookId,
  loadNotebookViewState,
  pickNewerViewState,
  saveNotebookViewState,
  setLastOpenNotebookId,
} from './utils/viewState';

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
  const [pendingFlash, setPendingFlash] = useState<PendingFlashTarget | null>(null);
  const insertNonceRef = useRef(0);
  const insertFlashTimerRef = useRef<number | null>(null);
  const [pendingInsert, setPendingInsert] = useState<PendingInsertEffect | null>(null);
  const [flashingInsert, setFlashingInsert] = useState<FlashingInsertTarget | null>(null);
  const [pendingCodeFocus, setPendingCodeFocus] = useState<{
    pageId: string;
    floatId: string;
    nonce: number;
  } | null>(null);
  const [selectedImage, setSelectedImage] = useState<{
    pageId: string;
    imageId: string;
  } | null>(null);
  const [selectedGraph, setSelectedGraph] = useState<{
    pageId: string;
    graphId: string;
  } | null>(null);
  const [selectedFloat, setSelectedFloat] = useState<SelectedFloatTarget | null>(null);
  const [activeTableCell, setActiveTableCell] = useState<ActiveTableCellTarget | null>(null);
  const [selectedTable, setSelectedTable] = useState<SelectedTableTarget | null>(null);
  const [, setAssetUrlVersion] = useState(0);

  const [fileHandle, setFileHandle] = useState<FileSystemFileHandle | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [draftGroups, setDraftGroups] = useState<StoredNotebookDraftGroup[]>([]);
  const [trashRecords, setTrashRecords] = useState<StoredTrashRecord[]>([]);
  const [viewLayoutMode, setViewLayoutMode] = useState<NotebookLayoutMode>('single');
  const [autosaveFailed, setAutosaveFailed] = useState(false);

  const [trashModal, setTrashModal] = useState<{
    notebookId: string;
    notebookName: string;
    isDirtyFromFile: boolean;
    fileName: string | null;
  } | null>(null);
  const [permanentDeleteModal, setPermanentDeleteModal] = useState<{
    notebookId: string;
    notebookName: string;
    storedHandle: FileSystemFileHandle | null;
    canRemoveDiskFile: boolean;
    diskFileName: string;
    isDeleting: boolean;
    errorMessage: string | null;
  } | null>(null);

  const [showNewModal, setShowNewModal] = useState(false);
  const [showDeletePageModal, setShowDeletePageModal] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showExportPdfModal, setShowExportPdfModal] = useState(false);
  const [showExportImagesModal, setShowExportImagesModal] = useState(false);
  const [imageExportJob, setImageExportJob] = useState<ExportImagesOptions | null>(null);
  const [imageExportProgress, setImageExportProgress] = useState<string | null>(null);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ntb-sidebar-open') === '1';
    } catch {
      return false;
    }
  });
  const [sidebarTab, setSidebarTab] = useState<NotebookSidebarTab>('toc');
  const [collapsedTocIds, setCollapsedTocIds] = useState<string[]>([]);
  const [codeWordWrapOverride, setCodeWordWrapOverride] = useState<boolean | undefined>(undefined);
  const [codeAutocompleteOverride, setCodeAutocompleteOverride] = useState<boolean | undefined>(
    undefined,
  );
  const [ribbonTab, setRibbonTab] = useState<NotebookRibbonTab>('home');
  const [checkingStartupNotebook, setCheckingStartupNotebook] = useState<boolean>(() =>
    Boolean(getLastOpenNotebookId()),
  );
  const [bookmarkModal, setBookmarkModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    pageId: string;
    pageNumber: number;
    initialName: string;
    initialDescription: string;
  } | null>(null);
  const [deleteTocModal, setDeleteTocModal] = useState<{
    id: string;
    title: string;
    descendantCount: number;
  } | null>(null);
  const [editorContextMenu, setEditorContextMenu] = useState<{
    pageId: string;
    editor: Editor;
    x: number;
    y: number;
    from: number;
    to: number;
    inflowBlock?: InflowBlockContextTarget;
  } | null>(null);
  const [mathContextMenu, setMathContextMenu] = useState<{
    pageId: string;
    editor: Editor;
    pos: number;
    mode: 'inline' | 'block';
    latex: string;
    x: number;
    y: number;
  } | null>(null);
  const [contextMenuPaperSubOpen, setContextMenuPaperSubOpen] = useState(false);
  const [pendingCueFocus, setPendingCueFocus] = useState<{
    pageId: string;
    cueId: string;
    nonce: number;
  } | null>(null);
  const [tableCellSelection, setTableCellSelection] = useState<{
    pageId: string;
    tableId: string;
    range: TableSelectionRange;
  } | null>(null);
  const [pendingPaperStyleAll, setPendingPaperStyleAll] = useState<{
    style: NotebookPaperStyle;
    addedPageCount: number;
    previewResult: ApplyPaperStyleResult;
  } | null>(null);
  const [addToTocPopup, setAddToTocPopup] = useState<{
    open: boolean;
    pageId: string;
    editor: Editor;
    from: number;
    to: number;
    initialTitle: string;
    anchorRect: {left: number; top: number; bottom: number};
  } | null>(null);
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
  const [editingFloatMath, setEditingFloatMath] = useState<{
    pageId: string;
    floatId: string;
  } | null>(null);
  const [graphModal, setGraphModal] = useState<{
    open: boolean;
    pageId: string | null;
    editGraphId: string | null;
    initialData: GraphEditorDraft | null;
  }>({
    open: false,
    pageId: null,
    editGraphId: null,
    initialData: null,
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
  const [pendingScrollRestore, setPendingScrollRestore] =
    useState<PendingScrollRestore | null>(null);

  const effectiveZoom = fitToScreen ? fitZoom : manualZoom;

  const notebookRef = useRef<NotebookDocument | null>(null);
  const activeEditorRef = useRef<Editor | null>(null);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const currentPageIndexRef = useRef(0);
  const viewLayoutModeRef = useRef<NotebookLayoutMode>('single');
  const fitToScreenRef = useRef(true);
  const manualZoomRef = useRef(1);
  const ribbonTabRef = useRef<NotebookRibbonTab>('home');
  const sidebarOpenRef = useRef(sidebarOpen);
  const sidebarTabRef = useRef<NotebookSidebarTab>('toc');
  const collapsedTocIdsRef = useRef<string[]>([]);
  const codeWordWrapRef = useRef<boolean | undefined>(undefined);
  const codeAutocompleteRef = useRef<boolean | undefined>(undefined);
  const pageFlipEnabledRef = useRef<boolean>(pageFlip.enabled);
  pageFlipEnabledRef.current = pageFlip.enabled;
  const lastKnownCursorPosRef = useRef<number>(1);
  const lastKnownScrollRef = useRef<{scrollLeft: number; scrollTop: number}>({
    scrollLeft: 0,
    scrollTop: 0,
  });
  const pendingScrollRestoreRef = useRef<PendingScrollRestore | null>(null);
  const scrollRestoreNonceRef = useRef(0);
  const viewStateSaveTimerRef = useRef<number | null>(null);
  const fileLaunchClaimedRef = useRef(false);
  const startupAutoOpenDoneRef = useRef(false);
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const fileNameRef = useRef<string | null>(null);
  const lastKnownFileModifiedRef = useRef<number | null>(null);
  const needsOverwriteConfirmFromBackupRef = useRef(false);
  const isDirtyRef = useRef(false);
  const selectedImageRef = useRef<{pageId: string; imageId: string} | null>(null);
  const selectedGraphRef = useRef<{pageId: string; graphId: string} | null>(null);
  const selectedFloatRef = useRef<SelectedFloatTarget | null>(null);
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
  const flashNonceRef = useRef(0);
  const allBlockIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    notebookRef.current = notebook;
    allBlockIdsRef.current = notebook ? collectAllBlockIdsInPages(notebook.pages) : new Set();
  }, [notebook]);

  const getExistingBlockIds = useCallback(() => allBlockIdsRef.current, []);

  useEffect(() => {
    currentPageIndexRef.current = currentPageIndex;
  }, [currentPageIndex]);

  useEffect(() => {
    activeEditorRef.current = activeEditor;
  }, [activeEditor]);

  useEffect(() => {
    fitToScreenRef.current = fitToScreen;
  }, [fitToScreen]);

  useEffect(() => {
    manualZoomRef.current = manualZoom;
  }, [manualZoom]);

  useEffect(() => {
    ribbonTabRef.current = ribbonTab;
  }, [ribbonTab]);

  useEffect(() => {
    sidebarOpenRef.current = sidebarOpen;
  }, [sidebarOpen]);

  useEffect(() => {
    sidebarTabRef.current = sidebarTab;
  }, [sidebarTab]);

  useEffect(() => {
    pendingScrollRestoreRef.current = pendingScrollRestore;
  }, [pendingScrollRestore]);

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
    selectedGraphRef.current = selectedGraph;
  }, [selectedGraph]);

  useEffect(() => {
    selectedFloatRef.current = selectedFloat;
  }, [selectedFloat]);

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
    const expiredIds = await purgeExpiredTrash();
    const lastOpenId = getLastOpenNotebookId();
    for (const id of expiredIds) {
      clearNotebookViewState(id);
      if (lastOpenId && lastOpenId === id) {
        setLastOpenNotebookId(null);
      }
    }
    const [groups, trashed] = await Promise.all([getStoredDrafts(), getTrashRecords()]);
    setDraftGroups(groups);
    setTrashRecords(trashed);
  }, []);

  const readCurrentPresetMarksForViewState = useCallback((): PresetMarkJson[] | null => {
    const ed = activeEditorRef.current;
    if (ed && !ed.isDestroyed) {
      if (ed.state.selection.empty && ed.state.storedMarks !== null) {
        return serializePresetMarks(ed.state.storedMarks);
      }
      if (presetMarksRef.current !== null) {
        return presetMarksRef.current;
      }
      return serializePresetMarks(ed.state.selection.$from.marks());
    }
    return presetMarksRef.current;
  }, []);

  const buildCurrentViewState = useCallback(
    (doc: NotebookDocument, options?: {includeDefaults?: boolean}): NotebookViewState => {
      const ed = activeEditorRef.current;
      if (ed && !ed.isDestroyed) {
        lastKnownCursorPosRef.current = Math.max(1, ed.state.selection.from);
      }

      const pendingScroll = pendingScrollRestoreRef.current;
      const viewportEl = viewportContainerRef.current;
      let scrollLeft = lastKnownScrollRef.current.scrollLeft;
      let scrollTop = lastKnownScrollRef.current.scrollTop;
      if (pendingScroll) {
        scrollLeft = pendingScroll.scrollLeft;
        scrollTop = pendingScroll.scrollTop;
      } else if (viewportEl) {
        scrollLeft = viewportEl.scrollLeft;
        scrollTop = viewportEl.scrollTop;
        lastKnownScrollRef.current = {scrollLeft, scrollTop};
      }

      const clampedIdx = Math.max(0, Math.min(doc.pages.length - 1, currentPageIndexRef.current));
      const page = doc.pages[clampedIdx];
      const includeDefaults = Boolean(options?.includeDefaults);
      const resolvedCodeWordWrap = includeDefaults
        ? (codeWordWrapRef.current ?? readBoolPref(WORD_WRAP_PREF_KEY, false))
        : codeWordWrapRef.current;
      const resolvedCodeAutocomplete = includeDefaults
        ? (codeAutocompleteRef.current ?? readBoolPref(AUTOCOMPLETE_PREF_KEY, true))
        : codeAutocompleteRef.current;

      return {
        pageIndex: clampedIdx,
        pageId: page?.id,
        cursorPos: lastKnownCursorPosRef.current,
        scrollLeft,
        scrollTop,
        layoutMode: viewLayoutModeRef.current,
        fitToScreen: fitToScreenRef.current,
        manualZoom: manualZoomRef.current,
        ribbonTab: ribbonTabRef.current,
        sidebarOpen: sidebarOpenRef.current,
        sidebarTab: sidebarTabRef.current,
        collapsedTocIds: collapsedTocIdsRef.current,
        pageFlipEnabled: pageFlipEnabledRef.current,
        ...(resolvedCodeWordWrap !== undefined ? {codeWordWrap: resolvedCodeWordWrap} : {}),
        ...(resolvedCodeAutocomplete !== undefined
          ? {codeAutocomplete: resolvedCodeAutocomplete}
          : {}),
        presetMarks: readCurrentPresetMarksForViewState(),
        lastHighlightColor: lastHighlightColorRef.current,
        updatedAt: new Date().toISOString(),
      };
    },
    [readCurrentPresetMarksForViewState],
  );

  const flushViewState = useCallback(() => {
    if (viewStateSaveTimerRef.current !== null) {
      window.clearTimeout(viewStateSaveTimerRef.current);
      viewStateSaveTimerRef.current = null;
    }
    const doc = notebookRef.current;
    if (!doc) return;

    const currentView = buildCurrentViewState(doc);
    saveNotebookViewState(doc.meta.id, currentView);
    setLastOpenNotebookId(doc.meta.id);
  }, [buildCurrentViewState]);

  const scheduleViewStateSave = useCallback(() => {
    if (!notebookRef.current) return;
    if (viewStateSaveTimerRef.current !== null) {
      window.clearTimeout(viewStateSaveTimerRef.current);
    }
    viewStateSaveTimerRef.current = window.setTimeout(() => {
      viewStateSaveTimerRef.current = null;
      flushViewState();
    }, 200);
  }, [flushViewState]);

  useEffect(() => {
    viewLayoutModeRef.current = viewLayoutMode;
  }, [viewLayoutMode]);

  useEffect(() => {
    if (!notebook) return;
    if (activeEditor && !activeEditor.isDestroyed) {
      lastKnownCursorPosRef.current = Math.max(1, activeEditor.state.selection.from);
    }
    scheduleViewStateSave();
  }, [notebook, currentPageIndex, selectionTick, activeEditor, viewLayoutMode, scheduleViewStateSave]);

  useEffect(() => {
    const handlePageHide = () => {
      flushViewState();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushViewState();
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushViewState]);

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
      if (viewStateSaveTimerRef.current !== null) {
        window.clearTimeout(viewStateSaveTimerRef.current);
      }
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
      toc: doc.toc ?? [],
      defaultPaperStyle: doc.meta.pageSettings.paperStyle ?? 'lined',
    };
  }, []);

  const loadNotebook = useCallback(
    async (
      doc: NotebookDocument,
      nextAssets: Map<string, StoredAssetBlob>,
      nextHandle: FileSystemFileHandle | null,
      nextFileName: string | null,
      markDirty: boolean,
      options?: {
        lastModified?: number | null;
        fromBackup?: boolean;
        viewState?: NotebookViewState | null;
      },
    ) => {
      cancelPendingAutosave();
      flushViewState();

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
          const pgStyle = resolvePagePaperStyle(pg, doc.meta.pageSettings);
          const {chunks, midSplits} = splitDocIntoA5PagesWithSplits(
            pg.content,
            schema,
            doc.meta.pageSettings.showRedMargin,
            A5_LINE_HEIGHT_PX,
            getPaperWritingHeightPx(pgStyle),
            pgStyle,
          );
          if (chunks.length > 1) {
            didReflow = true;
            const splitChunkPages: NotebookPage[] = chunks.map((chunk, chunkIdx) => ({
              id: chunkIdx === 0 ? pg.id : createBlankPage(undefined, pgStyle).id,
              bookmarked: chunkIdx === 0 ? pg.bookmarked : false,
              ...(pg.paperStyle ? {paperStyle: pg.paperStyle} : {}),
              ...(chunkIdx === 0 && pg.cornell ? {cornell: pg.cornell} : {}),
              ...(chunkIdx === 0 && pg.title ? {title: pg.title} : {}),
              ...(chunkIdx === 0 && pg.bookmarked && pg.bookmarkName
                ? {bookmarkName: pg.bookmarkName}
                : {}),
              ...(chunkIdx === 0 && pg.bookmarked && pg.bookmarkDescription
                ? {bookmarkDescription: pg.bookmarkDescription}
                : {}),
              content: chunk,
              images: chunkIdx === 0 ? pg.images : [],
              tables: chunkIdx === 0 ? (pg.tables ?? []) : [],
              graphs: chunkIdx === 0 ? (pg.graphs ?? []) : [],
              floats: chunkIdx === 0 ? (pg.floats ?? []) : [],
            }));
            const cueSplit = remapCornellCuesAcrossPages(pg.cornell, splitChunkPages, midSplits);
            reflowedPages.push(
              ...(pgStyle === 'cornell'
                ? distributeCornellBlocksAcrossPages(pg, cueSplit, collectTopLevelBlockIds)
                : cueSplit),
            );
          } else {
            reflowedPages.push(pg);
          }
        }
        if (didReflow) {
          normalizedDoc = {
            ...doc,
            pages: reflowedPages,
            toc: remapTocAfterPageReflow(doc.toc, reflowedPages),
          };
        }
      } catch {
        // Fallback safely to original document if offscreen measurement is unavailable
      }

      if (!Array.isArray(normalizedDoc.toc)) {
        normalizedDoc = {
          ...normalizedDoc,
          toc: migratePageTitlesToToc(normalizedDoc.pages),
        };
      }

      const nextLastModified = options?.lastModified ?? null;
      const fromBackup = Boolean(options?.fromBackup);

      // Restore per-notebook reading position & preferences: pick newer between localStorage and embedded view.json
      const localView = loadNotebookViewState(normalizedDoc.meta.id);
      const embeddedView = options?.viewState ?? null;
      const savedView = pickNewerViewState(localView, embeddedView);
      const usedEmbeddedView = savedView !== null && savedView === embeddedView;

      let restoredPageIndex = 0;
      let matchedSavedPage = false;
      if (savedView && normalizedDoc.pages.length > 0) {
        if (savedView.pageId) {
          const byId = normalizedDoc.pages.findIndex((p) => p.id === savedView.pageId);
          if (byId >= 0) {
            restoredPageIndex = byId;
            matchedSavedPage = true;
          } else {
            restoredPageIndex = Math.max(
              0,
              Math.min(normalizedDoc.pages.length - 1, savedView.pageIndex),
            );
          }
        } else {
          restoredPageIndex = Math.max(
            0,
            Math.min(normalizedDoc.pages.length - 1, savedView.pageIndex),
          );
          matchedSavedPage = restoredPageIndex === savedView.pageIndex;
        }
      }
      const restoredLayoutMode: NotebookLayoutMode =
        savedView?.layoutMode ?? normalizedDoc.meta.pageSettings.layoutMode;
      const restoredCursorPos =
        savedView && matchedSavedPage ? Math.max(1, savedView.cursorPos) : 1;
      const restoredFitToScreen = savedView?.fitToScreen ?? true;
      const restoredManualZoom = savedView?.manualZoom ?? 1;
      const restoredRibbonTab: NotebookRibbonTab = savedView?.ribbonTab ?? 'home';
      let restoredSidebarOpen = sidebarOpenRef.current;
      if (savedView?.sidebarOpen !== undefined) {
        restoredSidebarOpen = savedView.sidebarOpen;
      } else {
        try {
          restoredSidebarOpen = window.localStorage.getItem('ntb-sidebar-open') === '1';
        } catch {
          restoredSidebarOpen = false;
        }
      }
      const restoredSidebarTab: NotebookSidebarTab = savedView?.sidebarTab ?? 'toc';
      const restoredCollapsedTocIds: string[] =
        savedView?.collapsedTocIds !== undefined
          ? savedView.collapsedTocIds
          : Array.from(extractCollapsedIdsFromStorage(normalizedDoc.meta.id));
      const restoredPageFlipOverride = savedView?.pageFlipEnabled;
      const restoredCodeWordWrapOverride = savedView?.codeWordWrap;
      const restoredCodeAutocompleteOverride = savedView?.codeAutocomplete;
      const restoredHighlightColor =
        savedView?.lastHighlightColor ?? HIGHLIGHT_COLORS[0].value;
      const restoredPresetMarks: PresetMarkJson[] | null =
        savedView?.presetMarks !== undefined ? savedView.presetMarks : null;
      const restoredScrollLeft = !restoredFitToScreen ? (savedView?.scrollLeft ?? 0) : 0;
      const restoredScrollTop = savedView?.scrollTop ?? 0;
      const hasSavedScroll = restoredScrollLeft > 0 || restoredScrollTop > 0;

      docRevisionRef.current += 1;
      replaceAssetStore(nextAssets);
      history.resetHistory();
      setNotebook(normalizedDoc);
      notebookRef.current = normalizedDoc;
      setLastOpenNotebookId(normalizedDoc.meta.id);
      setViewLayoutMode(restoredLayoutMode);
      viewLayoutModeRef.current = restoredLayoutMode;
      setFitToScreen(restoredFitToScreen);
      fitToScreenRef.current = restoredFitToScreen;
      setManualZoom(restoredManualZoom);
      manualZoomRef.current = restoredManualZoom;
      setRibbonTab(restoredRibbonTab);
      ribbonTabRef.current = restoredRibbonTab;
      setSidebarOpen(restoredSidebarOpen);
      sidebarOpenRef.current = restoredSidebarOpen;
      setSidebarTab(restoredSidebarTab);
      sidebarTabRef.current = restoredSidebarTab;
      setCollapsedTocIds(restoredCollapsedTocIds);
      collapsedTocIdsRef.current = restoredCollapsedTocIds;
      setCodeWordWrapOverride(restoredCodeWordWrapOverride);
      codeWordWrapRef.current = restoredCodeWordWrapOverride;
      setCodeAutocompleteOverride(restoredCodeAutocompleteOverride);
      codeAutocompleteRef.current = restoredCodeAutocompleteOverride;
      pageFlip.applyNotebookOverride(restoredPageFlipOverride);
      if (restoredPageFlipOverride !== undefined) {
        pageFlipEnabledRef.current = restoredPageFlipOverride;
      }
      if (usedEmbeddedView && embeddedView) {
        saveNotebookViewState(normalizedDoc.meta.id, embeddedView, embeddedView.updatedAt);
      }
      setCurrentPageIndex(restoredPageIndex);
      currentPageIndexRef.current = restoredPageIndex;
      lastKnownCursorPosRef.current = restoredCursorPos;
      lastKnownScrollRef.current = {
        scrollLeft: restoredScrollLeft,
        scrollTop: restoredScrollTop,
      };
      scrollRestoreNonceRef.current += 1;
      const nextScrollRestore: PendingScrollRestore = {
        nonce: scrollRestoreNonceRef.current,
        scrollLeft: restoredScrollLeft,
        scrollTop: restoredScrollTop,
      };
      pendingScrollRestoreRef.current = nextScrollRestore;
      setPendingScrollRestore(nextScrollRestore);
      setActiveEditor(null);
      activeEditorRef.current = null;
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
      presetMarksRef.current = restoredPresetMarks;
      lastHighlightColorRef.current = restoredHighlightColor;
      setSearchOpen(false);
      setSearchQuery('');
      setSearchActiveIndex(0);
      setShowExportPdfModal(false);
      setShowExportImagesModal(false);
      setImageExportJob(null);
      setImageExportProgress(null);
      setMathContextMenu(null);
      setPrintJob(null);
      clearPageFlip();
      setSyncNonce((n) => n + 1);
      if (normalizedDoc.pages[restoredPageIndex]) {
        setPendingFocus({
          pageId: normalizedDoc.pages[restoredPageIndex].id,
          position: savedView && matchedSavedPage ? restoredCursorPos : 'start',
          preventScroll: hasSavedScroll,
          restorePresetMarks: restoredPresetMarks !== null,
          presetMarks: restoredPresetMarks,
        });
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
    [
      cancelPendingAutosave,
      clearPageFlip,
      flushViewState,
      history,
      pageFlip.applyNotebookOverride,
      persistDraftSafely,
      replaceAssetStore,
    ],
  );

  useEffect(() => {
    registerFileLaunchConsumer(
      (result) => {
        fileLaunchClaimedRef.current = true;
        setCheckingStartupNotebook(false);
        void loadNotebook(
          result.document,
          result.assets,
          result.fileHandle,
          result.fileName,
          false,
          {
            lastModified: result.lastModified,
            fromBackup: false,
            viewState: result.viewState ?? null,
          },
        );
        showToast(`Đã mở tệp ${result.fileName}`);
      },
      (errMsg) => {
        fileLaunchClaimedRef.current = true;
        setCheckingStartupNotebook(false);
        showToast(errMsg);
      },
      () => {
        fileLaunchClaimedRef.current = true;
      },
    );
    if (initialLaunchFileRef.current) {
      fileLaunchClaimedRef.current = true;
      setCheckingStartupNotebook(false);
      const pending = initialLaunchFileRef.current;
      initialLaunchFileRef.current = null;
      void loadNotebook(
        pending.document,
        pending.assets,
        pending.fileHandle,
        pending.fileName,
        false,
        {
          lastModified: pending.lastModified,
          fromBackup: false,
          viewState: pending.viewState ?? null,
        },
      );
      return;
    }

    if (startupAutoOpenDoneRef.current) {
      setCheckingStartupNotebook(false);
      return;
    }

    const lastId = getLastOpenNotebookId();
    if (!lastId) {
      startupAutoOpenDoneRef.current = true;
      setCheckingStartupNotebook(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        // Give OS file launchQueue (.ntb double-click) first chance before auto-reopening last notebook
        if (typeof window !== 'undefined' && 'launchQueue' in window) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, 60);
          });
        }
        if (cancelled || fileLaunchClaimedRef.current || notebookRef.current) return;

        const groups = await getStoredDrafts();
        if (cancelled || fileLaunchClaimedRef.current || notebookRef.current) return;

        const matchGroup = groups.find((g) => g.notebookId === lastId);
        const draft = matchGroup?.active ?? matchGroup?.backup ?? null;
        if (!draft) {
          setLastOpenNotebookId(null);
          return;
        }

        const isBackup =
          draft.kind === 'backup' || draft.key === 'backup' || draft.key.startsWith('backup:');
        const neededIds = collectReferencedAssetIds(draft.document.pages);
        const [loadedAssets, storedHandle] = await Promise.all([
          loadAssetsFromDb(neededIds),
          loadFileHandleForNotebook(draft.document.meta.id),
        ]);
        if (cancelled || fileLaunchClaimedRef.current || notebookRef.current) return;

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
      } catch {
        // Stay on start screen safely if restore fails
      } finally {
        if (!cancelled) {
          startupAutoOpenDoneRef.current = true;
          setCheckingStartupNotebook(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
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

  const handleConsumeFlash = useCallback(() => {
    setPendingFlash(null);
  }, []);

  const handleSelectImage = useCallback((pageId: string, imageId: string | null) => {
    if (!imageId) {
      setSelectedImage((prev) => (prev && prev.pageId === pageId ? null : prev));
      return;
    }
    setActiveTableCell(null);
    setSelectedTable(null);
    setSelectedGraph(null);
    setSelectedFloat(null);
    setSelectedImage({pageId, imageId});
  }, []);

  const handleSelectGraph = useCallback((pageId: string, graphId: string | null) => {
    if (!graphId) {
      setSelectedGraph((prev) => (prev && prev.pageId === pageId ? null : prev));
      return;
    }
    setSelectedImage(null);
    setActiveTableCell(null);
    setSelectedTable(null);
    setSelectedFloat(null);
    setSelectedGraph({pageId, graphId});
    const doc = notebookRef.current;
    if (doc) {
      const idx = doc.pages.findIndex((p) => p.id === pageId);
      if (idx !== -1) {
        setCurrentPageIndex(idx);
        currentPageIndexRef.current = idx;
      }
    }
  }, []);

  const handleSelectFloat = useCallback((target: SelectedFloatTarget | null) => {
    setSelectedFloat(target);
    if (target) {
      setSelectedImage(null);
      setSelectedGraph(null);
      setActiveTableCell(null);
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

  const handleFocusTableCell = useCallback((target: ActiveTableCellTarget | null) => {
    setActiveTableCell(target);
    if (target) {
      setSelectedImage(null);
      setSelectedGraph(null);
      setSelectedFloat(null);
      setSelectedTable(null);
      setTableCellSelection((prev) => {
        if (prev && prev.pageId === target.pageId && prev.tableId === target.tableId) {
          return prev;
        }
        return {
          pageId: target.pageId,
          tableId: target.tableId,
          range: {
            anchor: {row: target.rowIndex, col: target.colIndex},
            focus: {row: target.rowIndex, col: target.colIndex},
          },
        };
      });
      setRibbonTab('table');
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
      setSelectedGraph(null);
      setSelectedFloat(null);
      setActiveTableCell(null);
      setRibbonTab('table');
      const doc = notebookRef.current;
      if (doc) {
        const idx = doc.pages.findIndex((p) => p.id === target.pageId);
        if (idx !== -1) {
          setCurrentPageIndex(idx);
          currentPageIndexRef.current = idx;
        }
      }
    } else {
      setTableCellSelection(null);
    }
  }, []);

  useEffect(() => {
    if (!selectedTable && !activeTableCell && ribbonTab === 'table') {
      setRibbonTab('home');
    }
  }, [selectedTable, activeTableCell, ribbonTab]);

  const navigateToInsertedPage = useCallback(
    (fromIdx: number, toIdx: number) => {
      setCurrentPageIndex(toIdx);
      currentPageIndexRef.current = toIdx;
      if (toIdx !== fromIdx) {
        const needsFlip =
          viewLayoutModeRef.current !== 'spread' ||
          Math.floor(toIdx / 2) !== Math.floor(fromIdx / 2);
        if (needsFlip) {
          triggerPageFlip(toIdx > fromIdx ? 'next' : 'prev');
        }
      }
    },
    [triggerPageFlip],
  );

  useEffect(() => {
    return () => {
      if (insertFlashTimerRef.current !== null) {
        window.clearTimeout(insertFlashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingInsert) return;
    // Wait until any page-flip 3D transform finishes so measurements are exact
    if (pageFlip.flipState !== null) return;

    const target = pendingInsert;
    let cancelled = false;
    let rafId = 0;
    let attempts = 0;
    let settleFrames = 0;

    const tick = () => {
      if (cancelled) return;
      const viewportEl = viewportContainerRef.current;
      const blockEl = findInsertBlockElement(viewportEl, target);
      if (blockEl && viewportEl) {
        const r = blockEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          settleFrames += 1;
          // Wait 2 extra frames so CodeMirror/KaTeX/table row heights finish settling
          if (settleFrames >= 3) {
            const reduced = prefersReducedMotion();
            scrollElementIntoViewport(viewportEl, blockEl, reduced, 32);

            if (insertFlashTimerRef.current !== null) {
              window.clearTimeout(insertFlashTimerRef.current);
            }
            setFlashingInsert({
              pageId: target.pageId,
              kind: target.kind,
              itemId: target.itemId,
              nonce: target.nonce,
            });
            insertFlashTimerRef.current = window.setTimeout(
              () => {
                insertFlashTimerRef.current = null;
                setFlashingInsert((prev) =>
                  prev && prev.nonce === target.nonce ? null : prev,
                );
              },
              reduced ? 900 : 1150,
            );
            setPendingInsert((prev) =>
              prev && prev.nonce === target.nonce ? null : prev,
            );
            return;
          }
          rafId = window.requestAnimationFrame(tick);
          return;
        }
      }

      attempts += 1;
      if (attempts < 45) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setPendingInsert((prev) =>
          prev && prev.nonce === target.nonce ? null : prev,
        );
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [pendingInsert, pageFlip.flipState]);

  const handleInsertTable = useCallback(
    (rows: number, cols: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = currentPageIndexRef.current;
      const targetPage = current.pages[idx];
      if (!targetPage) return;

      const targetStyle = resolvePagePaperStyle(targetPage, current.meta.pageSettings);
      const isTargetCornell = targetStyle === 'cornell';
      const rawTable = createNewTable(rows, cols);
      const newTable = isTargetCornell ? fitNewTableToCornellNotes(rawTable) : rawTable;
      const blockWidth = newTable.colWidths.reduce((s, w) => s + w, 0);
      const blockHeight = estimateTableHeightPx(newTable);
      const maxContentHeight = isTargetCornell ? CORNELL_GEOMETRY.bodyHeightPx : undefined;
      const preferredY = getPreferredInsertY({
        pageId: targetPage.id,
        blockHeight,
        activeEditor,
        viewportEl: viewportContainerRef.current,
        maxContentHeight,
      });
      const placement = resolveSmartPlacement({
        pages: current.pages,
        startPageIndex: idx,
        x: newTable.x,
        width: blockWidth,
        height: blockHeight,
        preferredY,
        viewportEl: viewportContainerRef.current,
        maxContentHeight,
      });

      const nextPages = current.pages.slice();
      if (placement.needsNewPage) {
        nextPages.splice(placement.targetPageIndex, 0, createBlankPage(undefined, targetStyle));
      }
      const destPage = nextPages[placement.targetPageIndex];
      if (!destPage) return;
      const destTables = destPage.tables ?? [];
      if (destTables.length >= 20) {
        showToast('Mỗi trang chỉ hỗ trợ tối đa 20 bảng.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      newTable.y = placement.y;
      nextPages[placement.targetPageIndex] = {
        ...destPage,
        tables: [...destTables, newTable],
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      navigateToInsertedPage(idx, placement.targetPageIndex);
      setSelectedImage(null);
      setSelectedGraph(null);
      setSelectedFloat(null);
      setSelectedTable({pageId: destPage.id, tableId: newTable.id});
      setActiveTableCell({
        pageId: destPage.id,
        tableId: newTable.id,
        rowIndex: 0,
        colIndex: 0,
        focusEdge: 'start',
      });
      setTableCellSelection({
        pageId: destPage.id,
        tableId: newTable.id,
        range: {anchor: {row: 0, col: 0}, focus: {row: 0, col: 0}},
      });
      setRibbonTab('table');
      setPendingInsert({
        nonce: ++insertNonceRef.current,
        pageId: destPage.id,
        kind: 'table',
        itemId: newTable.id,
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);

      if (placement.needsNewPage) {
        showToast('Trang đã đầy — đã thêm trang mới và chèn bảng.');
      } else if (placement.targetPageIndex !== idx) {
        showToast('Trang đã đầy — đã chèn bảng sang trang sau.');
      }
    },
    [
      activeEditor,
      captureSnapshot,
      history,
      navigateToInsertedPage,
      scheduleAutosave,
      showToast,
    ],
  );

  const handleUpdateTableGeometry = useCallback(
    (
      pageId: string,
      tableId: string,
      next: {x: number; y: number; colWidths: number[]; rowLines?: number[]; rowHeights?: number[]} & CornellBlockAttachment,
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
        tables: tables.map((t) => {
          if (t.id !== tableId) return t;
          const updated = applyCornellAttachment(
            {...t, x: next.x, y: next.y, colWidths: next.colWidths},
            next,
          );
          if ('rowLines' in next || 'rowHeights' in next) {
            const normalizedLines = sanitizeTableRowLines(
              next.rowLines,
              next.rowHeights,
              t.rows.length,
              A5_LINE_HEIGHT_PX,
              A5_CONTENT_HEIGHT_PX,
            );
            if (normalizedLines) {
              updated.rowLines = normalizedLines;
            } else {
              delete updated.rowLines;
            }
            delete updated.rowHeights;
          }
          const rowLines = getTableRowLines(updated, A5_LINE_HEIGHT_PX);
          const totalH = rowLines.reduce((s, n) => s + n, 0) * A5_LINE_HEIGHT_PX;
          const maxY = Math.max(
            0,
            Math.floor((A5_CONTENT_HEIGHT_PX - Math.min(A5_CONTENT_HEIGHT_PX, totalH)) / A5_LINE_HEIGHT_PX) *
              A5_LINE_HEIGHT_PX,
          );
          updated.y = Math.max(
            0,
            Math.min(maxY, Math.round(updated.y / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX),
          );
          return updated;
        }),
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
      const currentRowLines = sanitizeTableRowLines(
        table.rowLines,
        table.rowHeights,
        table.rows.length,
        A5_LINE_HEIGHT_PX,
        A5_CONTENT_HEIGHT_PX,
      );
      const nextRowLines = currentRowLines ? currentRowLines.slice() : undefined;
      if (nextRowLines) {
        nextRowLines.splice(safeInsertAt, 0, 1);
      }

      const nextTables = tables.slice();
      const insertedTable = normalizeTableMerges({
        ...table,
        y: nextY,
        rows: nextRows,
        ...(nextRowLines ? {rowLines: nextRowLines} : {}),
      });
      delete insertedTable.rowHeights;
      nextTables[tIdx] = insertedTable;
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
      nextTables[tIdx] = normalizeTableMerges({
        ...table,
        x: nextX,
        colWidths: nextColWidths,
        rows: nextRows,
      });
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
      const currentRowLines = sanitizeTableRowLines(
        table.rowLines,
        table.rowHeights,
        table.rows.length,
        A5_LINE_HEIGHT_PX,
        A5_CONTENT_HEIGHT_PX,
      );
      const nextRowLines = currentRowLines
        ? currentRowLines.filter((_, r) => r !== rowIndex)
        : undefined;
      const prunedRowLines =
        nextRowLines && nextRowLines.some((n) => n !== 1)
          ? nextRowLines
          : undefined;
      const nextTableObj = normalizeTableMerges({...table, rows: nextRows});
      if (prunedRowLines) {
        nextTableObj.rowLines = prunedRowLines;
      } else {
        delete nextTableObj.rowLines;
      }
      delete nextTableObj.rowHeights;
      const nextTables = tables.slice();
      nextTables[tIdx] = nextTableObj;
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
      nextTables[tIdx] = normalizeTableMerges({...table, colWidths: nextColWidths, rows: nextRows});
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
      setTableCellSelection((prev) =>
        prev && prev.pageId === pageId && prev.tableId === tableId ? null : prev,
      );
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast('Đã xóa bảng. Nhấn Ctrl+Z để hoàn tác.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const getActiveTableContext = useCallback((): {
    doc: NotebookDocument;
    pageIdx: number;
    page: NotebookPage;
    tableIdx: number;
    table: NotebookPageTable;
    range: TableSelectionRange;
  } | null => {
    const doc = notebookRef.current;
    if (!doc) return null;
    const targetPageId = activeTableCell?.pageId ?? selectedTable?.pageId ?? tableCellSelection?.pageId;
    const targetTableId = activeTableCell?.tableId ?? selectedTable?.tableId ?? tableCellSelection?.tableId;
    if (!targetPageId || !targetTableId) return null;
    const pageIdx = doc.pages.findIndex((p) => p.id === targetPageId);
    if (pageIdx === -1) return null;
    const page = doc.pages[pageIdx];
    const tableIdx = (page.tables ?? []).findIndex((t) => t.id === targetTableId);
    if (tableIdx === -1) return null;
    const table = (page.tables ?? [])[tableIdx];
    const range: TableSelectionRange =
      tableCellSelection &&
      tableCellSelection.pageId === targetPageId &&
      tableCellSelection.tableId === targetTableId
        ? tableCellSelection.range
        : activeTableCell &&
            activeTableCell.pageId === targetPageId &&
            activeTableCell.tableId === targetTableId
          ? {
              anchor: {row: activeTableCell.rowIndex, col: activeTableCell.colIndex},
              focus: {row: activeTableCell.rowIndex, col: activeTableCell.colIndex},
            }
          : {
              anchor: {row: 0, col: 0},
              focus: {row: 0, col: 0},
            };
    return {doc, pageIdx, page, tableIdx, table, range};
  }, [activeTableCell, selectedTable, tableCellSelection]);

  const commitTableTransform = useCallback(
    (
      ctx: {
        doc: NotebookDocument;
        pageIdx: number;
        page: NotebookPage;
        tableIdx: number;
      },
      nextTable: NotebookPageTable,
    ) => {
      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);
      const nextTables = (ctx.page.tables ?? []).slice();
      nextTables[ctx.tableIdx] = nextTable;
      const nextPages = ctx.doc.pages.slice();
      nextPages[ctx.pageIdx] = {...ctx.page, tables: nextTables};
      const nextDoc: NotebookDocument = {
        ...ctx.doc,
        meta: {...ctx.doc.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setIsDirty(true);
      isDirtyRef.current = true;
      setSyncNonce((n) => n + 1);
      scheduleAutosave(nextDoc, true);
    },
    [captureSnapshot, history, scheduleAutosave],
  );

  const handleTableCellStyleChange = useCallback(
    (patch: TableCellStylePatch) => {
      const ctx = getActiveTableContext();
      if (!ctx) return;
      const rect = expandSelectionToMerges(ctx.table, {
        r1: ctx.range.anchor.row,
        c1: ctx.range.anchor.col,
        r2: ctx.range.focus.row,
        c2: ctx.range.focus.col,
      });
      const updated = applyCellStyleToRect(ctx.table, rect, patch);
      commitTableTransform(ctx, updated);
    },
    [commitTableTransform, getActiveTableContext],
  );

  const handleTableStyleOptionsChange = useCallback(
    (patch: {
      headerRow?: boolean;
      borderStyle?: NotebookTableBorderStyle;
      borderColor?: string | null;
      borderWidth?: number;
    }) => {
      const ctx = getActiveTableContext();
      if (!ctx) return;
      const updated = updateTableStyleOptions(ctx.table, patch);
      commitTableTransform(ctx, updated);
    },
    [commitTableTransform, getActiveTableContext],
  );

  const handleMergeTableCells = useCallback(() => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    const rect = expandSelectionToMerges(ctx.table, {
      r1: ctx.range.anchor.row,
      c1: ctx.range.anchor.col,
      r2: ctx.range.focus.row,
      c2: ctx.range.focus.col,
    });
    const result = mergeTableCells(ctx.table, rect);
    if (!result) {
      showToast('Hãy chọn ít nhất 2 ô để gộp.');
      return;
    }
    commitTableTransform(ctx, result.table);
    setTableCellSelection({
      pageId: ctx.page.id,
      tableId: ctx.table.id,
      range: {anchor: result.anchor, focus: result.anchor},
    });
    setActiveTableCell({
      pageId: ctx.page.id,
      tableId: ctx.table.id,
      rowIndex: result.anchor.row,
      colIndex: result.anchor.col,
      focusEdge: 'end',
    });
  }, [commitTableTransform, getActiveTableContext, showToast]);

  const handleSplitTableCell = useCallback(() => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    const anchor = findAnchorCoord(ctx.table, ctx.range.anchor.row, ctx.range.anchor.col);
    if (!anchor) return;
    const updated = splitTableCell(ctx.table, anchor);
    if (!updated) {
      showToast('Ô đang chọn không phải ô đã gộp.');
      return;
    }
    commitTableTransform(ctx, updated);
  }, [commitTableTransform, getActiveTableContext, showToast]);

  const handleDistributeTableCols = useCallback(() => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    const nextWidths = distributeTableColWidths(ctx.table);
    commitTableTransform(ctx, {...ctx.table, colWidths: nextWidths});
  }, [commitTableTransform, getActiveTableContext]);

  const handleTableContextAction = useCallback(
    (
      action: 'merge' | 'split' | 'toggleHeaderRow' | 'distributeCols',
      _pageId: string,
      _tableId: string,
    ) => {
      switch (action) {
        case 'merge':
          handleMergeTableCells();
          break;
        case 'split':
          handleSplitTableCell();
          break;
        case 'toggleHeaderRow': {
          const ctx = getActiveTableContext();
          if (ctx) {
            handleTableStyleOptionsChange({headerRow: !ctx.table.headerRow});
          }
          break;
        }
        case 'distributeCols':
          handleDistributeTableCols();
          break;
      }
    },
    [
      getActiveTableContext,
      handleDistributeTableCols,
      handleMergeTableCells,
      handleSplitTableCell,
      handleTableStyleOptionsChange,
    ],
  );

  const handleInsertTableTemplate = useCallback(
    (templateId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const tpl = TABLE_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      const idx = currentPageIndexRef.current;
      const targetPage = current.pages[idx];
      if (!targetPage) return;

      const targetStyle = resolvePagePaperStyle(targetPage, current.meta.pageSettings);
      const isTargetCornell = targetStyle === 'cornell';
      const rawTable = tpl.build();
      const newTable = isTargetCornell ? fitNewTableToCornellNotes(rawTable) : rawTable;
      const blockWidth = newTable.colWidths.reduce((s, w) => s + w, 0);
      const blockHeight = estimateTableHeightPx(newTable);
      const maxContentHeight = isTargetCornell ? CORNELL_GEOMETRY.bodyHeightPx : undefined;
      const preferredY = getPreferredInsertY({
        pageId: targetPage.id,
        blockHeight,
        activeEditor,
        viewportEl: viewportContainerRef.current,
        maxContentHeight,
      });
      const placement = resolveSmartPlacement({
        pages: current.pages,
        startPageIndex: idx,
        x: newTable.x,
        width: blockWidth,
        height: blockHeight,
        preferredY,
        viewportEl: viewportContainerRef.current,
        maxContentHeight,
      });

      const nextPages = current.pages.slice();
      if (placement.needsNewPage) {
        nextPages.splice(
          placement.targetPageIndex,
          0,
          createBlankPage(undefined, targetStyle),
        );
      }
      const destPage = nextPages[placement.targetPageIndex];
      if (!destPage) return;
      const destTables = destPage.tables ?? [];
      if (destTables.length >= 20) {
        showToast('Mỗi trang chỉ hỗ trợ tối đa 20 bảng.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      newTable.y = placement.y;
      nextPages[placement.targetPageIndex] = {
        ...destPage,
        tables: [...destTables, newTable],
      };

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      navigateToInsertedPage(idx, placement.targetPageIndex);
      setSelectedImage(null);
      setSelectedGraph(null);
      setSelectedFloat(null);
      setSelectedTable({pageId: destPage.id, tableId: newTable.id});
      setActiveTableCell({
        pageId: destPage.id,
        tableId: newTable.id,
        rowIndex: 0,
        colIndex: 0,
        focusEdge: 'start',
      });
      setTableCellSelection({
        pageId: destPage.id,
        tableId: newTable.id,
        range: {anchor: {row: 0, col: 0}, focus: {row: 0, col: 0}},
      });
      setRibbonTab('table');
      setPendingInsert({
        nonce: ++insertNonceRef.current,
        pageId: destPage.id,
        kind: 'table',
        itemId: newTable.id,
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast(`Đã chèn mẫu "${tpl.label}".`);
    },
    [
      activeEditor,
      captureSnapshot,
      history,
      navigateToInsertedPage,
      scheduleAutosave,
      showToast,
    ],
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
      let destPageId = pageId;
      let destPageIdx = latestIdx;
      let lastImageId = addedPlacements[addedPlacements.length - 1].id;
      let addedNewPage = false;
      let movedToNextPage = false;

      if (dropRatio) {
        // Explicit drag-and-drop: keep the exact drop position on the target page
        const targetPage = nextPages[latestIdx];
        nextPages[latestIdx] = {
          ...targetPage,
          images: [...(targetPage.images ?? []), ...addedPlacements],
        };
      } else {
        // Ribbon button or Ctrl+V: smart cursor/viewport non-overlapping placement
        const extraOccupiedByPageId = new Map<string, PlacedRect[]>();
        let searchStartIdx = latestIdx;
        let lastPlacedY = 0;

        for (let i = 0; i < addedPlacements.length; i += 1) {
          const startPage = nextPages[searchStartIdx];
          if (!startPage) continue;
          const startStyle = resolvePagePaperStyle(startPage, latest.meta.pageSettings);
          const isStartCornell = startStyle === 'cornell';
          const maxContentHeight = isStartCornell ? CORNELL_GEOMETRY.bodyHeightPx : undefined;
          const placement = isStartCornell
            ? fitNewImageToCornellNotes({...addedPlacements[i]})
            : {...addedPlacements[i]};
          const blockW = placement.width * A5_PAGE_WIDTH_PX;
          const blockH = placement.height * A5_PAGE_HEIGHT_PX;
          const xPx = placement.x * A5_PAGE_WIDTH_PX;

          const preferredY =
            i === 0
              ? getPreferredInsertY({
                  pageId: startPage.id,
                  blockHeight: blockH,
                  activeEditor,
                  viewportEl: viewportContainerRef.current,
                  maxContentHeight,
                })
              : lastPlacedY;

          const res = resolveSmartPlacement({
            pages: nextPages,
            startPageIndex: searchStartIdx,
            x: xPx,
            width: blockW,
            height: blockH,
            preferredY,
            viewportEl: viewportContainerRef.current,
            extraOccupiedByPageId,
            maxContentHeight,
          });

          if (res.needsNewPage) {
            nextPages.splice(res.targetPageIndex, 0, createBlankPage(undefined, startStyle));
            addedNewPage = true;
          } else if (res.targetPageIndex !== latestIdx) {
            movedToNextPage = true;
          }

          const destPage = nextPages[res.targetPageIndex];
          if (!destPage) continue;

          placement.y = Number(
            Math.max(0, Math.min(1 - placement.height, writingAreaYToRatioY(res.y))).toFixed(4),
          );

          const occList = extraOccupiedByPageId.get(destPage.id) ?? [];
          occList.push(ratioRectToWritingArea(placement));
          extraOccupiedByPageId.set(destPage.id, occList);

          nextPages[res.targetPageIndex] = {
            ...destPage,
            images: [...(destPage.images ?? []), placement],
          };

          searchStartIdx = res.targetPageIndex;
          lastPlacedY = res.y;
          destPageId = destPage.id;
          destPageIdx = res.targetPageIndex;
          lastImageId = placement.id;
        }
      }

      const nextDoc: NotebookDocument = {
        ...latest,
        meta: {...latest.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setAssetUrlVersion((v) => v + 1);
      navigateToInsertedPage(latestIdx, destPageIdx);
      setSelectedGraph(null);
      setSelectedTable(null);
      setActiveTableCell(null);
      setSelectedFloat(null);
      setSelectedImage({
        pageId: destPageId,
        imageId: lastImageId,
      });
      setPendingInsert({
        nonce: ++insertNonceRef.current,
        pageId: destPageId,
        kind: 'image',
        itemId: lastImageId,
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);

      if (addedNewPage) {
        showToast('Trang đã đầy — đã thêm trang mới và chèn ảnh.');
      } else if (movedToNextPage) {
        showToast('Trang đã đầy — đã chèn ảnh sang trang sau.');
      } else if (dedupedCount > 0 && addedPlacements.length === 1) {
        showToast('Đã chèn ảnh (tự dùng lại bản đã lưu để không trùng).');
      }
    },
    [
      activeEditor,
      captureSnapshot,
      history,
      navigateToInsertedPage,
      scheduleAutosave,
      showToast,
    ],
  );

  const handleUpdateImageGeometry = useCallback(
    (
      pageId: string,
      imageId: string,
      next: Pick<NotebookPageImage, 'x' | 'y' | 'width' | 'height'> & CornellBlockAttachment,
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
        images: imgs.map((img) =>
          img.id === imageId ? applyCornellAttachment({...img, ...next}, next) : img,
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

  const handleDeleteGraph = useCallback(
    (pageId: string, graphId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const graphs = current.pages[idx].graphs ?? [];
      if (!graphs.some((g) => g.id === graphId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        graphs: graphs.filter((g) => g.id !== graphId),
      };
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSelectedGraph((prev) =>
        prev && prev.pageId === pageId && prev.graphId === graphId ? null : prev,
      );
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast('Đã xóa đồ thị. Nhấn Ctrl+Z để hoàn tác.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleDeleteFloat = useCallback(
    (pageId: string, floatId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const floats = current.pages[idx].floats ?? [];
      if (!floats.some((f) => f.id === floatId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        floats: floats.filter((f) => f.id !== floatId),
      };
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSelectedFloat((prev) =>
        prev && prev.pageId === pageId && prev.floatId === floatId ? null : prev,
      );
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast('Đã xóa khối. Nhấn Ctrl+Z để hoàn tác.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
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
      midSplits: CornellMidSplitContinuation[] = [],
    ) => {
      const current = notebookRef.current;
      if (!current || chunks.length < 2) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const sourcePage = current.pages[idx];
      const sourceStyle = resolvePagePaperStyle(sourcePage, current.meta.pageSettings);
      const defaultStyle = current.meta.pageSettings.paperStyle ?? 'lined';

      const nextPages = current.pages.slice();
      const updatedPrimary: NotebookPage = {...sourcePage, content: chunks[0]};

      const overflowChunks = chunks.slice(1);
      let targetPageIndex = idx;
      let targetPageId = pageId;
      let focusPos: PendingFocusTarget['position'] = 'end';
      let remappedBatch: NotebookPage[];

      if (
        !isPaste &&
        overflowChunks.length === 1 &&
        idx + 1 < nextPages.length &&
        isPageEmpty(
          nextPages[idx + 1].content,
          nextPages[idx + 1].images,
          nextPages[idx + 1].tables,
          nextPages[idx + 1].graphs,
          nextPages[idx + 1].floats,
          nextPages[idx + 1].cornell,
        )
      ) {
        const nextEmpty: NotebookPage = {
          ...nextPages[idx + 1],
          content: overflowChunks[0],
        };
        const cueSplit = remapCornellCuesAcrossPages(
          sourcePage.cornell,
          [updatedPrimary, nextEmpty],
          midSplits,
        );
        remappedBatch =
          sourceStyle === 'cornell'
            ? distributeCornellBlocksAcrossPages(sourcePage, cueSplit, collectTopLevelBlockIds)
            : cueSplit;
        nextPages[idx] = remappedBatch[0];
        nextPages[idx + 1] = remappedBatch[1];
        targetPageIndex = idx + 1;
        targetPageId = nextPages[idx + 1].id;
        focusPos = isPageEmpty(overflowChunks[0]) ? 'start' : 'end';
      } else {
        const insertedPages: NotebookPage[] = overflowChunks.map((chunk) => {
          const blank = createBlankPage(undefined, sourceStyle);
          return {
            ...blank,
            ...(sourceStyle !== defaultStyle ? {paperStyle: sourceStyle} : {}),
            content: chunk,
          };
        });
        const cueSplit = remapCornellCuesAcrossPages(
          sourcePage.cornell,
          [updatedPrimary, ...insertedPages],
          midSplits,
        );
        remappedBatch =
          sourceStyle === 'cornell'
            ? distributeCornellBlocksAcrossPages(sourcePage, cueSplit, collectTopLevelBlockIds)
            : cueSplit;
        nextPages[idx] = remappedBatch[0];
        const finalInserted = remappedBatch.slice(1);
        nextPages.splice(idx + 1, 0, ...finalInserted);

        if (isPaste) {
          targetPageIndex = idx + finalInserted.length;
          targetPageId = finalInserted[finalInserted.length - 1].id;
          focusPos = 'end';
        } else if (moveCursorToNext) {
          targetPageIndex = idx + 1;
          targetPageId = finalInserted[0].id;
          focusPos = isPageEmpty(overflowChunks[0]) ? 'start' : 'end';
        }
      }

      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
        toc: remapTocAfterPageReflow(current.toc, nextPages),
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
          pageSettings: {
            ...current.meta.pageSettings,
            ...(snapshot.defaultPaperStyle !== undefined
              ? {paperStyle: snapshot.defaultPaperStyle}
              : {}),
          },
          updatedAt: new Date().toISOString(),
        },
        pages: snapshot.pages,
        toc: snapshot.toc,
      };

      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setCurrentPageIndex(safeIdx);
      currentPageIndexRef.current = safeIdx;
      setSelectedImage(null);
      setSelectedGraph(null);
      setSelectedFloat(null);
      setActiveTableCell(null);
      setSelectedTable(null);
      setTableCellSelection(null);
      setPendingInsert(null);
      setFlashingInsert(null);
      setPendingCodeFocus(null);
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

      const viewStateToSave = buildCurrentViewState(toSave, {includeDefaults: true});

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
            viewState: viewStateToSave,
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
    [buildCurrentViewState, cancelPendingAutosave, persistDraftSafely, showToast],
  );

  const performOpenFile = useCallback(async () => {
    try {
      const result = await openNtbFile();
      if (!result) return;
      fileLaunchClaimedRef.current = true;
      await loadNotebook(
        result.document,
        result.assets,
        result.fileHandle,
        result.fileName,
        false,
        {
          lastModified: result.lastModified,
          fromBackup: false,
          viewState: result.viewState ?? null,
        },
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
        flushViewState();
        pageFlip.applyNotebookOverride(undefined);
        setCodeWordWrapOverride(undefined);
        codeWordWrapRef.current = undefined;
        setCodeAutocompleteOverride(undefined);
        codeAutocompleteRef.current = undefined;
        setLastOpenNotebookId(null);
        pendingScrollRestoreRef.current = null;
        setPendingScrollRestore(null);
        docRevisionRef.current += 1;
        replaceAssetStore(new Map());
        setNotebook(null);
        notebookRef.current = null;
        setActiveEditor(null);
        activeEditorRef.current = null;
        setSelectedImage(null);
        setActiveTableCell(null);
        setSelectedTable(null);
        setOverwriteModal(null);
        setDeleteTocModal(null);
        setEditorContextMenu(null);
        setAddToTocPopup(null);
        setPendingFlash(null);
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
    [cancelPendingAutosave, flushViewState, history, performOpenFile, refreshDrafts, replaceAssetStore],
  );

  const executePendingAction = useCallback(
    (action: PendingAction) => {
      setPendingAction(null);
      if (action === 'home') {
        cancelPendingAutosave();
        flushViewState();
        pageFlip.applyNotebookOverride(undefined);
        setCodeWordWrapOverride(undefined);
        codeWordWrapRef.current = undefined;
        setCodeAutocompleteOverride(undefined);
        codeAutocompleteRef.current = undefined;
        setLastOpenNotebookId(null);
        pendingScrollRestoreRef.current = null;
        setPendingScrollRestore(null);
        docRevisionRef.current += 1;
        replaceAssetStore(new Map());
        setNotebook(null);
        notebookRef.current = null;
        setActiveEditor(null);
        activeEditorRef.current = null;
        setSelectedImage(null);
        setActiveTableCell(null);
        setSelectedTable(null);
        setOverwriteModal(null);
        setDeleteTocModal(null);
        setEditorContextMenu(null);
        setAddToTocPopup(null);
        setPendingFlash(null);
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
        setShowExportImagesModal(false);
        setImageExportJob(null);
        setImageExportProgress(null);
        setMathContextMenu(null);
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
    [cancelPendingAutosave, clearPageFlip, flushViewState, history, performOpenFile, refreshDrafts, replaceAssetStore],
  );

  const layoutMode: NotebookLayoutMode = viewLayoutMode;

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
    if (viewLayoutModeRef.current === 'spread') {
      const spreadStart = Math.floor(currentPageIndexRef.current / 2) * 2;
      jumpToPage(Math.max(0, spreadStart - 2), true);
    } else {
      jumpToPage(currentPageIndexRef.current - 1, true);
    }
  }, [jumpToPage]);

  const handleNextPage = useCallback(() => {
    const doc = notebookRef.current;
    if (!doc) return;
    if (viewLayoutModeRef.current === 'spread') {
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

    const newPage = createBlankPage(undefined, current.meta.pageSettings.paperStyle);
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
    setSelectedGraph(null);
    setSelectedFloat(null);
    setActiveTableCell(null);
    setSelectedTable(null);
    setTableCellSelection(null);
    setIsDirty(true);
    isDirtyRef.current = true;
    setPendingFocus({pageId: newPage.id, position: 'start'});
    scheduleAutosave(nextDoc, true);
  }, [captureSnapshot, history, scheduleAutosave]);

  const handleUpdateCornell = useCallback(
    (pageId: string, patch: Partial<NotebookPageCornell>, coalesceKey?: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const snap = captureSnapshot();
      if (snap) {
        if (coalesceKey) {
          history.recordBeforeChange(snap, coalesceKey);
        } else {
          history.recordBeforeChange(snap);
        }
      }

      const existing: NotebookPageCornell = current.pages[idx].cornell ?? {
        cueText: '',
        summaryText: '',
      };
      const cornell: NotebookPageCornell = {...existing, ...patch};
      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], cornell};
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

  const handleToggleCornellNotesHidden = useCallback(
    (pageId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const existing = current.pages[idx].cornell ?? {cueText: '', summaryText: ''};
      const nextCornell: NotebookPageCornell = {
        ...existing,
        notesHidden: existing.notesHidden ? undefined : true,
      };
      if (!nextCornell.notesHidden) delete nextCornell.notesHidden;
      const nextPages = current.pages.slice();
      nextPages[idx] = {...nextPages[idx], cornell: nextCornell};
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
    [scheduleAutosave],
  );

  const commitPaperStyleResult = useCallback(
    (result: ApplyPaperStyleResult, style: NotebookPaperStyle, scope: PaperStyleScope) => {
      if (!result.changed) return;
      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextDoc: NotebookDocument = {
        ...result.document,
        meta: {...result.document.meta, updatedAt: new Date().toISOString()},
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSelectedImage(null);
      setSelectedGraph(null);
      setSelectedFloat(null);
      setActiveTableCell(null);
      setSelectedTable(null);
      setTableCellSelection(null);
      setIsDirty(true);
      isDirtyRef.current = true;
      setSyncNonce((n) => n + 1);
      scheduleAutosave(nextDoc, true);

      const label = style === 'cornell' ? 'Cornell' : style === 'blank' ? 'Trơn' : 'Kẻ ngang';
      if (result.pushedPageCount > 0) {
        showToast(
          `Đã đổi sang giấy ${label} (${scope === 'all' ? 'cả vở' : 'trang này'}) và thêm ${result.pushedPageCount} trang để không mất nội dung.`,
        );
      } else {
        showToast(`Đã đổi sang giấy ${label} (${scope === 'all' ? 'cả vở' : 'trang này'}).`);
      }
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleApplyPaperStyle = useCallback(
    (style: NotebookPaperStyle, scope: PaperStyleScope) => {
      const current = notebookRef.current;
      if (!current) return;
      const schema = getSchema(createNotebookExtensions());
      const result = applyPaperStyleToDocument({
        doc: current,
        scope,
        pageIndex: currentPageIndexRef.current,
        style,
        splitOverflow: (content) =>
          splitDocIntoA5Pages(
            content,
            schema,
            current.meta.pageSettings.showRedMargin,
            A5_LINE_HEIGHT_PX,
            getPaperWritingHeightPx(style),
            style,
          ),
      });

      if (!result.changed) {
        showToast('Trang đang dùng kiểu giấy này.');
        return;
      }

      if (scope === 'all') {
        setPendingPaperStyleAll({
          style,
          addedPageCount: result.pushedPageCount,
          previewResult: result,
        });
        return;
      }

      commitPaperStyleResult(result, style, 'page');
    },
    [commitPaperStyleResult, showToast],
  );

  const handleConfirmPaperStyleAll = useCallback(() => {
    const pending = pendingPaperStyleAll;
    setPendingPaperStyleAll(null);
    if (!pending) return;
    commitPaperStyleResult(pending.previewResult, pending.style, 'all');
  }, [commitPaperStyleResult, pendingPaperStyleAll]);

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
    setSelectedGraph(null);
    setSelectedFloat(null);
    setActiveTableCell(null);
    setSelectedTable(null);
    setIsDirty(true);
    isDirtyRef.current = true;
    setSyncNonce((n) => n + 1);
    setPendingFocus({pageId: nextPages[nextIdx].id, position: 'start'});
    scheduleAutosave(nextDoc, true);
    showToast(`Đã xóa trang ${deleteIdx + 1}.`);
  }, [captureSnapshot, history, scheduleAutosave, showToast]);

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      sidebarOpenRef.current = next;
      try {
        window.localStorage.setItem('ntb-sidebar-open', next ? '1' : '0');
      } catch {
        // Ignore storage errors in restricted environments
      }
      flushViewState();
      return next;
    });
  }, [flushViewState]);

  const handleChangeSidebarTab = useCallback(
    (tab: NotebookSidebarTab) => {
      setSidebarTab(tab);
      sidebarTabRef.current = tab;
      flushViewState();
    },
    [flushViewState],
  );

  const handleCollapsedTocIdsChange = useCallback(
    (ids: string[]) => {
      setCollapsedTocIds(ids);
      collapsedTocIdsRef.current = ids;
      const doc = notebookRef.current;
      if (doc) {
        saveCollapsedIdsToStorage(doc.meta.id, new Set(ids));
      }
      scheduleViewStateSave();
    },
    [scheduleViewStateSave],
  );

  const handleTogglePageFlip = useCallback(() => {
    const next = !pageFlipEnabledRef.current;
    pageFlipEnabledRef.current = next;
    pageFlip.setEnabled(next, {scopedToNotebook: true});
    scheduleViewStateSave();
  }, [pageFlip, scheduleViewStateSave]);

  const handleCodeWordWrapChange = useCallback(
    (next: boolean) => {
      setCodeWordWrapOverride(next);
      codeWordWrapRef.current = next;
      scheduleViewStateSave();
    },
    [scheduleViewStateSave],
  );

  const handleCodeAutocompleteChange = useCallback(
    (next: boolean) => {
      setCodeAutocompleteOverride(next);
      codeAutocompleteRef.current = next;
      scheduleViewStateSave();
    },
    [scheduleViewStateSave],
  );

  const collapsedTocIdsSet = useMemo(() => new Set(collapsedTocIds), [collapsedTocIds]);

  const codePrefsValue = useMemo<NotebookCodePrefsContextValue>(
    () => ({
      wordWrapOverride: codeWordWrapOverride,
      autocompleteOverride: codeAutocompleteOverride,
      scopedToNotebook: true,
      onChangeWordWrap: handleCodeWordWrapChange,
      onChangeAutocomplete: handleCodeAutocompleteChange,
    }),
    [
      codeWordWrapOverride,
      codeAutocompleteOverride,
      handleCodeWordWrapChange,
      handleCodeAutocompleteChange,
    ],
  );

  const handleChangeRibbonTab = useCallback(
    (tab: NotebookRibbonTab) => {
      setRibbonTab(tab);
      ribbonTabRef.current = tab;
      flushViewState();
    },
    [flushViewState],
  );

  const handleViewportScrollChange = useCallback(
    (pos: {scrollLeft: number; scrollTop: number}) => {
      lastKnownScrollRef.current = pos;
      scheduleViewStateSave();
    },
    [scheduleViewStateSave],
  );

  const handleConsumeScrollRestore = useCallback(() => {
    pendingScrollRestoreRef.current = null;
    setPendingScrollRestore(null);
  }, []);

  const handleDeleteBookmark = useCallback(
    (pageId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1 || !current.pages[idx].bookmarked) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        bookmarked: false,
        bookmarkName: undefined,
        bookmarkDescription: undefined,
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
      showToast(`Đã xóa dấu trang trang ${idx + 1}. Nhấn Ctrl+Z để hoàn tác.`);
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleToggleBookmark = useCallback(
    (pageId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const targetPage = current.pages[idx];
      if (targetPage.bookmarked) {
        handleDeleteBookmark(pageId);
        return;
      }

      setBookmarkModal({
        open: true,
        mode: 'create',
        pageId,
        pageNumber: idx + 1,
        initialName: '',
        initialDescription: '',
      });
    },
    [handleDeleteBookmark],
  );

  const handleOpenEditBookmark = useCallback((pageId: string) => {
    const current = notebookRef.current;
    if (!current) return;
    const idx = current.pages.findIndex((p) => p.id === pageId);
    if (idx === -1) return;
    const targetPage = current.pages[idx];
    setBookmarkModal({
      open: true,
      mode: 'edit',
      pageId,
      pageNumber: idx + 1,
      initialName: targetPage.bookmarkName ?? '',
      initialDescription: targetPage.bookmarkDescription ?? '',
    });
  }, []);

  const handleSaveBookmark = useCallback(
    (name: string, description: string) => {
      const modal = bookmarkModal;
      setBookmarkModal(null);
      if (!modal) return;

      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === modal.pageId);
      if (idx === -1) return;

      const prev = current.pages[idx];
      const cleanName = name.trim().slice(0, 120) || undefined;
      const cleanDesc = description.trim().slice(0, 400) || undefined;

      if (
        prev.bookmarked &&
        (prev.bookmarkName ?? undefined) === cleanName &&
        (prev.bookmarkDescription ?? undefined) === cleanDesc
      ) {
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...prev,
        bookmarked: true,
        bookmarkName: cleanName,
        bookmarkDescription: cleanDesc,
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
    [bookmarkModal, captureSnapshot, history, scheduleAutosave],
  );

  const ensureBlockIdAtPos = useCallback(
    (ed: Editor, pageId: string, blockPos: number): string | null => {
      if (ed.isDestroyed) return null;
      const node = ed.state.doc.nodeAt(blockPos);
      if (!node || !node.isBlock) return null;
      const existing = node.attrs?.blockId;
      if (typeof existing === 'string' && existing) return existing;

      const newId = createBlockId();
      const tr = ed.state.tr
        .setNodeMarkup(blockPos, undefined, {
          ...node.attrs,
          blockId: newId,
        })
        .setMeta('ntbBlockIdAssign', true);
      ed.view.dispatch(tr);

      // Update notebookRef page JSON immediately so TOC resolution finds it right away
      const current = notebookRef.current;
      if (current) {
        const idx = current.pages.findIndex((p) => p.id === pageId);
        if (idx !== -1) {
          const nextPages = current.pages.slice();
          nextPages[idx] = {...nextPages[idx], content: ed.getJSON()};
          const nextDoc: NotebookDocument = {
            ...current,
            meta: {...current.meta, updatedAt: new Date().toISOString()},
            pages: nextPages,
          };
          notebookRef.current = nextDoc;
          allBlockIdsRef.current.add(newId);
        }
      }
      return newId;
    },
    [],
  );

  const commitTocUpdate = useCallback(
    (nextToc: TocItem[], recordUndo = true) => {
      const current = notebookRef.current;
      if (!current) return;
      if (recordUndo) {
        const snap = captureSnapshot();
        if (snap) history.recordBeforeChange(snap);
      }
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        toc: nextToc,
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

  const handleCreateTocItem = useCallback(
    (
      title: string,
      parentId: string | null,
      anchor?: {anchorBlockId?: string; anchorPageId?: string},
      recordUndo = true,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const cleanTitle = title.trim().slice(0, 160);
      if (!cleanTitle) return;
      const existingToc = current.toc ?? [];
      const validParentId =
        parentId && existingToc.some((i) => i.id === parentId) ? parentId : null;
      const newItem: TocItem = {
        id: createTocItemId(),
        title: cleanTitle,
        parentId: validParentId,
        ...(anchor?.anchorBlockId ? {anchorBlockId: anchor.anchorBlockId} : {}),
        ...(anchor?.anchorPageId ? {anchorPageId: anchor.anchorPageId} : {}),
      };
      saveLastTocParentId(current.meta.id, validParentId);
      commitTocUpdate([...existingToc, newItem], recordUndo);
    },
    [commitTocUpdate],
  );

  const handleRenameTocItem = useCallback(
    (id: string, rawTitle: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const cleanTitle = rawTitle.trim().slice(0, 160);
      if (!cleanTitle) return;
      const existingToc = current.toc ?? [];
      const target = existingToc.find((i) => i.id === id);
      if (!target || target.title === cleanTitle) return;
      commitTocUpdate(
        existingToc.map((i) => (i.id === id ? {...i, title: cleanTitle} : i)),
      );
    },
    [commitTocUpdate],
  );

  const performDeleteTocBranch = useCallback(
    (id: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const existingToc = current.toc ?? [];
      const toRemove = collectSubtreeIds(existingToc, id);
      if (toRemove.size === 0) return;
      commitTocUpdate(existingToc.filter((i) => !toRemove.has(i.id)));
      showToast(
        toRemove.size > 1
          ? `Đã xóa mục lục và ${toRemove.size - 1} mục con. Nhấn Ctrl+Z để hoàn tác.`
          : 'Đã xóa mục lục. Nhấn Ctrl+Z để hoàn tác.',
      );
    },
    [commitTocUpdate, showToast],
  );

  const handleDeleteTocItem = useCallback(
    (id: string, title: string, descendantCount: number) => {
      if (descendantCount > 0) {
        setDeleteTocModal({id, title, descendantCount});
        return;
      }
      performDeleteTocBranch(id);
    },
    [performDeleteTocBranch],
  );

  const handleMoveTocItem = useCallback(
    (draggedId: string, targetId: string | null, position: 'before' | 'after' | 'inside') => {
      const current = notebookRef.current;
      if (!current) return;
      const existingToc = current.toc ?? [];
      const nextToc = moveTocItemInArray(existingToc, draggedId, targetId, position);
      if (nextToc === existingToc) return;
      commitTocUpdate(nextToc);
    },
    [commitTocUpdate],
  );

  const handleAttachTocToCursor = useCallback(
    (id: string) => {
      const current = notebookRef.current;
      if (!current) return;
      if (!activeEditor || activeEditor.isDestroyed) {
        showToast('Hãy đặt con trỏ vào một dòng trong vở trước khi bấm "Gắn vào đây".');
        return;
      }
      const targetPage = current.pages[currentPageIndexRef.current];
      if (!targetPage) return;

      const {$from} = activeEditor.state.selection;
      if ($from.depth < 1) {
        showToast('Hãy đặt con trỏ vào một đoạn văn hoặc khối nội dung.');
        return;
      }
      const blockPos = $from.before(1);
      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const blockId = ensureBlockIdAtPos(activeEditor, targetPage.id, blockPos);
      if (!blockId) return;

      const latest = notebookRef.current;
      if (!latest) return;
      const nextToc = (latest.toc ?? []).map((item) =>
        item.id === id
          ? {
              ...item,
              anchorBlockId: blockId,
              anchorPageId: undefined,
              anchorPageNumber: currentPageIndexRef.current + 1,
            }
          : item,
      );
      commitTocUpdate(nextToc, false);
      showToast(`Đã gắn vào dòng hiện tại (Trang ${currentPageIndexRef.current + 1}).`);
    },
    [activeEditor, captureSnapshot, commitTocUpdate, ensureBlockIdAtPos, history, showToast],
  );

  const handleAttachTocToPageNumber = useCallback(
    (id: string, pageNumber: number) => {
      const current = notebookRef.current;
      if (!current) return;
      const targetIdx = pageNumber - 1;
      const targetPage = current.pages[targetIdx];
      if (!targetPage) {
        showToast(`Số trang phải nằm trong khoảng 1–${current.pages.length}.`);
        return;
      }
      const nextToc = (current.toc ?? []).map((item) =>
        item.id === id
          ? {
              ...item,
              anchorBlockId: undefined,
              anchorPageId: targetPage.id,
              anchorPageNumber: pageNumber,
            }
          : item,
      );
      commitTocUpdate(nextToc);
      showToast(`Đã gắn mục vào Trang ${pageNumber}.`);
    },
    [commitTocUpdate, showToast],
  );

  const handleJumpToTocItem = useCallback(
    (_item: TocItem, location: ResolvedTocLocation) => {
      if (location.status === 'missing') {
        showToast('Mục này bị mất vị trí (đoạn hoặc trang đã bị xóa).');
        return;
      }
      if (location.pageIndex === null) return;
      const current = notebookRef.current;
      const targetPage = current?.pages[location.pageIndex];
      if (!targetPage) return;

      jumpToPage(location.pageIndex, false);
      if (location.status === 'block' && location.blockId) {
        flashNonceRef.current += 1;
        setPendingFlash({
          pageId: targetPage.id,
          blockId: location.blockId,
          nonce: flashNonceRef.current,
        });
      }
    },
    [jumpToPage, showToast],
  );

  const openAddToTocForEditor = useCallback(
    (pageId: string, ed: Editor, clientCoords?: {x: number; y: number}) => {
      if (ed.isDestroyed || !notebookRef.current) return;
      const {from, to} = ed.state.selection;
      const initialTitle = getNonRedactedTextForToc(ed);

      let anchorRect = {left: 160, top: 200, bottom: 224};
      if (clientCoords) {
        anchorRect = {
          left: clientCoords.x,
          top: clientCoords.y,
          bottom: clientCoords.y + 4,
        };
      } else {
        try {
          const coords = ed.view.coordsAtPos(from);
          anchorRect = {
            left: coords.left,
            top: coords.top,
            bottom: coords.bottom,
          };
        } catch {
          // Keep safe fallback rect
        }
      }

      setEditorContextMenu(null);
      setAddToTocPopup({
        open: true,
        pageId,
        editor: ed,
        from,
        to,
        initialTitle,
        anchorRect,
      });
    },
    [],
  );

  const handleOpenEditorContextMenu = useCallback(
    (
      pageId: string,
      ed: Editor,
      clientX: number,
      clientY: number,
      inflowBlock?: InflowBlockContextTarget,
    ) => {
      const {from, to} = ed.state.selection;
      setContextMenuPaperSubOpen(false);
      setEditorContextMenu({
        pageId,
        editor: ed,
        x: clientX,
        y: clientY,
        from,
        to,
        inflowBlock,
      });
    },
    [],
  );

  const handleAddCornellPairFromContextMenu = useCallback(
    (pageId: string, ed: Editor, from: number, to: number) => {
      const current = notebookRef.current;
      if (!current || ed.isDestroyed) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const doc = ed.state.doc;
      const maxPos = Math.max(0, doc.content.size);
      const safeFrom = Math.max(0, Math.min(maxPos, from));
      const safeTo = Math.max(safeFrom, Math.min(maxPos, to));

      // Collect ALL top-level block positions overlapped by [safeFrom, safeTo]
      const targetBlockPositions: number[] = [];
      let cursor = 0;
      for (let i = 0; i < doc.childCount; i += 1) {
        const child = doc.child(i);
        const start = cursor;
        const end = cursor + child.nodeSize;
        cursor = end;
        const overlaps =
          safeFrom === safeTo
            ? safeFrom >= start && safeFrom <= end
            : end > safeFrom && start < safeTo;
        if (overlaps) {
          targetBlockPositions.push(start);
        }
      }
      if (targetBlockPositions.length === 0 && doc.childCount > 0) {
        targetBlockPositions.push(0);
      }
      if (targetBlockPositions.length === 0) return;

      const existingBlockIds: string[] = [];
      for (const pos of targetBlockPositions) {
        const node = doc.nodeAt(pos);
        if (node && typeof node.attrs?.blockId === 'string' && node.attrs.blockId) {
          existingBlockIds.push(node.attrs.blockId);
        }
      }

      const existingCornell = current.pages[idx].cornell ?? {cueText: '', summaryText: ''};
      const existingCues = existingCornell.cues ?? [];
      const conflict = findOverlappingCue(existingCues, existingBlockIds);
      if (conflict) {
        setPendingCueFocus({pageId, cueId: conflict.id, nonce: Date.now()});
        showToast('Đoạn này đã thuộc một cặp câu hỏi khác.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      // Assign blockId to every selected block that doesn't have one yet (single transaction)
      let tr = ed.state.tr;
      const finalBlockIds: string[] = [];
      let mutatedDoc = false;
      for (const pos of targetBlockPositions) {
        const node = tr.doc.nodeAt(pos);
        if (!node) continue;
        let bid = typeof node.attrs?.blockId === 'string' ? node.attrs.blockId : '';
        if (!bid) {
          bid = createBlockId();
          tr = tr.setNodeMarkup(pos, undefined, {...node.attrs, blockId: bid});
          mutatedDoc = true;
        }
        if (!finalBlockIds.includes(bid)) finalBlockIds.push(bid);
      }
      if (finalBlockIds.length === 0) return;
      if (mutatedDoc) {
        tr = tr.setMeta('ntbBlockIdAssign', true);
        ed.view.dispatch(tr);
      }

      const newCue = createCornellPairCue(finalBlockIds, '');
      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        content: mutatedDoc ? ed.getJSON() : nextPages[idx].content,
        cornell: {
          ...existingCornell,
          cues: [...existingCues, newCue],
        },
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
      setPendingCueFocus({pageId, cueId: newCue.id, nonce: Date.now()});
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleEndCornellAnswerHere = useCallback(
    (pageId: string, ed: Editor, pos: number) => {
      const current = notebookRef.current;
      if (!current || ed.isDestroyed) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;

      const doc = ed.state.doc;
      const safePos = Math.max(0, Math.min(doc.content.size, pos));
      let clickedBlockIdx = -1;
      let clickedBlockPos = -1;
      let cursor = 0;
      for (let i = 0; i < doc.childCount; i += 1) {
        const child = doc.child(i);
        const start = cursor;
        const end = cursor + child.nodeSize;
        cursor = end;
        if (safePos >= start && safePos <= end) {
          clickedBlockIdx = i;
          clickedBlockPos = start;
          break;
        }
      }
      if (clickedBlockIdx < 0) return;

      const existingCornell = current.pages[idx].cornell ?? {cueText: '', summaryText: ''};
      const existingCues = existingCornell.cues ?? [];
      const ranges = resolveCornellCueRanges(ed.getJSON(), existingCues);
      const targetRange = findCueForEndAtBlockIndex(ranges, clickedBlockIdx);
      if (!targetRange) {
        showToast('Chưa có câu hỏi nào ở trên dòng này để kết thúc.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const node = doc.nodeAt(clickedBlockPos);
      if (!node) return;
      let endBlockId = typeof node.attrs?.blockId === 'string' ? node.attrs.blockId : '';
      let mutatedDoc = false;
      if (!endBlockId) {
        endBlockId = createBlockId();
        const tr = ed.state.tr
          .setNodeMarkup(clickedBlockPos, undefined, {...node.attrs, blockId: endBlockId})
          .setMeta('ntbBlockIdAssign', true);
        ed.view.dispatch(tr);
        mutatedDoc = true;
      }

      const nextCues = setCueEndBlock(existingCues, targetRange.cue.id, endBlockId);
      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        content: mutatedDoc ? ed.getJSON() : nextPages[idx].content,
        cornell: {
          ...existingCornell,
          cues: nextCues,
        },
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
      showToast('Đã kết thúc khung đáp án tại dòng này.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const restorePopupSelection = useCallback((ed: Editor, from: number, to: number) => {
    window.requestAnimationFrame(() => {
      if (ed.isDestroyed) return;
      const maxPos = Math.max(1, ed.state.doc.content.size - 1);
      const safeFrom = Math.max(1, Math.min(maxPos, from));
      const safeTo = Math.max(safeFrom, Math.min(maxPos, to));
      try {
        ed.chain().focus().setTextSelection({from: safeFrom, to: safeTo}).run();
      } catch {
        ed.commands.focus();
      }
    });
  }, []);

  const handleSaveAddToTocPopup = useCallback(
    (title: string, parentId: string | null) => {
      const popup = addToTocPopup;
      setAddToTocPopup(null);
      if (!popup) return;

      const {editor: ed, pageId, from, to} = popup;
      let anchorBlockId: string | undefined;
      let recordedUndo = false;
      if (!ed.isDestroyed) {
        const snap = captureSnapshot();
        if (snap) {
          history.recordBeforeChange(snap);
          recordedUndo = true;
        }
        const safePos = Math.max(1, Math.min(ed.state.doc.content.size - 1, from));
        const $pos = ed.state.doc.resolve(safePos);
        if ($pos.depth >= 1) {
          const bid = ensureBlockIdAtPos(ed, pageId, $pos.before(1));
          if (bid) anchorBlockId = bid;
        }
      }

      handleCreateTocItem(
        title,
        parentId,
        {
          ...(anchorBlockId ? {anchorBlockId} : {anchorPageId: pageId}),
        },
        !recordedUndo,
      );
      if (!ed.isDestroyed) {
        restorePopupSelection(ed, from, to);
      }
      showToast('Đã thêm vào mục lục.');
    },
    [
      addToTocPopup,
      captureSnapshot,
      ensureBlockIdAtPos,
      handleCreateTocItem,
      history,
      restorePopupSelection,
      showToast,
    ],
  );

  const handleCancelAddToTocPopup = useCallback(() => {
    const popup = addToTocPopup;
    setAddToTocPopup(null);
    if (popup && !popup.editor.isDestroyed) {
      restorePopupSelection(popup.editor, popup.from, popup.to);
    }
  }, [addToTocPopup, restorePopupSelection]);

  // Close editor right-click menu when clicking elsewhere or scrolling
  useEffect(() => {
    if (!editorContextMenu) return;
    const close = () => {
      setEditorContextMenu(null);
      setContextMenuPaperSubOpen(false);
    };
    const timer = window.setTimeout(() => {
      window.addEventListener('mousedown', close);
      window.addEventListener('scroll', close, true);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [editorContextMenu]);

  // Close math formula right-click menu when clicking elsewhere, scrolling, or pressing Escape
  useEffect(() => {
    if (!mathContextMenu) return;
    const close = () => setMathContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMathContextMenu(null);
    };
    const timer = window.setTimeout(() => {
      window.addEventListener('mousedown', close);
      window.addEventListener('scroll', close, true);
      window.addEventListener('keydown', onKey);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [mathContextMenu]);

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
      const selectedMath = getSelectedMathState(activeEditor);
      const singleMathFormat =
        selectedMath && selectedMath.kind === 'single' ? selectedMath.format : null;
      const raw = singleMathFormat
        ? (singleMathFormat.fontSize ?? '')
        : (typeof textStyleAttrs.fontSize === 'string' ? textStyleAttrs.fontSize : '');
      const parsed = extractFontSizePx(raw);
      const current = parsed !== null ? Math.round(parsed) : DEFAULT_FONT_SIZE;

      let next = current;
      if (delta === 1) {
        const bigger = FONT_SIZES.find((sz) => sz > current);
        next = bigger ?? FONT_SIZES[FONT_SIZES.length - 1];
      } else {
        const smaller = [...FONT_SIZES].reverse().find((sz) => sz < current);
        next = smaller ?? FONT_SIZES[0];
      }

      if (applyMathOrSelectionValueFormat(activeEditor, 'fontSize', `${next}px`)) return;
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
    const selectedMath = getSelectedMathState(activeEditor);
    if (selectedMath && selectedMath.kind === 'single') {
      const nextColor = selectedMath.format.highlight ? null : lastHighlightColorRef.current;
      applyMathOrSelectionValueFormat(activeEditor, 'highlight', nextColor);
      return;
    }
    if (selectedMath && selectedMath.kind === 'range') {
      const nextColor = activeEditor.isActive('highlight') ? null : lastHighlightColorRef.current;
      applyMathOrSelectionValueFormat(activeEditor, 'highlight', nextColor);
      return;
    }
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
    fitToScreenRef.current = false;
    setManualZoom(next);
    manualZoomRef.current = next;
    flushViewState();
  }, [fitToScreen, fitZoom, manualZoom, flushViewState]);

  const handleZoomOut = useCallback(() => {
    const current = fitToScreen ? fitZoom : manualZoom;
    const next = Math.max(0.5, Math.round((current - 0.1) * 100) / 100);
    setFitToScreen(false);
    fitToScreenRef.current = false;
    setManualZoom(next);
    manualZoomRef.current = next;
    flushViewState();
  }, [fitToScreen, fitZoom, manualZoom, flushViewState]);

  const handleSetZoomPreset = useCallback(
    (scale: number) => {
      const clamped = Math.max(0.5, Math.min(2, scale));
      setFitToScreen(false);
      fitToScreenRef.current = false;
      setManualZoom(clamped);
      manualZoomRef.current = clamped;
      flushViewState();
    },
    [flushViewState],
  );

  const handleEnableFitToScreen = useCallback(() => {
    setFitToScreen(true);
    fitToScreenRef.current = true;
    lastKnownScrollRef.current = {scrollLeft: 0, scrollTop: 0};
    flushViewState();
  }, [flushViewState]);

  // Global keyboard shortcuts: Ctrl+S/O/Z/Y/F/Shift+>/Shift+</Shift+H, Alt+=/C/PageUp/PageDown, PageUp/PageDown, Delete
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (
        showNewModal ||
        showDeletePageModal ||
        showExportPdfModal ||
        showExportImagesModal ||
        showShortcutsModal ||
        bookmarkModal?.open ||
        deleteTocModal !== null ||
        trashModal !== null ||
        permanentDeleteModal !== null ||
        addToTocPopup?.open ||
        mathModal.open ||
        graphModal.open ||
        pendingAction !== null ||
        overwriteModal !== null
      )
        return;

      const target = event.target as HTMLElement | null;
      const isCodeMirrorFocused = Boolean(target?.closest('.cm-editor'));
      const isInputFocused =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        isCodeMirrorFocused;

      // Alt+= opens Math formula editor
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === '=') {
        if (!notebookRef.current || !activeEditor || isCodeMirrorFocused) return;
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
        if (isCodeMirrorFocused) return;
        const current = notebookRef.current;
        if (!current) return;
        event.preventDefault();
        const target = Math.max(0, currentPageIndexRef.current - 10);
        jumpToPage(target, true);
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === 'PageDown') {
        if (isCodeMirrorFocused) return;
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

      if (
        notebookRef.current &&
        mod &&
        !event.altKey &&
        !event.shiftKey &&
        (event.key === '\\' || event.code === 'Backslash')
      ) {
        event.preventDefault();
        handleToggleSidebar();
        return;
      }

      // Ctrl+Shift+M adds current selection / line to tree TOC
      if (
        notebookRef.current &&
        mod &&
        event.shiftKey &&
        !event.altKey &&
        key === 'm' &&
        !isInputFocused
      ) {
        if (!activeEditor || activeEditor.isDestroyed) {
          showToast('Hãy đặt con trỏ vào một dòng trong vở trước khi thêm vào mục lục.');
          return;
        }
        const currentPage = notebookRef.current.pages[currentPageIndexRef.current];
        if (!currentPage) return;
        event.preventDefault();
        openAddToTocForEditor(currentPage.id, activeEditor);
        return;
      }

      if (notebookRef.current && mod && key === 'f') {
        if (isCodeMirrorFocused) return;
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

      if (
        notebookRef.current &&
        selectedGraphRef.current &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !isInputFocused &&
        !target?.isContentEditable
      ) {
        event.preventDefault();
        handleDeleteGraph(
          selectedGraphRef.current.pageId,
          selectedGraphRef.current.graphId,
        );
        return;
      }

      if (
        notebookRef.current &&
        selectedFloatRef.current &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !isInputFocused &&
        !target?.isContentEditable
      ) {
        event.preventDefault();
        handleDeleteFloat(
          selectedFloatRef.current.pageId,
          selectedFloatRef.current.floatId,
        );
        return;
      }

      if (notebookRef.current && event.key === 'Escape' && selectedImageRef.current) {
        setSelectedImage(null);
        return;
      }

      if (notebookRef.current && event.key === 'Escape' && selectedGraphRef.current) {
        setSelectedGraph(null);
        return;
      }

      if (notebookRef.current && event.key === 'Escape' && selectedFloatRef.current) {
        setSelectedFloat(null);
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
    handleDeleteGraph,
    handleDeleteFloat,
    handleDeleteTable,
    handlePrevPage,
    handleNextPage,
    handleStepFontSize,
    handleToggleHighlight,
    handleZoomIn,
    handleZoomOut,
    handleEnableFitToScreen,
    handleToggleSidebar,
    jumpToPage,
    requestAction,
    showNewModal,
    showDeletePageModal,
    showExportPdfModal,
    showExportImagesModal,
    showShortcutsModal,
    bookmarkModal,
    deleteTocModal,
    trashModal,
    permanentDeleteModal,
    addToTocPopup,
    openAddToTocForEditor,
    showToast,
    mathModal.open,
    graphModal.open,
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
        showExportImagesModal ||
        showShortcutsModal ||
        trashModal !== null ||
        permanentDeleteModal !== null ||
        mathModal.open ||
        graphModal.open ||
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
    showExportImagesModal,
    showShortcutsModal,
    trashModal,
    permanentDeleteModal,
    mathModal.open,
    graphModal.open,
    pendingAction,
    overwriteModal,
  ]);

  const handleCreateNotebook = useCallback(
    (name: string, coverColor: string) => {
      fileLaunchClaimedRef.current = true;
      setShowNewModal(false);
      const doc = createNewNotebook(name, coverColor);
      void loadNotebook(doc, new Map(), null, null, true);
    },
    [loadNotebook],
  );

  const handleResumeDraft = useCallback(
    async (draft: StoredDraftRecord) => {
      fileLaunchClaimedRef.current = true;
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
      setViewLayoutMode(mode);
      viewLayoutModeRef.current = mode;
      flushViewState();
    },
    [flushViewState],
  );

  const handleRequestDeleteNotebook = useCallback((group: StoredNotebookDraftGroup) => {
    const primary = group.active ?? group.backup;
    if (!primary) return;
    setTrashModal({
      notebookId: group.notebookId,
      notebookName: primary.document.meta.name,
      isDirtyFromFile: Boolean(group.active?.isDirtyFromFile),
      fileName: primary.fileName,
    });
  }, []);

  const handleConfirmMoveToTrash = useCallback(async () => {
    const target = trashModal;
    if (!target) return;
    setTrashModal(null);
    try {
      await moveNotebookToTrash(target.notebookId);
      if (getLastOpenNotebookId() === target.notebookId) {
        setLastOpenNotebookId(null);
      }
      await refreshDrafts();
      showToast(`Đã chuyển “${target.notebookName}” vào thùng rác`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể chuyển vở vào thùng rác.');
    }
  }, [trashModal, refreshDrafts, showToast]);

  const handleRenameNotebookFromHome = useCallback(
    async (group: StoredNotebookDraftGroup, nextName: string) => {
      const target = group.active ?? group.backup;
      const trimmed = nextName.trim();
      if (!target || !trimmed) return;
      try {
        const updatedDoc: NotebookDocument = {
          ...target.document,
          meta: {
            ...target.document.meta,
            name: trimmed.slice(0, 80),
            updatedAt: new Date().toISOString(),
          },
        };
        const neededIds = collectReferencedAssetIds(updatedDoc.pages);
        const assets = await loadAssetsFromDb(neededIds);
        const nextDirty = target.isDirtyFromFile || Boolean(target.fileName);
        await saveActiveDraft(updatedDoc, target.fileName, nextDirty, false, assets);
        await refreshDrafts();
        showToast(`Đã đổi tên thành “${updatedDoc.meta.name}”`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không thể đổi tên vở.');
      }
    },
    [refreshDrafts, showToast],
  );

  const handleChangeNotebookColorFromHome = useCallback(
    async (group: StoredNotebookDraftGroup, nextColor: string) => {
      const target = group.active ?? group.backup;
      if (!target) return;
      try {
        const updatedDoc: NotebookDocument = {
          ...target.document,
          meta: {
            ...target.document.meta,
            coverColor: nextColor,
            updatedAt: new Date().toISOString(),
          },
        };
        const neededIds = collectReferencedAssetIds(updatedDoc.pages);
        const assets = await loadAssetsFromDb(neededIds);
        const nextDirty = target.isDirtyFromFile || Boolean(target.fileName);
        await saveActiveDraft(updatedDoc, target.fileName, nextDirty, false, assets);
        await refreshDrafts();
        showToast(`Đã đổi màu bìa cho “${updatedDoc.meta.name}”`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không thể đổi màu bìa.');
      }
    },
    [refreshDrafts, showToast],
  );

  const handleSaveNotebookToFileFromHome = useCallback(
    async (group: StoredNotebookDraftGroup) => {
      const target = group.active ?? group.backup;
      if (!target) return;
      try {
        const neededIds = collectReferencedAssetIds(target.document.pages);
        const [assets, storedHandle] = await Promise.all([
          loadAssetsFromDb(neededIds),
          loadFileHandleForNotebook(target.notebookId),
        ]);
        const isOnlyBackup = !group.active && Boolean(group.backup);
        const savedView = loadNotebookViewState(target.notebookId);
        const result = await saveNtbFile(
          target.document,
          assets,
          storedHandle?.handle ?? null,
          storedHandle?.fileName || target.fileName,
          {
            lastKnownModified: storedHandle?.lastKnownModified ?? null,
            requireBackupConfirm: isOnlyBackup,
            viewState: savedView,
          },
        );
        if (result.cancelled) return;
        if (result.conflict) {
          showToast('Tệp trên máy đã thay đổi hoặc là bản dự phòng. Hãy mở vở để xác nhận lưu.');
          return;
        }
        if (!result.saved) {
          showToast(result.errorMessage ?? 'Không thể lưu vở ra tệp.');
          return;
        }
        if (result.fileHandle) {
          await saveFileHandleForNotebook(
            target.notebookId,
            result.fileHandle,
            result.fileName,
            result.lastModified,
          );
        }
        if (!result.usedFallbackDownload && target.kind === 'active') {
          await saveActiveDraft(target.document, result.fileName, false, false, assets);
          await refreshDrafts();
        }
        showToast(
          result.usedFallbackDownload
            ? `Đã tải xuống tệp “${result.fileName}”`
            : `Đã lưu “${target.document.meta.name}” vào tệp “${result.fileName}”`,
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không thể lưu vở ra tệp.');
      }
    },
    [refreshDrafts, showToast],
  );

  const handleRestoreFromTrash = useCallback(
    async (record: StoredTrashRecord) => {
      try {
        const restored = await restoreNotebookFromTrash(record.notebookId);
        await refreshDrafts();
        if (restored) {
          showToast(`Đã khôi phục “${record.document.meta.name}”`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không thể khôi phục vở.');
      }
    },
    [refreshDrafts, showToast],
  );

  const handleRequestPermanentDelete = useCallback((record: StoredTrashRecord) => {
    setPermanentDeleteModal({
      notebookId: record.notebookId,
      notebookName: record.document.meta.name,
      storedHandle: null,
      canRemoveDiskFile: false,
      diskFileName: record.fileName ?? '',
      isDeleting: false,
      errorMessage: null,
    });
    void loadFileHandleForNotebook(record.notebookId).then((stored) => {
      if (!stored) return;
      const canRemove = supportsHandleRemove(stored.handle);
      setPermanentDeleteModal((prev) => {
        if (!prev || prev.notebookId !== record.notebookId) return prev;
        return {
          ...prev,
          storedHandle: stored.handle,
          canRemoveDiskFile: canRemove,
          diskFileName: stored.handle.name || stored.fileName || prev.diskFileName,
        };
      });
    });
  }, []);

  const handleConfirmPermanentDelete = useCallback(
    async (alsoDeleteDiskFile: boolean) => {
      const target = permanentDeleteModal;
      if (!target || target.isDeleting) return;

      setPermanentDeleteModal((prev) =>
        prev ? {...prev, isDeleting: true, errorMessage: null} : prev,
      );

      if (alsoDeleteDiskFile && target.storedHandle) {
        const removeRes = await verifyAndRemoveNotebookFile(
          target.storedHandle,
          target.notebookId,
          target.diskFileName,
        );
        if (!removeRes.removed) {
          setPermanentDeleteModal((prev) =>
            prev
              ? {
                  ...prev,
                  isDeleting: false,
                  errorMessage:
                    removeRes.errorMessage ??
                    'Không thể xóa tệp .ntb trên máy. Vở vẫn được giữ trong thùng rác.',
                }
              : prev,
          );
          return;
        }
      }

      try {
        await permanentlyDeleteFromTrash(target.notebookId);
        clearNotebookViewState(target.notebookId);
        if (getLastOpenNotebookId() === target.notebookId) {
          setLastOpenNotebookId(null);
        }
        setPermanentDeleteModal(null);
        await refreshDrafts();
        showToast(
          alsoDeleteDiskFile
            ? `Đã xóa vĩnh viễn “${target.notebookName}” và tệp trên máy`
            : `Đã xóa vĩnh viễn “${target.notebookName}”`,
        );
      } catch (err) {
        setPermanentDeleteModal((prev) =>
          prev
            ? {
                ...prev,
                isDeleting: false,
                errorMessage:
                  err instanceof Error ? err.message : 'Không thể xóa vĩnh viễn vở.',
              }
            : prev,
        );
      }
    },
    [permanentDeleteModal, refreshDrafts, showToast],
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
    return findAllMatchesInNotebook(
      notebook.pages,
      searchQuery,
      searchSchema,
      notebook.toc,
    );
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
        const matches = findAllMatchesInNotebook(
          notebook.pages,
          next,
          searchSchema,
          notebook.toc,
        );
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

  const visiblePageIndices = useMemo(
    () => visibleEntries.map((item) => item.index),
    [visibleEntries],
  );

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
      if (mode === 'inline' && !activeEditor) {
        showToast('Hãy bấm vào một trang vở trước khi chèn công thức trong dòng.');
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
      setMathContextMenu(null);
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

  const handleOpenMathContextMenu = useCallback(
    (pageId: string, ed: Editor, detail: MathContextMenuEventDetail) => {
      setEditorContextMenu(null);
      setContextMenuPaperSubOpen(false);
      setMathContextMenu({
        pageId,
        editor: ed,
        pos: detail.pos,
        mode: detail.mode,
        latex: detail.latex,
        x: detail.x,
        y: detail.y,
      });
    },
    [],
  );

  const handleOpenInsertGraph = useCallback(() => {
    const current = notebookRef.current;
    if (!current) return;
    const targetPage = current.pages[currentPageIndexRef.current];
    if (!targetPage) return;
    setGraphModal({
      open: true,
      pageId: targetPage.id,
      editGraphId: null,
      initialData: null,
    });
  }, []);

  const handleEditGraph = useCallback((pageId: string, graph: NotebookPageGraph) => {
    setGraphModal({
      open: true,
      pageId,
      editGraphId: graph.id,
      initialData: {
        mode: graph.mode,
        title: graph.title,
        network: graph.network,
        plot: graph.plot,
      },
    });
  }, []);

  const handleSaveGraph = useCallback(
    (data: GraphEditorDraft) => {
      const modal = graphModal;
      setGraphModal({open: false, pageId: null, editGraphId: null, initialData: null});
      const current = notebookRef.current;
      if (!current || !modal.pageId) return;
      const idx = current.pages.findIndex((p) => p.id === modal.pageId);
      if (idx === -1) return;
      const targetPage = current.pages[idx];
      const existing = targetPage.graphs ?? [];

      if (modal.editGraphId) {
        if (!existing.some((g) => g.id === modal.editGraphId)) return;
        const snap = captureSnapshot();
        if (snap) history.recordBeforeChange(snap);
        const nextGraphs = existing.map((g) =>
          g.id === modal.editGraphId ? {...g, ...data} : g,
        );
        const nextPages = current.pages.slice();
        nextPages[idx] = {...targetPage, graphs: nextGraphs};
        const nextDoc: NotebookDocument = {
          ...current,
          meta: {...current.meta, updatedAt: new Date().toISOString()},
          pages: nextPages,
        };
        docRevisionRef.current += 1;
        notebookRef.current = nextDoc;
        setNotebook(nextDoc);
        setSelectedGraph({pageId: modal.pageId, graphId: modal.editGraphId});
        setIsDirty(true);
        isDirtyRef.current = true;
        scheduleAutosave(nextDoc, true);
        return;
      }

      const targetStyle = resolvePagePaperStyle(targetPage, current.meta.pageSettings);
      const isTargetCornell = targetStyle === 'cornell';
      const rawGraph = createNewGraph(data);
      const newGraph = isTargetCornell ? fitNewGraphToCornellNotes(rawGraph) : rawGraph;
      const xPx = newGraph.x * A5_PAGE_WIDTH_PX;
      const blockW = newGraph.width * A5_PAGE_WIDTH_PX;
      const blockH = newGraph.height * A5_PAGE_HEIGHT_PX;
      const maxContentHeight = isTargetCornell ? CORNELL_GEOMETRY.bodyHeightPx : undefined;
      const preferredY = getPreferredInsertY({
        pageId: targetPage.id,
        blockHeight: blockH,
        activeEditor,
        viewportEl: viewportContainerRef.current,
        maxContentHeight,
      });
      const placement = resolveSmartPlacement({
        pages: current.pages,
        startPageIndex: idx,
        x: xPx,
        width: blockW,
        height: blockH,
        preferredY,
        viewportEl: viewportContainerRef.current,
        maxContentHeight,
      });

      const nextPages = current.pages.slice();
      if (placement.needsNewPage) {
        nextPages.splice(placement.targetPageIndex, 0, createBlankPage(undefined, targetStyle));
      }
      const destPage = nextPages[placement.targetPageIndex];
      if (!destPage) return;
      const destGraphs = destPage.graphs ?? [];
      if (destGraphs.length >= 20) {
        showToast('Mỗi trang chỉ hỗ trợ tối đa 20 đồ thị.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      newGraph.y = Number(
        Math.max(0, Math.min(1 - newGraph.height, writingAreaYToRatioY(placement.y))).toFixed(4),
      );
      nextPages[placement.targetPageIndex] = {
        ...destPage,
        graphs: [...destGraphs, newGraph],
      };
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      navigateToInsertedPage(idx, placement.targetPageIndex);
      setSelectedImage(null);
      setSelectedTable(null);
      setActiveTableCell(null);
      setSelectedFloat(null);
      setSelectedGraph({pageId: destPage.id, graphId: newGraph.id});
      setPendingInsert({
        nonce: ++insertNonceRef.current,
        pageId: destPage.id,
        kind: 'graph',
        itemId: newGraph.id,
      });
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);

      if (placement.needsNewPage) {
        showToast('Trang đã đầy — đã thêm trang mới và chèn đồ thị.');
      } else if (placement.targetPageIndex !== idx) {
        showToast('Trang đã đầy — đã chèn đồ thị sang trang sau.');
      }
    },
    [
      activeEditor,
      captureSnapshot,
      graphModal,
      history,
      navigateToInsertedPage,
      scheduleAutosave,
      showToast,
    ],
  );

  const handleUpdateGraphGeometry = useCallback(
    (
      pageId: string,
      graphId: string,
      next: Pick<NotebookPageGraph, 'x' | 'y' | 'width' | 'height'> & CornellBlockAttachment,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const graphs = current.pages[idx].graphs ?? [];
      if (!graphs.some((g) => g.id === graphId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        graphs: graphs.map((g) =>
          g.id === graphId ? applyCornellAttachment({...g, ...next}, next) : g,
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

  const handleToggleGraphLayer = useCallback(
    (pageId: string, graphId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const graphs = current.pages[idx].graphs ?? [];
      if (!graphs.some((g) => g.id === graphId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        graphs: graphs.map((g) =>
          g.id === graphId ? {...g, layer: g.layer === 'above' ? 'below' : 'above'} : g,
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

  const handleUpdateFloatGeometry = useCallback(
    (
      pageId: string,
      floatId: string,
      next: {x: number; y: number; width: number} & CornellBlockAttachment,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const floats = current.pages[idx].floats ?? [];
      if (!floats.some((f) => f.id === floatId)) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        floats: floats.map((f) =>
          f.id === floatId ? applyCornellAttachment({...f, ...next}, next) : f,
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

  const handleUpdateCodeFloat = useCallback(
    (
      pageId: string,
      floatId: string,
      patch: Partial<Pick<NotebookPageCodeFloat, 'code' | 'language'>>,
      coalesceKey?: string,
    ) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const floats = current.pages[idx].floats ?? [];
      if (!floats.some((f) => f.id === floatId && f.kind === 'code')) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap, coalesceKey);

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...nextPages[idx],
        floats: floats.map((f) =>
          f.id === floatId && f.kind === 'code' ? {...f, ...patch} : f,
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

  const handleEditMathFloat = useCallback((pageId: string, fl: NotebookPageMathFloat) => {
    setEditingFloatMath({pageId, floatId: fl.id});
    setMathModal({
      open: true,
      editor: null,
      editPos: null,
      initialLatex: fl.latex,
      initialMode: 'block',
    });
  }, []);

  const handleFloatInflowBlock = useCallback(
    (pageId: string, ed: Editor, target: InflowBlockContextTarget) => {
      const current = notebookRef.current;
      if (!current || ed.isDestroyed) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const page = current.pages[idx];
      const existingFloats = page.floats ?? [];
      if (existingFloats.length >= 30) {
        showToast('Mỗi trang chỉ hỗ trợ tối đa 30 khối tự do.');
        return;
      }

      const nodeAtPos = ed.state.doc.nodeAt(target.pos);
      if (
        !nodeAtPos ||
        (target.kind === 'code' && nodeAtPos.type.name !== 'codeBlock') ||
        (target.kind === 'math' && nodeAtPos.type.name !== 'mathBlock')
      ) {
        showToast('Không tìm thấy khối để thả tự do.');
        return;
      }

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const tr = ed.state.tr.delete(target.pos, target.pos + nodeAtPos.nodeSize);
      const nextContent =
        tr.doc.childCount === 0
          ? {type: 'doc', content: [{type: 'paragraph'}]}
          : (tr.doc.toJSON() as JSONContent);

      const newFloat =
        target.kind === 'code'
          ? createNewCodeFloat(
              String(nodeAtPos.attrs.language ?? target.language ?? 'javascript'),
              nodeAtPos.textContent,
              {y: target.yPx},
            )
          : createNewMathFloat(String(nodeAtPos.attrs.latex ?? target.latex ?? ''), {
              y: target.yPx,
            });

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...page,
        content: nextContent,
        floats: [...existingFloats, newFloat],
      };
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSyncNonce((n) => n + 1);
      setSelectedImage(null);
      setSelectedGraph(null);
      setSelectedTable(null);
      setActiveTableCell(null);
      setSelectedFloat({pageId, floatId: newFloat.id});
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast('Đã chuyển thành khối tự do. Kéo tay cầm để di chuyển.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleDockFloatToFlow = useCallback(
    (pageId: string, floatId: string) => {
      const current = notebookRef.current;
      if (!current) return;
      const idx = current.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const page = current.pages[idx];
      const floats = page.floats ?? [];
      const fl = floats.find((f) => f.id === floatId);
      if (!fl) return;

      const snap = captureSnapshot();
      if (snap) history.recordBeforeChange(snap);

      const blockJson: JSONContent =
        fl.kind === 'code'
          ? {
              type: 'codeBlock',
              attrs: {language: fl.language},
              content: fl.code ? [{type: 'text', text: fl.code}] : [],
            }
          : {
              type: 'mathBlock',
              attrs: {latex: fl.latex},
            };

      const existingNodes = Array.isArray(page.content.content)
        ? page.content.content.slice()
        : [];
      const isSingleEmptyParagraph =
        existingNodes.length === 1 &&
        existingNodes[0]?.type === 'paragraph' &&
        (!existingNodes[0].content || existingNodes[0].content.length === 0);
      const nextNodes = isSingleEmptyParagraph
        ? [blockJson, {type: 'paragraph'}]
        : [...existingNodes, blockJson];

      const nextPages = current.pages.slice();
      nextPages[idx] = {
        ...page,
        content: {type: 'doc', content: nextNodes},
        floats: floats.filter((f) => f.id !== floatId),
      };
      const nextDoc: NotebookDocument = {
        ...current,
        meta: {...current.meta, updatedAt: new Date().toISOString()},
        pages: nextPages,
      };
      docRevisionRef.current += 1;
      notebookRef.current = nextDoc;
      setNotebook(nextDoc);
      setSyncNonce((n) => n + 1);
      setSelectedFloat((prev) =>
        prev && prev.pageId === pageId && prev.floatId === floatId ? null : prev,
      );
      setIsDirty(true);
      isDirtyRef.current = true;
      scheduleAutosave(nextDoc, true);
      showToast('Đã đưa khối về dòng văn bản.');
    },
    [captureSnapshot, history, scheduleAutosave, showToast],
  );

  const handleSaveMath = useCallback(
    (latex: string, mode: 'inline' | 'block') => {
      const floatTarget = editingFloatMath;
      setEditingFloatMath(null);
      const targetEditor = mathModal.editor ?? activeEditor;
      const editPos = mathModal.editPos;
      setMathModal((prev) => ({...prev, open: false}));

      if (floatTarget) {
        const current = notebookRef.current;
        if (!current) return;
        const idx = current.pages.findIndex((p) => p.id === floatTarget.pageId);
        if (idx === -1) return;
        const floats = current.pages[idx].floats ?? [];
        if (!floats.some((f) => f.id === floatTarget.floatId && f.kind === 'math')) return;

        const snap = captureSnapshot();
        if (snap) history.recordBeforeChange(snap);

        const nextPages = current.pages.slice();
        nextPages[idx] = {
          ...nextPages[idx],
          floats: floats.map((f) =>
            f.id === floatTarget.floatId && f.kind === 'math' ? {...f, latex} : f,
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
        return;
      }

      if (typeof editPos === 'number') {
        if (!targetEditor || targetEditor.isDestroyed) return;
        const existingNode = targetEditor.state.doc.nodeAt(editPos);
        if (existingNode) {
          const preservedFormat = sanitizeMathFormatAttrs(existingNode.attrs);
          const nextAttrs: Record<string, unknown> = {
            ...preservedFormat,
            latex,
          };
          if (
            mode === 'block' &&
            typeof existingNode.attrs?.blockId === 'string' &&
            existingNode.attrs.blockId
          ) {
            nextAttrs.blockId = existingNode.attrs.blockId;
          }
          const nodeJson: JSONContent =
            mode === 'block'
              ? {type: 'mathBlock', attrs: nextAttrs}
              : {type: 'mathInline', attrs: nextAttrs};
          targetEditor
            .chain()
            .focus()
            .insertContentAt({from: editPos, to: editPos + existingNode.nodeSize}, nodeJson)
            .run();
          return;
        }
      }

      if (mode === 'block') {
        const current = notebookRef.current;
        if (!current) return;
        const idx = currentPageIndexRef.current;
        const targetPage = current.pages[idx];
        if (!targetPage) return;

        const targetStyle = resolvePagePaperStyle(targetPage, current.meta.pageSettings);
        const isTargetCornell = targetStyle === 'cornell';
        const rawFloat = createNewMathFloat(latex);
        const newFloat = isTargetCornell ? fitNewFloatToCornellNotes(rawFloat) : rawFloat;
        const blockHeight = estimateFloatHeightPx(newFloat);
        const maxContentHeight = isTargetCornell ? CORNELL_GEOMETRY.bodyHeightPx : undefined;
        const preferredY = getPreferredInsertY({
          pageId: targetPage.id,
          blockHeight,
          activeEditor,
          viewportEl: viewportContainerRef.current,
          maxContentHeight,
        });
        const placement = resolveSmartPlacement({
          pages: current.pages,
          startPageIndex: idx,
          x: newFloat.x,
          width: newFloat.width,
          height: blockHeight,
          preferredY,
          viewportEl: viewportContainerRef.current,
          maxContentHeight,
        });

        const nextPages = current.pages.slice();
        if (placement.needsNewPage) {
          nextPages.splice(placement.targetPageIndex, 0, createBlankPage(undefined, targetStyle));
        }
        const destPage = nextPages[placement.targetPageIndex];
        if (!destPage) return;
        const destFloats = destPage.floats ?? [];
        if (destFloats.length >= 30) {
          showToast('Mỗi trang chỉ hỗ trợ tối đa 30 khối tự do.');
          return;
        }

        const snap = captureSnapshot();
        if (snap) history.recordBeforeChange(snap);

        newFloat.y = placement.y;
        nextPages[placement.targetPageIndex] = {
          ...destPage,
          floats: [...destFloats, newFloat],
        };
        const nextDoc: NotebookDocument = {
          ...current,
          meta: {...current.meta, updatedAt: new Date().toISOString()},
          pages: nextPages,
        };
        docRevisionRef.current += 1;
        notebookRef.current = nextDoc;
        setNotebook(nextDoc);
        navigateToInsertedPage(idx, placement.targetPageIndex);
        setSelectedImage(null);
        setSelectedGraph(null);
        setSelectedTable(null);
        setActiveTableCell(null);
        setSelectedFloat({pageId: destPage.id, floatId: newFloat.id});
        setPendingInsert({
          nonce: ++insertNonceRef.current,
          pageId: destPage.id,
          kind: 'math',
          itemId: newFloat.id,
        });
        setIsDirty(true);
        isDirtyRef.current = true;
        scheduleAutosave(nextDoc, true);

        if (placement.needsNewPage) {
          showToast('Trang đã đầy — đã thêm trang mới và chèn công thức.');
        } else if (placement.targetPageIndex !== idx) {
          showToast('Trang đã đầy — đã chèn công thức sang trang sau.');
        }
        return;
      }

      if (!targetEditor || targetEditor.isDestroyed) return;
      targetEditor.chain().focus().insertContent({type: 'mathInline', attrs: {latex}}).run();
    },
    [
      activeEditor,
      captureSnapshot,
      editingFloatMath,
      history,
      mathModal.editor,
      mathModal.editPos,
      navigateToInsertedPage,
      scheduleAutosave,
      showToast,
    ],
  );

  const handleDeleteMath = useCallback(() => {
    const floatTarget = editingFloatMath;
    setEditingFloatMath(null);
    const targetEditor = mathModal.editor ?? activeEditor;
    const editPos = mathModal.editPos;
    setMathModal((prev) => ({...prev, open: false}));
    if (floatTarget) {
      handleDeleteFloat(floatTarget.pageId, floatTarget.floatId);
      return;
    }
    if (!targetEditor || targetEditor.isDestroyed || typeof editPos !== 'number') return;
    const existingNode = targetEditor.state.doc.nodeAt(editPos);
    if (!existingNode) return;
    targetEditor
      .chain()
      .focus()
      .deleteRange({from: editPos, to: editPos + existingNode.nodeSize})
      .run();
  }, [activeEditor, editingFloatMath, handleDeleteFloat, mathModal.editor, mathModal.editPos]);

  const handleInsertCodeBlock = useCallback(() => {
    const current = notebookRef.current;
    if (!current) return;
    const idx = currentPageIndexRef.current;
    const targetPage = current.pages[idx];
    if (!targetPage) return;

    const targetStyle = resolvePagePaperStyle(targetPage, current.meta.pageSettings);
    const isTargetCornell = targetStyle === 'cornell';
    const rawFloat = createNewCodeFloat('javascript', '');
    const newFloat = isTargetCornell ? fitNewFloatToCornellNotes(rawFloat) : rawFloat;
    const blockHeight = estimateFloatHeightPx(newFloat);
    const maxContentHeight = isTargetCornell ? CORNELL_GEOMETRY.bodyHeightPx : undefined;
    const preferredY = getPreferredInsertY({
      pageId: targetPage.id,
      blockHeight,
      activeEditor,
      viewportEl: viewportContainerRef.current,
      maxContentHeight,
    });
    const placement = resolveSmartPlacement({
      pages: current.pages,
      startPageIndex: idx,
      x: newFloat.x,
      width: newFloat.width,
      height: blockHeight,
      preferredY,
      viewportEl: viewportContainerRef.current,
      maxContentHeight,
    });

    const nextPages = current.pages.slice();
    if (placement.needsNewPage) {
      nextPages.splice(placement.targetPageIndex, 0, createBlankPage(undefined, targetStyle));
    }
    const destPage = nextPages[placement.targetPageIndex];
    if (!destPage) return;
    const destFloats = destPage.floats ?? [];
    if (destFloats.length >= 30) {
      showToast('Mỗi trang chỉ hỗ trợ tối đa 30 khối tự do.');
      return;
    }

    const snap = captureSnapshot();
    if (snap) history.recordBeforeChange(snap);

    newFloat.y = placement.y;
    nextPages[placement.targetPageIndex] = {
      ...destPage,
      floats: [...destFloats, newFloat],
    };
    const nextDoc: NotebookDocument = {
      ...current,
      meta: {...current.meta, updatedAt: new Date().toISOString()},
      pages: nextPages,
    };
    const nonce = ++insertNonceRef.current;
    docRevisionRef.current += 1;
    notebookRef.current = nextDoc;
    setNotebook(nextDoc);
    navigateToInsertedPage(idx, placement.targetPageIndex);
    setSelectedImage(null);
    setSelectedGraph(null);
    setSelectedTable(null);
    setActiveTableCell(null);
    setSelectedFloat({pageId: destPage.id, floatId: newFloat.id});
    setPendingCodeFocus({pageId: destPage.id, floatId: newFloat.id, nonce});
    setPendingInsert({
      nonce,
      pageId: destPage.id,
      kind: 'code',
      itemId: newFloat.id,
      focusCode: true,
    });
    setIsDirty(true);
    isDirtyRef.current = true;
    scheduleAutosave(nextDoc, true);

    if (placement.needsNewPage) {
      showToast('Trang đã đầy — đã thêm trang mới và chèn khối code.');
    } else if (placement.targetPageIndex !== idx) {
      showToast('Trang đã đầy — đã chèn khối code sang trang sau.');
    }
  }, [
    activeEditor,
    captureSnapshot,
    history,
    navigateToInsertedPage,
    scheduleAutosave,
    showToast,
  ]);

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
        checkingStartupNotebook ? (
          <div className="flex h-full items-center justify-center bg-[var(--desk-bg)] text-sm text-[var(--text-secondary)]">
            Đang mở lại vở...
          </div>
        ) : (
        <StartScreen
          draftGroups={draftGroups}
          trashRecords={trashRecords}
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
          onRenameNotebook={handleRenameNotebookFromHome}
          onChangeNotebookColor={handleChangeNotebookColorFromHome}
          onSaveNotebookToFile={handleSaveNotebookToFileFromHome}
          onRequestDeleteNotebook={handleRequestDeleteNotebook}
          onRestoreFromTrash={(record) => void handleRestoreFromTrash(record)}
          onRequestPermanentDelete={handleRequestPermanentDelete}
        />
        )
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
            activeTab={ribbonTab}
            onChangeTab={handleChangeRibbonTab}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onBackHome={() => requestAction('home')}
            onNewNotebook={() => requestAction('new')}
            onOpenFile={() => requestAction('open')}
            onSave={() => void handleSave(false)}
            onSaveAs={() => void handleSave(true)}
            onExportPdf={() => setShowExportPdfModal(true)}
            onExportImages={() => setShowExportImagesModal(true)}
            onAddPage={handleAddPage}
            onToggleBookmark={() => {
              if (currentPageObj) handleToggleBookmark(currentPageObj.id);
            }}
            onJumpToPage={(idx) => jumpToPage(idx, true)}
            onChangeLayoutMode={handleChangeLayoutMode}
            onToggleRedMargin={handleToggleRedMargin}
            onTogglePageFlip={handleTogglePageFlip}
            onChangeTheme={setThemePreference}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onSetZoomPreset={handleSetZoomPreset}
            onEnableFitToScreen={handleEnableFitToScreen}
            onToggleAllRedactions={handleToggleAllRedactions}
            onToggleRedactionMark={handleToggleRedactionMark}
            onHighlightColorPicked={(color) => {
              lastHighlightColorRef.current = color;
              scheduleViewStateSave();
            }}
            onInsertMath={handleOpenInsertMath}
            onInsertCodeBlock={handleInsertCodeBlock}
            onInsertTable={handleInsertTable}
            onInsertTableTemplate={handleInsertTableTemplate}
            onInsertGraph={handleOpenInsertGraph}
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
            paperStyle={resolvePagePaperStyle(currentPageObj, notebook.meta.pageSettings)}
            onApplyPaperStyle={handleApplyPaperStyle}
            hasSelectedTable={Boolean(activeTableCell || selectedTable)}
            selectedTableData={(() => {
              const pId = activeTableCell?.pageId ?? selectedTable?.pageId;
              const tId = activeTableCell?.tableId ?? selectedTable?.tableId;
              if (!pId || !tId) return null;
              const pg = notebook.pages.find((p) => p.id === pId);
              return pg?.tables?.find((t) => t.id === tId) ?? null;
            })()}
            selectedTableSelection={
              tableCellSelection &&
              tableCellSelection.tableId === (activeTableCell?.tableId ?? selectedTable?.tableId)
                ? tableCellSelection.range
                : null
            }
            onTableCellStyleChange={handleTableCellStyleChange}
            onTableStyleOptionsChange={handleTableStyleOptionsChange}
            onMergeTableCells={handleMergeTableCells}
            onSplitTableCell={handleSplitTableCell}
            onDistributeTableCols={handleDistributeTableCols}
            onTableInsertRow={(dir) => {
              const ctx = getActiveTableContext();
              if (!ctx) return;
              const rowIdx = dir === 'above' ? ctx.range.anchor.row : ctx.range.focus.row + 1;
              handleInsertTableRow(
                ctx.page.id,
                ctx.table.id,
                rowIdx,
                estimateTableHeightPx(ctx.table),
                false,
              );
            }}
            onTableInsertCol={(dir) => {
              const ctx = getActiveTableContext();
              if (!ctx) return;
              const colIdx = dir === 'left' ? ctx.range.anchor.col : ctx.range.focus.col + 1;
              handleInsertTableCol(ctx.page.id, ctx.table.id, colIdx);
            }}
            onTableDeleteRow={() => {
              const ctx = getActiveTableContext();
              if (!ctx) return;
              handleDeleteTableRow(ctx.page.id, ctx.table.id, ctx.range.anchor.row);
            }}
            onTableDeleteCol={() => {
              const ctx = getActiveTableContext();
              if (!ctx) return;
              handleDeleteTableCol(ctx.page.id, ctx.table.id, ctx.range.anchor.col);
            }}
            onTableDelete={() => {
              const ctx = getActiveTableContext();
              if (!ctx) return;
              handleDeleteTable(ctx.page.id, ctx.table.id);
            }}
          />

          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <NotebookSidebar
              open={sidebarOpen}
              notebookId={notebook.meta.id}
              notebookName={notebook.meta.name}
              pages={notebook.pages}
              tocItems={notebook.toc ?? []}
              currentPageIndex={currentPageIndex}
              visiblePageIndices={visiblePageIndices}
              activeSearchMatch={activeSearchMatch}
              activeTab={sidebarTab}
              onChangeTab={handleChangeSidebarTab}
              collapsedIds={collapsedTocIdsSet}
              onChangeCollapsedIds={handleCollapsedTocIdsChange}
              onToggleOpen={handleToggleSidebar}
              onJumpToPage={(idx) => jumpToPage(idx, true)}
              onJumpToTocItem={handleJumpToTocItem}
              onCreateTocItem={handleCreateTocItem}
              onRenameTocItem={handleRenameTocItem}
              onDeleteTocItem={handleDeleteTocItem}
              onMoveTocItem={handleMoveTocItem}
              onAttachTocToCursor={handleAttachTocToCursor}
              onAttachTocToPageNumber={handleAttachTocToPageNumber}
              onEditBookmark={handleOpenEditBookmark}
              onDeleteBookmark={handleDeleteBookmark}
            />

            <div className="flex min-w-0 flex-1 flex-col">
              <PageViewport
                layoutMode={layoutMode}
                hasTwoSheetsInSpread={layoutMode === 'spread'}
                fitToScreen={fitToScreen}
                zoom={effectiveZoom}
                flipState={pageFlip.flipState}
                scrollContainerRef={viewportContainerRef}
                pendingScrollRestore={pendingScrollRestore}
                onConsumeScrollRestore={handleConsumeScrollRestore}
                onScrollChange={handleViewportScrollChange}
                onFitZoomChange={setFitZoom}
                onWheelZoom={handleSetZoomPreset}
              >
              <NotebookCodePrefsContext.Provider value={codePrefsValue}>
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
                    paperStyle={resolvePagePaperStyle(item.page, notebook.meta.pageSettings)}
                    onUpdateCornell={handleUpdateCornell}
                    onToggleCornellNotesHidden={handleToggleCornellNotesHidden}
                    pendingCueFocus={pendingCueFocus}
                    revealedIds={revealedIds}
                    selectedImageId={
                      selectedImage && selectedImage.pageId === item.page.id
                        ? selectedImage.imageId
                        : null
                    }
                    pendingFocus={pendingFocus}
                    pendingFlash={pendingFlash}
                    searchQuery={searchOpen ? searchQuery : ''}
                    activeSearchMatch={activeSearchMatch}
                    presetMarksRef={presetMarksRef}
                    getExistingBlockIds={getExistingBlockIds}
                    getAssetUrl={getAssetUrl}
                    onSelectImage={handleSelectImage}
                    onInsertImageFiles={(pageId, files, dropRatio) => {
                      void handleInsertImageFiles(pageId, files, dropRatio);
                    }}
                    onUpdateImageGeometry={handleUpdateImageGeometry}
                    onToggleImageLayer={handleToggleImageLayer}
                    onDeleteImage={handleDeleteImage}
                    onConsumeFocus={handleConsumeFocus}
                    onConsumeFlash={handleConsumeFlash}
                    onOpenEditorContextMenu={handleOpenEditorContextMenu}
                    onMathContextMenu={handleOpenMathContextMenu}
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
                    tableCellSelection={
                      tableCellSelection && tableCellSelection.pageId === item.page.id
                        ? tableCellSelection.range
                        : null
                    }
                    onFocusTableCell={handleFocusTableCell}
                    onSelectTable={handleSelectTable}
                    onSelectTableCellRange={setTableCellSelection}
                    onTableContextAction={handleTableContextAction}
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
                    selectedGraphId={
                      selectedGraph && selectedGraph.pageId === item.page.id
                        ? selectedGraph.graphId
                        : null
                    }
                    onSelectGraph={handleSelectGraph}
                    onEditGraph={handleEditGraph}
                    onUpdateGraphGeometry={handleUpdateGraphGeometry}
                    onToggleGraphLayer={handleToggleGraphLayer}
                    onDeleteGraph={handleDeleteGraph}
                    selectedFloat={
                      selectedFloat && selectedFloat.pageId === item.page.id
                        ? selectedFloat
                        : null
                    }
                    onSelectFloat={handleSelectFloat}
                    onUpdateFloatGeometry={handleUpdateFloatGeometry}
                    onUpdateCodeFloat={handleUpdateCodeFloat}
                    onEditMathFloat={handleEditMathFloat}
                    onDockFloatToFlow={handleDockFloatToFlow}
                    onDeleteFloat={handleDeleteFloat}
                    flashingInsert={flashingInsert}
                    pendingCodeFocus={pendingCodeFocus}
                    onToast={showToast}
                  />
                ))}
              </NotebookCodePrefsContext.Provider>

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
            </div>
          </div>

          <SearchBar
            open={searchOpen}
            query={searchQuery}
            matchCount={searchMatches.length}
            activeIndex={safeSearchIndex}
            focusNonce={searchFocusNonce}
            activeMetaKind={activeSearchMatch?.metaKind}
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
            currentPageObj?.graphs,
            currentPageObj?.floats,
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

      <BookmarkModal
        open={Boolean(bookmarkModal?.open)}
        mode={bookmarkModal?.mode ?? 'create'}
        pageNumber={bookmarkModal?.pageNumber ?? 1}
        initialName={bookmarkModal?.initialName ?? ''}
        initialDescription={bookmarkModal?.initialDescription ?? ''}
        onSave={handleSaveBookmark}
        onCancel={() => setBookmarkModal(null)}
      />

      <DeleteTocModal
        open={deleteTocModal !== null}
        itemTitle={deleteTocModal?.title ?? ''}
        descendantCount={deleteTocModal?.descendantCount ?? 0}
        onConfirm={() => {
          const target = deleteTocModal;
          setDeleteTocModal(null);
          if (target) performDeleteTocBranch(target.id);
        }}
        onCancel={() => setDeleteTocModal(null)}
      />

      <TrashNotebookModal
        open={trashModal !== null}
        notebookName={trashModal?.notebookName ?? ''}
        isDirtyFromFile={Boolean(trashModal?.isDirtyFromFile)}
        fileName={trashModal?.fileName ?? null}
        onConfirm={() => void handleConfirmMoveToTrash()}
        onCancel={() => setTrashModal(null)}
      />

      <PermanentDeleteModal
        open={permanentDeleteModal !== null}
        notebookName={permanentDeleteModal?.notebookName ?? ''}
        canRemoveDiskFile={Boolean(permanentDeleteModal?.canRemoveDiskFile)}
        diskFileName={permanentDeleteModal?.diskFileName ?? ''}
        isDeleting={Boolean(permanentDeleteModal?.isDeleting)}
        errorMessage={permanentDeleteModal?.errorMessage ?? null}
        onConfirm={(alsoDeleteDiskFile) => void handleConfirmPermanentDelete(alsoDeleteDiskFile)}
        onCancel={() => {
          if (!permanentDeleteModal?.isDeleting) setPermanentDeleteModal(null);
        }}
      />

      {editorContextMenu && (
        <div
          className="fixed z-50 min-w-[205px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-1 shadow-xl"
          style={{
            left: `${Math.min(
              editorContextMenu.x,
              window.innerWidth - (contextMenuPaperSubOpen ? 290 : 220),
            )}px`,
            top: `${Math.min(
              editorContextMenu.y,
              window.innerHeight - (contextMenuPaperSubOpen ? 320 : 120),
            )}px`,
          }}
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const menu = editorContextMenu;
              setEditorContextMenu(null);
              openAddToTocForEditor(menu.pageId, menu.editor, {x: menu.x, y: menu.y});
            }}
            className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            <span className="inline-flex items-center gap-2">
              <FolderTree className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
              Thêm vào mục lục
            </span>
            <kbd className="text-[10px] text-[var(--text-muted)]">Ctrl+Shift+M</kbd>
          </button>
          {notebook &&
            resolvePagePaperStyle(
              notebook.pages.find((p) => p.id === editorContextMenu.pageId),
              notebook.meta.pageSettings,
            ) === 'cornell' && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const menu = editorContextMenu;
                    setEditorContextMenu(null);
                    handleAddCornellPairFromContextMenu(
                      menu.pageId,
                      menu.editor,
                      menu.from,
                      menu.to,
                    );
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
                  <span>Thêm câu hỏi</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const menu = editorContextMenu;
                    setEditorContextMenu(null);
                    handleEndCornellAnswerHere(menu.pageId, menu.editor, menu.from);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.9} />
                  <span>Kết thúc đáp án tại đây</span>
                </button>
              </>
            )}
          {editorContextMenu.inflowBlock && (
            <>
              <div className="my-1 h-px bg-[var(--chrome-border)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const menu = editorContextMenu;
                  setEditorContextMenu(null);
                  if (menu.inflowBlock) {
                    handleFloatInflowBlock(menu.pageId, menu.editor, menu.inflowBlock);
                  }
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
              >
                <MoveUpRight className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
                <span>
                  Thả tự do ({editorContextMenu.inflowBlock.kind === 'code' ? 'khối code' : 'công thức'})
                </span>
              </button>
            </>
          )}
          {!editorContextMenu.inflowBlock && notebook && (
            <>
              <div className="my-1 h-px bg-[var(--chrome-border)]" />
              <button
                type="button"
                role="menuitem"
                aria-expanded={contextMenuPaperSubOpen}
                onClick={() => setContextMenuPaperSubOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
              >
                <span>Kiểu giấy</span>
                <span className="text-[10px] text-[var(--text-muted)]">
                  {contextMenuPaperSubOpen ? '▾' : '▸'}
                </span>
              </button>
              {contextMenuPaperSubOpen && (
                <div className="mt-1 border-t border-[var(--chrome-border)] pt-1">
                  <PaperStylePickerPanel
                    currentStyle={resolvePagePaperStyle(
                      notebook.pages.find((p) => p.id === editorContextMenu.pageId),
                      notebook.meta.pageSettings,
                    )}
                    onApply={(style, scope) => {
                      const targetIdx = notebook.pages.findIndex(
                        (p) => p.id === editorContextMenu.pageId,
                      );
                      if (targetIdx >= 0) {
                        currentPageIndexRef.current = targetIdx;
                        setCurrentPageIndex(targetIdx);
                      }
                      setEditorContextMenu(null);
                      setContextMenuPaperSubOpen(false);
                      handleApplyPaperStyle(style, scope);
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}

      <ConfirmPaperStyleAllModal
        open={pendingPaperStyleAll !== null}
        targetStyle={pendingPaperStyleAll?.style ?? 'lined'}
        totalPagesBefore={notebook?.pages.length ?? 0}
        addedPageCount={pendingPaperStyleAll?.addedPageCount ?? 0}
        onConfirm={handleConfirmPaperStyleAll}
        onCancel={() => setPendingPaperStyleAll(null)}
      />

      {notebook && (
        <AddToTocPopup
          open={Boolean(addToTocPopup?.open)}
          anchorRect={addToTocPopup?.anchorRect ?? {left: 160, top: 200, bottom: 224}}
          notebookName={notebook.meta.name}
          tocItems={notebook.toc ?? []}
          initialTitle={addToTocPopup?.initialTitle ?? ''}
          initialParentId={getLastTocParentId(notebook.meta.id)}
          onSave={handleSaveAddToTocPopup}
          onCancel={handleCancelAddToTocPopup}
        />
      )}

      <MathEditorModal
        open={mathModal.open}
        isEditing={mathModal.editPos !== null || editingFloatMath !== null}
        initialLatex={mathModal.initialLatex}
        initialMode={mathModal.initialMode}
        onSave={handleSaveMath}
        onDelete={
          mathModal.editPos !== null || editingFloatMath !== null
            ? handleDeleteMath
            : undefined
        }
        onClose={() => {
          setEditingFloatMath(null);
          setMathModal((prev) => ({...prev, open: false}));
        }}
      />

      <GraphEditorModal
        open={graphModal.open}
        isEditing={graphModal.editGraphId !== null}
        initialData={graphModal.initialData}
        onSave={handleSaveGraph}
        onDelete={
          graphModal.editGraphId && graphModal.pageId
            ? () => {
                const pid = graphModal.pageId!;
                const gid = graphModal.editGraphId!;
                setGraphModal({open: false, pageId: null, editGraphId: null, initialData: null});
                handleDeleteGraph(pid, gid);
              }
            : undefined
        }
        onClose={() =>
          setGraphModal({open: false, pageId: null, editGraphId: null, initialData: null})
        }
      />

      {mathContextMenu && (
        <div
          className="fixed z-50 min-w-[180px] rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-1 shadow-xl"
          style={{
            left: `${Math.min(mathContextMenu.x, window.innerWidth - 196)}px`,
            top: `${Math.min(mathContextMenu.y, window.innerHeight - 130)}px`,
          }}
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const menu = mathContextMenu;
              setMathContextMenu(null);
              handleEditMath(menu.pageId, menu.editor, {
                pos: menu.pos,
                mode: menu.mode,
                latex: menu.latex,
              });
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            <Pencil className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
            <span>Sửa</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const latex = mathContextMenu.latex;
              setMathContextMenu(null);
              if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                void navigator.clipboard
                  .writeText(latex)
                  .then(() => showToast('Đã sao chép LaTeX.'))
                  .catch(() => showToast('Không thể sao chép LaTeX.'));
              } else {
                showToast('Trình duyệt không hỗ trợ sao chép tự động.');
              }
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.9} />
            <span>Sao chép LaTeX</span>
          </button>
          <div className="my-1 h-px bg-[var(--chrome-border)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const menu = mathContextMenu;
              setMathContextMenu(null);
              if (!menu.editor.isDestroyed) {
                const targetNode = menu.editor.state.doc.nodeAt(menu.pos);
                if (targetNode) {
                  const tr = menu.editor.state.tr.delete(
                    menu.pos,
                    menu.pos + targetNode.nodeSize,
                  );
                  menu.editor.view.dispatch(tr);
                }
              }
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--surface-danger-ink)] hover:bg-[var(--surface-danger-bg)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Xóa</span>
          </button>
        </div>
      )}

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

      <ExportImagesModal
        open={showExportImagesModal && Boolean(notebook)}
        notebookName={notebook?.meta.name ?? ''}
        totalPages={notebook?.pages.length ?? 1}
        currentPageNumber={currentPageIndex + 1}
        isExporting={imageExportJob !== null}
        progressLabel={imageExportProgress}
        onExport={(options: ExportImagesOptions) => {
          setImageExportProgress('Đang chuẩn bị...');
          setImageExportJob(options);
        }}
        onClose={() => {
          if (!imageExportJob) setShowExportImagesModal(false);
        }}
      />

      {notebook && printJob && (
        <PrintDocument
          notebook={notebook}
          job={printJob}
          getAssetUrl={getAssetUrl}
          onDone={() => setPrintJob(null)}
        />
      )}

      {notebook && imageExportJob && (
        <ImageExportRunner
          notebook={notebook}
          job={imageExportJob}
          getAssetUrl={getAssetUrl}
          onProgress={(label) => setImageExportProgress(label)}
          onSuccess={(message) => {
            setShowExportImagesModal(false);
            showToast(message);
          }}
          onError={(message) => {
            showToast(`Lỗi xuất ảnh: ${message}`);
          }}
          onDone={() => {
            setImageExportJob(null);
            setImageExportProgress(null);
          }}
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
