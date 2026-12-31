type RemeasureCallback = () => void;

const measurers = new Set<RemeasureCallback>();
let fontListenersAttached = false;
let pendingBroadcastRaf: number | null = null;

function ensureFontListeners(): void {
  if (fontListenersAttached || typeof document === 'undefined' || !document.fonts) return;
  fontListenersAttached = true;

  const trigger = () => remeasureAllCodeEditors();
  void document.fonts.ready.then(trigger);
  if (typeof document.fonts.addEventListener === 'function') {
    document.fonts.addEventListener('loadingdone', trigger);
  }
}

/**
 * Returns true while an element sits inside an active 3D page-turn animation.
 * During rotateY + perspective animations, getBoundingClientRect() returns distorted
 * line heights and scaleY values, so CodeMirror must not lock in measurements mid-flip.
 */
export function isInsideFlipAnimation(el: HTMLElement | null): boolean {
  if (!el) return false;
  return Boolean(
    el.closest('[class*="ntb-flip-single-"], [class*="ntb-flip-spread-"]'),
  );
}

/**
 * Register a mounted CodeMirror editor's remeasure callback (requestMeasure + offsetHeight sync).
 */
export function registerCodeEditorMeasurer(cb: RemeasureCallback): () => void {
  ensureFontListeners();
  measurers.add(cb);
  return () => {
    measurers.delete(cb);
  };
}

/**
 * Schedule view.requestMeasure() + height sync for all mounted CodeMirror blocks.
 * Runs in requestAnimationFrame so callers after flip end, zoom, or 1/2-page toggles
 * always read the settled flat DOM layout.
 */
export function remeasureAllCodeEditors(): void {
  if (typeof window === 'undefined' || measurers.size === 0) return;
  if (pendingBroadcastRaf !== null) {
    window.cancelAnimationFrame(pendingBroadcastRaf);
  }
  pendingBroadcastRaf = window.requestAnimationFrame(() => {
    pendingBroadcastRaf = null;
    for (const cb of measurers) {
      cb();
    }
  });
}
