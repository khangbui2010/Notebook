import type {Editor} from '@tiptap/react';
import type {JSONContent} from '@tiptap/react';
import type {NotebookPage, TocItem} from '../types/notebook';

export interface ResolvedTocLocation {
  status: 'block' | 'page' | 'missing' | 'unassigned';
  pageIndex: number | null;
  pageNumber: number | null;
  blockId?: string;
}

export interface FlattenedTocNode {
  item: TocItem;
  depth: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  childCount: number;
}

export function buildBlockLocationMap(
  pages: NotebookPage[],
): Map<string, {pageIndex: number; pageId: string}> {
  const map = new Map<string, {pageIndex: number; pageId: string}>();
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex];
    const blocks = page.content?.content;
    if (!Array.isArray(blocks)) continue;
    for (const block of blocks) {
      const bid = block?.attrs?.blockId;
      if (typeof bid === 'string' && bid && !map.has(bid)) {
        map.set(bid, {pageIndex, pageId: page.id});
      }
    }
  }
  return map;
}

export function buildPageIndexMap(pages: NotebookPage[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < pages.length; i += 1) {
    map.set(pages[i].id, i);
  }
  return map;
}

export function collectAllBlockIdsInPages(pages: NotebookPage[]): Set<string> {
  const ids = new Set<string>();
  for (const page of pages) {
    const blocks = page.content?.content;
    if (!Array.isArray(blocks)) continue;
    for (const block of blocks) {
      const bid = block?.attrs?.blockId;
      if (typeof bid === 'string' && bid) ids.add(bid);
    }
  }
  return ids;
}

export function resolveTocLocation(
  item: TocItem,
  blockMap: Map<string, {pageIndex: number; pageId: string}>,
  pageIndexMap: Map<string, number>,
): ResolvedTocLocation {
  if (item.anchorBlockId) {
    const hit = blockMap.get(item.anchorBlockId);
    if (hit) {
      return {
        status: 'block',
        pageIndex: hit.pageIndex,
        pageNumber: hit.pageIndex + 1,
        blockId: item.anchorBlockId,
      };
    }
    return {
      status: 'missing',
      pageIndex: null,
      pageNumber: null,
      blockId: item.anchorBlockId,
    };
  }

  if (item.anchorPageId) {
    const idx = pageIndexMap.get(item.anchorPageId);
    if (idx !== undefined) {
      return {
        status: 'page',
        pageIndex: idx,
        pageNumber: idx + 1,
      };
    }
    return {
      status: 'missing',
      pageIndex: null,
      pageNumber: null,
    };
  }

  return {
    status: 'unassigned',
    pageIndex: null,
    pageNumber: null,
  };
}

export function buildChildrenMap(items: TocItem[]): Map<string | null, TocItem[]> {
  const validIds = new Set(items.map((item) => item.id));
  const map = new Map<string | null, TocItem[]>();
  for (const item of items) {
    const parentKey =
      item.parentId && validIds.has(item.parentId) && item.parentId !== item.id
        ? item.parentId
        : null;
    const list = map.get(parentKey);
    if (list) list.push(item);
    else map.set(parentKey, [item]);
  }
  return map;
}

export function collectSubtreeIds(items: TocItem[], rootId: string): Set<string> {
  const childrenMap = buildChildrenMap(items);
  const result = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    const kids = childrenMap.get(curr) ?? [];
    for (const kid of kids) {
      if (!result.has(kid.id)) {
        result.add(kid.id);
        stack.push(kid.id);
      }
    }
  }
  return result;
}

export function isDescendantOrSelf(
  items: TocItem[],
  candidateId: string,
  ancestorId: string,
): boolean {
  if (candidateId === ancestorId) return true;
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  let curr: string | null = candidateId;
  while (curr && !seen.has(curr)) {
    seen.add(curr);
    if (curr === ancestorId) return true;
    const node = byId.get(curr);
    curr = node?.parentId ?? null;
  }
  return false;
}

export function getAncestorIds(items: TocItem[], itemId: string): string[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const ancestors: string[] = [];
  const seen = new Set<string>([itemId]);
  let curr = byId.get(itemId)?.parentId ?? null;
  while (curr && !seen.has(curr)) {
    seen.add(curr);
    ancestors.push(curr);
    curr = byId.get(curr)?.parentId ?? null;
  }
  return ancestors;
}

