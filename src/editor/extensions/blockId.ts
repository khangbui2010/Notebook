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
    const allowedTypes = new Set(this.options.types);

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
        appendTransaction(transactions, oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const isHistoryOrManualAssign = transactions.some(
            (tr) =>
              Boolean(tr.getMeta('history$')) ||
              Boolean(tr.getMeta('ntbBlockIdAssign')) ||
              Boolean(tr.getMeta('ntbSkipBlockIdTransfer')),
          );

          let tr: any = null;

          if (!isHistoryOrManualAssign) {
            const oldNodes: Array<{
              typeName: string;
              blockId: string | null;
              text: string;
              isEmpty: boolean;
              index: number;
            }> = [];
            oldState.doc.forEach((node, _offset, index) => {
              const bid =
                typeof node.attrs?.blockId === 'string' && node.attrs.blockId
                  ? node.attrs.blockId
                  : null;
              oldNodes.push({
                typeName: node.type.name,
                blockId: bid,
                text: node.textContent,
                isEmpty: node.isTextblock && node.content.size === 0,
                index,
              });
            });

            const newNodes: Array<{
              node: any;
              offset: number;
              typeName: string;
              blockId: string | null;
              text: string;
              isEmpty: boolean;
              index: number;
            }> = [];
            newState.doc.forEach((node, offset, index) => {
              const bid =
                typeof node.attrs?.blockId === 'string' && node.attrs.blockId
                  ? node.attrs.blockId
                  : null;
              newNodes.push({
                node,
                offset,
                typeName: node.type.name,
                blockId: bid,
                text: node.textContent,
                isEmpty: node.isTextblock && node.content.size === 0,
                index,
              });
            });

            const newById = new Map<string, number>();
            newNodes.forEach((entry, idx) => {
              if (entry.blockId && !newById.has(entry.blockId)) {
                newById.set(entry.blockId, idx);
              }
            });

            // 1) Split at start of a block (`|Hello` + Enter):
            //    old node had blockId + content, new node with that blockId is now empty
            //    and the immediately following sibling gained no blockId and holds the same content.
            if (newNodes.length > oldNodes.length) {
              for (const oldEntry of oldNodes) {
                if (!oldEntry.blockId || oldEntry.isEmpty || oldEntry.text.length === 0) {
                  continue;
                }
                const newIdx = newById.get(oldEntry.blockId);
                if (newIdx === undefined) continue;
                const holder = newNodes[newIdx];
                const next = newNodes[newIdx + 1];
                if (
                  holder &&
                  next &&
                  holder.isEmpty &&
                  (!next.blockId || next.blockId === oldEntry.blockId) &&
                  allowedTypes.has(next.typeName) &&
                  next.typeName === oldEntry.typeName &&
                  next.text === oldEntry.text
                ) {
                  if (!tr) tr = newState.tr;
                  tr.setNodeMarkup(holder.offset, undefined, {
                    ...holder.node.attrs,
                    blockId: null,
                  });
                  tr.setNodeMarkup(next.offset, undefined, {
                    ...next.node.attrs,
                    blockId: oldEntry.blockId,
                  });
                  holder.blockId = null;
                  next.blockId = oldEntry.blockId;
                  newById.set(oldEntry.blockId, newIdx + 1);
                  tr.setMeta('ntbSkipBlockIdTransfer', true);
                }
              }
            }

            // 2) Join backward into an empty block above (`<p></p><p id="X">Hello</p>` + Backspace):
            //    old node's blockId disappeared because ProseMirror merged it into the empty node above.
            if (newNodes.length < oldNodes.length) {
              for (let i = 1; i < oldNodes.length; i += 1) {
                const oldEntry = oldNodes[i];
                const prevOld = oldNodes[i - 1];
                if (!oldEntry.blockId || oldEntry.isEmpty || oldEntry.text.length === 0) {
                  continue;
                }
                if (newById.has(oldEntry.blockId)) continue;
                if (!prevOld.isEmpty || prevOld.blockId) continue;

                // Expected merged slot index in newState (shifted by prefix match)
                const mergedCandidate = newNodes[i - 1];
                if (
                  mergedCandidate &&
                  !mergedCandidate.blockId &&
                  allowedTypes.has(mergedCandidate.typeName) &&
                  mergedCandidate.typeName === oldEntry.typeName &&
                  mergedCandidate.text === oldEntry.text
                ) {
                  if (!tr) tr = newState.tr;
                  tr.setNodeMarkup(mergedCandidate.offset, undefined, {
                    ...mergedCandidate.node.attrs,
                    blockId: oldEntry.blockId,
                  });
                  mergedCandidate.blockId = oldEntry.blockId;
                  newById.set(oldEntry.blockId, i - 1);
                  tr.setMeta('ntbSkipBlockIdTransfer', true);
                }
              }
            }
          }

          // Safety pass: prevent duplicate blockIds within the same page
          const seen = new Set<string>();
          const docToScan = tr ? tr.doc : newState.doc;
          docToScan.forEach((node: any, offset: number) => {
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
