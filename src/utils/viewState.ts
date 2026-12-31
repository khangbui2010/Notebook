import type {NotebookLayoutMode, NotebookViewState} from '../types/notebook';

const STORAGE_PREFIX = 'ntb-view-state:';

export function loadNotebookViewState(notebookId: string): NotebookViewState | null {
  if (!notebookId) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${notebookId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NotebookViewState> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const pageIndex =
      typeof parsed.pageIndex === 'number' && Number.isInteger(parsed.pageIndex) && parsed.pageIndex >= 0
        ? parsed.pageIndex
        : 0;
    const pageId =
      typeof parsed.pageId === 'string' && parsed.pageId ? parsed.pageId : undefined;
    const cursorPos =
      typeof parsed.cursorPos === 'number' && Number.isInteger(parsed.cursorPos) && parsed.cursorPos >= 1
        ? parsed.cursorPos
        : 1;
    const layoutMode: NotebookLayoutMode =
      parsed.layoutMode === 'spread' ? 'spread' : 'single';
    const updatedAt =
      typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString();

    return {pageIndex, pageId, cursorPos, layoutMode, updatedAt};
  } catch {
    return null;
  }
}

export function saveNotebookViewState(
  notebookId: string,
  state: Omit<NotebookViewState, 'updatedAt'>,
): void {
  if (!notebookId) return;
  try {
    const payload: NotebookViewState = {
      pageIndex: Math.max(0, Math.floor(state.pageIndex)),
      ...(state.pageId ? {pageId: state.pageId} : {}),
      cursorPos: Math.max(1, Math.floor(state.cursorPos)),
      layoutMode: state.layoutMode === 'spread' ? 'spread' : 'single',
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(`${STORAGE_PREFIX}${notebookId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

export function clearNotebookViewState(notebookId: string): void {
  if (!notebookId) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${notebookId}`);
  } catch {
    // Ignore storage errors
  }
}
