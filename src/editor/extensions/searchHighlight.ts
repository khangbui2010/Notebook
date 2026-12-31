import {Extension} from '@tiptap/core';
import {Plugin, PluginKey} from '@tiptap/pm/state';
import {Decoration, DecorationSet} from '@tiptap/pm/view';
import {findNormalizedRanges, normalizeViSearch, type SearchMatch} from '../search/notebookSearch';

export interface SearchHighlightState {
  query: string;
  activeFrom: number | null;
  activeTo: number | null;
}

export const searchHighlightPluginKey = new PluginKey<SearchHighlightState>(
  'notebookSearchHighlight',
);

function buildSearchDecorations(doc: any, state: SearchHighlightState): DecorationSet {
  const needle = normalizeViSearch(state.query);
  if (!needle) return DecorationSet.empty;

  const decorations: Decoration[] = [];

  doc.descendants((node: any, pos: number) => {
    if (node.isText && typeof node.text === 'string') {
      const ranges = findNormalizedRanges(node.text, needle);
      for (const r of ranges) {
        const from = pos + r.start;
        const to = pos + r.end;
        const isActive = state.activeFrom === from && state.activeTo === to;
        decorations.push(
          Decoration.inline(from, to, {
            class: isActive
              ? 'ntb-search-match ntb-search-match-active'
              : 'ntb-search-match',
          }),
        );
      }
      return false;
    }

    if (node.type.name === 'mathInline' || node.type.name === 'mathBlock') {
      const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : '';
      if (latex && findNormalizedRanges(latex, needle).length > 0) {
        const from = pos;
        const to = pos + node.nodeSize;
        const isActive = state.activeFrom === from && state.activeTo === to;
        decorations.push(
          Decoration.node(from, to, {
            class: isActive
              ? 'ntb-search-match ntb-search-match-active'
              : 'ntb-search-match',
          }),
        );
      }
      return false;
    }

    return true;
  });

  return DecorationSet.create(doc, decorations);
}

export function createSearchHighlightMeta(
  query: string,
  activeMatch: SearchMatch | null,
  currentPageId: string,
): SearchHighlightState {
  const isOnThisPage =
    activeMatch &&
    activeMatch.pageId === currentPageId &&
    !activeMatch.tableId &&
    !activeMatch.metaKind;
  return {
    query,
    activeFrom: isOnThisPage ? activeMatch.from : null,
    activeTo: isOnThisPage ? activeMatch.to : null,
  };
}

export function createSearchHighlightMetaForCell(
  query: string,
  activeMatch: SearchMatch | null,
  currentPageId: string,
  tableId: string,
  rowIndex: number,
  colIndex: number,
): SearchHighlightState {
  const isOnThisCell =
    activeMatch &&
    activeMatch.pageId === currentPageId &&
    activeMatch.tableId === tableId &&
    activeMatch.rowIndex === rowIndex &&
    activeMatch.colIndex === colIndex;
  return {
    query,
    activeFrom: isOnThisCell ? activeMatch.from : null,
    activeTo: isOnThisCell ? activeMatch.to : null,
  };
}

/**
 * Non-persistent ProseMirror decoration plugin that highlights search results
 * cleanly without altering saved JSON, `.ntb` files, or ruled line spacing.
 */
export const SearchHighlight = Extension.create({
  name: 'searchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchHighlightState>({
        key: searchHighlightPluginKey,
        state: {
          init: () => ({query: '', activeFrom: null, activeTo: null}),
          apply: (tr, prev) => {
            const meta = tr.getMeta(searchHighlightPluginKey) as SearchHighlightState | undefined;
            if (meta) return meta;
            return prev;
          },
        },
        props: {
          decorations(state) {
            const pluginState = searchHighlightPluginKey.getState(state);
            if (!pluginState || !pluginState.query) return DecorationSet.empty;
            return buildSearchDecorations(state.doc, pluginState);
          },
        },
      }),
    ];
  },
});
