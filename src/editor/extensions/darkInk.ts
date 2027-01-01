import {Extension} from '@tiptap/core';
import {Plugin, PluginKey} from '@tiptap/pm/state';
import {Decoration, DecorationSet} from '@tiptap/pm/view';

const darkInkPluginKey = new PluginKey('notebookDarkInk');

function parseRgb(raw: string): [number, number, number] | null {
  const trimmed = raw.trim().toLowerCase();

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      if ([r, g, b].every(Number.isFinite)) return [r, g, b];
    } else if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      if ([r, g, b].every(Number.isFinite)) return [r, g, b];
    }
    return null;
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgbMatch) {
    const r = Math.min(255, Number.parseInt(rgbMatch[1], 10));
    const g = Math.min(255, Number.parseInt(rgbMatch[2], 10));
    const b = Math.min(255, Number.parseInt(rgbMatch[3], 10));
    if ([r, g, b].every(Number.isFinite)) return [r, g, b];
  }

  return null;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h * 360, s * 100, l * 100];
}

export function toReadableDarkColor(rawColor: string): string | null {
  const rgb = parseRgb(rawColor);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const lum = relativeLuminance(r, g, b);
  // Already light enough to read comfortably on dark paper (~#1f2329)
  if (lum >= 0.34) return null;

  const [h, s, l] = rgbToHsl(r, g, b);
  // Near-neutral dark ink (black / charcoal / dark gray) becomes soft warm off-white
  if (s < 18) {
    const neutralL = Math.max(82, Math.min(91, 90 - l * 0.25));
    return `hsl(${Math.round(h)}, ${Math.round(Math.min(s, 10))}%, ${Math.round(neutralL)}%)`;
  }

  // Colored dark inks keep their hue and shift lightness into a legible pastel/ink range
  const targetL = lum < 0.08 ? 76 : lum < 0.18 ? 73 : 70;
  const targetS = Math.min(82, Math.max(52, s + 8));
  return `hsl(${Math.round(h)}, ${Math.round(targetS)}%, ${targetL}%)`;
}

function buildDarkInkDecorations(doc: any): DecorationSet {
  const decorations: Decoration[] = [];

  doc.descendants((node: any, pos: number) => {
    if (!node.isText || !node.marks || node.marks.length === 0) return;
    let color: string | null = null;
    for (const mark of node.marks) {
      if (mark.type.name === 'highlight') {
        // Highlighted text sits on a bright marker background; CSS keeps it dark and readable
        return;
      }
      if (mark.type.name === 'textStyle' && typeof mark.attrs?.color === 'string') {
        color = mark.attrs.color;
      }
    }
    if (!color) return;
    const readable = toReadableDarkColor(color);
    if (!readable) return;

    decorations.push(
      Decoration.inline(pos, pos + node.nodeSize, {
        'data-dark-ink': 'true',
        style: `--dark-ink: ${readable}`,
      }),
    );
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * Non-persistent visual decoration that lifts dark inline text colors in dark mode
 * without EVER mutating stored notebook JSON or `.ntb` files.
 */
export const DarkInk = Extension.create({
  name: 'darkInk',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: darkInkPluginKey,
        state: {
          init: (_config, state) => buildDarkInkDecorations(state.doc),
          apply: (tr, oldSet) => {
            if (!tr.docChanged) return oldSet;
            return buildDarkInkDecorations(tr.doc);
          },
        },
        props: {
          decorations(state) {
            return darkInkPluginKey.getState(state);
          },
        },
      }),
    ];
  },
});
