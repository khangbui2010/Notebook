import {useCallback, useRef, useState} from 'react';
import type {NotebookPage, NotebookPaperStyle, TocItem} from '../types/notebook';

export interface NotebookHistorySnapshot {
  pages: NotebookPage[];
  activePageIndex: number;
  notebookName: string;
  toc: TocItem[];
  defaultPaperStyle?: NotebookPaperStyle;
}

const MAX_HISTORY_ENTRIES = 120;
const COALESCE_WINDOW_MS = 550;

/**
 * Notebook-level Undo / Redo manager that preserves structural sharing of
 * untouched page objects so even a 300+ page notebook uses minimal memory.
 *
 * Unlike TipTap's single-editor history, Undo/Redo seamlessly traverses:
 * - edits across different pages (automatically jumps back to the edited page)
 * - page overflow splits & multi-page pastes (reverts in a single Ctrl+Z)
 * - adding, deleting, or bookmarking pages
 */
export function useNotebookHistory() {
  const pastRef = useRef<NotebookHistorySnapshot[]>([]);
  const futureRef = useRef<NotebookHistorySnapshot[]>([]);
  const lastPushTimeRef = useRef<number>(0);
  const lastPushKeyRef = useRef<string | null>(null);

  const [historyMeta, setHistoryMeta] = useState({
    canUndo: false,
    canRedo: false,
  });

  const syncMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: pastRef.current.length > 0,
      canRedo: futureRef.current.length > 0,
    });
  }, []);

  const resetHistory = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    lastPushTimeRef.current = 0;
    lastPushKeyRef.current = null;
    syncMeta();
  }, [syncMeta]);

  /**
   * Records a snapshot BEFORE applying a mutation.
   * When `coalesceKey` matches within a short window (rapid typing on the same page),
   * skips pushing a redundant intermediate snapshot so Ctrl+Z undoes natural bursts.
   */
  const recordBeforeChange = useCallback(
    (snapshot: NotebookHistorySnapshot, coalesceKey?: string) => {
      const now = Date.now();
      if (
        coalesceKey &&
        coalesceKey === lastPushKeyRef.current &&
        now - lastPushTimeRef.current < COALESCE_WINDOW_MS
      ) {
        lastPushTimeRef.current = now;
        futureRef.current = [];
        syncMeta();
        return;
      }

      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY_ENTRIES - 1)), snapshot];
      futureRef.current = [];
      lastPushTimeRef.current = now;
      lastPushKeyRef.current = coalesceKey ?? null;
      syncMeta();
    },
    [syncMeta],
  );

  const undo = useCallback(
    (current: NotebookHistorySnapshot): NotebookHistorySnapshot | null => {
      if (pastRef.current.length === 0) return null;
      const previous = pastRef.current[pastRef.current.length - 1];
      pastRef.current = pastRef.current.slice(0, -1);
      futureRef.current = [...futureRef.current.slice(-(MAX_HISTORY_ENTRIES - 1)), current];
      lastPushKeyRef.current = null;
      lastPushTimeRef.current = 0;
      syncMeta();
      return previous;
    },
    [syncMeta],
  );

  const redo = useCallback(
    (current: NotebookHistorySnapshot): NotebookHistorySnapshot | null => {
      if (futureRef.current.length === 0) return null;
      const next = futureRef.current[futureRef.current.length - 1];
      futureRef.current = futureRef.current.slice(0, -1);
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY_ENTRIES - 1)), current];
      lastPushKeyRef.current = null;
      lastPushTimeRef.current = 0;
      syncMeta();
      return next;
    },
    [syncMeta],
  );

  return {
    canUndo: historyMeta.canUndo,
    canRedo: historyMeta.canRedo,
    resetHistory,
    recordBeforeChange,
    undo,
    redo,
  };
}
