import {Keyboard, Trash2, X} from 'lucide-react';
import type {MathfieldElement} from 'mathlive';
import React, {useEffect, useRef, useState} from 'react';
import {renderLatexIntoElement} from '../../editor/extensions/math';
import {
  MathFormulaField,
  MathSnippetBar,
  useMathVirtualKeyboard,
} from '../common/MathFormulaField';

interface MathEditorModalProps {
  open: boolean;
  isEditing: boolean;
  initialLatex: string;
  initialMode: 'inline' | 'block';
  onSave: (latex: string, mode: 'inline' | 'block') => void;
  onDelete?: () => void;
  onClose: () => void;
}

export const MathEditorModal: React.FC<MathEditorModalProps> = ({
  open,
  isEditing,
  initialLatex,
  initialMode,
  onSave,
  onDelete,
  onClose,
}) => {
  const [latex, setLatex] = useState(initialLatex);
  const [mode, setMode] = useState<'inline' | 'block'>(initialMode);
  const [inputMode, setInputMode] = useState<'visual' | 'latex'>('visual');

  const mathfieldRef = useRef<MathfieldElement | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const latexTextareaRef = useRef<HTMLTextAreaElement>(null);
  const {vkVisible, toggleVirtualKeyboard} = useMathVirtualKeyboard(
    open && inputMode === 'visual',
  );

  useEffect(() => {
    if (!open) return;
    setLatex(initialLatex);
    setMode(initialMode);
    setInputMode('visual');
  }, [open, initialLatex, initialMode]);

  // Live KaTeX preview (exact same renderer used on the notebook page)
  useEffect(() => {
    if (!open || !previewRef.current) return;
    renderLatexIntoElement(previewRef.current, latex, mode === 'block');
  }, [open, latex, mode]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (window.mathVirtualKeyboard?.visible) {
          window.mathVirtualKeyboard.hide();
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const insertSnippet = (snippet: string) => {
    if (inputMode === 'visual' && mathfieldRef.current) {
      mathfieldRef.current.executeCommand(['insert', snippet]);
      mathfieldRef.current.focus();
      setLatex(mathfieldRef.current.value);
    } else {
      const textarea = latexTextareaRef.current;
      if (textarea) {
        const start = textarea.selectionStart ?? latex.length;
        const end = textarea.selectionEnd ?? latex.length;
        const next = `${latex.slice(0, start)}${snippet}${latex.slice(end)}`;
        setLatex(next);
        window.requestAnimationFrame(() => {
          textarea.focus();
          const pos = start + snippet.length;
          textarea.setSelectionRange(pos, pos);
        });
      } else {
        setLatex((prev) => `${prev}${prev ? ' ' : ''}${snippet}`);
      }
    }
  };

  const submitCurrent = () => {
    const cleaned = latex.trim();
    if (!cleaned) return;
    if (window.mathVirtualKeyboard?.visible) {
      window.mathVirtualKeyboard.hide();
    }
    onSave(cleaned, mode);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCurrent();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="math-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="math-modal-title" className="text-base font-semibold text-[var(--text-primary)]">
              {isEditing ? 'Sửa công thức toán' : 'Chèn công thức toán'}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Soạn trực quan bằng MathLive hoặc gõ mã LaTeX. Lưu trữ dưới dạng LaTeX, hiển thị bằng KaTeX.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Placement mode + Editor mode */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="inline-flex rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5"
              role="group"
              aria-label="Vị trí công thức"
            >
              <button
                type="button"
                onClick={() => setMode('inline')}
                className={`rounded-[4px] px-3 py-1 text-xs font-medium transition-colors ${
                  mode === 'inline'
                    ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Trong dòng
              </button>
              <button
                type="button"
                onClick={() => setMode('block')}
                className={`rounded-[4px] px-3 py-1 text-xs font-medium transition-colors ${
                  mode === 'block'
                    ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Riêng một dòng
              </button>
            </div>

            <div className="flex items-center gap-2">
              {inputMode === 'visual' && (
                <button
                  type="button"
                  onClick={() => toggleVirtualKeyboard(mathfieldRef.current)}
                  className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-xs font-medium transition-colors ${
                    vkVisible
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--chrome-border)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                  }`}
                  title="Hiện / ẩn bàn phím toán ảo"
                  aria-pressed={vkVisible}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>Bàn phím</span>
                </button>
              )}

              <div
                className="inline-flex rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5"
                role="group"
                aria-label="Chế độ soạn thảo"
              >
                <button
                  type="button"
                  onClick={() => setInputMode('visual')}
                  className={`rounded-[4px] px-3 py-1 text-xs font-medium transition-colors ${
                    inputMode === 'visual'
                      ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Soạn trực quan
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('latex')}
                  className={`rounded-[4px] px-3 py-1 text-xs font-medium transition-colors ${
                    inputMode === 'latex'
                      ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Mã LaTeX
                </button>
              </div>
            </div>
          </div>

          {/* Shared quick snippets bar */}
          <MathSnippetBar onInsert={insertSnippet} scope="all" />

          {/* Visual MathLive field or Raw LaTeX textarea */}
          {inputMode === 'visual' ? (
            <MathFormulaField
              value={latex}
              onChange={setLatex}
              autoFocus
              ariaLabel="Trình soạn công thức toán trực quan"
              onRegisterRef={(mf) => {
                mathfieldRef.current = mf;
              }}
              onSubmitShortcut={submitCurrent}
            />
          ) : (
            <textarea
              ref={latexTextareaRef}
              value={latex}
              onChange={(e) => setLatex(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  const cleaned = latex.trim();
                  if (cleaned) onSave(cleaned, mode);
                }
              }}
              rows={3}
              spellCheck={false}
              autoFocus
              placeholder="Ví dụ: \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
              className="w-full rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] px-3 py-2.5 font-mono text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          )}

          {/* Always-visible LaTeX preview */}
          <div className="rounded-lg border border-[var(--chrome-border)] bg-[var(--paper-bg)] px-4 py-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>Xem trước (KaTeX)</span>
              <span className="max-w-[65%] truncate font-mono">{latex || '—'}</span>
            </div>
            <div
              ref={previewRef}
              className={`min-h-[44px] overflow-x-auto text-[var(--paper-ink)] ${
                mode === 'block'
                  ? 'flex items-center justify-center py-1'
                  : 'flex items-center py-1 text-lg'
              }`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              {isEditing && onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--surface-danger-border)] bg-[var(--surface-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--surface-danger-ink)] transition-colors hover:opacity-90"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa công thức</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--chrome-hover)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={!latex.trim()}
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isEditing ? 'Cập nhật' : 'Chèn công thức'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
