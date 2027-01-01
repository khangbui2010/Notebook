import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {NodeSelection} from '@tiptap/pm/state';
import type {CSSProperties} from 'react';
import {LARGE_FONT_SIZE_THRESHOLD} from '../fonts';
import {toReadableDarkColor} from './darkInk';

export interface MathFormatAttrs {
  fontFamily?: string | null;
  fontSize?: string | null;
  color?: string | null;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlight?: string | null;
}

export type NormalizedMathFormatAttrs = {
  fontFamily?: string;
  fontSize?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlight?: string;
};

export interface SelectedMathStateSingle {
  kind: 'single';
  pos: number;
  node: ProseMirrorNode;
  mode: 'inline' | 'block';
  latex: string;
  format: NormalizedMathFormatAttrs;
}

export interface SelectedMathStateRange {
  kind: 'range';
  from: number;
  to: number;
  positions: Array<{pos: number; node: ProseMirrorNode}>;
  hasText: boolean;
}

export type SelectedMathState = SelectedMathStateSingle | SelectedMathStateRange | null;

const SAFE_COLOR_RE =
  /^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/;
const SAFE_FONT_SIZE_RE = /^(\d{1,3}(?:\.\d+)?)\s*px$/i;

export function isMathNodeName(name: string | undefined | null): boolean {
  return name === 'mathInline' || name === 'mathBlock';
}

export function extractFontSizePx(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/(\d+(?:\.\d+)?)\s*px/i);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function sanitizeMathColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeMathFontSize(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(SAFE_FONT_SIZE_RE);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed)) return null;
  const clamped = Math.max(12, Math.min(48, Math.round(parsed)));
  return `${clamped}px`;
}

