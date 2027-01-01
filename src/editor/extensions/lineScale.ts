import {Extension} from '@tiptap/core';
import {Plugin, PluginKey} from '@tiptap/pm/state';
import {Decoration, DecorationSet} from '@tiptap/pm/view';
import {computeParagraphLineSpan, extractFontSizePx} from './mathFormat';
import {isTallInlineLatex} from './math';

const lineScalePluginKey = new PluginKey('notebookLineScale');

function buildLineScaleDecorations(doc: any): DecorationSet {
  const decorations: Decoration[] = [];

  doc.forEach((node: any, offset: number) => {
    if (node.type.name !== 'paragraph') return;

    let maxFontSize = 0;
    let hasTallMath = false;

    node.descendants((child: any) => {
      if (child.type.name === 'mathInline') {
        const latex = typeof child.attrs?.latex === 'string' ? child.attrs.latex : '';
        if (isTallInlineLatex(latex)) {
          hasTallMath = true;
        }
        const mathSize = extractFontSizePx(child.attrs?.fontSize);
        if (mathSize !== null && mathSize > maxFontSize) {
          maxFontSize = mathSize;
        }
        return;
      }
      if (!child.marks || child.marks.length === 0) return;
      for (const mark of child.marks) {
        if (mark.type.name === 'textStyle') {
          const size = extractFontSizePx(mark.attrs?.fontSize);
          if (size !== null && size > maxFontSize) {
            maxFontSize = size;
          }
        }
      }
    });

    const span = computeParagraphLineSpan(maxFontSize, hasTallMath);
    if (span >= 2) {
      decorations.push(
        Decoration.node(offset, offset + node.nodeSize, {
          'data-line-span': String(span),
        }),
      );
    }
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * Adds a non-persistent `data-line-span="2"` decoration to paragraphs containing
 * very large text (>= 28px) so they occupy exactly 2 ruled line heights (54px) while
 * keeping every line locked cleanly on the notebook grid.
 */
export const LineScale = Extension.create({
  name: 'lineScale',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: lineScalePluginKey,
        state: {
          init: (_config, state) => buildLineScaleDecorations(state.doc),
          apply: (tr, oldSet) => {
            if (!tr.docChanged) return oldSet;
            return buildLineScaleDecorations(tr.doc);
          },
        },
        props: {
          decorations(state) {
            return lineScalePluginKey.getState(state);
          },
        },
      }),
    ];
  },
});
