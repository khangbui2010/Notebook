import 'mathlive';
import {MathfieldElement} from 'mathlive';
import React, {useEffect, useRef} from 'react';

// Ensure offline local fonts & no audio fetches (safe to assign multiple times)
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

interface MathFunctionInputProps {
  value: string;
  placeholder?: string;
  hasError?: boolean;
  ariaLabel?: string;
  onChange: (latex: string) => void;
  onFocus?: (mf: MathfieldElement) => void;
  onRegisterRef?: (mf: MathfieldElement | null) => void;
}

const GRAPH_INLINE_SHORTCUTS: Record<string, string> = {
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

export const MathFunctionInput: React.FC<MathFunctionInputProps> = ({
  value,
  placeholder = 'x^2, sin(x)...',
  hasError = false,
  ariaLabel = 'Nhập vế phải hàm số',
  onChange,
  onFocus,
  onRegisterRef,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const isInternalChangeRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  const onRegisterRefRef = useRef(onRegisterRef);

  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;
  onRegisterRefRef.current = onRegisterRef;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const mf = new MathfieldElement();
    mf.className = 'ntb-graph-mathfield';
    mf.setAttribute('aria-label', ariaLabel);
    mf.setAttribute('placeholder', placeholder);
    mf.smartFence = true;
    mf.smartSuperscript = true;
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.inlineShortcuts = {
      ...mf.inlineShortcuts,
      ...GRAPH_INLINE_SHORTCUTS,
    };
    mf.value = value;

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

    mf.addEventListener('input', handleInput);
    mf.addEventListener('focus', handleFocus);

    host.innerHTML = '';
    host.appendChild(mf);
    mfRef.current = mf;
    onRegisterRefRef.current?.(mf);

    return () => {
      mf.removeEventListener('input', handleInput);
      mf.removeEventListener('focus', handleFocus);
      host.innerHTML = '';
      mfRef.current = null;
      onRegisterRefRef.current?.(null);
    };
    // Mount once per row instance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external updates (e.g. preset click or reopening modal)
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
      className={`min-w-0 flex-1 rounded border bg-[var(--surface-input)] px-1.5 py-0.5 transition-colors focus-within:ring-2 ${
        hasError
          ? 'border-[#b91c1c] focus-within:border-[#b91c1c] focus-within:ring-red-500/20'
          : 'border-[var(--chrome-border)] focus-within:border-[var(--accent)] focus-within:ring-[var(--accent)]/20'
      }`}
    />
  );
};
