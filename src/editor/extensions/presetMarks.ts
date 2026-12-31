import {Extension} from '@tiptap/core';
import type {Mark, Schema} from '@tiptap/pm/model';
import {Plugin, PluginKey, type EditorState} from '@tiptap/pm/state';

export const PRESET_MARK_TYPES = new Set(['textStyle', 'bold', 'italic', 'underline', 'highlight']);

export interface PresetMarkJson {
  type: string;
  attrs?: Record<string, unknown>;
}

export const presetMarksPluginKey = new PluginKey<{marks: readonly Mark[] | null}>(
  'notebookPresetMarks',
);

function isNonEmptyTextStyle(mark: Mark): boolean {
  if (mark.type.name !== 'textStyle') return true;
  if (!mark.attrs) return false;
  return Object.values(mark.attrs).some((v) => v !== null && v !== undefined && v !== '');
}

export function filterPresetMarks(
  marks: readonly Mark[] | null | undefined,
): readonly Mark[] {
  if (!marks || marks.length === 0) return [];
  return marks.filter((m) => PRESET_MARK_TYPES.has(m.type.name) && isNonEmptyTextStyle(m));
}

function areSamePresetMarks(a: readonly Mark[], b: readonly Mark[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((markA) => b.some((markB) => markA.eq(markB)));
}

export function serializePresetMarks(
  marks: readonly Mark[] | null | undefined,
): PresetMarkJson[] {
  return filterPresetMarks(marks).map((m) => {
    const entry: PresetMarkJson = {type: m.type.name};
    if (m.attrs && Object.keys(m.attrs).length > 0) {
      entry.attrs = {...m.attrs};
    }
    return entry;
  });
}

export function deserializePresetMarks(
  raw: PresetMarkJson[] | null | undefined,
  schema: Schema,
): Mark[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const result: Mark[] = [];
  for (const item of raw) {
    if (!item || typeof item.type !== 'string' || !PRESET_MARK_TYPES.has(item.type)) continue;
    const markType = schema.marks[item.type];
    if (!markType) continue;
    try {
      const mark = markType.create(item.attrs ?? undefined);
      if (isNonEmptyTextStyle(mark)) {
        result.push(mark);
      }
    } catch {
      // Skip invalid mark definitions safely
    }
  }
  return result;
}

export function getEffectivePresetMarksFromState(state: EditorState): readonly Mark[] {
  if (state.selection.empty && state.storedMarks !== null) {
    return filterPresetMarks(state.storedMarks);
  }
  return filterPresetMarks(state.selection.$from.marks());
}

/**
 * Preserves preset typing marks (font, size, color, bold, italic, underline)
 * when the cursor is collapsed across Enter (new line), deleting an entire line,
 * blurring to the ribbon and returning, and Vietnamese IME typing.
 *
 * When the user clicks or moves into existing text (non-empty paragraph),
 * preset override resets so the cursor naturally adopts the formatting there.
 */
export const PresetMarks = Extension.create({
  name: 'presetMarks',

  addProseMirrorPlugins() {
    return [
      new Plugin<{marks: readonly Mark[] | null}>({
        key: presetMarksPluginKey,

        state: {
          init: () => ({marks: null}),
          apply: (tr, value, oldState, newState) => {
            const meta = tr.getMeta(presetMarksPluginKey) as
              | {action?: 'sync' | 'clear'}
              | undefined;
            if (meta?.action === 'clear') {
              return {marks: null};
            }
            if (meta?.action === 'sync') {
              return {
                marks:
                  newState.storedMarks !== null ? filterPresetMarks(newState.storedMarks) : null,
              };
            }

            // Explicit mark toggle/change on a collapsed selection (e.g. ribbon / Ctrl+B/I/U)
            if (tr.storedMarksSet && newState.selection.empty) {
              return {
                marks:
                  tr.storedMarks !== null ? filterPresetMarks(tr.storedMarks) : null,
              };
            }

            // Document changed (typing, Enter, Backspace, Delete)
            if (tr.docChanged) {
              if (!newState.selection.empty) {
                return value;
              }
              if (newState.storedMarks !== null) {
                return {marks: filterPresetMarks(newState.storedMarks)};
              }
              // Remember active preset marks before the change so Enter / deleting a line keeps them
              if (value.marks !== null) {
                return value;
              }
              const oldEffective = getEffectivePresetMarksFromState(oldState);
              if (oldEffective.length > 0 && newState.selection.$from.parent.content.size === 0) {
                return {marks: oldEffective};
              }
              return value;
            }

            // Pure cursor movement / click without toggling marks
            if (tr.selectionSet && !tr.storedMarksSet) {
              if (!newState.selection.empty) {
                return {marks: null};
              }
              // Clicking into a paragraph that already has content adopts the text's own formatting
              if (newState.selection.$from.parent.content.size > 0) {
                return {marks: null};
              }
              // Clicking onto an empty line keeps the user's preset formatting
              return value;
            }

            return value;
          },
        },

        appendTransaction: (transactions, _oldState, newState) => {
          if (!newState.selection.empty) return null;

          // Do not interfere with transactions that explicitly set storedMarks
          const explicitStoredChange = transactions.some((tr) => tr.storedMarksSet);
          if (explicitStoredChange) return null;

          const pluginState = presetMarksPluginKey.getState(newState);
          if (!pluginState || pluginState.marks === null) return null;

          const hasDocChange = transactions.some((tr) => tr.docChanged);
          const onEmptyParagraph = newState.selection.$from.parent.content.size === 0;

          if (!hasDocChange && !onEmptyParagraph) return null;
          if (newState.storedMarks !== null) return null;

          // Only restore when ProseMirror dropped storedMarks on an empty paragraph
          // or right after a doc change (e.g. Enter / deleting a line).
          if (onEmptyParagraph && pluginState.marks.length > 0) {
            return newState.tr.setStoredMarks(pluginState.marks);
          }

          if (hasDocChange && pluginState.marks.length > 0) {
            const currentMarks = filterPresetMarks(newState.selection.$from.marks());
            if (!areSamePresetMarks(currentMarks, pluginState.marks)) {
              return newState.tr.setStoredMarks(pluginState.marks);
            }
          }

          return null;
        },
      }),
    ];
  },
});
