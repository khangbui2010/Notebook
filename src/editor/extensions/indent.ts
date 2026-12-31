import {Extension} from '@tiptap/core';

export interface IndentOptions {
  types: string[];
  minLevel: number;
  maxLevel: number;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    indent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
    };
  }
}

/**
 * IME-safe Tab / Shift+Tab paragraph indentation extension.
 * Stores numeric `indent` (0..maxLevel) cleanly on paragraph nodes.
 */
export const Indent = Extension.create<IndentOptions>({
  name: 'indent',

  addOptions() {
    return {
      types: ['paragraph'],
      minLevel: 0,
      maxLevel: 8,
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const raw = element.getAttribute('data-indent');
              const parsed = raw ? Number.parseInt(raw, 10) : 0;
              return Number.isFinite(parsed)
                ? Math.max(this.options.minLevel, Math.min(this.options.maxLevel, parsed))
                : 0;
            },
            renderHTML: (attributes) => {
              const level = typeof attributes.indent === 'number' ? attributes.indent : 0;
              if (level <= 0) return {};
              return {'data-indent': String(level)};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const updateIndent =
      (delta: 1 | -1) =>
      ({tr, state, dispatch}: {tr: any; state: any; dispatch?: (tr: any) => void}) => {
        const {selection} = state;
        let changed = false;

        state.doc.nodesBetween(selection.from, selection.to, (node: any, pos: number) => {
          if (!this.options.types.includes(node.type.name)) return;
          const current = typeof node.attrs.indent === 'number' ? node.attrs.indent : 0;
          const next = Math.max(
            this.options.minLevel,
            Math.min(this.options.maxLevel, current + delta),
          );
          if (next !== current) {
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              indent: next,
            });
            changed = true;
          }
        });

        if (changed && dispatch) {
          dispatch(tr);
        }
        return changed;
      };

    return {
      indent: () => updateIndent(1),
      outdent: () => updateIndent(-1),
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        // Never intercept Tab during Vietnamese IME composition (Unikey) or inside code blocks
        if (this.editor.view.composing || this.editor.isActive('codeBlock')) return false;
        this.editor.commands.indent();
        return true;
      },
      'Shift-Tab': () => {
        if (this.editor.view.composing || this.editor.isActive('codeBlock')) return false;
        this.editor.commands.outdent();
        return true;
      },
    };
  },
});
