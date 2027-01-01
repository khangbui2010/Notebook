import type {Editor} from '@tiptap/react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Bold,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  Code2,
  Columns2,
  Eye,
  EyeOff,
  File,
  FilePlus2,
  FlipHorizontal2,
  FolderOpen,
  Grid3x3,
  Heading,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Keyboard,
  LayoutTemplate,
  LineChart,
  Maximize2,
  Merge,
  Monitor,
  Moon,
  PaintBucket,
  Printer,
  Redo2,
  Rows2,
  Save,
  SaveAll,
  Sigma,
  Split,
  Square,
  Sun,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONT_SIZE,
  FONT_SIZES,
  HIGHLIGHT_COLORS,
  INK_COLORS,
  NOTEBOOK_FONTS,
  resolveFontCssFamily,
} from '../../editor/fonts';
import {
  applyMathOrSelectionValueFormat,
  extractFontSizePx,
  getSelectedMathState,
  hasLatexTextCommand,
  toggleMathOrSelectionBoolFormat,
} from '../../editor/extensions/mathFormat';
import {
  A5_LINES_PER_PAGE,
  type NotebookLayoutMode,
  type NotebookPage,
  type NotebookPageTable,
  type NotebookPaperStyle,
  type NotebookRibbonTab,
  type NotebookTableBorderStyle,
  type NotebookTableHAlign,
  type NotebookTableVAlign,
} from '../../types/notebook';
import type {ThemePreference} from '../../hooks/useTheme';
import type {PaperStyleScope} from '../../utils/paperStyles';
import {
  canMergeRect,
  canSplitCell,
  expandSelectionToMerges,
  findAnchorCoord,
  TABLE_BORDER_COLOR_SWATCHES,
  TABLE_CELL_BG_SWATCHES,
  TABLE_TEMPLATES,
  type TableCellStylePatch,
  type TableSelectionRange,
} from '../../utils/tableOps';
import {ColorPalettePopover} from '../common/ColorPalettePopover';
import {PWAInstallButton} from '../common/PWAInstallButton';
import {PWAUpdateButton} from '../common/PWAUpdateButton';
import {PaperStylePickerButton} from './PaperStylePicker';
import {TableGridPicker} from './TableGridPicker';

type RibbonTab = NotebookRibbonTab;

const ZOOM_PRESETS = [0.5, 0.65, 0.75, 0.9, 1, 1.15, 1.25, 1.5, 1.75, 2];

interface ToolbarProps {
  editor: Editor | null;
  notebookName: string;
  coverColor: string;
  fileName: string | null;
  isDirty: boolean;
  autosaveFailed: boolean;
  pages: NotebookPage[];
  currentPageIndex: number;
  currentPageBookmarked: boolean;
  layoutMode: NotebookLayoutMode;
  showRedMargin: boolean;
  pageFlipEnabled: boolean;
  pageFlipReducedMotion: boolean;
  themePreference: ThemePreference;
  fitToScreen: boolean;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  redactionCount: number;
  allRedactionsRevealed: boolean;
  isInstalled: boolean;
  isInstallable: boolean;
  hasUpdate: boolean;
  selectionTick: number;
  activeTab?: RibbonTab;
  onChangeTab?: (tab: RibbonTab) => void;
  onUndo: () => void;
  onRedo: () => void;
  onBackHome: () => void;
  onNewNotebook: () => void;
  onOpenFile: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExportPdf: () => void;
  onExportImages: () => void;
  onAddPage: () => void;
  onToggleBookmark: () => void;
  onJumpToPage: (pageIndex: number) => void;
  onChangeLayoutMode: (mode: NotebookLayoutMode) => void;
  onToggleRedMargin: () => void;
  onTogglePageFlip: () => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoomPreset: (scale: number) => void;
  onEnableFitToScreen: () => void;
  onToggleAllRedactions: () => void;
  onToggleRedactionMark: () => void;
  onHighlightColorPicked: (color: string) => void;
  onInsertMath: (mode: 'inline' | 'block') => void;
  onInsertCodeBlock: () => void;
  onInsertTable: (rows: number, cols: number) => void;
  onInsertGraph: () => void;
  onPickImageFiles: (files: File[]) => void;
  onOpenShortcuts: () => void;
  onInstall: () => void;
  onShowInstallGuide: () => void;
  onApplyUpdate: () => void;
  paperStyle?: NotebookPaperStyle;
  onApplyPaperStyle?: (style: NotebookPaperStyle, scope: PaperStyleScope) => void;
  hasSelectedTable?: boolean;
  selectedTableData?: NotebookPageTable | null;
  selectedTableSelection?: TableSelectionRange | null;
  onTableCellStyleChange?: (patch: TableCellStylePatch) => void;
  onTableStyleOptionsChange?: (patch: {
    headerRow?: boolean;
    borderStyle?: NotebookTableBorderStyle;
    borderColor?: string | null;
    borderWidth?: number;
  }) => void;
  onMergeTableCells?: () => void;
  onSplitTableCell?: () => void;
  onDistributeTableCols?: () => void;
  onInsertTableTemplate?: (templateId: string) => void;
  onTableInsertRow?: (dir: 'above' | 'below') => void;
  onTableInsertCol?: (dir: 'left' | 'right') => void;
  onTableDeleteRow?: () => void;
  onTableDeleteCol?: () => void;
  onTableDelete?: () => void;
}

const Divider: React.FC = () => (
  <span className="mx-1.5 h-5 w-px shrink-0 bg-[var(--chrome-border)]" aria-hidden="true" />
);

const preventFocusLoss = (e: React.MouseEvent) => {
  e.preventDefault();
};

