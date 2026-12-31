import type {Editor} from '@tiptap/react';
import {
  AlertCircle,
  Bold,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Redo2,
  Save,
  SaveAll,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import React, {useRef} from 'react';
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONT_SIZE,
  FONT_SIZES,
  HIGHLIGHT_COLORS,
  INK_COLORS,
  NOTEBOOK_FONTS,
  resolveFontCssFamily,
} from '../../editor/fonts';
import {A5_LINES_PER_PAGE} from '../../types/notebook';
import {ColorPalettePopover} from '../common/ColorPalettePopover';
import {PWAInstallButton} from '../common/PWAInstallButton';
import {PWAUpdateButton} from '../common/PWAUpdateButton';

interface ToolbarProps {
  editor: Editor | null;
  notebookName: string;
  coverColor: string;
  fileName: string | null;
  isDirty: boolean;
  showRedMargin: boolean;
  canUndo: boolean;
  canRedo: boolean;
  redactionCount: number;
  allRedactionsRevealed: boolean;
  isInstalled: boolean;
  isInstallable: boolean;
  hasUpdate: boolean;
  selectionTick: number;
  onUndo: () => void;
  onRedo: () => void;
  onBackHome: () => void;
  onNewNotebook: () => void;
  onOpenFile: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onToggleRedMargin: () => void;
  onToggleAllRedactions: () => void;
  onToggleRedactionMark: () => void;
  onPickImageFiles: (files: File[]) => void;
  onInstall: () => void;
  onShowInstallGuide: () => void;
  onApplyUpdate: () => void;
}

const Divider: React.FC = () => (
  <span className="mx-1 h-5 w-px shrink-0 bg-[var(--chrome-border)]" aria-hidden="true" />
);

