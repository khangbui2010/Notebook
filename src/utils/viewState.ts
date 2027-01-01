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
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_COLLAPSED_TOC_IDS = 500;

const ALLOWED_FONT_VALUES = new Set(
  NOTEBOOK_FONTS.flatMap((f) => [
    f.cssFamily.toLowerCase(),
    f.label.toLowerCase(),
    f.id.toLowerCase(),
    f.id.replace(/-/g, ' ').toLowerCase(),
    `"${f.label.toLowerCase()}"`,
  ]),
);

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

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

function sanitizeCollapsedTocIds(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (result.length >= MAX_COLLAPSED_TOC_IDS) break;
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || trimmed.length > 64 || !SAFE_ID_RE.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.max(min, Math.min(max, value));
}

function sanitizeIsoTimestamp(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

function sanitizePresetMarks(raw: unknown): NotebookPresetMark[] | null | undefined {
  if (raw === null) return null;
  if (!Array.isArray(raw)) return undefined;
  const result: NotebookPresetMark[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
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

export function sanitizeNotebookViewState(
  raw: unknown,
  options?: {fallbackUpdatedAt?: string},
): NotebookViewState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const parsed = raw as Record<string, unknown>;

  const pageIndex =
    typeof parsed.pageIndex === 'number' && Number.isInteger(parsed.pageIndex) && parsed.pageIndex >= 0
      ? parsed.pageIndex
      : 0;
  const pageId =
    typeof parsed.pageId === 'string' && SAFE_ID_RE.test(parsed.pageId.trim())
      ? parsed.pageId.trim()
      : undefined;
  const cursorPos =
    typeof parsed.cursorPos === 'number' && Number.isInteger(parsed.cursorPos) && parsed.cursorPos >= 1
      ? parsed.cursorPos
      : 1;
  const scrollLeftRaw = clampNumber(parsed.scrollLeft, 0, 100000);
  const scrollTopRaw = clampNumber(parsed.scrollTop, 0, 100000);
  const scrollLeft = scrollLeftRaw !== undefined ? Math.round(scrollLeftRaw) : undefined;
  const scrollTop = scrollTopRaw !== undefined ? Math.round(scrollTopRaw) : undefined;
  const layoutMode: NotebookLayoutMode =
    parsed.layoutMode === 'spread' ? 'spread' : 'single';
  const fitToScreen =
    typeof parsed.fitToScreen === 'boolean' ? parsed.fitToScreen : undefined;
  const manualZoomRaw = clampNumber(parsed.manualZoom, 0.5, 2);
  const manualZoom =
    manualZoomRaw !== undefined ? Math.round(manualZoomRaw * 1000) / 1000 : undefined;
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
  const collapsedTocIds = sanitizeCollapsedTocIds(parsed.collapsedTocIds);
  const pageFlipEnabled =
    typeof parsed.pageFlipEnabled === 'boolean' ? parsed.pageFlipEnabled : undefined;
  const codeWordWrap =
    typeof parsed.codeWordWrap === 'boolean' ? parsed.codeWordWrap : undefined;
  const codeAutocomplete =
    typeof parsed.codeAutocomplete === 'boolean' ? parsed.codeAutocomplete : undefined;
  const presetMarks = sanitizePresetMarks(parsed.presetMarks);
  const lastHighlightColor = sanitizeCssColor(parsed.lastHighlightColor);
  const updatedAt =
    sanitizeIsoTimestamp(parsed.updatedAt) ??
    options?.fallbackUpdatedAt ??
    new Date(0).toISOString();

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
    ...(collapsedTocIds !== undefined ? {collapsedTocIds} : {}),
    ...(pageFlipEnabled !== undefined ? {pageFlipEnabled} : {}),
    ...(codeWordWrap !== undefined ? {codeWordWrap} : {}),
    ...(codeAutocomplete !== undefined ? {codeAutocomplete} : {}),
    ...(presetMarks !== undefined ? {presetMarks} : {}),
    ...(lastHighlightColor !== undefined ? {lastHighlightColor} : {}),
    updatedAt,
  };
}

export function pickNewerViewState(
  local: NotebookViewState | null | undefined,
  embedded: NotebookViewState | null | undefined,
): NotebookViewState | null {
  if (!local && !embedded) return null;
  if (!local) return embedded ?? null;
  if (!embedded) return local;

  const localMs = Date.parse(local.updatedAt);
  const embeddedMs = Date.parse(embedded.updatedAt);

  if (!Number.isFinite(localMs) && Number.isFinite(embeddedMs)) {
    return embedded;
  }
  if (!Number.isFinite(embeddedMs)) {
    return local;
  }
  return embeddedMs > localMs ? embedded : local;
}

export function loadNotebookViewState(notebookId: string): NotebookViewState | null {
  if (!notebookId) return null;
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${STORAGE_PREFIX}${notebookId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeNotebookViewState(parsed);
  } catch {
    return null;
  }
}

export function saveNotebookViewState(
  notebookId: string,
  state: Omit<NotebookViewState, 'updatedAt'>,
  overrideUpdatedAt?: string,
): void {
  if (!notebookId) return;
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const timestamp = sanitizeIsoTimestamp(overrideUpdatedAt) ?? new Date().toISOString();
    const payload = sanitizeNotebookViewState(
      {
        ...state,
        pageIndex: Math.max(0, Math.floor(state.pageIndex)),
        cursorPos: Math.max(1, Math.floor(state.cursorPos)),
        updatedAt: timestamp,
      },
      {fallbackUpdatedAt: timestamp},
    );
    if (!payload) return;
    storage.setItem(`${STORAGE_PREFIX}${notebookId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

export function clearNotebookViewState(notebookId: string): void {
  if (!notebookId) return;
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${STORAGE_PREFIX}${notebookId}`);
  } catch {
    // Ignore storage errors
  }
}

export function getLastOpenNotebookId(): string | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const id = storage.getItem(LAST_OPEN_NOTEBOOK_KEY);
    return id && id.trim() ? id : null;
  } catch {
    return null;
  }
}

export function setLastOpenNotebookId(notebookId: string | null): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    if (!notebookId) {
      storage.removeItem(LAST_OPEN_NOTEBOOK_KEY);
    } else {
      storage.setItem(LAST_OPEN_NOTEBOOK_KEY, notebookId);
    }
  } catch {
    // Ignore storage errors
  }
}
