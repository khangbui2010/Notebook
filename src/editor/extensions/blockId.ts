import {Extension} from '@tiptap/core';
import {Fragment, Slice} from '@tiptap/pm/model';
import {Plugin, PluginKey} from '@tiptap/pm/state';

export interface BlockIdOptions {
  types: string[];
  getExistingBlockIds?: () => Set<string>;
}

const blockIdPluginKey = new PluginKey('notebookBlockId');

function stripDuplicateBlockIdsFromNode(
  node: any,
  schema: any,
  existingIds: Set<string>,
  seenInBatch: Set<string>,
): any {
  const bid = node.attrs?.blockId;
  let nextAttrs = node.attrs;
  if (typeof bid === 'string' && bid) {
    if (existingIds.has(bid) || seenInBatch.has(bid)) {
      nextAttrs = {...node.attrs, blockId: null};
    } else {
      seenInBatch.add(bid);
    }
  }

  if (node.isLeaf || node.childCount === 0) {
    return nextAttrs !== node.attrs ? node.type.create(nextAttrs, null, node.marks) : node;
  }

  const children: any[] = [];
  let childChanged = false;
  node.forEach((child: any) => {
    const cleaned = stripDuplicateBlockIdsFromNode(child, schema, existingIds, seenInBatch);
    if (cleaned !== child) childChanged = true;
    children.push(cleaned);
  });

  if (nextAttrs === node.attrs && !childChanged) return node;
  return node.type.create(nextAttrs, Fragment.fromArray(children), node.marks);
}

/**
 * Adds a persistent optional `blockId` attribute (`data-block-id`) on top-level
 * content blocks (`paragraph`, `codeBlock`, `mathBlock`) for exact TOC anchors.
 *
 * Guarantees:
 * - `keepOnSplit: false` so pressing Enter never duplicates an ID onto a new line.
 * - On copy-paste: if the pasted block's ID still exists anywhere in the notebook
 *   (or appears twice in the pasted slice), strips the ID so copies never duplicate IDs.
 * - On cut-paste (same or different page): the original block is gone from the doc,
 *   so the ID is preserved and the TOC item follows the moved paragraph automatically.
 * - `appendTransaction` safety pass prevents any duplicate IDs inside the same page.
 */
export const BlockId = Extension.create<BlockIdOptions>({
  name: 'blockId',

  addOptions() {
    return {
      types: ['paragraph', 'codeBlock', 'mathBlock'],
      getExistingBlockIds: undefined,
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          blockId: {
            default: null,
            keepOnSplit: false,
            parseHTML: (element) => {
              const raw = element.getAttribute('data-block-id');
              return raw && /^[a-zA-Z0-9_-]{1,64}$/.test(raw) ? raw : null;
            },
            renderHTML: (attributes) => {
              const id = attributes.blockId;
              if (typeof id !== 'string' || !id) return {};
              return {'data-block-id': id};
            },
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    const getExistingBlockIds = this.options.getExistingBlockIds;

    return [
      new Plugin({
        key: blockIdPluginKey,
        props: {
          transformPasted(slice, view) {
            const existingIds = new Set<string>();
            if (getExistingBlockIds) {
              for (const id of getExistingBlockIds()) {
                existingIds.add(id);
              }
            } else {
              view.state.doc.descendants((node) => {
                const bid = node.attrs?.blockId;
                if (typeof bid === 'string' && bid) existingIds.add(bid);
              });
            }

            const seenInBatch = new Set<string>();
            const cleanedNodes: any[] = [];
            let changed = false;

            slice.content.forEach((node) => {
              const cleaned = stripDuplicateBlockIdsFromNode(
                node,
                view.state.schema,
                existingIds,
                seenInBatch,
              );
              if (cleaned !== node) changed = true;
              cleanedNodes.push(cleaned);
            });

            if (!changed) return slice;
            return new Slice(
              Fragment.fromArray(cleanedNodes),
              slice.openStart,
              slice.openEnd,
            );
          },
        },
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const seen = new Set<string>();
          let tr: any = null;

          newState.doc.forEach((node, offset) => {
            const bid = node.attrs?.blockId;
            if (typeof bid !== 'string' || !bid) return;
            if (!seen.has(bid)) {
              seen.add(bid);
              return;
            }
            if (!tr) tr = newState.tr;
            tr.setNodeMarkup(offset, undefined, {
              ...node.attrs,
              blockId: null,
            });
          });

          return tr;
        },
      }),
    ];
  },
});