export const Toolbar: React.FC<ToolbarProps> = ({
  editor,
  notebookName,
  coverColor,
  fileName,
  isDirty,
  showRedMargin,
  canUndo,
  canRedo,
  redactionCount,
  allRedactionsRevealed,
  isInstalled,
  isInstallable,
  hasUpdate,
  selectionTick: _selectionTick,
  onUndo,
  onRedo,
  onBackHome,
  onNewNotebook,
  onOpenFile,
  onSave,
  onSaveAs,
  onToggleRedMargin,
  onToggleAllRedactions,
  onToggleRedactionMark,
  onPickImageFiles,
  onInstall,
  onShowInstallGuide,
  onApplyUpdate,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textStyleAttrs = editor?.getAttributes('textStyle') ?? {};
  const highlightAttrs = editor?.getAttributes('highlight') ?? {};

  const activeFontLabel = (() => {
    const raw = typeof textStyleAttrs.fontFamily === 'string' ? textStyleAttrs.fontFamily : '';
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
    const raw = typeof textStyleAttrs.fontSize === 'string' ? textStyleAttrs.fontSize : '';
    const match = raw.match(/(\d+)/);
    return match ? Number.parseInt(match[1], 10) : DEFAULT_FONT_SIZE;
  })();

  const activeColor =
    typeof textStyleAttrs.color === 'string' ? textStyleAttrs.color : '#1F242B';
  const activeHighlight =
    typeof highlightAttrs.color === 'string' ? highlightAttrs.color : null;

  const isBold = editor?.isActive('bold') ?? false;
  const isItalic = editor?.isActive('italic') ?? false;
  const isUnderline = editor?.isActive('underline') ?? false;
  const isRedaction = editor?.isActive('redaction') ?? false;

  const handleFontChange = (label: string) => {
    if (!editor) return;
    const cssFamily = resolveFontCssFamily(label);
    editor.chain().focus().setFontFamily(cssFamily).run();
  };

  const handleSizeChange = (size: number) => {
    if (!editor) return;
    editor.chain().focus().setFontSize(`${size}px`).run();
  };

  const iconBtnClass = (active: boolean) =>
    `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
      active
        ? 'bg-[var(--chrome-active)] text-[var(--chrome-active-ink)]'
        : 'text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
    }`;

  return (
    <div className="sticky top-0 z-30 shrink-0 border-b border-[var(--chrome-border)] bg-[var(--chrome-bg)]">
      {/* Row 1: File bar & save state */}
      <div className="flex h-12 items-center justify-between gap-4 border-b border-[var(--chrome-border)]/70 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title="Quay lại màn hình bắt đầu"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
            <span>Trang chủ</span>
          </button>

          <Divider />

          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-4 w-3 shrink-0 rounded-r-[2px] rounded-l-[1px] border border-black/15"
              style={{backgroundColor: coverColor}}
              aria-hidden="true"
            />
            <span className="max-w-[200px] truncate text-sm font-semibold text-[var(--text-primary)] sm:max-w-[300px]">
              {notebookName}
            </span>
          </div>

          <span className="hidden text-[var(--chrome-border)] sm:inline" aria-hidden="true">
            ·
          </span>

          {/* Required status labels: "Đã lưu" / "Chưa lưu vào tệp" */}
          <span
            className={`hidden shrink-0 items-center gap-1 whitespace-nowrap text-xs sm:inline-flex ${
              isDirty ? 'text-amber-800' : 'text-[var(--text-secondary)]'
            }`}
            title={fileName ? `Tệp: ${fileName}` : 'Chưa gắn với tệp .ntb trên máy'}
          >
            {isDirty ? (
              <>
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                <span>Chưa lưu vào tệp</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" strokeWidth={2} />
                <span>Đã lưu</span>
              </>
            )}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onNewNotebook}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title="Tạo vở mới"
          >
            <FilePlus2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span className="hidden md:inline">Mới</span>
          </button>

          <button
            type="button"
            onClick={onOpenFile}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title="Mở tệp .ntb (Ctrl+O)"
          >
            <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span className="hidden md:inline">Mở</span>
          </button>

          <button
            type="button"
            onClick={onSave}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded bg-[var(--accent)] px-3 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            title="Lưu vào tệp .ntb (Ctrl+S)"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Lưu</span>
          </button>

          <button
            type="button"
            onClick={onSaveAs}
            className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title="Lưu thành tệp .ntb khác"
            aria-label="Lưu thành tệp khác"
          >
            <SaveAll className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>

          <PWAUpdateButton hasUpdate={hasUpdate} onUpdate={onApplyUpdate} compact />
          <PWAInstallButton
            isInstalled={isInstalled}
            isInstallable={isInstallable}
            onInstall={onInstall}
            onShowGuide={onShowInstallGuide}
            compact
          />
        </div>
      </div>

      {/* Row 2: Formatting controls */}
      <div className="flex flex-wrap items-center gap-0.5 px-3 py-1.5 sm:px-5">
        {/* Notebook-level Undo / Redo (persists across page switches!) */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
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
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRedo}
          disabled={!canRedo}
          className={iconBtnClass(false)}
          title="Làm lại (Ctrl+Y)"
          aria-label="Làm lại"
        >
          <Redo2 className="h-4 w-4" strokeWidth={1.8} />
        </button>

        <Divider />

        {/* Font family */}
        <select
          value={activeFontLabel}
          onChange={(e) => handleFontChange(e.target.value)}
          className="h-8 max-w-[170px] cursor-pointer rounded border border-[var(--chrome-border)] bg-white/90 px-2 text-xs text-[var(--text-primary)] outline-none transition-colors hover:border-[#1e3a5f]/50"
          aria-label="Phông chữ"
          title="Chọn phông chữ tiếng Việt"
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

        {/* Font size */}
        <select
          value={FONT_SIZES.includes(activeFontSize) ? activeFontSize : DEFAULT_FONT_SIZE}
          onChange={(e) => handleSizeChange(Number.parseInt(e.target.value, 10))}
          className="ml-1 h-8 cursor-pointer rounded border border-[var(--chrome-border)] bg-white/90 px-2 text-xs tabular-nums text-[var(--text-primary)] outline-none transition-colors hover:border-[#1e3a5f]/50"
          aria-label="Cỡ chữ"
          title="Chọn cỡ chữ"
        >
          {FONT_SIZES.map((sz) => (
            <option key={sz} value={sz}>
              {sz}
            </option>
          ))}
        </select>

        <Divider />

        {/* Bold / Italic / Underline */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={iconBtnClass(isBold)}
          title="In đậm (Ctrl+B)"
          aria-label="In đậm"
          aria-pressed={isBold}
        >
          <Bold className="h-4 w-4" strokeWidth={2} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={iconBtnClass(isItalic)}
          title="In nghiêng (Ctrl+I)"
          aria-label="In nghiêng"
          aria-pressed={isItalic}
        >
          <Italic className="h-4 w-4" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          className={iconBtnClass(isUnderline)}
          title="Gạch chân (Ctrl+U)"
          aria-label="Gạch chân"
          aria-pressed={isUnderline}
        >
          <UnderlineIcon className="h-4 w-4" strokeWidth={1.8} />
        </button>

        <Divider />

        {/* Text color */}
        <ColorPalettePopover
          label="Màu chữ"
          activeColor={activeColor}
          swatches={INK_COLORS}
          allowCustom
          allowClear
          clearLabel="Mặc định"
          onSelect={(color) => {
            if (!editor) return;
            if (color) {
              editor.chain().focus().setColor(color).run();
            } else {
              editor.chain().focus().unsetColor().run();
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

        {/* Highlight */}
        <ColorPalettePopover
          label="Bút dạ quang"
          activeColor={activeHighlight}
          swatches={HIGHLIGHT_COLORS}
          allowClear
          clearLabel="Xóa nền"
          onSelect={(color) => {
            if (!editor) return;
            if (color) {
              editor.chain().focus().setHighlight({color}).run();
            } else {
              editor.chain().focus().unsetHighlight().run();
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

        {/* Indent / Outdent */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().outdent().run()}
          className={iconBtnClass(false)}
          title="Lùi đầu dòng (Shift+Tab)"
          aria-label="Lùi đầu dòng"
        >
          <IndentDecrease className="h-4 w-4" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().indent().run()}
          className={iconBtnClass(false)}
          title="Thụt đầu dòng (Tab)"
          aria-label="Thụt đầu dòng"
        >
          <IndentIncrease className="h-4 w-4" strokeWidth={1.8} />
        </button>

        <Divider />

        {/* "Băng che" redaction button */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleRedactionMark}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
            isRedaction
              ? 'bg-[#2f3844] text-white'
              : 'border border-[var(--chrome-border)] bg-white/80 text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
          }`}
          title="Bôi đen chữ rồi bấm Che để dán băng che; bấm vào băng để hiện hoặc ẩn"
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

        {/* "Ảnh" button to insert free-floating JPG/PNG/WebP image */}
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
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => imageInputRef.current?.click()}
          className="ml-0.5 inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-[var(--chrome-border)] bg-white/80 px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
          title="Chèn ảnh JPG, PNG hoặc WebP (cũng có thể kéo thả hoặc dán Ctrl+V)"
        >
          <ImagePlus className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.8} />
          <span>Ảnh</span>
        </button>

        {redactionCount > 0 && (
          <button
            type="button"
            onClick={onToggleAllRedactions}
            className="ml-0.5 inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title={allRedactionsRevealed ? 'Ẩn lại toàn bộ băng che' : 'Hiện toàn bộ băng che'}
          >
            {allRedactionsRevealed ? (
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
        )}

        <div className="ml-auto flex items-center gap-2 pl-2">
          <span className="hidden text-[11px] text-[var(--text-muted)] tabular-nums lg:inline">
            A5 · {A5_LINES_PER_PAGE} dòng
          </span>

          {/* Toggle red margin line */}
          <button
            type="button"
            onClick={onToggleRedMargin}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2.5 text-xs font-medium transition-colors ${
              showRedMargin
                ? 'border-[#df8282]/70 bg-red-50/70 text-[#991b1b]'
                : 'border-[var(--chrome-border)] bg-white/70 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]'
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
        </div>
      </div>
    </div>
  );
};