const LATEX_TEXT_CMD_RE =
  /(^|[^\\])(?:\\\\)*\\(?:text(?:rm|sf|tt|bf|it|normal|up|sl)?|hbox|mbox)\s*\{/;

export function hasLatexTextCommand(latex: string | null | undefined): boolean {
  if (typeof latex !== 'string' || !latex) return false;
  return LATEX_TEXT_CMD_RE.test(latex);
}

export function sanitizeMathFontFamily(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) return null;
  if (/[;{}()<>\\/*]|url|expression|javascript/i.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeMathFormatAttrs(
  raw: Record<string, unknown> | null | undefined,
): NormalizedMathFormatAttrs {
  if (!raw || typeof raw !== 'object') return {};
  const result: NormalizedMathFormatAttrs = {};
  const fontFamily = sanitizeMathFontFamily(raw.fontFamily);
  if (fontFamily) result.fontFamily = fontFamily;
  const fontSize = sanitizeMathFontSize(raw.fontSize);
  if (fontSize) result.fontSize = fontSize;
  const color = sanitizeMathColor(raw.color);
  if (color) result.color = color;
  if (raw.bold === true) result.bold = true;
  if (raw.italic === true) result.italic = true;
  if (raw.underline === true) result.underline = true;
  const highlight = sanitizeMathColor(raw.highlight);
  if (highlight) result.highlight = highlight;
  return result;
}

export function buildMathDomAttributes(
  format: NormalizedMathFormatAttrs,
  options?: {forDarkLift?: boolean; latex?: string},
): {
  style: CSSProperties;
  classNames: string[];
  dataDarkInk?: string;
  dataMathTextFont?: string;
} {
  const style: CSSProperties = {};
  const classNames: string[] = [];
  let dataDarkInk: string | undefined;
  let dataMathTextFont: string | undefined;

  if (format.fontFamily && (options?.latex === undefined || hasLatexTextCommand(options.latex))) {
    (style as Record<string, string>)['--math-text-font'] = format.fontFamily;
    dataMathTextFont = 'true';
  }
  if (format.fontSize) {
    style.fontSize = format.fontSize;
  }
  if (format.color) {
    style.color = format.color;
    if (options?.forDarkLift !== false && !format.highlight) {
      const lifted = toReadableDarkColor(format.color);
      if (lifted) {
        dataDarkInk = 'true';
        (style as Record<string, string>)['--dark-ink'] = lifted;
      }
    }
  }
  if (format.bold) {
    classNames.push('is-bold');
    style.fontWeight = 700;
  }
  if (format.italic) {
    classNames.push('is-italic');
    style.fontStyle = 'italic';
  }
  if (format.underline) {
    classNames.push('is-underline');
  }
  if (format.highlight) {
    classNames.push('is-highlighted');
    style.backgroundColor = format.highlight;
  }

  return {style, classNames, dataDarkInk, dataMathTextFont};
}

export function applyMathFormatToElement(
  el: HTMLElement,
  format: NormalizedMathFormatAttrs,
): void {
  if (format.fontFamily) {
    el.style.setProperty('--math-text-font', format.fontFamily);
    el.setAttribute('data-math-text-font', 'true');
  } else {
    el.style.removeProperty('--math-text-font');
    el.removeAttribute('data-math-text-font');
  }

  if (format.fontSize) el.style.fontSize = format.fontSize;
  else el.style.removeProperty('font-size');

  if (format.color) el.style.color = format.color;
  else el.style.removeProperty('color');

  if (format.bold) {
    el.classList.add('is-bold');
    el.style.fontWeight = '700';
  } else {
    el.classList.remove('is-bold');
    el.style.removeProperty('font-weight');
  }

  if (format.italic) {
    el.classList.add('is-italic');
    el.style.fontStyle = 'italic';
  } else {
    el.classList.remove('is-italic');
    el.style.removeProperty('font-style');
  }

  if (format.underline) {
    el.classList.add('is-underline');
  } else {
    el.classList.remove('is-underline');
  }

  if (format.highlight) {
    el.classList.add('is-highlighted');
    el.style.backgroundColor = format.highlight;
  } else {
    el.classList.remove('is-highlighted');
    el.style.removeProperty('background-color');
  }
}

export function readMathFormatFromElement(el: HTMLElement): NormalizedMathFormatAttrs {
  return sanitizeMathFormatAttrs({
    fontFamily: el.getAttribute('data-font-family'),
    fontSize: el.getAttribute('data-font-size'),
    color: el.getAttribute('data-color'),
    bold: el.getAttribute('data-bold') === 'true',
    italic: el.getAttribute('data-italic') === 'true',
    underline: el.getAttribute('data-underline') === 'true',
    highlight: el.getAttribute('data-highlight'),
  });
}

/**
 * Computes the ruled-line span (1, 2, or 3) needed by a paragraph containing
 * large text and/or inline math formulas so nothing overlaps adjacent lines.
 */
export function computeParagraphLineSpan(maxFontSizePx: number, hasTallMath: boolean): 1 | 2 | 3 {
  if (maxFontSizePx >= 40) return 3;
  if (hasTallMath && maxFontSizePx >= LARGE_FONT_SIZE_THRESHOLD) return 3;
  if (maxFontSizePx >= LARGE_FONT_SIZE_THRESHOLD || hasTallMath) return 2;
  return 1;
}

export function getSelectedMathState(editor: Editor | null | undefined): SelectedMathState {
  if (!editor || editor.isDestroyed) return null;
  const sel = editor.state.selection;

  if (sel instanceof NodeSelection && isMathNodeName(sel.node.type.name)) {
    return {
      kind: 'single',
      pos: sel.from,
      node: sel.node,
      mode: sel.node.type.name === 'mathBlock' ? 'block' : 'inline',
      latex: typeof sel.node.attrs.latex === 'string' ? sel.node.attrs.latex : '',
      format: sanitizeMathFormatAttrs(sel.node.attrs),
    };
  }

  if (sel.empty) return null;

  const positions: Array<{pos: number; node: ProseMirrorNode}> = [];
  let hasText = false;
  editor.state.doc.nodesBetween(sel.from, sel.to, (node, pos) => {
    if (isMathNodeName(node.type.name)) {
      if (pos >= sel.from && pos + node.nodeSize <= sel.to) {
        positions.push({pos, node});
      } else if (sel.from < pos + node.nodeSize && sel.to > pos) {
        positions.push({pos, node});
      }
      return false;
    }
    if (node.isText && node.text && node.text.length > 0) {
      hasText = true;
    }
    return true;
  });

  if (positions.length === 0) return null;
  if (positions.length === 1 && !hasText) {
    const only = positions[0];
    return {
      kind: 'single',
      pos: only.pos,
      node: only.node,
      mode: only.node.type.name === 'mathBlock' ? 'block' : 'inline',
      latex: typeof only.node.attrs.latex === 'string' ? only.node.attrs.latex : '',
      format: sanitizeMathFormatAttrs(only.node.attrs),
    };
  }
  return {
    kind: 'range',
    from: sel.from,
    to: sel.to,
    positions,
    hasText,
  };
}

export function applyMathAttrsPatch(
  editor: Editor,
  positions: Array<{pos: number; node: ProseMirrorNode}>,
  patch: MathFormatAttrs,
  preserveNodeSelectionPos?: number,
): boolean {
  if (positions.length === 0) return false;
  const {tr} = editor.state;
  for (const item of positions) {
    const nextAttrs: Record<string, unknown> = {...item.node.attrs};
    if ('fontFamily' in patch) nextAttrs.fontFamily = sanitizeMathFontFamily(patch.fontFamily);
    if ('fontSize' in patch) nextAttrs.fontSize = sanitizeMathFontSize(patch.fontSize);
    if ('color' in patch) nextAttrs.color = sanitizeMathColor(patch.color);
    if ('bold' in patch) nextAttrs.bold = Boolean(patch.bold);
    if ('italic' in patch) nextAttrs.italic = Boolean(patch.italic);
    if ('underline' in patch) nextAttrs.underline = Boolean(patch.underline);
    if ('highlight' in patch) nextAttrs.highlight = sanitizeMathColor(patch.highlight);
    tr.setNodeMarkup(item.pos, undefined, nextAttrs);
  }
  if (typeof preserveNodeSelectionPos === 'number') {
    try {
      tr.setSelection(NodeSelection.create(tr.doc, preserveNodeSelectionPos));
    } catch {
      // Keep default selection if node cannot be re-selected
    }
  }
  editor.view.dispatch(tr);
  return true;
}

export function toggleMathOrSelectionBoolFormat(
  editor: Editor | null | undefined,
  key: 'bold' | 'italic' | 'underline',
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const mathState = getSelectedMathState(editor);
  if (!mathState) return false;

  if (mathState.kind === 'single') {
    const nextValue = !Boolean(mathState.format[key]);
    editor.view.focus();
    return applyMathAttrsPatch(editor, [{pos: mathState.pos, node: mathState.node}], {[key]: nextValue}, mathState.pos);
  }

  // Mixed selection (text + math, or multiple math nodes)
  const textActive = mathState.hasText ? editor.isActive(key) : false;
  const allMathActive = mathState.positions.every((p) => Boolean(p.node.attrs[key]));
  const targetActive = mathState.hasText ? !(textActive && allMathActive) : !allMathActive;

  const {tr} = editor.state;
  const markType = editor.schema.marks[key];
  if (markType && mathState.hasText) {
    if (targetActive) {
      tr.addMark(mathState.from, mathState.to, markType.create());
    } else {
      tr.removeMark(mathState.from, mathState.to, markType);
    }
  }
  for (const item of mathState.positions) {
    tr.setNodeMarkup(item.pos, undefined, {
      ...item.node.attrs,
      [key]: targetActive,
    });
  }
  editor.view.focus();
  editor.view.dispatch(tr);
  return true;
}

export function applyMathOrSelectionValueFormat(
  editor: Editor | null | undefined,
  key: 'fontFamily' | 'fontSize' | 'color' | 'highlight',
  value: string | null,
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const mathState = getSelectedMathState(editor);
  if (!mathState) return false;

  const sanitized =
    key === 'fontFamily'
      ? sanitizeMathFontFamily(value)
      : key === 'fontSize'
        ? sanitizeMathFontSize(value)
        : sanitizeMathColor(value);

  if (mathState.kind === 'single') {
    if (key === 'fontFamily' && !hasLatexTextCommand(mathState.latex)) {
      return true; // Ignore font changes on formulas without \text{...}
    }
    editor.view.focus();
    return applyMathAttrsPatch(
      editor,
      [{pos: mathState.pos, node: mathState.node}],
      {[key]: sanitized},
      mathState.pos,
    );
  }

  // Mixed selection: apply text mark change AND math node attr updates together
  const chain = editor.chain().focus(undefined, {scrollIntoView: false});
  if (mathState.hasText) {
    if (key === 'fontFamily') {
      if (sanitized) chain.setFontFamily(sanitized);
      else chain.unsetFontFamily();
    } else if (key === 'fontSize') {
      if (sanitized) chain.setFontSize(sanitized);
      else chain.unsetFontSize();
    } else if (key === 'color') {
      if (sanitized) chain.setColor(sanitized);
      else chain.unsetColor();
    } else if (key === 'highlight') {
      if (sanitized) chain.setHighlight({color: sanitized});
      else chain.unsetHighlight();
    }
    chain.run();
  } else {
    editor.view.focus();
  }

  // Re-read current positions after mark change (marks don't shift positions, but safe to query)
  const freshState = getSelectedMathState(editor);
  if (freshState && freshState.kind === 'range') {
    const targetPositions =
      key === 'fontFamily'
        ? freshState.positions.filter((item) =>
            hasLatexTextCommand(typeof item.node.attrs.latex === 'string' ? item.node.attrs.latex : ''),
          )
        : freshState.positions;
    applyMathAttrsPatch(editor, targetPositions, {[key]: sanitized});
  }
  return true;
}

export function serializeMathFormatHtmlAttrs(
  attrs: Record<string, unknown>,
): Record<string, string> {
  const format = sanitizeMathFormatAttrs(attrs);
  const out: Record<string, string> = {};
  if (format.fontFamily) out['data-font-family'] = format.fontFamily;
  if (format.fontSize) out['data-font-size'] = format.fontSize;
  if (format.color) out['data-color'] = format.color;
  if (format.bold) out['data-bold'] = 'true';
  if (format.italic) out['data-italic'] = 'true';
  if (format.underline) out['data-underline'] = 'true';
  if (format.highlight) out['data-highlight'] = format.highlight;

  const styles: string[] = [];
  if (format.fontSize) styles.push(`font-size: ${format.fontSize}`);
  if (format.color) styles.push(`color: ${format.color}`);
  if (format.bold) styles.push('font-weight: 700');
  if (format.italic) styles.push('font-style: italic');
  if (format.underline) styles.push('text-decoration: underline');
  if (format.highlight) styles.push(`background-color: ${format.highlight}`);
  if (styles.length > 0) out.style = styles.join('; ');
  return out;
}

export function getMathFormatAttributeDefinitions() {
  return {
    fontFamily: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) => sanitizeMathFontFamily(el.getAttribute('data-font-family')),
      renderHTML: () => ({}),
    },
    fontSize: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) =>
        sanitizeMathFontSize(el.getAttribute('data-font-size') || el.style?.fontSize || null),
      renderHTML: () => ({}),
    },
    color: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) =>
        sanitizeMathColor(el.getAttribute('data-color') || el.style?.color || null),
      renderHTML: () => ({}),
    },
    bold: {
      default: false,
      parseHTML: (el: HTMLElement) =>
        el.getAttribute('data-bold') === 'true' ||
        el.style?.fontWeight === '700' ||
        el.style?.fontWeight === 'bold',
      renderHTML: () => ({}),
    },
    italic: {
      default: false,
      parseHTML: (el: HTMLElement) =>
        el.getAttribute('data-italic') === 'true' || el.style?.fontStyle === 'italic',
      renderHTML: () => ({}),
    },
    underline: {
      default: false,
      parseHTML: (el: HTMLElement) =>
        el.getAttribute('data-underline') === 'true' ||
        Boolean(el.style?.textDecoration?.includes('underline')),
      renderHTML: () => ({}),
    },
    highlight: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) =>
        sanitizeMathColor(
          el.getAttribute('data-highlight') || el.style?.backgroundColor || null,
        ),
      renderHTML: () => ({}),
    },
  };
}
