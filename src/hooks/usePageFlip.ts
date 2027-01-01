import {useCallback, useEffect, useRef, useState} from 'react';

const PAGE_FLIP_STORAGE_KEY = 'vo-ghi-chep-page-flip';
const FLIP_DURATION_MS = 350;

export interface PageFlipState {
  dir: 'next' | 'prev';
  parity: 'a' | 'b';
}

function readStoredPreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(PAGE_FLIP_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function usePageFlip() {
  const [globalEnabled, setGlobalEnabledState] = useState<boolean>(() => readStoredPreference());
  const [notebookOverride, setNotebookOverride] = useState<boolean | undefined>(undefined);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [flipState, setFlipState] = useState<PageFlipState | null>(null);
  const timerRef = useRef<number | null>(null);
  const parityRef = useRef<'a' | 'b'>('a');

  const enabled = notebookOverride !== undefined ? notebookOverride : globalEnabled;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const clearFlip = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setFlipState(null);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const applyNotebookOverride = useCallback(
    (override: boolean | undefined) => {
      setNotebookOverride(override);
      if (override === false) {
        clearFlip();
      }
    },
    [clearFlip],
  );

  const setEnabled = useCallback(
    (next: boolean, options?: {scopedToNotebook?: boolean}) => {
      if (options?.scopedToNotebook || notebookOverride !== undefined) {
        setNotebookOverride(next);
      } else {
        setGlobalEnabledState(next);
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(PAGE_FLIP_STORAGE_KEY, next ? '1' : '0');
          }
        } catch {
          // Ignore storage errors
        }
      }
      if (!next) clearFlip();
    },
    [clearFlip, notebookOverride],
  );

  const toggleEnabled = useCallback(
    (options?: {scopedToNotebook?: boolean}) => {
      setEnabled(!enabled, options);
    },
    [enabled, setEnabled],
  );

  const effectiveEnabled = enabled && !prefersReducedMotion;

  const triggerFlip = useCallback(
    (dir: 'next' | 'prev') => {
      if (!effectiveEnabled) return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      parityRef.current = parityRef.current === 'a' ? 'b' : 'a';
      setFlipState({dir, parity: parityRef.current});

      // Safety fallback timeout slightly above 350ms so rapid clicks never get stuck
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setFlipState(null);
      }, FLIP_DURATION_MS + 40);
    },
    [effectiveEnabled],
  );

  return {
    enabled,
    notebookOverride,
    prefersReducedMotion,
    effectiveEnabled,
    flipState: effectiveEnabled ? flipState : null,
    applyNotebookOverride,
    setEnabled,
    toggleEnabled,
    triggerFlip,
    clearFlip,
  };
}
