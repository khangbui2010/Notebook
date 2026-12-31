import 'mathlive';
import {MathfieldElement} from 'mathlive';
import React, {useEffect, useRef, useState} from 'react';

// Disable CDN fetches: MathLive uses locally bundled `@font-face` rules from `mathlive/fonts.css`
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

export const MATH_INLINE_SHORTCUTS: Record<string, string> = {
  sqrt: '\\sqrt{#@}',
  cbrt: '\\sqrt[3]{#@}',
  pi: '\\pi',
  abs: '\\left|#@\\right|',
  sin: '\\sin\\left(#@\\right)',
  cos: '\\cos\\left(#@\\right)',
  tan: '\\tan\\left(#@\\right)',
  cot: '\\cot\\left(#@\\right)',
  log: '\\log\\left(#@\\right)',
  ln: '\\ln\\left(#@\\right)',
  exp: '\\exp\\left(#@\\right)',
  asin: '\\arcsin\\left(#@\\right)',
  acos: '\\arccos\\left(#@\\right)',
  atan: '\\arctan\\left(#@\\right)',
};

export interface MathQuickSnippet {
  label: string;
  latex: string;
  title: string;
  scope: 'common' | 'formula';
}

export const MATH_QUICK_SNIPPETS: MathQuickSnippet[] = [
  {label: 'a/b', latex: '\\frac{#@}{#?}', title: 'Phân số', scope: 'common'},
  {label: '√x', latex: '\\sqrt{#@}', title: 'Căn bậc hai', scope: 'common'},
  {label: '∛x', latex: '\\sqrt[3]{#@}', title: 'Căn bậc ba', scope: 'common'},
  {label: 'x²', latex: '#@^{2}', title: 'Bình phương', scope: 'common'},
  {label: 'xⁿ', latex: '#@^{#?}', title: 'Lũy thừa', scope: 'common'},
  {label: '|x|', latex: '\\left|#@\\right|', title: 'Trị tuyệt đối', scope: 'common'},
  {label: 'sin', latex: '\\sin\\left(#@\\right)', title: 'Hàm sin', scope: 'common'},
  {label: 'cos', latex: '\\cos\\left(#@\\right)', title: 'Hàm cos', scope: 'common'},
  {label: 'tan', latex: '\\tan\\left(#@\\right)', title: 'Hàm tan', scope: 'common'},
  {label: 'cot', latex: '\\cot\\left(#@\\right)', title: 'Hàm cot', scope: 'common'},
  {label: 'log', latex: '\\log\\left(#@\\right)', title: 'Logarit cơ số 10', scope: 'common'},
  {label: 'ln', latex: '\\ln\\left(#@\\right)', title: 'Logarit tự nhiên', scope: 'common'},
  {label: 'π', latex: '\\pi', title: 'Số Pi', scope: 'common'},
  {label: 'e', latex: 'e', title: 'Hằng số e', scope: 'common'},
  {label: 'xₙ', latex: 'x_{n}', title: 'Chỉ số dưới', scope: 'formula'},
  {label: '∑', latex: '\\sum_{i=1}^{n} x_i', title: 'Tổng sigma', scope: 'formula'},
  {label: '∫', latex: '\\int_{a}^{b} f(x)\\,dx', title: 'Tích phân', scope: 'formula'},
  {label: 'lim', latex: '\\lim_{x \\to 0} \\frac{\\sin x}{x}', title: 'Giới hạn', scope: 'formula'},
  {label: '±', latex: '\\pm', title: 'Cộng trừ', scope: 'formula'},
  {label: '≤ ≥', latex: '\\le', title: 'Nhỏ hơn hoặc bằng', scope: 'formula'},
  {label: '≠', latex: '\\neq', title: 'Khác', scope: 'formula'},
  {
    label: '{ hệ',
    latex: '\\begin{cases} x + y = 1 \\\\ x - y = 0 \\end{cases}',
    title: 'Hệ phương trình',
    scope: 'formula',
  },
];

