import type {Extensions} from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import {Color, FontFamily, FontSize, TextStyle} from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import {NotebookCodeBlock} from './codeBlock';
import {DarkInk} from './darkInk';
import {Indent} from './indent';
import {LineScale} from './lineScale';
import {MathBlock, MathInline} from './math';
import {PresetMarks} from './presetMarks';
import {Redaction} from './redaction';
import {SearchHighlight} from './searchHighlight';

/**
 * Central TipTap extension registry.
 */
export function createNotebookExtensions(): Extensions {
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
    Indent,
    Redaction,
    LineScale,
    DarkInk,
    MathInline,
    MathBlock,
    NotebookCodeBlock,
    PresetMarks,
    SearchHighlight,
  ];
}
