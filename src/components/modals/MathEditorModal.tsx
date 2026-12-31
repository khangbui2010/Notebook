import {Trash2, X} from 'lucide-react';
import 'mathlive';
import {MathfieldElement} from 'mathlive';
import React, {useEffect, useRef, useState} from 'react';
import {renderLatexIntoElement} from '../../editor/extensions/math';

// Disable CDN fetches: MathLive uses locally bundled `@font-face` rules from `mathlive/fonts.css`
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

interface MathEditorModalProps {
  open: boolean;
  isEditing: boolean;
  initialLatex: string;
  initialMode: 'inline' | 'block';
  onSave: (latex: string, mode: 'inline' | 'block') => void;
  onDelete?: () => void;
  onClose: () => void;
}

const QUICK_SNIPPETS: Array<{label: string; latex: string; title: string}> = [
  {label: 'a/b', latex: '\\frac{a}{b}', title: 'Phân số'},
  {label: '√x', latex: '\\sqrt{x}', title: 'Căn bậc hai'},
  {label: 'xⁿ', latex: 'x^{n}', title: 'Lũy thừa'},
  {label: 'xₙ', latex: 'x_{n}', title: 'Chỉ số dưới'},
  {label: '∑', latex: '\\sum_{i=1}^{n} x_i', title: 'Tổng sigma'},
  {label: '∫', latex: '\\int_{a}^{b} f(x)\\,dx', title: 'Tích phân'},
  {label: 'lim', latex: '\\lim_{x \\to 0} \\frac{\\sin x}{x}', title: 'Giới hạn'},
  {label: '±', latex: '\\pm', title: 'Cộng trừ'},
  {label: '≤ ≥', latex: '\\le', title: 'Nhỏ hơn hoặc bằng'},
  {label: '≠', latex: '\\neq', title: 'Khác'},
  {label: 'π', latex: '\\pi', title: 'Số Pi'},
  {label: '{ hệ', latex: '\\begin{cases} x + y = 1 \\\\ x - y = 0 \\end{cases}', title: 'Hệ phương trình'},
];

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

  const mathfieldHostRef = useRef<HTMLDivElement>(null);
  const mathfieldRef = useRef<MathfieldElement | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const latexTextareaRef = useRef<HTMLTextAreaElement>(null);
  const isInternalSyncRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setLatex(initialLatex);
    setMode(initialMode);
    setInputMode('visual');
  }, [open, initialLatex, initialMode]);

  // Mount MathLive <math-field> imperatively so TypeScript JSX & React 19 events work cleanly
  useEffect(() => {
    if (!open || inputMode !== 'visual') return;
    const host = mathfieldHostRef.current;
    if (!host) return;

    const mf = new MathfieldElement();
    mf.setAttribute('aria-label', 'Trình soạn công thức toán trực quan');
    mf.className = 'ntb-mathlive-field';
    mf.smartFence = true;
    mf.smartSuperscript = true;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.value = latex;

    const handleInput = () => {
      isInternalSyncRef.current = true;
      setLatex(mf.value);
      window.setTimeout(() => {
        isInternalSyncRef.current = false;
      }, 0);
    };

    mf.addEventListener('input', handleInput);
    host.innerHTML = '';
    host.appendChild(mf);
    mathfieldRef.current = mf;

    window.setTimeout(() => {
      mf.focus();
    }, 30);

    return () => {
      mf.removeEventListener('input', handleInput);
      host.innerHTML = '';
      mathfieldRef.current = null;
    };
    // Intentionally initialize only on modal open / tab toggle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inputMode]);

  // Keep MathLive in sync when user clicks quick snippet buttons
  useEffect(() => {
    if (!open || inputMode !== 'visual' || isInternalSyncRef.current) return;
    const mf = mathfieldRef.current;
    if (mf && mf.value !== latex) {
      mf.value = latex;
    }
  }, [latex, open, inputMode]);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = latex.trim();
    if (!cleaned) return;
    onSave(cleaned, mode);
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

          {/* Quick snippets */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_SNIPPETS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => insertSnippet(item.latex)}
                title={item.title}
                className="rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Visual MathLive field or Raw LaTeX textarea */}
          {inputMode === 'visual' ? (
            <div className="rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-input)] p-3 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/20">
              <div ref={mathfieldHostRef} />
            </div>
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
