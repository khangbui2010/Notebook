import {Extension, mergeAttributes, Node} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps} from '@tiptap/react';
import katex from 'katex';
import React, {useEffect, useRef} from 'react';
import {A5_LINE_HEIGHT_PX} from '../../types/notebook';
import {
  buildMathDomAttributes,
  getMathFormatAttributeDefinitions,
  getSelectedMathState,
  sanitizeMathFormatAttrs,
  serializeMathFormatHtmlAttrs,
  toggleMathOrSelectionBoolFormat,
} from './mathFormat';

export interface MathEditEventDetail {
  pos: number;
  mode: 'inline' | 'block';
  latex: string;
}

export interface MathContextMenuEventDetail {
  pos: number;
  mode: 'inline' | 'block';
  latex: string;
  x: number;
  y: number;
}

export function renderLatexIntoElement(
  el: HTMLElement,
  latex: string,
  displayMode: boolean,
): void {
  const safeLatex = (latex || '').trim() || '\\square';
  try {
    katex.render(safeLatex, el, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'html',
    });
  } catch {
    el.textContent = safeLatex;
  }
}

export function isTallInlineLatex(latex: string): boolean {
  if (!latex) return false;
  return /\\(?:d?frac|cfrac|sum|int|iint|iiint|oint|prod|coprod|lim|sup|inf|binom|dbinom|sqrt\[|begin\{|over|atop|overset|underset|substack)/.test(
    latex,
  );
}

function selectMathNode(editor: NodeViewProps['editor'], getPos: NodeViewProps['getPos']): number | null {
  const pos = typeof getPos === 'function' ? getPos() : undefined;
  if (typeof pos !== 'number' || !editor || editor.isDestroyed) return null;
  try {
    const tr = editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos));
    editor.view.dispatch(tr);
    editor.view.focus();
  } catch {
    // Ignore if pos became invalid
  }
  return pos;
}

function dispatchMathEdit(target: EventTarget | null, pos: number, mode: 'inline' | 'block', latex: string) {
  if (!target) return;
  target.dispatchEvent(
    new CustomEvent<MathEditEventDetail>('ntb-edit-math', {
      bubbles: true,
      detail: {pos, mode, latex},
    }),
  );
}

const MathInlineView: React.FC<NodeViewProps> = ({editor, node, getPos, selected}) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
  const format = sanitizeMathFormatAttrs(node.attrs);
  const {style, classNames, dataDarkInk, dataMathTextFont} = buildMathDomAttributes(format, {
    latex,
  });

  useEffect(() => {
    if (!containerRef.current) return;
    renderLatexIntoElement(containerRef.current, latex, false);
  }, [latex, format.fontFamily, format.fontSize, format.bold, format.italic, format.underline]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    // Shift-click allows extending a mixed text+math selection cleanly
    if (e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    selectMathNode(editor, getPos);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    selectMathNode(editor, getPos);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    selectMathNode(editor, getPos);
    dispatchMathEdit(e.currentTarget, pos, 'inline', latex);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = selectMathNode(editor, getPos);
    if (typeof pos !== 'number') return;
    e.currentTarget.dispatchEvent(
      new CustomEvent<MathContextMenuEventDetail>('ntb-math-context-menu', {
        bubbles: true,
        detail: {pos, mode: 'inline', latex, x: e.clientX, y: e.clientY},
      }),
    );
  };

  return (
    <NodeViewWrapper
      as="span"
      className={['ntb-math-inline', ...classNames, selected ? 'is-selected' : '']
        .filter(Boolean)
        .join(' ')}
      style={style}
      data-math-mode="inline"
      data-math-text-font={dataMathTextFont}
      data-underline={format.underline ? 'true' : undefined}
      data-dark-ink={dataDarkInk}
      contentEditable={false}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      role="button"
      tabIndex={-1}
    >
      <span ref={containerRef} className="ntb-math-inline-inner" />
    </NodeViewWrapper>
  );
};

