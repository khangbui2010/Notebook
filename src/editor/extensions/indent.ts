import {Extension} from '@tiptap/core';
import {filterPresetMarks} from './presetMarks';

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
      resetIndent: () => ReturnType;
    };
  }
}

/**
 * Checks whether the current selection is inside a context that owns its own
 * Tab / Shift+Tab / Enter / Backspace behavior (code blocks or tables).
 */
function isInSpecialBlock(editor: any): boolean {
  return (
    editor.isActive('codeBlock') ||
    editor.isActive('table') ||
    editor.isActive('tableCell') ||
    editor.isActive('tableHeader')
  );
}

/**
 * IME-safe paragraph indentation extension:
 * - Tab: indent +1 level (skipped in code blocks & tables)
 * - Shift+Tab: outdent -1 level (skipped in code blocks & tables)
 * - Ctrl+[ (Mod-[): reset indent straight back to margin (0)
 * - Enter: always splits line and preserves current indent level (even on empty lines)
 * - Backspace at start of an indented line (collapsed selection): outdent -1 level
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
            keepOnSplit: true,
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
      (updater: (current: number) => number) =>
      ({tr, state, dispatch}: {tr: any; state: any; dispatch?: (tr: any) => void}) => {
        const {selection} = state;
        let changed = false;

        state.doc.nodesBetween(selection.from, selection.to, (node: any, pos: number) => {
          if (!this.options.types.includes(node.type.name)) return;
          const current = typeof node.attrs.indent === 'number' ? node.attrs.indent : 0;
          const next = Math.max(
            this.options.minLevel,
            Math.min(this.options.maxLevel, updater(current)),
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
      indent: () => updateIndent((current) => current + 1),
      outdent: () => updateIndent((current) => current - 1),
      resetIndent: () => updateIndent(() => this.options.minLevel),
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        // Never intercept Tab during Vietnamese IME composition (Unikey), code blocks, or tables
        if (this.editor.view.composing || isInSpecialBlock(this.editor)) return false;
        this.editor.commands.indent();
        return true;
      },

      'Shift-Tab': () => {
        if (this.editor.view.composing || isInSpecialBlock(this.editor)) return false;
        this.editor.commands.outdent();
        return true;
      },

      'Mod-[': () => {
        if (this.editor.view.composing || isInSpecialBlock(this.editor)) return false;
        return this.editor.commands.resetIndent();
      },

      Enter: () => {
        if (this.editor.view.composing || isInSpecialBlock(this.editor)) return false;

        const {state} = this.editor.view;
        const {selection} = state;
        const {$from} = selection;
        if (!this.options.types.includes($from.parent.type.name)) return false;

        const currentIndent =
          typeof $from.parent.attrs.indent === 'number' ? $from.parent.attrs.indent : 0;

        // Capture preset typing marks (font, size, color, B/I/U) — never leak redaction/highlight
        const presetMarks = selection.empty
          ? filterPresetMarks(state.storedMarks !== null ? state.storedMarks : $from.marks())
          : null;

        const didSplit = this.editor.commands.splitBlock({keepMarks: false});
        if (!didSplit) return false;

        const afterState = this.editor.view.state;
        const afterFrom = afterState.selection.$from;
        let tr = afterState.tr;
        let needsDispatch = false;

        // Ensure the new paragraph keeps the exact indent level (even when splitting an empty line)
        if (
          afterFrom.depth >= 1 &&
          this.options.types.includes(afterFrom.parent.type.name) &&
          (afterFrom.parent.attrs.indent ?? 0) !== currentIndent
        ) {
          const blockPos = afterFrom.before();
          tr = tr.setNodeMarkup(blockPos, undefined, {
            ...afterFrom.parent.attrs,
            indent: currentIndent,
          });
          needsDispatch = true;
        }

        // Preserve preset typing marks across the new line
        if (afterState.selection.empty && presetMarks !== null) {
          tr = tr.setStoredMarks(presetMarks);
          needsDispatch = true;
        }

        if (needsDispatch) {
          this.editor.view.dispatch(tr);
        }
        return true;
      },

      Backspace: () => {
        if (this.editor.view.composing || isInSpecialBlock(this.editor)) return false;

        const {state, dispatch} = this.editor.view;
        const {selection} = state;
        if (!selection.empty) return false;

        const {$from} = selection;
        if (!this.options.types.includes($from.parent.type.name)) return false;
        if ($from.parentOffset !== 0) return false;

        const currentIndent =
          typeof $from.parent.attrs.indent === 'number' ? $from.parent.attrs.indent : 0;
        if (currentIndent <= this.options.minLevel) {
          // Already flush against margin -> let normal Backspace run
          return false;
        }

        if ($from.depth < 1) return false;
        // Outdent by 1 level while preserving any active preset typing marks
        const blockPos = $from.before();
        let tr = state.tr.setNodeMarkup(blockPos, undefined, {
          ...$from.parent.attrs,
          indent: currentIndent - 1,
        });
        if (state.storedMarks !== null) {
          tr = tr.setStoredMarks(state.storedMarks);
        }
        dispatch(tr);
        return true;
      },
    };
  },
});