export function flattenVisibleTocTree(
  items: TocItem[],
  collapsedIds: Set<string>,
): FlattenedTocNode[] {
  const childrenMap = buildChildrenMap(items);
  const result: FlattenedTocNode[] = [];

  const visit = (parentId: string | null, depth: number) => {
    const children = childrenMap.get(parentId) ?? [];
    for (const item of children) {
      const subChildren = childrenMap.get(item.id) ?? [];
      const hasChildren = subChildren.length > 0;
      const isCollapsed = hasChildren && collapsedIds.has(item.id);
      result.push({
        item,
        depth,
        hasChildren,
        isCollapsed,
        childCount: subChildren.length,
      });
      if (hasChildren && !isCollapsed) {
        visit(item.id, depth + 1);
      }
    }
  };

  visit(null, 0);
  return result;
}

export interface TocSiblingMoveState {
  canMoveUp: boolean;
  canMoveDown: boolean;
  prevSiblingId: string | null;
  nextSiblingId: string | null;
}

export function getTocSiblingMoveState(
  items: TocItem[],
): Map<string, TocSiblingMoveState> {
  const childrenMap = buildChildrenMap(items);
  const stateMap = new Map<string, TocSiblingMoveState>();
  for (const siblings of childrenMap.values()) {
    for (let i = 0; i < siblings.length; i += 1) {
      const prev = i > 0 ? siblings[i - 1] : null;
      const next = i < siblings.length - 1 ? siblings[i + 1] : null;
      stateMap.set(siblings[i].id, {
        canMoveUp: prev !== null,
        canMoveDown: next !== null,
        prevSiblingId: prev?.id ?? null,
        nextSiblingId: next?.id ?? null,
      });
    }
  }
  return stateMap;
}

export function moveTocItem(
  items: TocItem[],
  draggedId: string,
  targetId: string | null,
  position: 'before' | 'after' | 'inside',
): TocItem[] {
  const draggedIdx = items.findIndex((i) => i.id === draggedId);
  if (draggedIdx === -1) return items;

  if (targetId !== null) {
    if (draggedId === targetId) return items;
    if (isDescendantOrSelf(items, targetId, draggedId)) return items;
  }

  const dragged = items[draggedIdx];
  const subtreeIds = collectSubtreeIds(items, draggedId);
  const subtreeItems = items.filter((i) => subtreeIds.has(i.id));
  const withoutDragged = items.filter((i) => !subtreeIds.has(i.id));

  // Move to root top-level
  if (targetId === null) {
    const movedBlock: TocItem[] = subtreeItems.map((entry) =>
      entry.id === dragged.id ? {...entry, parentId: null} : entry,
    );
    if (position === 'before') {
      return [...movedBlock, ...withoutDragged];
    }
    return [...withoutDragged, ...movedBlock];
  }

  const targetIdx = withoutDragged.findIndex((i) => i.id === targetId);
  if (targetIdx === -1) return items;
  const target = withoutDragged[targetIdx];

  if (position === 'inside') {
    const movedBlock: TocItem[] = subtreeItems.map((entry) =>
      entry.id === dragged.id ? {...entry, parentId: target.id} : entry,
    );
    const targetSubtreeIds = collectSubtreeIds(withoutDragged, target.id);
    let insertAt = targetIdx + 1;
    for (let i = targetIdx + 1; i < withoutDragged.length; i += 1) {
      if (targetSubtreeIds.has(withoutDragged[i].id)) {
        insertAt = i + 1;
      }
    }
    const next = withoutDragged.slice();
    next.splice(insertAt, 0, ...movedBlock);
    return next;
  }

  const movedBlock: TocItem[] = subtreeItems.map((entry) =>
    entry.id === dragged.id ? {...entry, parentId: target.parentId} : entry,
  );
  let insertAt = targetIdx;
  if (position === 'after') {
    const targetSubtreeIds = collectSubtreeIds(withoutDragged, target.id);
    insertAt = targetIdx + 1;
    for (let i = targetIdx + 1; i < withoutDragged.length; i += 1) {
      if (targetSubtreeIds.has(withoutDragged[i].id)) {
        insertAt = i + 1;
      }
    }
  }
  const next = withoutDragged.slice();
  next.splice(insertAt, 0, ...movedBlock);
  return next;
}

/**
 * Extracts text from the current selection (or current line if collapsed),
 * strictly skipping any text fragments covered by a "băng che" (`redaction`) mark.
 */
