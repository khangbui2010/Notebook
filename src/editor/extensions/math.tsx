import {mergeAttributes, Node} from '@tiptap/core';
import {NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps} from '@tiptap/react';
import katex from 'katex';
import React, {useEffect, useRef} from 'react';
import {A5_LINE_HEIGHT_PX} from '../../types/notebook';

export interface MathEditEventDetail {
  pos: number;
  mode: 'inline' | 'block';
  latex: string;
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

const MathInlineView: React.FC<NodeViewProps> = ({node, getPos, selected}) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';

  useEffect(() => {
    if (!containerRef.current) return;
    renderLatexIntoElement(containerRef.current, latex, false);
  }, [latex]);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    e.currentTarget.dispatchEvent(
      new CustomEvent<MathEditEventDetail>('ntb-edit-math', {
        bubbles: true,
        detail: {pos, mode: 'inline', latex},
      }),
    );
  };

  return (
    <NodeViewWrapper
      as="span"
      className={`ntb-math-inline ${selected ? 'is-selected' : ''}`}
      data-math-mode="inline"
      contentEditable={false}
      onClick={handleClick}
      title="Bấm để sửa công thức toán"
      role="button"
      tabIndex={0}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const pos = typeof getPos === 'function' ? getPos() : undefined;
          if (typeof pos !== 'number') return;
          e.currentTarget.dispatchEvent(
            new CustomEvent<MathEditEventDetail>('ntb-edit-math', {
              bubbles: true,
              detail: {pos, mode: 'inline', latex},
            }),
          );
        }
      }}
    >
      <span ref={containerRef} />
    </NodeViewWrapper>
  );
};

const MathBlockView: React.FC<NodeViewProps> = ({node, getPos, selected}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const katexRef = useRef<HTMLDivElement>(null);
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';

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
  }, [latex]);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    e.currentTarget.dispatchEvent(
      new CustomEvent<MathEditEventDetail>('ntb-edit-math', {
        bubbles: true,
        detail: {pos, mode: 'block', latex},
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
      className={`ntb-math-block ${selected ? 'is-selected' : ''}`}
      data-math-mode="block"
      data-block-id={blockId}
      contentEditable={false}
      onClick={handleClick}
      title="Bấm để sửa công thức toán"
      role="button"
      tabIndex={0}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const pos = typeof getPos === 'function' ? getPos() : undefined;
          if (typeof pos !== 'number') return;
          e.currentTarget.dispatchEvent(
            new CustomEvent<MathEditEventDetail>('ntb-edit-math', {
              bubbles: true,
              detail: {pos, mode: 'block', latex},
            }),
          );
        }
      }}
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
    };
  },

  parseHTML() {
    return [{tag: 'span[data-type="math-inline"]'}];
  },

  renderHTML({HTMLAttributes}) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'math-inline',
        class: 'ntb-math-inline',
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
    };
  },

  parseHTML() {
    return [{tag: 'div[data-type="math-block"]'}];
  },

  renderHTML({HTMLAttributes}) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'math-block',
        class: 'ntb-math-block',
      }),
      HTMLAttributes['data-latex'] ?? '',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },
});
