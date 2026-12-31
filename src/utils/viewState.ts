import {NOTEBOOK_FONTS} from '../editor/fonts';
import type {
  NotebookLayoutMode,
  NotebookPresetMark,
  NotebookRibbonTab,
  NotebookSidebarTab,
  NotebookViewState,
} from '../types/notebook';

const STORAGE_PREFIX = 'ntb-view-state:';
const LAST_OPEN_NOTEBOOK_KEY = 'ntb-last-open-notebook';

const VALID_RIBBON_TABS = new Set<NotebookRibbonTab>(['file', 'home', 'insert', 'view']);
const VALID_SIDEBAR_TABS = new Set<NotebookSidebarTab>(['toc', 'bookmarks']);
const VALID_PRESET_MARK_TYPES = new Set([
  'textStyle',
  'bold',
  'italic',
  'underline',
  'highlight',
]);

const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_RGB_COLOR_RE =
  /^rgba?\(\s*(?:\d{1,3}\s*,\s*){2}\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/;
const SAFE_FONT_SIZE_RE = /^(\d{1,2}(?:\.\d{1,2})?)px$/;
const UNSAFE_CSS_RE = /[;{}()<>\\/*]|url|expression|javascript/i;

const ALLOWED_FONT_VALUES = new Set(
  NOTEBOOK_FONTS.flatMap((f) => [
    f.cssFamily.toLowerCase(),
    f.label.toLowerCase(),
    f.id.toLowerCase(),
    f.id.replace(/-/g, ' ').toLowerCase(),
    `"${f.label.toLowerCase()}"`,
  ]),
);

function sanitizeCssColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (SAFE_HEX_COLOR_RE.test(trimmed) || SAFE_RGB_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function sanitizeFontSize(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const match = raw.trim().match(SAFE_FONT_SIZE_RE);
  if (!match) return undefined;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed) || parsed < 12 || parsed > 48) return undefined;
  return `${Math.round(parsed)}px`;
}

function sanitizeFontFamily(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return undefined;
  if (UNSAFE_CSS_RE.test(trimmed)) return undefined;
  if (ALLOWED_FONT_VALUES.has(trimmed.toLowerCase())) {
    return trimmed;
  }
  return undefined;
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.max(min, Math.min(max, value));
}

function sanitizePresetMarks(raw: unknown): NotebookPresetMark[] | null | undefined {
  if (raw === null) return null;
  if (!Array.isArray(raw)) return undefined;
  const result: NotebookPresetMark[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as {type?: unknown; attrs?: unknown};
    if (typeof candidate.type !== 'string' || !VALID_PRESET_MARK_TYPES.has(candidate.type)) {
      continue;
    }
    const clean: NotebookPresetMark = {type: candidate.type};
    if (candidate.attrs && typeof candidate.attrs === 'object' && !Array.isArray(candidate.attrs)) {
      const rawAttrs = candidate.attrs as Record<string, unknown>;
      const attrs: Record<string, unknown> = {};
      if (candidate.type === 'textStyle') {
        const color = sanitizeCssColor(rawAttrs.color);
        if (color) attrs.color = color;
        const fontSize = sanitizeFontSize(rawAttrs.fontSize);
        if (fontSize) attrs.fontSize = fontSize;
        const fontFamily = sanitizeFontFamily(rawAttrs.fontFamily);
        if (fontFamily) attrs.fontFamily = fontFamily;
      } else if (candidate.type === 'highlight') {
        const color = sanitizeCssColor(rawAttrs.color);
        if (color) attrs.color = color;
      }
      if (Object.keys(attrs).length > 0) {
        clean.attrs = attrs;
      }
    }
    result.push(clean);
  }
  return result;
}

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
    const scrollLeft = clampNumber(parsed.scrollLeft, 0, 100000);
    const scrollTop = clampNumber(parsed.scrollTop, 0, 100000);
    const layoutMode: NotebookLayoutMode =
      parsed.layoutMode === 'spread' ? 'spread' : 'single';
    const fitToScreen =
      typeof parsed.fitToScreen === 'boolean' ? parsed.fitToScreen : undefined;
    const manualZoom = clampNumber(parsed.manualZoom, 0.5, 2);
    const ribbonTab =
      typeof parsed.ribbonTab === 'string' && VALID_RIBBON_TABS.has(parsed.ribbonTab as NotebookRibbonTab)
        ? (parsed.ribbonTab as NotebookRibbonTab)
        : undefined;
    const sidebarOpen =
      typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : undefined;
    const sidebarTab =
      typeof parsed.sidebarTab === 'string' && VALID_SIDEBAR_TABS.has(parsed.sidebarTab as NotebookSidebarTab)
        ? (parsed.sidebarTab as NotebookSidebarTab)
        : undefined;
    const presetMarks = sanitizePresetMarks(parsed.presetMarks);
    const lastHighlightColor = sanitizeCssColor(parsed.lastHighlightColor);
    const updatedAt =
      typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString();

    return {
      pageIndex,
      ...(pageId ? {pageId} : {}),
      cursorPos,
      ...(scrollLeft !== undefined ? {scrollLeft} : {}),
      ...(scrollTop !== undefined ? {scrollTop} : {}),
      layoutMode,
      ...(fitToScreen !== undefined ? {fitToScreen} : {}),
      ...(manualZoom !== undefined ? {manualZoom} : {}),
      ...(ribbonTab !== undefined ? {ribbonTab} : {}),
      ...(sidebarOpen !== undefined ? {sidebarOpen} : {}),
      ...(sidebarTab !== undefined ? {sidebarTab} : {}),
      ...(presetMarks !== undefined ? {presetMarks} : {}),
      ...(lastHighlightColor !== undefined ? {lastHighlightColor} : {}),
      updatedAt,
    };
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
    const scrollLeft = clampNumber(state.scrollLeft, 0, 100000);
    const scrollTop = clampNumber(state.scrollTop, 0, 100000);
    const manualZoom = clampNumber(state.manualZoom, 0.5, 2);
    const presetMarks = sanitizePresetMarks(state.presetMarks);
    const payload: NotebookViewState = {
      pageIndex: Math.max(0, Math.floor(state.pageIndex)),
      ...(state.pageId ? {pageId: state.pageId} : {}),
      cursorPos: Math.max(1, Math.floor(state.cursorPos)),
      ...(scrollLeft !== undefined ? {scrollLeft: Math.round(scrollLeft)} : {}),
      ...(scrollTop !== undefined ? {scrollTop: Math.round(scrollTop)} : {}),
      layoutMode: state.layoutMode === 'spread' ? 'spread' : 'single',
      ...(typeof state.fitToScreen === 'boolean' ? {fitToScreen: state.fitToScreen} : {}),
      ...(manualZoom !== undefined ? {manualZoom: Math.round(manualZoom * 1000) / 1000} : {}),
      ...(state.ribbonTab && VALID_RIBBON_TABS.has(state.ribbonTab)
        ? {ribbonTab: state.ribbonTab}
        : {}),
      ...(typeof state.sidebarOpen === 'boolean' ? {sidebarOpen: state.sidebarOpen} : {}),
      ...(state.sidebarTab && VALID_SIDEBAR_TABS.has(state.sidebarTab)
        ? {sidebarTab: state.sidebarTab}
        : {}),
      ...(presetMarks !== undefined ? {presetMarks} : {}),
      ...(sanitizeCssColor(state.lastHighlightColor)
        ? {lastHighlightColor: sanitizeCssColor(state.lastHighlightColor)}
        : {}),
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

export function getLastOpenNotebookId(): string | null {
  try {
    const id = window.localStorage.getItem(LAST_OPEN_NOTEBOOK_KEY);
    return id && id.trim() ? id : null;
  } catch {
    return null;
  }
}

export function setLastOpenNotebookId(notebookId: string | null): void {
  try {
    if (!notebookId) {
      window.localStorage.removeItem(LAST_OPEN_NOTEBOOK_KEY);
    } else {
      window.localStorage.setItem(LAST_OPEN_NOTEBOOK_KEY, notebookId);
    }
  } catch {
    // Ignore storage errors
  }
}