export const MATH_KEYBOARD_LAYOUT = {
  label: 'Toán / Hàm số',
  tooltip: 'Bàn phím nhập công thức toán và hàm số',
  rows: [
    [
      {latex: 'x', label: '<i>x</i>'},
      {latex: '\\frac{#@}{#?}', label: '<sup>a</sup>⁄<sub>b</sub>'},
      {latex: '#@^{2}', label: 'x²'},
      {latex: '#@^{#?}', label: 'xⁿ'},
      {latex: '\\sqrt{#@}', label: '√'},
      {latex: '\\left|#@\\right|', label: '|x|'},
      {latex: '(', label: '('},
      {latex: ')', label: ')'},
      '7',
      '8',
      '9',
      {latex: '\\div', label: '÷'},
    ],
    [
      {latex: '\\sin\\left(#@\\right)', label: 'sin'},
      {latex: '\\cos\\left(#@\\right)', label: 'cos'},
      {latex: '\\tan\\left(#@\\right)', label: 'tan'},
      {latex: '\\cot\\left(#@\\right)', label: 'cot'},
      {latex: '\\log\\left(#@\\right)', label: 'log'},
      {latex: '\\ln\\left(#@\\right)', label: 'ln'},
      {latex: '\\pi', label: 'π'},
      {latex: 'e', label: '<i>e</i>'},
      '4',
      '5',
      '6',
      {latex: '\\times', label: '×'},
    ],
    [
      {latex: '\\sqrt[3]{#@}', label: '∛'},
      {latex: '\\arcsin\\left(#@\\right)', label: 'asin'},
      {latex: '\\arccos\\left(#@\\right)', label: 'acos'},
      {latex: '\\arctan\\left(#@\\right)', label: 'atan'},
      {latex: '\\exp\\left(#@\\right)', label: 'exp'},
      {latex: '\\log_{#?}\\left(#@\\right)', label: 'log<sub>a</sub>'},
      {class: 'action', label: '←', command: ['performWithFeedback', 'moveToPreviousChar']},
      {class: 'action', label: '→', command: ['performWithFeedback', 'moveToNextChar']},
      '1',
      '2',
      '3',
      '-',
    ],
    [
      {class: 'separator w5'},
      {class: 'separator w5'},
      {class: 'separator w5'},
      {class: 'separator w5'},
      {class: 'action', label: '⌫', command: ['performWithFeedback', 'deleteBackward'], width: 2 as const},
      '0',
      '.',
      '+',
    ],
  ],
};

export function useMathVirtualKeyboard(active: boolean) {
  const [vkVisible, setVkVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      if (typeof window !== 'undefined' && window.mathVirtualKeyboard?.visible) {
        window.mathVirtualKeyboard.hide();
      }
      setVkVisible(false);
      return;
    }

    const vk = window.mathVirtualKeyboard;
    if (!vk) return;
    const prevLayouts = vk.layouts;
    vk.layouts = [MATH_KEYBOARD_LAYOUT, 'numeric', 'symbols', 'alphabetic'];
    setVkVisible(Boolean(vk.visible));

    const handleToggle = () => {
      setVkVisible(Boolean(vk.visible));
    };
    vk.addEventListener('virtual-keyboard-toggle', handleToggle);

    return () => {
      vk.removeEventListener('virtual-keyboard-toggle', handleToggle);
      vk.layouts = prevLayouts;
      if (vk.visible) vk.hide();
      setVkVisible(false);
    };
  }, [active]);

  const toggleVirtualKeyboard = (targetMf?: MathfieldElement | null) => {
    const vk = window.mathVirtualKeyboard;
    if (!vk) return;
    if (vk.visible) {
      vk.hide();
      return;
    }
    targetMf?.focus();
    vk.show();
  };

  return {vkVisible, toggleVirtualKeyboard};
}

interface MathSnippetBarProps {
  onInsert: (latex: string) => void;
  scope?: 'all' | 'common';
  compact?: boolean;
}

export const MathSnippetBar: React.FC<MathSnippetBarProps> = ({
  onInsert,
  scope = 'all',
  compact = false,
}) => {
  const items =
    scope === 'common'
      ? MATH_QUICK_SNIPPETS.filter((s) => s.scope === 'common')
      : MATH_QUICK_SNIPPETS;

  return (
    <div className={compact ? 'flex flex-wrap gap-1' : 'flex flex-wrap gap-1.5'}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          onMouseDown={(e) => {
            // Keep focus/caret inside the active math-field when clicking symbol buttons
            e.preventDefault();
          }}
          onClick={() => onInsert(item.latex)}
          title={item.title}
          className={
            compact
              ? 'rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]'
              : 'rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--chrome-hover)]'
          }
        >
          {item.label}
        </button>
      ))}
    </div>
  );
};

