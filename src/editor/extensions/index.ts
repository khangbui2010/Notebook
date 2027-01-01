import type {Extensions} from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import {Color, FontFamily, FontSize, TextStyle} from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import {BlockId} from './blockId';
import {NotebookCodeBlock} from './codeBlock';
import {DarkInk} from './darkInk';
import {Indent} from './indent';
import {LineScale} from './lineScale';
import {MathBlock, MathInline, MathShortcuts} from './math';
import {PresetMarks} from './presetMarks';
import {Redaction} from './redaction';
import {SearchHighlight} from './searchHighlight';

/**
 * Central TipTap extension registry.
 */
export function createNotebookExtensions(options?: {
  getExistingBlockIds?: () => Set<string>;
}): Extensions {
  return [
    StarterKit.configure({
      // Disabled here because Undo/Redo is managed across all pages by useNotebookHistory
      undoRedo: false,
      underline: {},
      // Disabled in v1 to keep lined notebook clean; enable later as needed
      heading: false,
      blockquote: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      link: false,
      strike: false,
    }),
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    Highlight.configure({
      multicolor: true,
    }),
    Placeholder.configure({
      placeholder: 'Bắt đầu ghi chép tại đây...',
    }),
    BlockId.configure({
      getExistingBlockIds: options?.getExistingBlockIds,
    }),
    Indent,
    Redaction,
    LineScale,
    DarkInk,
    MathInline,
    MathBlock,
    MathShortcuts,
    NotebookCodeBlock,
    PresetMarks,
    SearchHighlight,
  ];
}

/**
 * Lightweight TipTap extension set for the currently focused table cell editor.
 * Keeps formatting marks (font, size, color, B/I/U, highlight, redaction, lineScale,
 * darkInk, presetMarks) identical to page text so the main ribbon works natively.
 */
export function createNotebookTableCellExtensions(): Extensions {
  return [
    StarterKit.configure({
      undoRedo: false,
      underline: {},
      heading: false,
      blockquote: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      link: false,
      strike: false,
    }),
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    Highlight.configure({
      multicolor: true,
    }),
    Redaction,
    LineScale,
    DarkInk,
    PresetMarks,
    SearchHighlight,
  ];
}