export function getNonRedactedTextForToc(editor: Editor): string {
  if (!editor || editor.isDestroyed) return '';
  const {state} = editor;
  const {selection, doc} = state;

  let from = selection.from;
  let to = selection.to;

  if (selection.empty) {
    const {$from} = selection;
    if ($from.depth < 1) return '';
    from = $from.start();
    to = $from.end();
  }

  if (from >= to) return '';

  const parts: string[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || typeof node.text !== 'string') {
      if (node.type.name === 'hardBreak' || node.isBlock) {
        if (parts.length > 0 && !parts[parts.length - 1].endsWith(' ')) {
          parts.push(' ');
        }
      }
      return true;
    }

    // Never leak text under a redaction mark ("băng che")
    const hasRedaction = node.marks.some((m) => m.type.name === 'redaction');
    if (hasRedaction) return false;

    const startOffset = Math.max(0, from - pos);
    const endOffset = Math.min(node.text.length, to - pos);
    if (endOffset > startOffset) {
      parts.push(node.text.slice(startOffset, endOffset));
    }
    return false;
  });

  return parts.join('').replace(/\s+/g, ' ').trim().slice(0, 160);
}

function isJsonBlockEmpty(node: JSONContent | undefined): boolean {
  if (!node) return true;
  if (node.type !== 'paragraph') return false;
  if (!Array.isArray(node.content) || node.content.length === 0) return true;
  return node.content.every((child) => {
    if (child.type === 'text') {
      return !child.text || child.text.length === 0;
    }
    return false;
  });
}

/**
 * Ensures any blockId appears at most once across a list of split JSONContent chunks.
 * If an earlier chunk holds only an empty stub paragraph with that blockId and a later
 * chunk holds the actual content, transfers the blockId to the content-bearing node so
 * anchored Cornell cues and TOC entries move cleanly with their text.
 */
export function dedupeBlockIdsAcrossChunks(chunks: JSONContent[]): JSONContent[] {
  const bestLocation = new Map<string, {chunkIdx: number; nodeIdx: number; isEmpty: boolean}>();

  chunks.forEach((chunk, chunkIdx) => {
    if (!Array.isArray(chunk.content)) return;
    chunk.content.forEach((node, nodeIdx) => {
      const bid = node?.attrs?.blockId;
      if (typeof bid !== 'string' || !bid) return;
      const isEmpty = isJsonBlockEmpty(node);
      const prev = bestLocation.get(bid);
      if (!prev) {
        bestLocation.set(bid, {chunkIdx, nodeIdx, isEmpty});
      } else if (prev.isEmpty && !isEmpty) {
        bestLocation.set(bid, {chunkIdx, nodeIdx, isEmpty: false});
      }
    });
  });

  return chunks.map((chunk, chunkIdx) => {
    if (!Array.isArray(chunk.content)) return chunk;
    let changed = false;
    const nextContent = chunk.content.map((node, nodeIdx) => {
      const bid = node?.attrs?.blockId;
      if (typeof bid !== 'string' || !bid) return node;
      const winner = bestLocation.get(bid);
      if (winner && winner.chunkIdx === chunkIdx && winner.nodeIdx === nodeIdx) {
        return node;
      }
      changed = true;
      const nextAttrs = {...node.attrs};
      delete nextAttrs.blockId;
      return {
        ...node,
        attrs: Object.keys(nextAttrs).length > 0 ? nextAttrs : undefined,
      };
    });
    return changed ? {...chunk, content: nextContent} : chunk;
  });
}

export function extractCollapsedIdsFromStorage(notebookId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(`ntb-toc-collapsed:${notebookId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

export function saveCollapsedIdsToStorage(notebookId: string, ids: Set<string>): void {
  try {
    if (ids.size === 0) {
      window.localStorage.removeItem(`ntb-toc-collapsed:${notebookId}`);
    } else {
      window.localStorage.setItem(
        `ntb-toc-collapsed:${notebookId}`,
        JSON.stringify(Array.from(ids)),
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getLastTocParentId(notebookId: string): string | null {
  try {
    const val = window.localStorage.getItem(`ntb-toc-last-parent:${notebookId}`);
    return val ? val : null;
  } catch {
    return null;
  }
}

export function saveLastTocParentId(notebookId: string, parentId: string | null): void {
  try {
    if (!parentId) {
      window.localStorage.removeItem(`ntb-toc-last-parent:${notebookId}`);
    } else {
      window.localStorage.setItem(`ntb-toc-last-parent:${notebookId}`, parentId);
    }
  } catch {
    // Ignore storage errors
  }
}