interface MathFormulaFieldProps {
  value: string;
  onChange: (latex: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  hasError?: boolean;
  autoFocus?: boolean;
  compact?: boolean;
  onFocus?: (mf: MathfieldElement) => void;
  onSubmitShortcut?: () => void;
  onRegisterRef?: (mf: MathfieldElement | null) => void;
}

export const MathFormulaField: React.FC<MathFormulaFieldProps> = ({
  value,
  onChange,
  placeholder,
  ariaLabel = 'Trình soạn công thức toán trực quan',
  hasError = false,
  autoFocus = false,
  compact = false,
  onFocus,
  onSubmitShortcut,
  onRegisterRef,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const isInternalChangeRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  const onSubmitShortcutRef = useRef(onSubmitShortcut);
  const onRegisterRefRef = useRef(onRegisterRef);

  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;
  onSubmitShortcutRef.current = onSubmitShortcut;
  onRegisterRefRef.current = onRegisterRef;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const mf = new MathfieldElement();
    mf.className = compact ? 'ntb-mathlive-field ntb-graph-mathfield' : 'ntb-mathlive-field';
    mf.setAttribute('aria-label', ariaLabel);
    if (placeholder) {
      mf.setAttribute('placeholder', placeholder);
    }

    const handleInput = () => {
      isInternalChangeRef.current = true;
      onChangeRef.current(mf.value);
      window.setTimeout(() => {
        isInternalChangeRef.current = false;
      }, 0);
    };

    const handleFocus = () => {
      onFocusRef.current?.(mf);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onSubmitShortcutRef.current) {
        e.preventDefault();
        onSubmitShortcutRef.current();
      }
    };

    mf.addEventListener('input', handleInput);
    mf.addEventListener('focus', handleFocus);
    mf.addEventListener('keydown', handleKeyDown);

    // Mount into the DOM first: MathLive 0.112+ throws "Mathfield not mounted"
    // if getters like `mf.inlineShortcuts` are accessed before connectedCallback runs.
    host.innerHTML = '';
    host.appendChild(mf);

    mf.smartFence = true;
    mf.smartSuperscript = true;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.inlineShortcuts = {
      ...mf.inlineShortcuts,
      ...MATH_INLINE_SHORTCUTS,
    };
    mf.value = value;

    mfRef.current = mf;
    onRegisterRefRef.current?.(mf);

    let focusTimer: number | undefined;
    if (autoFocus) {
      focusTimer = window.setTimeout(() => {
        mf.focus();
      }, 30);
    }

    return () => {
      if (focusTimer !== undefined) window.clearTimeout(focusTimer);
      mf.removeEventListener('input', handleInput);
      mf.removeEventListener('focus', handleFocus);
      mf.removeEventListener('keydown', handleKeyDown);
      host.innerHTML = '';
      mfRef.current = null;
      onRegisterRefRef.current?.(null);
    };
    // Mount once per instance; dynamic props sync in separate effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mf = mfRef.current;
    if (!mf || isInternalChangeRef.current) return;
    if (mf.value !== value) {
      mf.value = value;
    }
  }, [value]);

  useEffect(() => {
    const mf = mfRef.current;
    if (!mf) return;
    mf.toggleAttribute('data-invalid', hasError);
  }, [hasError]);

  return (
    <div
      ref={hostRef}
      className={
        compact
          ? `min-w-0 flex-1 rounded border bg-[var(--surface-input)] px-1.5 py-0.5 transition-colors focus-within:ring-2 ${
              hasError
                ? 'border-[#b91c1c] focus-within:border-[#b91c1c] focus-within:ring-red-500/20'
                : 'border-[var(--chrome-border)] focus-within:border-[var(--accent)] focus-within:ring-[var(--accent)]/20'
            }`
          : `rounded-lg border bg-[var(--surface-input)] p-3 transition-colors focus-within:ring-2 ${
              hasError
                ? 'border-[#b91c1c] focus-within:border-[#b91c1c] focus-within:ring-red-500/20'
                : 'border-[var(--chrome-border)] focus-within:border-[var(--accent)] focus-within:ring-[var(--accent)]/20'
            }`
      }
    />
  );
};
