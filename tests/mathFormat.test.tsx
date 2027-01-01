import {Editor} from '@tiptap/core';
import {NodeSelection, TextSelection} from '@tiptap/pm/state';
import {describe, expect, it} from 'vitest';
import {createNotebookExtensions} from '../src/editor/extensions';
import {
  applyMathOrSelectionValueFormat,
  buildMathDomAttributes,
  computeParagraphLineSpan,
  getSelectedMathState,
  hasLatexTextCommand,
  sanitizeMathFormatAttrs,
  toggleMathOrSelectionBoolFormat,
} from '../src/editor/extensions/mathFormat';
import {packNotebookToNtb, unpackNotebookFromNtb} from '../src/services/fileFormat/ntbCodec';
import {createNewNotebook} from '../src/types/notebook';

function createTestEditor(content: Record<string, unknown>): Editor {
  const el = document.createElement('div');
  return new Editor({
    element: el,
    extensions: createNotebookExtensions(),
    content,
  });
}

describe('math formatting & persistence', () => {
  it('sanitizes valid formatting attrs and drops invalid values', () => {
    expect(
      sanitizeMathFormatAttrs({
        fontSize: '30px',
        color: '#2563EB',
        bold: true,
        italic: true,
        underline: false,
        highlight: '#FDE68A',
      }),
    ).toEqual({
      fontSize: '30px',
      color: '#2563EB',
      bold: true,
      italic: true,
      highlight: '#FDE68A',
    });

    expect(
      sanitizeMathFormatAttrs({
        fontSize: '999px',
        color: 'javascript:alert(1)',
        highlight: 'url(evil)',
        bold: 'yes',
      }),
    ).toEqual({
      fontSize: '48px',
    });
  });

  it('computes ruled-line spans for normal, large, and tall inline math', () => {
    expect(computeParagraphLineSpan(20, false)).toBe(1);
    expect(computeParagraphLineSpan(20, true)).toBe(2);
    expect(computeParagraphLineSpan(28, false)).toBe(2);
    expect(computeParagraphLineSpan(32, true)).toBe(3);
    expect(computeParagraphLineSpan(42, false)).toBe(3);
  });

  it('keeps default color unset for theme adaptation and lifts dark custom ink', () => {
    const defaultAttrs = buildMathDomAttributes({});
    expect(defaultAttrs.style.color).toBeUndefined();
    expect(defaultAttrs.dataDarkInk).toBeUndefined();

    const darkCustom = buildMathDomAttributes({color: '#111827'});
    expect(darkCustom.style.color).toBe('#111827');
    expect(darkCustom.dataDarkInk).toBe('true');

    const highlighted = buildMathDomAttributes({color: '#111827', highlight: '#FDE68A'});
    expect(highlighted.dataDarkInk).toBeUndefined();
  });

  it('toggles B/I/U and updates size/color/highlight on a selected mathInline node', () => {
    const editor = createTestEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{type: 'mathInline', attrs: {latex: 'x^2 + 1'}}],
        },
      ],
    });

    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 1)),
    );

    const before = getSelectedMathState(editor);
    expect(before?.kind).toBe('single');

    expect(toggleMathOrSelectionBoolFormat(editor, 'bold')).toBe(true);
    expect(toggleMathOrSelectionBoolFormat(editor, 'italic')).toBe(true);
    expect(toggleMathOrSelectionBoolFormat(editor, 'underline')).toBe(true);
    expect(applyMathOrSelectionValueFormat(editor, 'fontSize', '32px')).toBe(true);
    expect(applyMathOrSelectionValueFormat(editor, 'color', '#DC2626')).toBe(true);
    expect(applyMathOrSelectionValueFormat(editor, 'highlight', '#FDE68A')).toBe(true);

    const after = getSelectedMathState(editor);
    expect(after?.kind).toBe('single');
    if (after?.kind === 'single') {
      expect(after.format).toEqual({
        bold: true,
        italic: true,
        underline: true,
        fontSize: '32px',
        color: '#DC2626',
        highlight: '#FDE68A',
      });
    }

    editor.destroy();
  });

  it('formats BOTH text and mathInline when selection mixes them', () => {
    const editor = createTestEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: 'AB '},
            {type: 'mathInline', attrs: {latex: 'a+b'}},
            {type: 'text', text: ' CD'},
          ],
        },
      ],
    });

    const endPos = editor.state.doc.content.size - 1;
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1, endPos)),
    );

    expect(toggleMathOrSelectionBoolFormat(editor, 'bold')).toBe(true);
    expect(applyMathOrSelectionValueFormat(editor, 'color', '#2563EB')).toBe(true);

    const json = editor.getJSON();
    const content = json.content?.[0]?.content ?? [];
    const textNode = content.find((n: any) => n.type === 'text') as any;
    const mathNode = content.find((n: any) => n.type === 'mathInline') as any;

    expect(textNode?.marks?.some((m: any) => m.type === 'bold')).toBe(true);
    expect(
      textNode?.marks?.some((m: any) => m.type === 'textStyle' && m.attrs?.color === '#2563EB'),
    ).toBe(true);
    expect(mathNode?.attrs?.bold).toBe(true);
    expect(mathNode?.attrs?.color).toBe('#2563EB');

    editor.destroy();
  });

  it('persists formatting on mathInline and mathBlock in .ntb and loads legacy math cleanly', async () => {
    const nb = createNewNotebook('Math Format Test', '#1e3a5f');
    nb.pages[0].content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'mathInline',
              attrs: {
                latex: 'E=mc^2',
                fontSize: '28px',
                color: '#0F766E',
                bold: true,
                italic: true,
                underline: true,
                highlight: '#FEF08A',
              },
            },
            {type: 'text', text: ' '},
            {type: 'mathInline', attrs: {latex: 'x+y'}}, // legacy node without format attrs
          ],
        },
        {
          type: 'mathBlock',
          attrs: {
            latex: '\\frac{a}{b}',
            fontSize: '36px',
            color: '#B91C1C',
            bold: true,
          },
        },
      ],
    };

    const blob = await packNotebookToNtb(nb, new Map());
    const decoded = await unpackNotebookFromNtb(blob);
    const blocks = decoded.document.pages[0].content.content ?? [];
    const inlineStyled = blocks[0]?.content?.[0];
    const inlineLegacy = blocks[0]?.content?.[2];
    const blockStyled = blocks[1];

    expect(inlineStyled?.attrs).toEqual({
      latex: 'E=mc^2',
      fontSize: '28px',
      color: '#0F766E',
      bold: true,
      italic: true,
      underline: true,
      highlight: '#FEF08A',
    });
    expect(inlineLegacy?.attrs).toEqual({latex: 'x+y'});
    expect(blockStyled?.attrs).toEqual({
      latex: '\\frac{a}{b}',
      fontSize: '36px',
      color: '#B91C1C',
      bold: true,
    });
  });

  it('uses is-underline class without inline textDecoration and treats single-math drag selection as single state', () => {
    const domAttrs = buildMathDomAttributes({underline: true, color: '#2563EB'});
    expect(domAttrs.classNames).toContain('is-underline');
    expect(domAttrs.style.textDecoration).toBeUndefined();

    const editor = createTestEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{type: 'mathInline', attrs: {latex: 'a^2', underline: true}}],
        },
        {
          type: 'mathBlock',
          attrs: {latex: 'b^2 + c^2'},
        },
      ],
    });

    // Drag-style TextSelection spanning only the single inline formula
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1, 2)),
    );
    const draggedState = getSelectedMathState(editor);
    expect(draggedState?.kind).toBe('single');
    if (draggedState?.kind === 'single') {
      expect(draggedState.format.underline).toBe(true);
    }

    // Select mathBlock via NodeSelection and toggle underline on
    const blockPos = editor.state.doc.child(0).nodeSize;
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, blockPos)),
    );
    expect(toggleMathOrSelectionBoolFormat(editor, 'underline')).toBe(true);
    const blockState = getSelectedMathState(editor);
    expect(blockState?.kind).toBe('single');
    if (blockState?.kind === 'single') {
      expect(blockState.format.underline).toBe(true);
    }

    editor.destroy();
  });

  it('detects LaTeX text commands and restricts fontFamily strictly to \\text{...}', async () => {
    expect(hasLatexTextCommand('x^2 + y^2 = r^2')).toBe(false);
    expect(hasLatexTextCommand('a \\\\text{escaped}')).toBe(false);
    expect(hasLatexTextCommand('\\text{Nếu } x > 0')).toBe(true);
    expect(hasLatexTextCommand('f(x) = \\textbf{đúng}')).toBe(true);
    expect(hasLatexTextCommand('\\textrm{abc}')).toBe(true);

    const withTextAttrs = buildMathDomAttributes(
      {fontFamily: '"Mali", sans-serif'},
      {latex: '\\text{chữ} + x'},
    );
    expect(withTextAttrs.dataMathTextFont).toBe('true');
    expect((withTextAttrs.style as Record<string, string>)['--math-text-font']).toBe(
      '"Mali", sans-serif',
    );
    expect(withTextAttrs.style.fontFamily).toBeUndefined();

    const noTextAttrs = buildMathDomAttributes(
      {fontFamily: '"Mali", sans-serif'},
      {latex: 'x + 2'},
    );
    expect(noTextAttrs.dataMathTextFont).toBeUndefined();
    expect(noTextAttrs.style.fontFamily).toBeUndefined();

    const editor = createTestEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: 'AB '},
            {type: 'mathInline', attrs: {latex: 'x+1'}},
            {type: 'text', text: ' '},
            {type: 'mathInline', attrs: {latex: '\\text{và } y'}},
          ],
        },
      ],
    });

    // Single selection on formula without \text ignores fontFamily
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 4)),
    );
    applyMathOrSelectionValueFormat(editor, 'fontFamily', '"Mali", sans-serif');
    expect(editor.state.doc.nodeAt(4)?.attrs.fontFamily ?? null).toBeNull();

    // Mixed selection updates text AND only the formula containing \text
    const endPos = editor.state.doc.content.size - 1;
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1, endPos)),
    );
    applyMathOrSelectionValueFormat(editor, 'fontFamily', '"Mali", sans-serif');
    const items = editor.getJSON().content?.[0]?.content ?? [];
    expect((items[0] as any)?.marks?.some((m: any) => m.attrs?.fontFamily === '"Mali", sans-serif')).toBe(true);
    expect((items[1] as any)?.attrs?.fontFamily ?? null).toBeNull();
    expect((items[3] as any)?.attrs?.fontFamily).toBe('"Mali", sans-serif');
    editor.destroy();

    // Roundtrip in .ntb preserves fontFamily on mathInline and mathBlock
    const nb = createNewNotebook('Math Font Test', '#1e3a5f');
    nb.pages[0].content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'mathInline',
              attrs: {latex: '\\text{nếu } x', fontFamily: '"Mali", sans-serif'},
            },
          ],
        },
        {
          type: 'mathBlock',
          attrs: {latex: 'x = 1 \\text{ (nghiệm)}', fontFamily: '"Dancing Script", cursive'},
        },
      ],
    };
    const blob = await packNotebookToNtb(nb, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    const blocks = unpacked.document.pages[0].content.content ?? [];
    expect(blocks[0]?.content?.[0]?.attrs?.fontFamily).toContain('Mali');
    expect(blocks[1]?.attrs?.fontFamily).toContain('Dancing Script');
  });
});
