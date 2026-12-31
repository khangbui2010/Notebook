import {HighlightStyle, syntaxHighlighting, syntaxTree} from '@codemirror/language';
import {RangeSetBuilder, type Extension} from '@codemirror/state';
import {Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate} from '@codemirror/view';
import {tags as t} from '@lezer/highlight';

/**
 * VS Code Light+ syntax highlight palette.
 */
export const vsCodeLightHighlight = HighlightStyle.define([
  {tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: '#008000', fontStyle: 'italic'},
  {tag: [t.controlKeyword, t.moduleKeyword, t.meta, t.processingInstruction, t.macroName], color: '#AF00DB'},
  {tag: [t.keyword, t.operatorKeyword, t.definitionKeyword, t.modifier, t.bool, t.null, t.atom, t.self], color: '#0000FF'},
  {tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName), t.typeOperator], color: '#267F99'},
  {tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName))], color: '#795E26'},
  {tag: [t.variableName, t.propertyName, t.attributeName], color: '#001080'},
  {tag: [t.definition(t.variableName), t.local(t.variableName)], color: '#001080'},
  {tag: [t.number, t.integer, t.float, t.unit], color: '#098658'},
  {tag: [t.string, t.character, t.special(t.string), t.attributeValue, t.regexp, t.escape], color: '#A31515'},
  {tag: [t.operator, t.compareOperator, t.logicOperator, t.arithmeticOperator, t.bitwiseOperator, t.derefOperator, t.updateOperator], color: '#3B3B3B'},
  {tag: [t.tagName], color: '#800000'},
  {tag: [t.labelName], color: '#795E26'},
  {tag: [t.punctuation, t.separator], color: '#3B3B3B'},
  {tag: [t.invalid], color: '#CD3131', textDecoration: 'underline'},
]);

/**
 * VS Code Dark+ syntax highlight palette.
 */
export const vsCodeDarkHighlight = HighlightStyle.define([
  {tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: '#6A9955', fontStyle: 'italic'},
  {tag: [t.controlKeyword, t.moduleKeyword, t.meta, t.processingInstruction, t.macroName], color: '#C586C0'},
  {tag: [t.keyword, t.operatorKeyword, t.definitionKeyword, t.modifier, t.bool, t.null, t.atom, t.self], color: '#569CD6'},
  {tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName), t.typeOperator], color: '#4EC9B0'},
  {tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName))], color: '#DCDCAA'},
  {tag: [t.variableName, t.propertyName, t.attributeName], color: '#9CDCFE'},
  {tag: [t.definition(t.variableName), t.local(t.variableName)], color: '#9CDCFE'},
  {tag: [t.number, t.integer, t.float, t.unit], color: '#B5CEA8'},
  {tag: [t.string, t.character, t.special(t.string), t.attributeValue, t.regexp, t.escape], color: '#CE9178'},
  {tag: [t.operator, t.compareOperator, t.logicOperator, t.arithmeticOperator, t.bitwiseOperator, t.derefOperator, t.updateOperator], color: '#D4D4D4'},
  {tag: [t.tagName], color: '#569CD6'},
  {tag: [t.labelName], color: '#DCDCAA'},
  {tag: [t.punctuation, t.separator], color: '#D4D4D4'},
  {tag: [t.invalid], color: '#F44747', textDecoration: 'underline'},
]);