const MathBlockView: React.FC<NodeViewProps> = ({editor, node, getPos, selected}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const katexRef = useRef<HTMLDivElement>(null);
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
  const format = sanitizeMathFormatAttrs(node.attrs);
  const {style, classNames, dataDarkInk, dataMathTextFont} = buildMathDomAttributes(format, {
    latex,
  });

  useEffect(() => {
    const inner = katexRef.current;
    const outer = wrapperRef.current;
    if (!inner || !outer) return;

    renderLatexIntoElement(inner, latex, true);

    // Snap outer block height to an exact multiple of the ruled line height (27px)
    // so every paragraph after the formula stays perfectly locked on the grid.
    const raf = window.requestAnimationFrame(() => {
      const innerHeight =
        inner.offsetHeight > 0 ? inner.offsetHeight : inner.getBoundingClientRect().height;
      const lines = Math.max(2, Math.ceil((innerHeight + 10) / A5_LINE_HEIGHT_PX));
      outer.style.height = `${lines * A5_LINE_HEIGHT_PX}px`;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    latex,
    format.fontFamily,
    format.fontSize,
    format.bold,
    format.italic,
    format.underline,
    format.highlight,
  ]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    selectMathNode(editor, getPos);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    selectMathNode(editor, getPos);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    selectMathNode(editor, getPos);
    dispatchMathEdit(e.currentTarget, pos, 'block', latex);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = selectMathNode(editor, getPos);
    if (typeof pos !== 'number') return;
    e.currentTarget.dispatchEvent(
      new CustomEvent<MathContextMenuEventDetail>('ntb-math-context-menu', {
        bubbles: true,
        detail: {pos, mode: 'block', latex, x: e.clientX, y: e.clientY},
      }),
    );
  };

  const blockId =
    typeof node.attrs.blockId === 'string' && node.attrs.blockId
      ? node.attrs.blockId
      : undefined;

  return (
    <NodeViewWrapper
      as="div"
      ref={wrapperRef}
      className={['ntb-math-block', ...classNames, selected ? 'is-selected' : '']
        .filter(Boolean)
        .join(' ')}
      style={style}
      data-math-mode="block"
      data-block-id={blockId}
      data-math-text-font={dataMathTextFont}
      data-underline={format.underline ? 'true' : undefined}
      data-dark-ink={dataDarkInk}
      contentEditable={false}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      role="button"
      tabIndex={-1}
    >
      <div ref={katexRef} className="ntb-math-block-inner" />
    </NodeViewWrapper>
  );
};

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: 'x^2 + y^2 = r^2',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({
          'data-latex': attrs.latex,
        }),
      },
      ...getMathFormatAttributeDefinitions(),
    };
  },

  parseHTML() {
    return [{tag: 'span[data-type="math-inline"]'}];
  },

  renderHTML({node, HTMLAttributes}) {
    const formatAttrs = serializeMathFormatHtmlAttrs(node.attrs);
    return [
      'span',
      mergeAttributes(HTMLAttributes, formatAttrs, {
        'data-type': 'math-inline',
        class: [
          'ntb-math-inline',
          node.attrs.bold ? 'is-bold' : '',
          node.attrs.italic ? 'is-italic' : '',
          node.attrs.underline ? 'is-underline' : '',
          node.attrs.highlight ? 'is-highlighted' : '',
        ]
          .filter(Boolean)
          .join(' '),
      }),
      HTMLAttributes['data-latex'] ?? '',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView);
  },
});

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({
          'data-latex': attrs.latex,
        }),
      },
      ...getMathFormatAttributeDefinitions(),
    };
  },

  parseHTML() {
    return [{tag: 'div[data-type="math-block"]'}];
  },

  renderHTML({node, HTMLAttributes}) {
    const formatAttrs = serializeMathFormatHtmlAttrs(node.attrs);
    return [
      'div',
      mergeAttributes(HTMLAttributes, formatAttrs, {
        'data-type': 'math-block',
        class: [
          'ntb-math-block',
          node.attrs.bold ? 'is-bold' : '',
          node.attrs.italic ? 'is-italic' : '',
          node.attrs.underline ? 'is-underline' : '',
          node.attrs.highlight ? 'is-highlighted' : '',
        ]
          .filter(Boolean)
          .join(' '),
      }),
      HTMLAttributes['data-latex'] ?? '',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },
});

/**
 * Keyboard shortcuts for selected math formulas and mixed text+math selections:
 * - Enter: open math editor modal
 * - Delete / Backspace: delete selected formula
 * - Ctrl/Cmd + B / I / U: toggle formatting on selected formula or mixed selection
 */
export const MathShortcuts = Extension.create({
  name: 'mathShortcuts',
  priority: 250,

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const state = getSelectedMathState(this.editor);
        if (state && state.kind === 'single') {
          dispatchMathEdit(this.editor.view.dom, state.pos, state.mode, state.latex);
          return true;
        }
        return false;
      },
      Delete: () => {
        const state = getSelectedMathState(this.editor);
        if (state && state.kind === 'single') {
          const {tr} = this.editor.state;
          tr.delete(state.pos, state.pos + state.node.nodeSize);
          this.editor.view.dispatch(tr);
          return true;
        }
        return false;
      },
      Backspace: () => {
        const state = getSelectedMathState(this.editor);
        if (state && state.kind === 'single') {
          const {tr} = this.editor.state;
          tr.delete(state.pos, state.pos + state.node.nodeSize);
          this.editor.view.dispatch(tr);
          return true;
        }
        return false;
      },
      'Mod-b': () => toggleMathOrSelectionBoolFormat(this.editor, 'bold'),
      'Mod-i': () => toggleMathOrSelectionBoolFormat(this.editor, 'italic'),
      'Mod-u': () => toggleMathOrSelectionBoolFormat(this.editor, 'underline'),
    };
  },
});