export const Toolbar: React.FC<ToolbarProps> = ({
  editor,
  notebookName,
  coverColor,
  fileName,
  isDirty,
  autosaveFailed,
  pages,
  currentPageIndex,
  currentPageBookmarked,
  layoutMode,
  showRedMargin,
  pageFlipEnabled,
  pageFlipReducedMotion,
  themePreference,
  fitToScreen,
  zoom,
  canUndo,
  canRedo,
  redactionCount,
  allRedactionsRevealed,
  isInstalled,
  isInstallable,
  hasUpdate,
  selectionTick: _selectionTick,
  activeTab: controlledActiveTab,
  onChangeTab,
  onUndo,
  onRedo,
  onBackHome,
  onNewNotebook,
  onOpenFile,
  onSave,
  onSaveAs,
  onExportPdf,
  onExportImages,
  onAddPage,
  onToggleBookmark,
  onJumpToPage,
  onChangeLayoutMode,
  onToggleRedMargin,
  onTogglePageFlip,
  onChangeTheme,
  onZoomIn,
  onZoomOut,
  onSetZoomPreset,
  onEnableFitToScreen,
  onToggleAllRedactions,
  onToggleRedactionMark,
  onHighlightColorPicked,
  onInsertMath,
  onInsertCodeBlock,
  onInsertTable,
  onInsertGraph,
  onPickImageFiles,
  onOpenShortcuts,
  onInstall,
  onShowInstallGuide,
  onApplyUpdate,
  paperStyle = 'lined',
  onApplyPaperStyle,
  hasSelectedTable = false,
  selectedTableData = null,
  selectedTableSelection = null,
  onTableCellStyleChange,
  onTableStyleOptionsChange,
  onMergeTableCells,
  onSplitTableCell,
  onDistributeTableCols,
  onInsertTableTemplate,
  onTableInsertRow,
  onTableInsertCol,
  onTableDeleteRow,
  onTableDeleteCol,
  onTableDelete,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState<RibbonTab>('home');
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = useCallback(
    (tab: RibbonTab) => {
      if (controlledActiveTab === undefined) {
        setInternalActiveTab(tab);
      }
      onChangeTab?.(tab);
    },
    [controlledActiveTab, onChangeTab],
  );
  const [bookmarkMenuOpen, setBookmarkMenuOpen] = useState(false);
  const [bookmarkCoords, setBookmarkCoords] = useState<{top: number; left: number}>({
    top: 0,
    left: 0,
  });
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [templateCoords, setTemplateCoords] = useState<{top: number; left: number}>({
    top: 0,
    left: 0,
  });
  const templateTriggerRef = useRef<HTMLButtonElement>(null);
  const templatePanelRef = useRef<HTMLDivElement>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const bookmarkTriggerRef = useRef<HTMLButtonElement>(null);
  const bookmarkPanelRef = useRef<HTMLDivElement>(null);

  const updateTemplateMenuPos = useCallback(() => {
    const el = templateTriggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 240;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const top = Math.min(window.innerHeight - 240, rect.bottom + 6);
    setTemplateCoords({top, left});
  }, []);

  useEffect(() => {
    if (!templateMenuOpen) return;
    updateTemplateMenuPos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !templateTriggerRef.current?.contains(target) &&
        !templatePanelRef.current?.contains(target)
      ) {
        setTemplateMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTemplateMenuOpen(false);
    };
    window.addEventListener('resize', updateTemplateMenuPos);
    window.addEventListener('scroll', updateTemplateMenuPos, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updateTemplateMenuPos);
      window.removeEventListener('scroll', updateTemplateMenuPos, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [templateMenuOpen, updateTemplateMenuPos]);

  const updateBookmarkMenuPos = useCallback(() => {
    const el = bookmarkTriggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 224;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const top = Math.min(window.innerHeight - 160, rect.bottom + 6);
    setBookmarkCoords({top, left});
  }, []);

  useEffect(() => {
    if (!bookmarkMenuOpen) return;
    updateBookmarkMenuPos();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !bookmarkTriggerRef.current?.contains(target) &&
        !bookmarkPanelRef.current?.contains(target)
      ) {
        setBookmarkMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBookmarkMenuOpen(false);
    };
    window.addEventListener('resize', updateBookmarkMenuPos);
    window.addEventListener('scroll', updateBookmarkMenuPos, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updateBookmarkMenuPos);
      window.removeEventListener('scroll', updateBookmarkMenuPos, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [bookmarkMenuOpen, updateBookmarkMenuPos]);

  const storedMarksList =
    editor && editor.state.selection.empty && editor.state.storedMarks !== null
      ? editor.state.storedMarks
      : null;

  const textStyleAttrs = storedMarksList
    ? (storedMarksList.find((m) => m.type.name === 'textStyle')?.attrs ?? {})
    : (editor?.getAttributes('textStyle') ?? {});
  const highlightAttrs = storedMarksList
    ? (storedMarksList.find((m) => m.type.name === 'highlight')?.attrs ?? {})
    : (editor?.getAttributes('highlight') ?? {});

  const selectedMathState = getSelectedMathState(editor);
  const singleMathFormat =
    selectedMathState && selectedMathState.kind === 'single' ? selectedMathState.format : null;
  const fontSelectDisabled = (() => {
    if (!selectedMathState) return false;
    if (selectedMathState.kind === 'single') {
      return !hasLatexTextCommand(selectedMathState.latex);
    }
    if (selectedMathState.hasText) return false;
    return !selectedMathState.positions.some((item) =>
      hasLatexTextCommand(typeof item.node.attrs.latex === 'string' ? item.node.attrs.latex : ''),
    );
  })();

  const activeFontLabel = (() => {
    const raw = singleMathFormat
      ? (singleMathFormat.fontFamily ?? '')
      : (typeof textStyleAttrs.fontFamily === 'string' ? textStyleAttrs.fontFamily : '');
    if (!raw) return DEFAULT_FONT_FAMILY;
    const normalized = raw.toLowerCase();
    const match = NOTEBOOK_FONTS.find(
      (f) =>
        normalized.includes(f.label.toLowerCase()) ||
        normalized.includes(f.id.replace(/-/g, ' ')),
    );
    return match ? match.label : DEFAULT_FONT_FAMILY;
  })();

  const activeFontSize = (() => {
    if (singleMathFormat) {
      const parsed = extractFontSizePx(singleMathFormat.fontSize);
      return parsed !== null ? Math.round(parsed) : DEFAULT_FONT_SIZE;
    }
    const raw = typeof textStyleAttrs.fontSize === 'string' ? textStyleAttrs.fontSize : '';
    const match = raw.match(/(\d+)/);
    return match ? Number.parseInt(match[1], 10) : DEFAULT_FONT_SIZE;
  })();

  const activeColor = singleMathFormat
    ? (singleMathFormat.color ?? '#1F242B')
    : (typeof textStyleAttrs.color === 'string' ? textStyleAttrs.color : '#1F242B');
  const activeHighlight = singleMathFormat
    ? (singleMathFormat.highlight ?? null)
    : (typeof highlightAttrs.color === 'string' ? highlightAttrs.color : null);

  const isBold = singleMathFormat ? Boolean(singleMathFormat.bold) : (editor?.isActive('bold') ?? false);
  const isItalic = singleMathFormat
    ? Boolean(singleMathFormat.italic)
    : (editor?.isActive('italic') ?? false);
  const isUnderline = singleMathFormat
    ? Boolean(singleMathFormat.underline)
    : (editor?.isActive('underline') ?? false);
  const isRedaction = editor?.isActive('redaction') ?? false;

  const bookmarkedPages = pages
    .map((page, index) => ({page, index}))
    .filter((item) => item.page.bookmarked);

  const handleFontChange = (label: string) => {
    if (!editor || fontSelectDisabled) return;
    const cssFamily = resolveFontCssFamily(label);
    if (applyMathOrSelectionValueFormat(editor, 'fontFamily', cssFamily)) return;
    editor.chain().focus(undefined, {scrollIntoView: false}).setFontFamily(cssFamily).run();
  };

  const handleSizeChange = (size: number) => {
    if (!editor) return;
    if (applyMathOrSelectionValueFormat(editor, 'fontSize', `${size}px`)) return;
    editor.chain().focus(undefined, {scrollIntoView: false}).setFontSize(`${size}px`).run();
  };

  const iconBtnClass = (active: boolean) =>
    `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
      active
        ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
        : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
    }`;

  const labeledBtnClass = (active = false) =>
    `inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
      active
        ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
        : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
    }`;

  const tabs: Array<{id: RibbonTab; label: string; title: string}> = [
    {id: 'file', label: 'Tệp', title: 'Thao tác tệp vở (.ntb) và cài đặt ứng dụng'},
    {id: 'home', label: 'Trang chủ', title: 'Định dạng chữ, thụt lề và băng che'},
    {id: 'insert', label: 'Chèn', title: 'Chèn ảnh, thêm trang và đánh dấu trang'},
    {id: 'view', label: 'Xem', title: 'Chế độ 1/2 trang, kiểu giấy, lề đỏ và thu phóng'},
  ];
  if (hasSelectedTable) {
    tabs.push({
      id: 'table',
      label: 'Bảng',
      title: 'Định dạng bảng, gộp ô, viền và mẫu bảng',
    });
  }

  const zoomPercent = Math.round(zoom * 100);

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--chrome-border)] bg-[var(--chrome-bg)]">
      {/* Hidden JPG/PNG/WebP input mounted persistently so switching tabs never drops it */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (files.length > 0) {
            onPickImageFiles(files);
          }
        }}
      />

      {/* Row 1: Top bar — "Trang chủ", notebook name, save status, Save button */}
      <div className="flex h-11 items-center justify-between gap-3 bg-[var(--chrome-bar-bg)] px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onMouseDown={preventFocusLoss}
            onClick={onBackHome}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title="Quay lại Trang chủ"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
            <span>Trang chủ</span>
          </button>

          <span className="h-4 w-px shrink-0 bg-[var(--chrome-border)]" aria-hidden="true" />

          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-4 w-3 shrink-0 rounded-r-[2px] rounded-l-[1px] border border-black/15"
              style={{backgroundColor: coverColor}}
              aria-hidden="true"
            />
            <span className="max-w-[160px] truncate text-sm font-semibold text-[var(--text-primary)] sm:max-w-[300px]">
              {notebookName}
            </span>
          </div>

          <span className="hidden text-[var(--chrome-border)] sm:inline" aria-hidden="true">
            ·
          </span>

          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs ${
              isDirty ? 'text-amber-800' : 'text-[var(--text-secondary)]'
            }`}
            title={
              fileName
                ? `${isDirty ? 'Chưa lưu thay đổi vào' : 'Đã lưu vào'} tệp: ${fileName}`
                : isDirty
                  ? 'Chưa lưu vào tệp .ntb trên máy'
                  : 'Đã lưu'
            }
          >
            {isDirty ? (
              <>
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                <span className="hidden sm:inline">Chưa lưu vào tệp</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" strokeWidth={2} />
                <span className="hidden sm:inline">Đã lưu</span>
              </>
            )}
          </span>

          {autosaveFailed && (
            <span
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--surface-danger-border)] bg-[var(--surface-danger-bg)] px-2 py-0.5 text-xs font-medium text-[var(--surface-danger-ink)]"
              role="alert"
              title="Không thể tự động lưu vào trình duyệt (có thể do hết dung lượng hoặc chế độ ẩn danh). Hãy bấm Lưu để ghi vào tệp .ntb."
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
              <span>Tự lưu thất bại</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <PWAUpdateButton hasUpdate={hasUpdate} onUpdate={onApplyUpdate} compact />
          <button
            type="button"
            onMouseDown={preventFocusLoss}
            onClick={onSave}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-[var(--accent)] px-3 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            title="Lưu vào tệp .ntb (Ctrl+S)"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Lưu</span>
          </button>
        </div>
      </div>

      {/* Row 2: Microsoft Word-style Ribbon tabs */}
      <nav
        className="flex h-8 items-end gap-0.5 overflow-x-auto bg-[var(--chrome-bar-bg)] px-3 sm:px-5"
        role="tablist"
        aria-label="Thanh công cụ"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onMouseDown={preventFocusLoss}
              onClick={() => setActiveTab(tab.id)}
              title={tab.title}
              className={`relative h-7 shrink-0 whitespace-nowrap rounded-t-md px-3.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'border border-b-0 border-[var(--chrome-border)] bg-[var(--chrome-bg)] text-[var(--accent)]'
                  : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]/70 hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
              {isActive && (
                <span
                  className="pointer-events-none absolute inset-x-0 -bottom-px h-px bg-[var(--chrome-bg)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Row 3: Active Ribbon panel (single-row scrollable strip so narrow windows never break) */}
      <div
        role="tabpanel"
        className="flex h-11 items-center gap-0.5 overflow-x-auto overflow-y-hidden border-t border-[var(--chrome-border)] bg-[var(--chrome-bg)] px-3 sm:px-5 [scrollbar-width:thin]"
      >
        {activeTab === 'file' && (
          <>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onNewNotebook}
              className={labeledBtnClass(false)}
              title="Tạo vở mới"
            >
              <FilePlus2 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <span>Mới</span>
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onOpenFile}
              className={labeledBtnClass(false)}
              title="Mở tệp vở .ntb (Ctrl+O)"
            >
              <FolderOpen className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <span>Mở</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onSave}
              className={labeledBtnClass(false)}
              title="Lưu thay đổi vào tệp .ntb hiện tại (Ctrl+S)"
            >
              <Save className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Lưu</span>
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onSaveAs}
              className={labeledBtnClass(false)}
              title="Lưu thành một tệp .ntb khác (Ctrl+Shift+S)"
            >
              <SaveAll className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <span>Lưu thành</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onExportPdf}
              className={labeledBtnClass(false)}
              title="Xuất cả vở hoặc khoảng trang ra PDF khổ A5 (luôn nền sáng)"
            >
              <Printer className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Xuất PDF</span>
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onExportImages}
              className={labeledBtnClass(false)}
              title="Xuất trang hiện tại, khoảng trang hoặc tất cả thành ảnh PNG/JPG (offline)"
            >
              <ImageIcon className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Xuất ảnh</span>
            </button>

            {!isInstalled && (
              <>
                <Divider />
                <div onMouseDown={preventFocusLoss} className="shrink-0">
                  <PWAInstallButton
                    isInstalled={isInstalled}
                    isInstallable={isInstallable}
                    onInstall={onInstall}
                    onShowGuide={onShowInstallGuide}
                    compact
                  />
                </div>
              </>
            )}

            {fileName && (
              <span className="ml-auto shrink-0 whitespace-nowrap pl-4 text-xs text-[var(--text-muted)]">
                Tệp: {fileName}
              </span>
            )}
          </>
        )}

        {activeTab === 'home' && (
          <>
            {/* Hoàn tác / Làm lại */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onUndo}
              disabled={!canUndo}
              className={iconBtnClass(false)}
              title="Hoàn tác (Ctrl+Z)"
              aria-label="Hoàn tác"
            >
              <Undo2 className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onRedo}
              disabled={!canRedo}
              className={iconBtnClass(false)}
              title="Làm lại (Ctrl+Y)"
              aria-label="Làm lại"
            >
              <Redo2 className="h-4 w-4" strokeWidth={1.8} />
            </button>

            <Divider />

            {/* Font & Cỡ chữ */}
            <select
              value={activeFontLabel}
              disabled={fontSelectDisabled}
              onChange={(e) => handleFontChange(e.target.value)}
              className="h-8 max-w-[168px] shrink-0 cursor-pointer rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-xs text-[var(--text-primary)] outline-none transition-colors hover:border-[var(--accent)]/60 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--chrome-border)]"
              aria-label="Phông chữ"
              title={
                fontSelectDisabled
                  ? 'Công thức không có \\text{...} để đổi phông chữ'
                  : selectedMathState
                    ? 'Đổi phông chữ cho phần \\text{...} trong công thức'
                    : 'Chọn phông chữ tiếng Việt'
              }
            >
              {NOTEBOOK_FONTS.map((font) => (
                <option
                  key={font.id}
                  value={font.label}
                  style={{fontFamily: font.cssFamily, fontSize: '14px'}}
                >
                  {font.label}
                </option>
              ))}
            </select>

            <select
              value={FONT_SIZES.includes(activeFontSize) ? activeFontSize : DEFAULT_FONT_SIZE}
              onChange={(e) => handleSizeChange(Number.parseInt(e.target.value, 10))}
              className="ml-1 h-8 shrink-0 cursor-pointer rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-xs tabular-nums text-[var(--text-primary)] outline-none transition-colors hover:border-[var(--accent)]/60"
              aria-label="Cỡ chữ"
              title="Chọn cỡ chữ (Ctrl+Shift+< / Ctrl+Shift+>)"
            >
              {FONT_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>

            <Divider />

            {/* Đậm / Nghiêng / Gạch chân */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => {
                if (!editor) return;
                if (toggleMathOrSelectionBoolFormat(editor, 'bold')) return;
                editor.chain().focus(undefined, {scrollIntoView: false}).toggleBold().run();
              }}
              className={iconBtnClass(isBold)}
              title="In đậm (Ctrl+B)"
              aria-label="In đậm"
              aria-pressed={isBold}
            >
              <Bold className="h-4 w-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => {
                if (!editor) return;
                if (toggleMathOrSelectionBoolFormat(editor, 'italic')) return;
                editor.chain().focus(undefined, {scrollIntoView: false}).toggleItalic().run();
              }}
              className={iconBtnClass(isItalic)}
              title="In nghiêng (Ctrl+I)"
              aria-label="In nghiêng"
              aria-pressed={isItalic}
            >
              <Italic className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => {
                if (!editor) return;
                if (toggleMathOrSelectionBoolFormat(editor, 'underline')) return;
                editor.chain().focus(undefined, {scrollIntoView: false}).toggleUnderline().run();
              }}
              className={iconBtnClass(isUnderline)}
              title="Gạch chân (Ctrl+U)"
              aria-label="Gạch chân"
              aria-pressed={isUnderline}
            >
              <UnderlineIcon className="h-4 w-4" strokeWidth={1.8} />
            </button>

            <Divider />

            {/* Màu chữ / Highlight */}
            <ColorPalettePopover
              label="Màu chữ"
              activeColor={activeColor}
              swatches={INK_COLORS}
              allowCustom
              allowClear
              clearLabel="Mặc định"
              onSelect={(color) => {
                if (!editor) return;
                if (applyMathOrSelectionValueFormat(editor, 'color', color)) return;
                if (color) {
                  editor.chain().focus(undefined, {scrollIntoView: false}).setColor(color).run();
                } else {
                  editor.chain().focus(undefined, {scrollIntoView: false}).unsetColor().run();
                }
              }}
            >
              <span className="flex flex-col items-center leading-none">
                <span className="text-[13px] font-semibold">A</span>
                <span
                  className="mt-0.5 h-[3px] w-4 rounded-full"
                  style={{backgroundColor: activeColor}}
                />
              </span>
            </ColorPalettePopover>

            <ColorPalettePopover
              label="Bút dạ quang (highlight · Ctrl+Shift+H)"
              activeColor={activeHighlight}
              swatches={HIGHLIGHT_COLORS}
              allowClear
              clearLabel="Xóa nền"
              onSelect={(color) => {
                if (!editor) return;
                if (color) onHighlightColorPicked(color);
                if (applyMathOrSelectionValueFormat(editor, 'highlight', color)) return;
                if (color) {
                  editor
                    .chain()
                    .focus(undefined, {scrollIntoView: false})
                    .setHighlight({color})
                    .run();
                } else {
                  editor.chain().focus(undefined, {scrollIntoView: false}).unsetHighlight().run();
                }
              }}
            >
              <span className="flex items-center gap-1">
                <Highlighter className="h-4 w-4" strokeWidth={1.8} />
                <span
                  className="h-2.5 w-2.5 rounded-[2px] border border-black/15"
                  style={{backgroundColor: activeHighlight || 'transparent'}}
                />
              </span>
            </ColorPalettePopover>

            <Divider />

            {/* Thụt lề */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => editor?.chain().focus().outdent().run()}
              className={iconBtnClass(false)}
              title="Lùi đầu dòng (Shift+Tab; Ctrl+[ để về sát lề)"
              aria-label="Lùi đầu dòng"
            >
              <IndentDecrease className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => editor?.chain().focus().indent().run()}
              className={iconBtnClass(false)}
              title="Thụt đầu dòng (Tab)"
              aria-label="Thụt đầu dòng"
            >
              <IndentIncrease className="h-4 w-4" strokeWidth={1.8} />
            </button>

            <Divider />

            {/* Che & Hiện hết */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onToggleRedactionMark}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
                isRedaction
                  ? 'bg-[#2f3844] text-white'
                  : 'border border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
              }`}
              title="Bôi đen chữ rồi bấm Che (Alt+C); bấm vào băng để hiện hoặc ẩn"
            >
              <span
                className="inline-block h-2.5 w-4 rounded-[2px]"
                style={{
                  background: isRedaction
                    ? 'rgba(255,255,255,0.65)'
                    : 'repeating-linear-gradient(-45deg, #2f3844, #2f3844 3px, #475569 3px, #475569 5px)',
                }}
                aria-hidden="true"
              />
              <span>{isRedaction ? 'Bỏ che' : 'Che'}</span>
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onToggleAllRedactions}
              disabled={redactionCount === 0}
              className={labeledBtnClass(allRedactionsRevealed && redactionCount > 0)}
              title={
                redactionCount === 0
                  ? 'Trang đang mở chưa có băng che nào'
                  : allRedactionsRevealed
                    ? 'Ẩn lại toàn bộ băng che trên trang đang mở'
                    : 'Hiện toàn bộ băng che trên trang đang mở'
              }
            >
              {allRedactionsRevealed && redactionCount > 0 ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Ẩn hết</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Hiện hết</span>
                </>
              )}
            </button>
          </>
        )}

        {activeTab === 'insert' && (
          <>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => imageInputRef.current?.click()}
              className={labeledBtnClass(false)}
              title="Chèn ảnh JPG, PNG hoặc WebP (cũng có thể kéo thả hoặc dán Ctrl+V)"
            >
              <ImagePlus className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Ảnh</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => onInsertMath('inline')}
              className={labeledBtnClass(false)}
              title="Chèn công thức toán trong dòng (Alt+=)"
            >
              <Sigma className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Công thức</span>
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => onInsertMath('block')}
              className={labeledBtnClass(false)}
              title="Chèn công thức toán riêng một dòng"
            >
              <Sigma className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <span>Công thức dòng riêng</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onInsertCodeBlock}
              className={labeledBtnClass(false)}
              title="Chèn khối mã nguồn có tô màu cú pháp (chỉ xem và gõ, không chạy code)"
            >
              <Code2 className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Khối code</span>
            </button>

            <TableGridPicker onSelect={onInsertTable} />

            {onInsertTableTemplate && (
              <button
                ref={templateTriggerRef}
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => {
                  if (!templateMenuOpen) updateTemplateMenuPos();
                  setTemplateMenuOpen((o) => !o);
                }}
                className={labeledBtnClass(templateMenuOpen)}
                title="Chèn bảng từ mẫu có sẵn"
                aria-expanded={templateMenuOpen}
              >
                <LayoutTemplate className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                <span>Mẫu bảng</span>
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            )}

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onInsertGraph}
              className={labeledBtnClass(false)}
              title="Chèn đồ thị đỉnh - cạnh hoặc đồ thị hàm số"
            >
              <LineChart className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Đồ thị</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onAddPage}
              className={labeledBtnClass(false)}
              title="Thêm một trang A5 mới ngay sau trang hiện tại"
            >
              <FilePlus2 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <span>Thêm trang</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onToggleBookmark}
              className={labeledBtnClass(currentPageBookmarked)}
              title={
                currentPageBookmarked
                  ? `Bỏ đánh dấu trang ${currentPageIndex + 1}`
                  : `Đánh dấu trang ${currentPageIndex + 1}`
              }
              aria-pressed={currentPageBookmarked}
            >
              <Bookmark
                className="h-4 w-4"
                fill={currentPageBookmarked ? '#c83e3b' : 'transparent'}
                stroke={currentPageBookmarked ? '#b91c1c' : 'currentColor'}
                strokeWidth={1.8}
              />
              <span>{currentPageBookmarked ? 'Bỏ dấu trang' : 'Dấu trang'}</span>
            </button>

            <button
              ref={bookmarkTriggerRef}
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => {
                if (!bookmarkMenuOpen) updateBookmarkMenuPos();
                setBookmarkMenuOpen((o) => !o);
              }}
              className={labeledBtnClass(bookmarkMenuOpen)}
              title="Xem danh sách trang đã đánh dấu để nhảy nhanh"
              aria-expanded={bookmarkMenuOpen}
            >
              <span className="tabular-nums">
                Đã đánh dấu ({bookmarkedPages.length})
              </span>
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>

            {bookmarkMenuOpen &&
              createPortal(
                <div
                  ref={bookmarkPanelRef}
                  className="fixed z-[100] w-56 rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-2 shadow-xl"
                  style={{top: bookmarkCoords.top, left: bookmarkCoords.left}}
                  role="dialog"
                  aria-label="Trang đã đánh dấu"
                  onMouseDown={preventFocusLoss}
                >
                  <p className="px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
                    Trang đã đánh dấu
                  </p>
                  {bookmarkedPages.length === 0 ? (
                    <p className="px-2 py-2.5 text-xs text-[var(--text-muted)]">
                      Chưa có trang nào được đánh dấu.
                    </p>
                  ) : (
                    <ul className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">
                      {bookmarkedPages.map(({page, index}) => (
                        <li key={page.id}>
                          <button
                            type="button"
                            onMouseDown={preventFocusLoss}
                            onClick={() => {
                              onJumpToPage(index);
                              setBookmarkMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors ${
                              index === currentPageIndex
                                ? 'bg-[var(--chrome-active)] font-medium text-[var(--chrome-active-ink)]'
                                : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                            }`}
                          >
                            <span className="min-w-0 flex-1 truncate">
                              <span className="tabular-nums">Trang {index + 1}</span>
                              {page.bookmarkName ? (
                                <span className="ml-1.5 text-[var(--text-secondary)]">
                                  · {page.bookmarkName}
                                </span>
                              ) : null}
                            </span>
                            <Bookmark className="h-3 w-3 shrink-0 text-[#b91c1c]" fill="#c83e3b" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>,
                document.body,
              )}
          </>
        )}

        {activeTab === 'view' && (
          <>
            {/* 1 trang / 2 trang */}
            <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5">
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onChangeLayoutMode('single')}
                className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-2.5 text-xs font-medium transition-colors ${
                  layoutMode === 'single'
                    ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="Xem 1 trang A5"
                aria-pressed={layoutMode === 'single'}
              >
                <File className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>1 trang</span>
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onChangeLayoutMode('spread')}
                className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-2.5 text-xs font-medium transition-colors ${
                  layoutMode === 'spread'
                    ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="Xem 2 trang A5 cạnh nhau"
                aria-pressed={layoutMode === 'spread'}
              >
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>2 trang</span>
              </button>
            </div>

            <Divider />

            {/* Sáng / Tối / Theo hệ thống */}
            <div
              className="flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5"
              role="group"
              aria-label="Giao diện sáng tối"
            >
              {(
                [
                  {id: 'light', label: 'Sáng', title: 'Chế độ sáng', icon: Sun},
                  {id: 'dark', label: 'Tối', title: 'Chế độ tối', icon: Moon},
                  {
                    id: 'system',
                    label: 'Hệ thống',
                    title: 'Tự động theo giao diện Windows / hệ thống',
                    icon: Monitor,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = themePreference === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => onChangeTheme(item.id)}
                    className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    title={item.title}
                    aria-pressed={active}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <Divider />

            {onApplyPaperStyle && (
              <>
                <PaperStylePickerButton
                  currentStyle={paperStyle}
                  onApply={onApplyPaperStyle}
                />
                <Divider />
              </>
            )}

            {/* Lề đỏ */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onToggleRedMargin}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2.5 text-xs font-medium transition-colors ${
                showRedMargin
                  ? 'border-[var(--surface-danger-border)] bg-[var(--surface-danger-bg)] text-[var(--surface-danger-ink)]'
                  : 'border-[var(--chrome-border)] bg-[var(--surface-input)] text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]'
              }`}
              title="Bật hoặc tắt đường lề đỏ bên trái trang vở"
              aria-pressed={showRedMargin}
            >
              <span
                className={`h-3.5 w-[2px] rounded-full ${
                  showRedMargin ? 'bg-[#d9534f]' : 'bg-[#9ca3af]'
                }`}
                aria-hidden="true"
              />
              <span>Lề đỏ</span>
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onTogglePageFlip}
              disabled={pageFlipReducedMotion}
              className={labeledBtnClass(pageFlipEnabled && !pageFlipReducedMotion)}
              title={
                pageFlipReducedMotion
                  ? 'Hệ thống đang bật giảm chuyển động nên hiệu ứng lật trang tự động tắt'
                  : pageFlipEnabled
                    ? 'Tắt hiệu ứng lật trang 3D khi chuyển trang'
                    : 'Bật hiệu ứng lật trang 3D khi chuyển trang'
              }
              aria-pressed={pageFlipEnabled && !pageFlipReducedMotion}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>Lật trang</span>
            </button>

            <Divider />

            {/* Phóng to / Thu nhỏ */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onZoomOut}
              disabled={!fitToScreen && zoom <= 0.5}
              className={iconBtnClass(false)}
              title="Thu nhỏ trang (Ctrl+-)"
              aria-label="Thu nhỏ"
            >
              <ZoomOut className="h-4 w-4" strokeWidth={1.8} />
            </button>

            <select
              value={fitToScreen ? 'fit' : String(zoom)}
              onChange={(e) => {
                if (e.target.value === 'fit') {
                  onEnableFitToScreen();
                } else {
                  onSetZoomPreset(Number.parseFloat(e.target.value));
                }
                editor?.commands.focus();
              }}
              className="h-8 shrink-0 cursor-pointer rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-xs tabular-nums text-[var(--text-primary)] outline-none transition-colors hover:border-[var(--accent)]/60"
              aria-label="Mức thu phóng"
              title="Chọn mức thu phóng trang (Ctrl+cuộn chuột để phóng to / thu nhỏ)"
            >
              <option value="fit">Vừa ({zoomPercent}%)</option>
              {ZOOM_PRESETS.map((preset) => (
                <option key={preset} value={String(preset)}>
                  {Math.round(preset * 100)}%
                </option>
              ))}
              {!fitToScreen && !ZOOM_PRESETS.some((p) => Math.abs(p - zoom) < 0.005) && (
                <option value={String(zoom)}>{zoomPercent}%</option>
              )}
            </select>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onZoomIn}
              disabled={!fitToScreen && zoom >= 2}
              className={iconBtnClass(false)}
              title="Phóng to trang (Ctrl++)"
              aria-label="Phóng to"
            >
              <ZoomIn className="h-4 w-4" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onEnableFitToScreen}
              className={labeledBtnClass(fitToScreen)}
              title="Tự động thu phóng để thấy trọn trang mà không cần cuộn (Ctrl+0)"
              aria-pressed={fitToScreen}
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>Vừa màn hình</span>
            </button>

            <Divider />

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={onOpenShortcuts}
              className={labeledBtnClass(false)}
              title="Xem bảng phím tắt"
            >
              <Keyboard className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
              <span>Phím tắt</span>
            </button>

            <span className="ml-auto hidden shrink-0 whitespace-nowrap pl-3 text-[11px] text-[var(--text-muted)] tabular-nums md:inline">
              620×877 · {A5_LINES_PER_PAGE} dòng
            </span>
          </>
        )}

        {activeTab === 'table' && hasSelectedTable && selectedTableData && (() => {
          const activeSelRect = selectedTableSelection
            ? expandSelectionToMerges(selectedTableData, {
                r1: selectedTableSelection.anchor.row,
                c1: selectedTableSelection.anchor.col,
                r2: selectedTableSelection.focus.row,
                c2: selectedTableSelection.focus.col,
              })
            : {r1: 0, c1: 0, r2: 0, c2: 0};
          const anchorCoord = findAnchorCoord(
            selectedTableData,
            activeSelRect.r1,
            activeSelRect.c1,
          );
          const anchorCell = anchorCoord
            ? selectedTableData.rows[anchorCoord.row]?.[anchorCoord.col]
            : null;
          const canMerge = canMergeRect(selectedTableData, activeSelRect);
          const canSplit = anchorCoord ? canSplitCell(selectedTableData, anchorCoord) : false;
          const cellBg = anchorCell?.bgColor ?? null;
          const cellHAlign: NotebookTableHAlign = anchorCell?.textAlign ?? 'left';
          const cellVAlign: NotebookTableVAlign = anchorCell?.verticalAlign ?? 'top';
          const borderStyle: NotebookTableBorderStyle = selectedTableData.borderStyle ?? 'all';
          const borderColor = selectedTableData.borderColor ?? '#7a8fa6';
          const borderWidth = selectedTableData.borderWidth ?? 1;
          const headerRow = Boolean(selectedTableData.headerRow);

          return (
            <>
              {/* Màu nền ô */}
              <ColorPalettePopover
                label="Màu nền ô"
                activeColor={cellBg}
                swatches={TABLE_CELL_BG_SWATCHES.filter((s) => s.color).map((s) => ({
                  label: s.label,
                  value: s.color as string,
                }))}
                allowClear
                clearLabel="Không màu"
                onSelect={(color) => onTableCellStyleChange?.({bgColor: color})}
              >
                <span className="flex flex-col items-center leading-none">
                  <PaintBucket className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span
                    className="mt-0.5 h-[3px] w-4 rounded-full border border-black/15"
                    style={{backgroundColor: cellBg || 'transparent'}}
                  />
                </span>
              </ColorPalettePopover>

              <Divider />

              {/* Căn ngang */}
              <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Căn ngang ô">
                {(
                  [
                    {id: 'left', label: 'Căn trái', icon: AlignLeft},
                    {id: 'center', label: 'Căn giữa', icon: AlignCenter},
                    {id: 'right', label: 'Căn phải', icon: AlignRight},
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={preventFocusLoss}
                      onClick={() => onTableCellStyleChange?.({textAlign: item.id})}
                      className={iconBtnClass(cellHAlign === item.id)}
                      title={item.label}
                      aria-label={item.label}
                      aria-pressed={cellHAlign === item.id}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  );
                })}
              </div>

              <Divider />

              {/* Căn dọc */}
              <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Căn dọc ô">
                {(
                  [
                    {id: 'top', label: 'Căn trên', icon: AlignVerticalJustifyStart},
                    {id: 'middle', label: 'Căn giữa dọc', icon: AlignVerticalJustifyCenter},
                    {id: 'bottom', label: 'Căn dưới', icon: AlignVerticalJustifyEnd},
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={preventFocusLoss}
                      onClick={() => onTableCellStyleChange?.({verticalAlign: item.id})}
                      className={iconBtnClass(cellVAlign === item.id)}
                      title={item.label}
                      aria-label={item.label}
                      aria-pressed={cellVAlign === item.id}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  );
                })}
              </div>

              <Divider />

              {/* Gộp / Tách ô */}
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onMergeTableCells?.()}
                disabled={!canMerge}
                className={labeledBtnClass(false)}
                title="Gộp các ô đang chọn thành một ô"
              >
                <Merge className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
                <span>Gộp ô</span>
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onSplitTableCell?.()}
                disabled={!canSplit}
                className={labeledBtnClass(false)}
                title="Tách ô đang gộp thành các ô riêng lẻ"
              >
                <Split className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <span>Tách ô</span>
              </button>

              <Divider />

              {/* Hàng tiêu đề in đậm */}
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableStyleOptionsChange?.({headerRow: !headerRow})}
                className={labeledBtnClass(headerRow)}
                title="In đậm hàng đầu tiên làm hàng tiêu đề"
                aria-pressed={headerRow}
              >
                <Heading className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Tiêu đề đậm</span>
              </button>

              <Divider />

              {/* Kiểu viền */}
              <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Kiểu viền bảng">
                {(
                  [
                    {id: 'all', label: 'Tất cả viền', icon: Grid3x3},
                    {id: 'outer', label: 'Chỉ viền ngoài', icon: Square},
                    {id: 'none', label: 'Không viền', icon: Table2},
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={preventFocusLoss}
                      onClick={() => onTableStyleOptionsChange?.({borderStyle: item.id})}
                      className={iconBtnClass(borderStyle === item.id)}
                      title={item.label}
                      aria-label={item.label}
                      aria-pressed={borderStyle === item.id}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  );
                })}
              </div>

              {/* Màu viền */}
              <ColorPalettePopover
                label="Màu viền bảng"
                activeColor={borderColor}
                swatches={TABLE_BORDER_COLOR_SWATCHES.map((s) => ({
                  label: s.label,
                  value: s.color,
                }))}
                allowCustom
                allowClear
                clearLabel="Mặc định"
                onSelect={(color) => onTableStyleOptionsChange?.({borderColor: color})}
              >
                <span className="flex flex-col items-center leading-none">
                  <span className="h-3.5 w-3.5 rounded-[2px] border-2" style={{borderColor}} />
                  <span className="mt-0.5 h-[2px] w-4 rounded-full" style={{backgroundColor: borderColor}} />
                </span>
              </ColorPalettePopover>

              {/* Độ dày viền */}
              <select
                value={borderWidth}
                onChange={(e) =>
                  onTableStyleOptionsChange?.({borderWidth: Number.parseInt(e.target.value, 10)})
                }
                className="ml-0.5 h-8 shrink-0 cursor-pointer rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 text-xs tabular-nums text-[var(--text-primary)] outline-none"
                aria-label="Độ dày viền"
                title="Độ dày đường viền bảng"
              >
                <option value={1}>1px</option>
                <option value={2}>2px</option>
                <option value={3}>3px</option>
                <option value={4}>4px</option>
              </select>

              <Divider />

              {/* Chia đều cột */}
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onDistributeTableCols?.()}
                disabled={selectedTableData.colWidths.length <= 1}
                className={labeledBtnClass(false)}
                title="Chia đều độ rộng tất cả các cột"
              >
                <Columns2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
                <span>Chia đều cột</span>
              </button>

              <Divider />

              {/* Chèn/xóa nhanh hàng/cột/bảng */}
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableInsertRow?.('above')}
                className={iconBtnClass(false)}
                title="Thêm hàng lên trên"
                aria-label="Thêm hàng lên trên"
              >
                <ArrowUpToLine className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableInsertRow?.('below')}
                className={iconBtnClass(false)}
                title="Thêm hàng xuống dưới"
                aria-label="Thêm hàng xuống dưới"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableInsertCol?.('left')}
                className={iconBtnClass(false)}
                title="Thêm cột bên trái"
                aria-label="Thêm cột bên trái"
              >
                <ArrowLeftToLine className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableInsertCol?.('right')}
                className={iconBtnClass(false)}
                title="Thêm cột bên phải"
                aria-label="Thêm cột bên phải"
              >
                <ArrowRightToLine className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableDeleteRow?.()}
                disabled={selectedTableData.rows.length <= 1}
                className={iconBtnClass(false)}
                title="Xóa hàng đang chọn"
                aria-label="Xóa hàng"
              >
                <Rows2 className="h-3.5 w-3.5 text-[var(--surface-danger-ink)]" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableDeleteCol?.()}
                disabled={selectedTableData.colWidths.length <= 1}
                className={iconBtnClass(false)}
                title="Xóa cột đang chọn"
                aria-label="Xóa cột"
              >
                <Columns2 className="h-3.5 w-3.5 text-[var(--surface-danger-ink)]" strokeWidth={1.8} />
              </button>

              {onInsertTableTemplate && (
                <>
                  <Divider />
                  <button
                    ref={templateTriggerRef}
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => {
                      if (!templateMenuOpen) updateTemplateMenuPos();
                      setTemplateMenuOpen((o) => !o);
                    }}
                    className={labeledBtnClass(templateMenuOpen)}
                    title="Chèn thêm bảng từ mẫu có sẵn"
                    aria-expanded={templateMenuOpen}
                  >
                    <LayoutTemplate className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
                    <span>Mẫu bảng</span>
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
                  </button>
                </>
              )}

              <Divider />

              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => onTableDelete?.()}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--surface-danger-ink)] transition-colors hover:bg-[var(--surface-danger-bg)]"
                title="Xóa cả bảng (có thể hoàn tác bằng Ctrl+Z)"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Xóa bảng</span>
              </button>
            </>
          );
        })()}
      </div>

      {templateMenuOpen &&
        onInsertTableTemplate &&
        createPortal(
          <div
            ref={templatePanelRef}
            className="fixed z-[110] w-60 rounded-lg border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-1.5 shadow-xl"
            style={{top: templateCoords.top, left: templateCoords.left}}
            role="menu"
            aria-label="Mẫu bảng có sẵn"
            onMouseDown={preventFocusLoss}
          >
            <p className="px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              Chọn mẫu bảng có sẵn
            </p>
            <div className="mt-0.5 space-y-0.5">
              {TABLE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  role="menuitem"
                  onMouseDown={preventFocusLoss}
                  onClick={() => {
                    onInsertTableTemplate(tpl.id);
                    setTemplateMenuOpen(false);
                  }}
                  className="flex w-full flex-col rounded px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--chrome-hover)]"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    {tpl.label}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">{tpl.description}</span>
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </header>
  );
};