export function createCodeThemeExtension(isDark: boolean): Extension {
  const editorTheme = EditorView.theme(
    {
      '&': {
        backgroundColor: isDark ? '#1e1e1e' : '#f8f6f0',
        color: isDark ? '#d4d4d4' : '#1f242b',
        fontFamily:
          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
        fontSize: '13px',
        lineHeight: '20px',
        height: 'auto',
      },
      '.cm-scroller': {
        overflowX: 'auto',
        overflowY: 'hidden',
        fontFamily: 'inherit',
        lineHeight: '20px',
      },
      '.cm-content': {
        padding: '6px 0',
        minHeight: '28px',
        caretColor: isDark ? '#aeafad' : '#1f242b',
      },
      '.cm-line': {
        padding: '0 10px 0 6px',
        lineHeight: '20px',
        boxSizing: 'border-box',
      },
      '.cm-gutters': {
        backgroundColor: isDark ? '#1e1e1e' : '#f1ede4',
        color: isDark ? '#858585' : '#6e7681',
        borderRight: `1px solid ${isDark ? '#30363d' : '#ded6c5'}`,
        userSelect: 'none',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 6px 0 8px',
        minWidth: '28px',
        fontSize: '11.5px',
        lineHeight: '20px',
        boxSizing: 'border-box',
      },
      '.cm-foldGutter .cm-gutterElement': {
        padding: '0 2px',
        fontSize: '11px',
        lineHeight: '20px',
        boxSizing: 'border-box',
      },
      '.cm-activeLine': {
        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.055)' : 'rgba(30, 58, 95, 0.06)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(30, 58, 95, 0.09)',
        color: isDark ? '#c6c6c6' : '#1f242b',
      },
      '&.cm-focused .cm-cursor': {
        borderLeftColor: isDark ? '#aeafad' : '#1f242b',
      },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: isDark ? '#264f78' : '#add6ff',
      },
      '.cm-selectionMatch': {
        backgroundColor: isDark ? 'rgba(234, 219, 100, 0.22)' : 'rgba(250, 204, 21, 0.32)',
        borderRadius: '2px',
      },
      '&.cm-focused .cm-matchingBracket, &.cm-focused .cm-nonmatchingBracket': {
        backgroundColor: isDark ? 'rgba(0, 100, 0, 0.35)' : 'rgba(0, 100, 0, 0.16)',
        outline: `1px solid ${isDark ? '#888' : '#808080'}`,
        borderRadius: '2px',
      },
      '.cm-trailingSpace': {
        backgroundColor: isDark ? 'rgba(244, 71, 71, 0.25)' : 'rgba(205, 49, 49, 0.18)',
      },
      '.cm-tooltip': {
        backgroundColor: isDark ? '#252526' : '#ffffff',
        border: `1px solid ${isDark ? '#454545' : '#cbd5e1'}`,
        color: isDark ? '#cccccc' : '#1f242b',
        borderRadius: '6px',
        boxShadow: '0 6px 18px rgba(0,0,0,0.2)',
        fontFamily: 'var(--ui-font)',
        fontSize: '12px',
      },
      '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: isDark ? '#094771' : '#dbeafe',
        color: isDark ? '#ffffff' : '#1e3a8a',
      },
      '.cm-panels': {
        backgroundColor: isDark ? '#252526' : '#efeae0',
        color: isDark ? '#cccccc' : '#1f242b',
        borderTop: `1px solid ${isDark ? '#3c3c3c' : '#d5cdbc'}`,
        fontFamily: 'var(--ui-font)',
        fontSize: '12px',
      },
      '.cm-panel.cm-search input, .cm-panel.cm-search button': {
        fontFamily: 'var(--ui-font)',
        fontSize: '11.5px',
      },
      '.cm-searchMatch': {
        backgroundColor: isDark ? 'rgba(234, 179, 8, 0.32)' : 'rgba(250, 204, 21, 0.42)',
        borderRadius: '2px',
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: isDark ? 'rgba(249, 115, 22, 0.5)' : 'rgba(249, 115, 22, 0.38)',
        outline: '1px solid #d97706',
      },
    },
    {dark: isDark},
  );

  return [
    editorTheme,
    syntaxHighlighting(isDark ? vsCodeDarkHighlight : vsCodeLightHighlight, {fallback: true}),
  ];
}

const BRACKET_MARKS = [0, 1, 2, 3, 4, 5].map((i) =>
  Decoration.mark({class: `ntb-cm-bracket-${i}`}),
);

const OPEN_BRACKETS = new Set(['(', '[', '{']);
const CLOSE_BRACKETS = new Set([')', ']', '}']);

function isInsideStringOrComment(
  tree: ReturnType<typeof syntaxTree>,
  pos: number,
): boolean {
  const node = tree.resolveInner(pos, 1);
  const name = node.name.toLowerCase();
  return (
    name.includes('comment') ||
    name.includes('string') ||
    name.includes('char') ||
    name.includes('regexp') ||
    name.includes('template')
  );
}

function buildRainbowBracketDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  if (doc.length > 40000) return Decoration.none;

  const tree = syntaxTree(view.state);
  const text = doc.toString();
  let depth = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (!OPEN_BRACKETS.has(ch) && !CLOSE_BRACKETS.has(ch)) continue;
    if (tree.length > 0 && isInsideStringOrComment(tree, i)) continue;

    if (OPEN_BRACKETS.has(ch)) {
      builder.add(i, i + 1, BRACKET_MARKS[depth % BRACKET_MARKS.length]);
      depth += 1;
    } else if (CLOSE_BRACKETS.has(ch)) {
      depth = Math.max(0, depth - 1);
      builder.add(i, i + 1, BRACKET_MARKS[depth % BRACKET_MARKS.length]);
    }
  }

  return builder.finish();
}

/**
 * Bracket pair colorization by nesting depth (like VS Code Rainbow Brackets).
 */
export const rainbowBrackets = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildRainbowBracketDecorations(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.state) !== syntaxTree(update.startState)
      ) {
        this.decorations = buildRainbowBracketDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  },
);
