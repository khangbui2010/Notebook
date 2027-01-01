import type {JSONContent} from '@tiptap/react';
import {
  A5_LINE_HEIGHT_PX,
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createBlockId,
  FLOAT_MIN_WIDTH_PX,
  getTableRowHeightsPx,
  TABLE_AREA_TOP_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type CornellBlockAttachment,
  type CornellCueItem,
  type NotebookPage,
  type NotebookPageFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageTable,
  type NotebookPageCornell,
} from '../types/notebook';
import {CORNELL_GEOMETRY} from './paperStyles';

export interface CornellPairBlockBounds {
  top: number;
  bottom: number;
}

export interface CornellMidSplitContinuation {
  chunkIndex: number;
  sourceBlockId: string;
  continuationBlockId: string;
}

export interface PlacedCornellPair {
  cue: CornellCueItem;
  pairKey: string;
  /** Raw measured top of the linked answer blocks (relative to notes area y=0). */
  answerTop: number;
  /** Raw measured bottom of the linked answer blocks (relative to notes area y=0). */
  answerBottom: number;
  /** Snapped top of the pair frame on the 27px ruled-line grid. */
  frameTop: number;
  /** Snapped bottom of the pair frame on the 27px ruled-line grid. */
  frameBottom: number;
  /** Final non-overlapping Y position of the cue card inside the cue column. */
  cueRenderY: number;
  /** Final rendered height of the cue card. */
  cueHeight: number;
}

export interface CornellPairLayoutResult {
  placed: PlacedCornellPair[];
  orphaned: CornellCueItem[];
}

export interface ResolvedCornellCueRange {
  cue: CornellCueItem;
  startIndex: number;
  endIndex: number;
  blockIds: string[];
  /** True when this cue's answer naturally runs all the way to the last block of the page (no blank line or explicit end). */
  reachesPageBottom: boolean;
}

export function isCornellBlockEmpty(node: JSONContent | undefined): boolean {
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
 * Resolves the exact top-level block index range `[startIndex..endIndex]` for every
 * linked Cornell cue on a page:
 * - Default (no `endBlockId`): starts at the cue's anchor block and includes consecutive
 *   non-empty blocks until the FIRST empty paragraph or the next cue's anchor block.
 * - Explicit `endBlockId` (dragged bottom edge or "Kết thúc đáp án tại đây"): spans from
 *   `anchorBlockId` through `endBlockId` (clamped strictly before the next cue).
 * - Multi-block `anchorBlockIds`: spans through the last matching block in `anchorBlockIds`.
 */
export function resolveCornellCueRanges(
  content: JSONContent | undefined,
  cues: readonly CornellCueItem[],
): ResolvedCornellCueRange[] {
  const blocks = Array.isArray(content?.content) ? content!.content : [];
  if (blocks.length === 0 || cues.length === 0) return [];

  const indexByBlockId = new Map<string, number>();
  blocks.forEach((node, idx) => {
    const bid = node?.attrs?.blockId;
    if (typeof bid === 'string' && bid && !indexByBlockId.has(bid)) {
      indexByBlockId.set(bid, idx);
    }
  });

  const anchored: Array<{cue: CornellCueItem; startIndex: number}> = [];
  for (const cue of cues) {
    if (cue.unlinked) continue;
    const primaryIds = getCueBlockIds(cue);
    if (primaryIds.length === 0) continue;
    let firstIdx: number | undefined;
    for (const id of primaryIds) {
      const idx = indexByBlockId.get(id);
      if (idx !== undefined && (firstIdx === undefined || idx < firstIdx)) {
        firstIdx = idx;
      }
    }
    if (firstIdx !== undefined) {
      anchored.push({cue, startIndex: firstIdx});
    }
  }

  anchored.sort((a, b) => a.startIndex - b.startIndex);

  const ranges: ResolvedCornellCueRange[] = [];
  for (let i = 0; i < anchored.length; i += 1) {
    const {cue, startIndex} = anchored[i];
    const nextStart = i + 1 < anchored.length ? anchored[i + 1].startIndex : blocks.length;
    const maxAllowedEnd = Math.max(startIndex, nextStart - 1);

    let endIndex = startIndex;
    let hasExplicitEnd = false;

    if (cue.endBlockId) {
      const explicitIdx = indexByBlockId.get(cue.endBlockId);
      if (explicitIdx !== undefined && explicitIdx >= startIndex) {
        endIndex = Math.min(maxAllowedEnd, explicitIdx);
        hasExplicitEnd = true;
      }
    }

    if (!hasExplicitEnd && Array.isArray(cue.anchorBlockIds) && cue.anchorBlockIds.length > 1) {
      let lastExplicit = startIndex;
      for (const bid of cue.anchorBlockIds) {
        const idx = indexByBlockId.get(bid);
        if (idx !== undefined && idx >= startIndex && idx <= maxAllowedEnd && idx > lastExplicit) {
          lastExplicit = idx;
        }
      }
      endIndex = lastExplicit;
      hasExplicitEnd = lastExplicit > startIndex;
    }

    if (!hasExplicitEnd) {
      // Natural auto-range: extend until first empty paragraph or next cue
      while (endIndex + 1 <= maxAllowedEnd) {
        if (isCornellBlockEmpty(blocks[endIndex + 1])) break;
        endIndex += 1;
      }
    }

    const blockIds: string[] = [];
    for (let k = startIndex; k <= endIndex; k += 1) {
      const bid = blocks[k]?.attrs?.blockId;
      if (typeof bid === 'string' && bid && !blockIds.includes(bid)) {
        blockIds.push(bid);
      }
    }

    const reachesPageBottom =
      !hasExplicitEnd &&
      endIndex === blocks.length - 1 &&
      !isCornellBlockEmpty(blocks[endIndex]);

    ranges.push({
      cue,
      startIndex,
      endIndex,
      blockIds,
      reachesPageBottom,
    });
  }

  return ranges;
}

export function setCueEndBlock(
  cues: readonly CornellCueItem[],
  cueId: string,
  endBlockId: string | undefined,
): CornellCueItem[] {
  return cues.map((cue) => {
    if (cue.id !== cueId) return cue;
    const next: CornellCueItem = {
      id: cue.id,
      anchorBlockId: cue.anchorBlockId,
      text: cue.text,
      ...(cue.pairId && cue.pairId !== cue.id ? {pairId: cue.pairId} : {}),
      ...(cue.isContinuation ? {isContinuation: true} : {}),
      ...(cue.answerHidden ? {answerHidden: true} : {}),
    };
    if (endBlockId) {
      next.endBlockId = endBlockId;
    }
    return next;
  });
}

export function findCueForEndAtBlockIndex(
  ranges: readonly ResolvedCornellCueRange[],
  blockIndex: number,
): ResolvedCornellCueRange | null {
  let candidate: ResolvedCornellCueRange | null = null;
  for (const r of ranges) {
    if (r.startIndex <= blockIndex) {
      candidate = r;
    } else {
      break;
    }
  }
  return candidate;
}

export interface CornellPairAdjacencyFlags {
  touchingPrev: boolean;
  touchingNext: boolean;
}

/**
 * Flags adjacent Cornell frames that touch vertically (`next.top === curr.bottom` within
 * `tolerancePx`) so the pair renders a single shared border owned by the upper frame.
 */
export function getCornellPairAdjacencyFlags(
  items: readonly {top: number; bottom: number}[],
  tolerancePx = 1,
): CornellPairAdjacencyFlags[] {
  return items.map((item, idx) => {
    const prev = idx > 0 ? items[idx - 1] : null;
    const next = idx + 1 < items.length ? items[idx + 1] : null;
    return {
      touchingPrev: prev !== null && Math.abs(item.top - prev.bottom) <= tolerancePx,
      touchingNext: next !== null && Math.abs(next.top - item.bottom) <= tolerancePx,
    };
  });
}

/**
 * Returns true when an explicit `endBlockId` at `chosenIdx` matches the cue's natural
 * auto-range boundary (no empty paragraphs inside `[startIndex..chosenIdx]`, and the
 * block right after `chosenIdx` is empty, the next cue, or end-of-page).
 * Clearing `endBlockId` lets newly typed lines inside the answer extend the frame
 * naturally and push lower pairs down instead of stranding text outside.
 */
export function shouldClearExplicitEndBlock(
  blocks: readonly JSONContent[],
  startIndex: number,
  chosenIdx: number,
  nextCueStartIndex: number | null,
): boolean {
  if (chosenIdx < startIndex || chosenIdx >= blocks.length) return false;
  for (let i = startIndex; i <= chosenIdx; i += 1) {
    if (isCornellBlockEmpty(blocks[i])) return false;
  }
  if (nextCueStartIndex !== null && chosenIdx === nextCueStartIndex - 1) return true;
  if (chosenIdx === blocks.length - 1) return true;
  return isCornellBlockEmpty(blocks[chosenIdx + 1]);
}

/**
 * When a block split occurs inside a block that holds a cue's explicit `endBlockId`,
 * returns that cue so `endBlockId` can move to the newly created trailing sibling block.
 */
export function findCueToExtendOnSplit(
  cues: readonly CornellCueItem[],
  splitBlockId: string,
  nextSiblingBlockId: string | null | undefined,
): CornellCueItem | null {
  if (!splitBlockId || nextSiblingBlockId) return null;
  return (
    cues.find((c) => !c.unlinked && c.endBlockId && c.endBlockId === splitBlockId) ?? null
  );
}

export function getCuePairId(cue: Pick<CornellCueItem, 'id' | 'pairId'>): string {
  return cue.pairId && cue.pairId.length > 0 ? cue.pairId : cue.id;
}

export function getCueBlockIds(cue: Pick<CornellCueItem, 'anchorBlockId' | 'anchorBlockIds' | 'unlinked'>): string[] {
  if (cue.unlinked) return [];
  const raw =
    Array.isArray(cue.anchorBlockIds) && cue.anchorBlockIds.length > 0
      ? cue.anchorBlockIds
      : cue.anchorBlockId
        ? [cue.anchorBlockId]
        : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of raw) {
    if (typeof id === 'string' && id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function buildCueFieldsForBlockIds(
  blockIds: string[],
): Pick<CornellCueItem, 'anchorBlockId' | 'anchorBlockIds'> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of blockIds) {
    if (typeof id === 'string' && id && !seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  if (unique.length === 0) {
    return {anchorBlockId: ''};
  }
  if (unique.length === 1) {
    return {anchorBlockId: unique[0]};
  }
  return {anchorBlockId: unique[0], anchorBlockIds: unique};
}

export function findOverlappingCue(
  cues: readonly CornellCueItem[],
  candidateBlockIds: readonly string[],
  excludeCueId?: string,
): CornellCueItem | null {
  if (candidateBlockIds.length === 0) return null;
  const candidateSet = new Set(candidateBlockIds);
  for (const cue of cues) {
    if (excludeCueId && cue.id === excludeCueId) continue;
    const ids = getCueBlockIds(cue);
    if (ids.some((id) => candidateSet.has(id))) {
      return cue;
    }
  }
  return null;
}

export function createCornellPairCue(
  blockIds: string[],
  text = '',
  overrides?: Partial<Pick<CornellCueItem, 'id' | 'pairId' | 'isContinuation' | 'answerHidden'>>,
): CornellCueItem {
  const id = overrides?.id ?? `cue-${createBlockId().slice(4)}`;
  const fields = buildCueFieldsForBlockIds(blockIds);
  const cue: CornellCueItem = {
    id,
    anchorBlockId: fields.anchorBlockId,
    ...(fields.anchorBlockIds ? {anchorBlockIds: fields.anchorBlockIds} : {}),
    text,
    ...(fields.anchorBlockId ? {} : {unlinked: true}),
    ...(overrides?.pairId && overrides.pairId !== id ? {pairId: overrides.pairId} : {}),
    ...(overrides?.isContinuation ? {isContinuation: true} : {}),
    ...(overrides?.answerHidden ? {answerHidden: true} : {}),
  };
  return cue;
}

export function relinkCornellCue(
  cues: readonly CornellCueItem[],
  cueId: string,
  newBlockIds: string[],
): {ok: true; cues: CornellCueItem[]} | {ok: false; conflictCue: CornellCueItem} {
  const cleaned = buildCueFieldsForBlockIds(newBlockIds);
  const targetIds = cleaned.anchorBlockIds ?? (cleaned.anchorBlockId ? [cleaned.anchorBlockId] : []);
  if (targetIds.length === 0) {
    return {ok: true, cues: unlinkCornellCue(cues, cueId)};
  }
  const conflict = findOverlappingCue(cues, targetIds, cueId);
  if (conflict) {
    return {ok: false, conflictCue: conflict};
  }
  const nextCues = cues.map((cue) => {
    if (cue.id !== cueId) return cue;
    const next: CornellCueItem = {
      id: cue.id,
      anchorBlockId: cleaned.anchorBlockId,
      ...(cleaned.anchorBlockIds ? {anchorBlockIds: cleaned.anchorBlockIds} : {}),
      text: cue.text,
      ...(cue.pairId && cue.pairId !== cue.id ? {pairId: cue.pairId} : {}),
      ...(cue.answerHidden ? {answerHidden: true} : {}),
    };
    return next;
  });
  return {ok: true, cues: nextCues};
}

export function unlinkCornellCue(
  cues: readonly CornellCueItem[],
  cueId: string,
  unlinkedTopPx?: number,
): CornellCueItem[] {
  const safeTopPx =
    typeof unlinkedTopPx === 'number' && Number.isFinite(unlinkedTopPx)
      ? Math.max(0, Math.min(CORNELL_GEOMETRY.bodyHeightPx, Math.round(unlinkedTopPx)))
      : undefined;
  return cues.map((cue) => {
    if (cue.id !== cueId) return cue;
    return {
      id: cue.id,
      anchorBlockId: '',
      unlinked: true,
      ...(safeTopPx !== undefined ? {unlinkedTopPx: safeTopPx} : {}),
      text: cue.text,
      ...(cue.pairId && cue.pairId !== cue.id ? {pairId: cue.pairId} : {}),
    };
  });
}

export function isCueAnswerHidden(
  cue: Pick<CornellCueItem, 'unlinked' | 'answerHidden'>,
  legacyPageNotesHidden?: boolean,
): boolean {
  if (cue.unlinked) return false;
  if (cue.answerHidden === true) return true;
  if (cue.answerHidden === false) return false;
  return Boolean(legacyPageNotesHidden);
}

export function setAllCueAnswersHidden(
  cues: readonly CornellCueItem[],
  hidden: boolean,
): CornellCueItem[] {
  return cues.map((cue) => {
    if (cue.unlinked) return cue;
    if (hidden) {
      return {...cue, answerHidden: true};
    }
    if (!('answerHidden' in cue)) return cue;
    const next = {...cue};
    delete next.answerHidden;
    return next;
  });
}

export function toggleCueAnswerHiddenById(
  cues: readonly CornellCueItem[],
  cueIdOrPairId: string,
  legacyPageNotesHidden?: boolean,
): CornellCueItem[] {
  const target = cues.find((c) => c.id === cueIdOrPairId || getCuePairId(c) === cueIdOrPairId);
  if (!target || target.unlinked) return cues.slice();
  const targetPairKey = getCuePairId(target);
  const nextHidden = !isCueAnswerHidden(target, legacyPageNotesHidden);
  return cues.map((cue) => {
    if (cue.unlinked) return cue;
    if (getCuePairId(cue) !== targetPairKey) return cue;
    if (nextHidden) {
      return {...cue, answerHidden: true};
    }
    const next = {...cue};
    delete next.answerHidden;
    return next;
  });
}

/**
 * Snaps a pair's vertical frame bounds cleanly onto the ruled-line grid (multiples of 27px).
 */
export function snapPairBoundsToLineGrid(
  topPx: number,
  bottomPx: number,
  lineH: number = A5_LINE_HEIGHT_PX,
  minTopPx = 0,
  maxBottomPx: number = CORNELL_GEOMETRY.bodyHeightPx,
): {frameTop: number; frameBottom: number} {
  const safeLineH = Math.max(1, lineH);
  const snappedMinTop = Math.max(0, Math.floor(minTopPx / safeLineH) * safeLineH);
  const snappedMaxBottom = Math.max(
    snappedMinTop + safeLineH,
    Math.floor(maxBottomPx / safeLineH) * safeLineH,
  );
  const rawTop = Math.max(snappedMinTop, topPx);
  const rawBottom = Math.max(rawTop + 1, bottomPx);
  // Tolerate ±2px subpixel drift so a block sitting cleanly on line N doesn't spill onto line N-1
  const frameTop = Math.max(
    snappedMinTop,
    Math.floor((rawTop + 2) / safeLineH) * safeLineH,
  );
  const frameBottom = Math.min(
    snappedMaxBottom,
    Math.max(frameTop + safeLineH, Math.ceil((rawBottom - 2) / safeLineH) * safeLineH),
  );
  return {frameTop, frameBottom};
}

/**
 * Computes snapped, non-overlapping pair frames for both cue column and notes column.
 * Guarantees:
 * - Answer frames snap to the 27px ruled line grid.
 * - Answer frame height stretches automatically to fit multi-line/multi-block content.
 * - Consecutive frames never overlap vertically.
 * - Cue cards align tightly with their pair frame (without clipping or covering the next pair).
 */
export function layoutCornellPairs(
  cues: readonly CornellCueItem[],
  boundsByCueId: ReadonlyMap<string, CornellPairBlockBounds>,
  options: {
    lineHeightPx?: number;
    minCueTopPx?: number;
    maxBottomPx?: number;
    cueHeightsById?: ReadonlyMap<string, number>;
    defaultCueHeightPx?: number;
    gapPx?: number;
  } = {},
): CornellPairLayoutResult {
  const lineH = options.lineHeightPx ?? A5_LINE_HEIGHT_PX;
  const minCueTopPx = options.minCueTopPx ?? 22;
  const maxBottomPx = options.maxBottomPx ?? CORNELL_GEOMETRY.bodyHeightPx;
  const defaultCueHeightPx = options.defaultCueHeightPx ?? 27;
  const gapPx = options.gapPx ?? 0;

  const linked: Array<{
    cue: CornellCueItem;
    answerTop: number;
    answerBottom: number;
    frameTop: number;
    frameBottom: number;
    cueHeight: number;
  }> = [];
  const orphaned: CornellCueItem[] = [];

  for (const cue of cues) {
    if (cue.unlinked) {
      orphaned.push(cue);
      continue;
    }
    const bounds = boundsByCueId.get(cue.id);
    if (!bounds) {
      orphaned.push(cue);
      continue;
    }
    const snapped = snapPairBoundsToLineGrid(bounds.top, bounds.bottom, lineH, 0, maxBottomPx);
    const measuredH = options.cueHeightsById?.get(cue.id);
    const cueHeight =
      typeof measuredH === 'number' && Number.isFinite(measuredH) && measuredH > 0
        ? Math.ceil(measuredH)
        : defaultCueHeightPx;
    linked.push({
      cue,
      answerTop: bounds.top,
      answerBottom: bounds.bottom,
      frameTop: snapped.frameTop,
      frameBottom: snapped.frameBottom,
      cueHeight,
    });
  }

  linked.sort((a, b) => a.frameTop - b.frameTop || a.answerTop - b.answerTop);

  // Enforce non-overlapping snapped answer frames (even if DOM rounding caused edge collision)
  for (let i = 1; i < linked.length; i += 1) {
    const prev = linked[i - 1];
    const curr = linked[i];
    if (curr.frameTop < prev.frameBottom) {
      const midBoundary = Math.max(prev.frameTop + lineH, curr.frameTop);
      prev.frameBottom = Math.min(prev.frameBottom, midBoundary);
      curr.frameTop = Math.max(curr.frameTop, prev.frameBottom);
      if (curr.frameBottom < curr.frameTop + lineH) {
        curr.frameBottom = Math.min(maxBottomPx, curr.frameTop + lineH);
      }
    }
  }

  // Forward pass for cue cards (aligned to frameTop, never above header or overlapping previous cue)
  let minNextCueY = minCueTopPx;
  const placed: PlacedCornellPair[] = linked.map((entry) => {
    const cueRenderY = Math.max(minNextCueY, entry.frameTop);
    minNextCueY = cueRenderY + entry.cueHeight + gapPx;
    return {
      cue: entry.cue,
      pairKey: getCuePairId(entry.cue),
      answerTop: entry.answerTop,
      answerBottom: entry.answerBottom,
      frameTop: entry.frameTop,
      frameBottom: Math.max(entry.frameBottom, entry.frameTop + lineH),
      cueRenderY,
      cueHeight: entry.cueHeight,
    };
  });

  // Backward pass if cue stack runs below bottom of cue column
  if (placed.length > 0) {
    let ceiling = Math.max(minCueTopPx, maxBottomPx);
    for (let i = placed.length - 1; i >= 0; i -= 1) {
      const item = placed[i];
      const maxTop = ceiling - item.cueHeight;
      if (item.cueRenderY > maxTop) {
        item.cueRenderY = Math.max(minCueTopPx, maxTop);
      }
      ceiling = item.cueRenderY - gapPx;
    }
  }

  return {placed, orphaned};
}

/**
 * Splits a Cornell page's cues across `splitPages` while keeping every pair's exact link ID (`pairId`):
 * - Single-block cues follow their block to its destination page.
 * - Multi-block pairs whose blocks span multiple pages split cleanly into one cue segment per page,
 *   all sharing the exact same `pairId` (later pages marked `isContinuation: true`).
 * - Mid-paragraph splits (via optional `midSplits` from overflowEngine) create continuation cues
 *   on the continuation page with the exact same `pairId`.
 * - Unlinked or deleted-block cues remain on page 0 so no question is ever lost.
 */
export function distributeCornellPairsAcrossPages(
  sourceCornell: NotebookPageCornell | undefined,
  splitPages: NotebookPage[],
  collectIds: (content: NotebookPage['content']) => string[],
  midSplits: readonly CornellMidSplitContinuation[] = [],
): NotebookPage[] {
  const cues = sourceCornell?.cues;
  if (!cues || cues.length === 0 || splitPages.length === 0) {
    return splitPages;
  }

  const blockToPageIdx = new Map<string, number>();
  for (let i = 0; i < splitPages.length; i += 1) {
    for (const id of collectIds(splitPages[i].content)) {
      if (!blockToPageIdx.has(id)) {
        blockToPageIdx.set(id, i);
      }
    }
  }

  // Group continuation block IDs by sourceBlockId
  const continuationsBySource = new Map<string, CornellMidSplitContinuation[]>();
  for (const ms of midSplits) {
    const list = continuationsBySource.get(ms.sourceBlockId) ?? [];
    list.push(ms);
    continuationsBySource.set(ms.sourceBlockId, list);
  }

  const buckets: CornellCueItem[][] = splitPages.map(() => []);

  for (const cue of cues) {
    if (cue.unlinked) {
      buckets[0].push(cue);
      continue;
    }

    const baseIds = getCueBlockIds(cue);
    if (baseIds.length === 0) {
      buckets[0].push(cue);
      continue;
    }

    // Group all block IDs belonging to this cue (including mid-paragraph continuations) by page index
    const idsByPage = new Map<number, string[]>();
    for (const bid of baseIds) {
      const pageIdx = blockToPageIdx.get(bid);
      if (pageIdx !== undefined) {
        const list = idsByPage.get(pageIdx) ?? [];
        if (!list.includes(bid)) list.push(bid);
        idsByPage.set(pageIdx, list);
      }
      const conts = continuationsBySource.get(bid);
      if (conts) {
        for (const cont of conts) {
          const contPageIdx = blockToPageIdx.get(cont.continuationBlockId) ?? cont.chunkIndex;
          if (contPageIdx >= 0 && contPageIdx < splitPages.length) {
            const list = idsByPage.get(contPageIdx) ?? [];
            if (!list.includes(cont.continuationBlockId)) list.push(cont.continuationBlockId);
            idsByPage.set(contPageIdx, list);
          }
        }
      }
    }

    if (idsByPage.size === 0) {
      // Deleted / unmatched block: keep on primary page so question isn't lost
      buckets[0].push(cue);
      continue;
    }

    const sortedPages = Array.from(idsByPage.keys()).sort((a, b) => a - b);
    if (sortedPages.length === 1) {
      const destIdx = sortedPages[0];
      const pageIds = idsByPage.get(destIdx)!;
      const fields = buildCueFieldsForBlockIds(pageIds);
      const endPageIdx = cue.endBlockId ? blockToPageIdx.get(cue.endBlockId) : undefined;
      const keepEndBlockId =
        cue.endBlockId && endPageIdx === destIdx ? cue.endBlockId : undefined;
      const nextCue: CornellCueItem = {
        id: cue.id,
        anchorBlockId: fields.anchorBlockId,
        ...(fields.anchorBlockIds ? {anchorBlockIds: fields.anchorBlockIds} : {}),
        ...(keepEndBlockId ? {endBlockId: keepEndBlockId} : {}),
        text: cue.text,
        ...(cue.pairId && cue.pairId !== cue.id ? {pairId: cue.pairId} : {}),
        ...(cue.isContinuation ? {isContinuation: true} : {}),
        ...(cue.answerHidden ? {answerHidden: true} : {}),
      };
      buckets[destIdx].push(nextCue);
      continue;
    }

    // Split across multiple pages while sharing the exact same pairId
    const sharedPairId = getCuePairId(cue);
    const endPageIdx = cue.endBlockId ? blockToPageIdx.get(cue.endBlockId) : undefined;
    sortedPages.forEach((destIdx, segIdx) => {
      const pageIds = idsByPage.get(destIdx)!;
      const fields = buildCueFieldsForBlockIds(pageIds);
      const isCont = segIdx > 0 || Boolean(cue.isContinuation);
      const segId = segIdx === 0 ? cue.id : `cue-${createBlockId().slice(4)}`;
      const keepEndBlockId =
        cue.endBlockId && endPageIdx === destIdx ? cue.endBlockId : undefined;
      buckets[destIdx].push({
        id: segId,
        anchorBlockId: fields.anchorBlockId,
        ...(fields.anchorBlockIds ? {anchorBlockIds: fields.anchorBlockIds} : {}),
        ...(keepEndBlockId ? {endBlockId: keepEndBlockId} : {}),
        pairId: sharedPairId,
        ...(isCont ? {isContinuation: true} : {}),
        ...(cue.answerHidden ? {answerHidden: true} : {}),
        text: cue.text,
      });
    });
  }

  const workingPages = splitPages.slice();

  return workingPages.map((pg, idx) => {
    const existing = idx === 0 ? sourceCornell : pg.cornell;
    const pageCues = buckets[idx];
    let updatedContent = pg.content;

    // Natural cross-page auto-continuation: if a page's last cue has no explicit end
    // and its answer runs to the bottom of page `idx`, continue on page `idx + 1` with `(tiếp)`.
    if (idx > 0 && sourceCornell) {
      const prevPage = workingPages[idx - 1];
      const prevCues = buckets[idx - 1];
      const prevRanges = resolveCornellCueRanges(prevPage.content, prevCues);
      const tailRange = prevRanges[prevRanges.length - 1];
      const currBlocks = Array.isArray(updatedContent?.content) ? updatedContent.content : [];
      const firstBlock = currBlocks[0];
      const existingFirstBlockId =
        typeof firstBlock?.attrs?.blockId === 'string' ? firstBlock.attrs.blockId : '';
      const sharedTailPairId = tailRange ? getCuePairId(tailRange.cue) : '';
      const alreadyOnPage = pageCues.some((c) => getCuePairId(c) === sharedTailPairId);

      if (
        tailRange &&
        tailRange.reachesPageBottom &&
        !tailRange.cue.endBlockId &&
        firstBlock &&
        !isCornellBlockEmpty(firstBlock) &&
        !alreadyOnPage &&
        (!existingFirstBlockId || !pageCues.some((c) => getCueBlockIds(c).includes(existingFirstBlockId)))
      ) {
        let anchorId = existingFirstBlockId;
        if (!anchorId) {
          anchorId = createBlockId();
          const clonedBlocks = currBlocks.slice();
          clonedBlocks[0] = {
            ...firstBlock,
            attrs: {
              ...(firstBlock.attrs ?? {}),
              blockId: anchorId,
            },
          };
          updatedContent = {
            ...updatedContent,
            content: clonedBlocks,
          };
        }
        pageCues.unshift({
          id: `cue-${createBlockId().slice(4)}`,
          anchorBlockId: anchorId,
          pairId: sharedTailPairId,
          isContinuation: true,
          ...(tailRange.cue.answerHidden ? {answerHidden: true} : {}),
          text: tailRange.cue.text,
        });
      }
    }

    const contentChanged = updatedContent !== pg.content;
    if (idx === 0) {
      const nextPage: NotebookPage = {
        ...pg,
        ...(contentChanged ? {content: updatedContent} : {}),
        cornell: {
          cueText: existing?.cueText ?? '',
          summaryText: existing?.summaryText ?? '',
          ...(existing?.notesHidden ? {notesHidden: true} : {}),
          ...(pageCues.length > 0 ? {cues: pageCues} : {}),
        },
      };
      workingPages[idx] = nextPage;
      return nextPage;
    }
    if (pageCues.length === 0 && !contentChanged) return pg;
    const nextPage: NotebookPage = {
      ...pg,
      ...(contentChanged ? {content: updatedContent} : {}),
      cornell: {
        cueText: existing?.cueText ?? '',
        summaryText: existing?.summaryText ?? '',
        ...(existing?.notesHidden ? {notesHidden: true} : {}),
        cues: [...(existing?.cues ?? []), ...pageCues],
      },
    };
    workingPages[idx] = nextPage;
    return nextPage;
  });
}

/* -------------------------------------------------------------------------- */
/* Cornell free-floating blocks (images, tables, graphs, code, math)          */
/* -------------------------------------------------------------------------- */

export type CornellBlockKind = 'image' | 'graph' | 'table' | 'float';

export interface CornellBlockRectWa {
  id: string;
  kind: CornellBlockKind;
  /** Logical writing-area coords (620 × 648 on Cornell). */
  x: number;
  y: number;
  width: number;
  height: number;
  cornellPairId?: string;
  cornellAnchorBlockId?: string;
  cornellOffsetY?: number;
}

export interface ResolvedCornellBlockState {
  id: string;
  kind: CornellBlockKind;
  pairKey: string;
  masked: boolean;
  /** Effective top Y in writing-area px (tracks text edits above the pair). */
  effectiveYWa: number;
  /** Visual delta from raw stored `y` (`effectiveYWa - rawY`). */
  deltaYWa: number;
}

export interface CornellBlocksResolution {
  pairs: PlacedCornellPair[];
  blockStateById: Map<string, ResolvedCornellBlockState>;
  maskedImageIds: Set<string>;
  maskedGraphIds: Set<string>;
  maskedTableIds: Set<string>;
  maskedFloatIds: Set<string>;
  imageOffsetYById: Map<string, number>;
  graphOffsetYById: Map<string, number>;
  tableOffsetYById: Map<string, number>;
  floatOffsetYById: Map<string, number>;
}

export function getCornellNotesInsertBounds() {
  const minX = CORNELL_GEOMETRY.cueWidthPx + TABLE_SIDE_PAD_PX; // 174
  const maxX = A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX; // 616
  return {
    minX,
    maxX,
    width: maxX - minX, // 442
    maxY: CORNELL_GEOMETRY.bodyHeightPx, // 648
  };
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function fitNewImageToCornellNotes(img: NotebookPageImage): NotebookPageImage {
  const bounds = getCornellNotesInsertBounds();
  const minRX = bounds.minX / A5_PAGE_WIDTH_PX;
  const maxRX = bounds.maxX / A5_PAGE_WIDTH_PX;
  const availRW = maxRX - minRX;
  const availRH = bounds.maxY / A5_PAGE_HEIGHT_PX;

  let w = img.width;
  let h = img.height;
  const scale = Math.min(1, availRW / Math.max(0.001, w), availRH / Math.max(0.001, h));
  if (scale < 1) {
    w = Number((w * scale).toFixed(4));
    h = Number((h * scale).toFixed(4));
  }
  const x = Number(clampVal(minRX, minRX, Math.max(minRX, maxRX - w)).toFixed(4));
  return {...img, x, width: w, height: h};
}

export function fitNewGraphToCornellNotes(graph: NotebookPageGraph): NotebookPageGraph {
  const bounds = getCornellNotesInsertBounds();
  const minRX = bounds.minX / A5_PAGE_WIDTH_PX;
  const maxRX = bounds.maxX / A5_PAGE_WIDTH_PX;
  const availRW = maxRX - minRX;
  const availRH = bounds.maxY / A5_PAGE_HEIGHT_PX;

  let w = graph.width;
  let h = graph.height;
  const scale = Math.min(1, availRW / Math.max(0.001, w), availRH / Math.max(0.001, h));
  if (scale < 1) {
    w = Number((w * scale).toFixed(4));
    h = Number((h * scale).toFixed(4));
  }
  const x = Number(clampVal(minRX, minRX, Math.max(minRX, maxRX - w)).toFixed(4));
  return {...graph, x, width: w, height: h};
}

export function fitNewTableToCornellNotes(table: NotebookPageTable): NotebookPageTable {
  const bounds = getCornellNotesInsertBounds();
  const colWidths = [...table.colWidths];
  const rawTotalW = colWidths.reduce((s, w) => s + w, 0);
  if (rawTotalW > bounds.width) {
    const scale = bounds.width / rawTotalW;
    for (let i = 0; i < colWidths.length; i += 1) {
      colWidths[i] = Math.max(TABLE_MIN_COL_WIDTH_PX, Math.floor(colWidths[i] * scale));
    }
    let residual = colWidths.reduce((s, w) => s + w, 0) - bounds.width;
    for (let i = colWidths.length - 1; i >= 0 && residual > 0; i -= 1) {
      const canShrink = colWidths[i] - TABLE_MIN_COL_WIDTH_PX;
      if (canShrink > 0) {
        const take = Math.min(canShrink, residual);
        colWidths[i] -= take;
        residual -= take;
      }
    }
  }
  const finalW = colWidths.reduce((s, w) => s + w, 0);
  const x = Math.round(clampVal(bounds.minX, bounds.minX, Math.max(bounds.minX, bounds.maxX - finalW)));
  return {...table, x, colWidths};
}

export function fitNewFloatToCornellNotes<T extends NotebookPageFloat>(fl: T): T {
  const bounds = getCornellNotesInsertBounds();
  const width = Math.round(clampVal(fl.width, Math.min(FLOAT_MIN_WIDTH_PX, bounds.width), bounds.width));
  const x = Math.round(clampVal(bounds.minX, bounds.minX, Math.max(bounds.minX, bounds.maxX - width)));
  return {...fl, x, width};
}

export function ratioBlockToCornellWaRect(
  kind: 'image' | 'graph',
  item: Pick<NotebookPageImage | NotebookPageGraph, 'id' | 'x' | 'y' | 'width' | 'height' | 'cornellPairId' | 'cornellAnchorBlockId' | 'cornellOffsetY'>,
): CornellBlockRectWa {
  return {
    id: item.id,
    kind,
    x: item.x * A5_PAGE_WIDTH_PX,
    y: item.y * A5_PAGE_HEIGHT_PX - TABLE_AREA_TOP_PX,
    width: item.width * A5_PAGE_WIDTH_PX,
    height: item.height * A5_PAGE_HEIGHT_PX,
    cornellPairId: item.cornellPairId,
    cornellAnchorBlockId: item.cornellAnchorBlockId,
    cornellOffsetY: item.cornellOffsetY,
  };
}

export function collectPageCornellBlockRects(
  page: NotebookPage,
  measuredHeights?: {
    tables?: Readonly<Record<string, number>>;
    floats?: Readonly<Record<string, number>>;
  },
): CornellBlockRectWa[] {
  const out: CornellBlockRectWa[] = [];
  for (const img of page.images ?? []) {
    out.push(ratioBlockToCornellWaRect('image', img));
  }
  for (const graph of page.graphs ?? []) {
    out.push(ratioBlockToCornellWaRect('graph', graph));
  }
  for (const tbl of page.tables ?? []) {
    const width = tbl.colWidths.reduce((s, w) => s + w, 0);
    const fallbackH = Math.max(
      A5_LINE_HEIGHT_PX,
      getTableRowHeightsPx(tbl, A5_LINE_HEIGHT_PX).reduce((s, h) => s + h, 0),
    );
    const height = measuredHeights?.tables?.[tbl.id] ?? fallbackH;
    out.push({
      id: tbl.id,
      kind: 'table',
      x: tbl.x,
      y: tbl.y,
      width,
      height,
      cornellPairId: tbl.cornellPairId,
      cornellAnchorBlockId: tbl.cornellAnchorBlockId,
      cornellOffsetY: tbl.cornellOffsetY,
    });
  }
  for (const fl of page.floats ?? []) {
    const estH =
      fl.kind === 'math'
        ? A5_LINE_HEIGHT_PX * 2
        : Math.max(3, Math.ceil((48 + Math.max(1, fl.code.split('\n').length) * 21) / A5_LINE_HEIGHT_PX)) *
          A5_LINE_HEIGHT_PX;
    out.push({
      id: fl.id,
      kind: 'float',
      x: fl.x,
      y: fl.y,
      width: fl.width,
      height: measuredHeights?.floats?.[fl.id] ?? estH,
      cornellPairId: fl.cornellPairId,
      cornellAnchorBlockId: fl.cornellAnchorBlockId,
      cornellOffsetY: fl.cornellOffsetY,
    });
  }
  return out;
}

/**
 * Returns the Cornell pair whose answer frame covers strictly MORE than 50% of `block`'s area.
 * If multiple frames overlap (edge case), picks the frame with the largest overlap area.
 */
export function findOwningCornellPair(
  block: Pick<CornellBlockRectWa, 'x' | 'y' | 'width' | 'height'>,
  pairs: readonly PlacedCornellPair[],
): PlacedCornellPair | null {
  const blockArea = block.width * block.height;
  if (!(blockArea > 0) || pairs.length === 0) return null;

  const frameX0 = CORNELL_GEOMETRY.cueWidthPx;
  const frameX1 = A5_PAGE_WIDTH_PX;
  const bx0 = block.x;
  const bx1 = block.x + block.width;
  const by0 = block.y;
  const by1 = block.y + block.height;

  let bestPair: PlacedCornellPair | null = null;
  let bestOverlap = 0;

  for (const pair of pairs) {
    const ox = Math.max(0, Math.min(bx1, frameX1) - Math.max(bx0, frameX0));
    if (ox <= 0) continue;
    const oy = Math.max(0, Math.min(by1, pair.frameBottom) - Math.max(by0, pair.frameTop));
    if (oy <= 0) continue;
    const overlap = ox * oy;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestPair = pair;
    }
  }

  return bestPair && bestOverlap / blockArea > 0.5 ? bestPair : null;
}

/**
 * Computes Cornell attachment fields after a block is dragged or resized on a Cornell page.
 * Clears attachment fields (`undefined`) when the block is moved outside all answer frames.
 */
export function computeCornellPairAttachment(
  block: Pick<CornellBlockRectWa, 'x' | 'y' | 'width' | 'height'>,
  pairs: readonly PlacedCornellPair[],
): CornellBlockAttachment {
  const owner = findOwningCornellPair(block, pairs);
  if (!owner) {
    return {
      cornellPairId: undefined,
      cornellAnchorBlockId: undefined,
      cornellOffsetY: undefined,
    };
  }
  return {
    cornellPairId: owner.pairKey,
    cornellAnchorBlockId: owner.cue.anchorBlockId || undefined,
    cornellOffsetY: Math.max(0, Math.round(block.y - owner.frameTop)),
  };
}

/**
 * Resolves Cornell free-block ownership, tracks live vertical offsets with their owning pair,
 * expands each owning pair's `frameBottom` (snapped to 27px grid) to enclose every attached block,
 * and builds masked-ID sets for active recall review mode.
 */
export function resolveCornellBlocksAndPairs(
  placedPairs: readonly PlacedCornellPair[],
  blocks: readonly CornellBlockRectWa[],
  legacyPageNotesHidden?: boolean,
  options: {lineHeightPx?: number; maxBottomPx?: number} = {},
): CornellBlocksResolution {
  const lineH = options.lineHeightPx ?? A5_LINE_HEIGHT_PX;
  const maxBottomPx = options.maxBottomPx ?? CORNELL_GEOMETRY.bodyHeightPx;

  const blockStateById = new Map<string, ResolvedCornellBlockState>();
  const maskedImageIds = new Set<string>();
  const maskedGraphIds = new Set<string>();
  const maskedTableIds = new Set<string>();
  const maskedFloatIds = new Set<string>();
  const imageOffsetYById = new Map<string, number>();
  const graphOffsetYById = new Map<string, number>();
  const tableOffsetYById = new Map<string, number>();
  const floatOffsetYById = new Map<string, number>();

  if (placedPairs.length === 0 || blocks.length === 0) {
    return {
      pairs: placedPairs.slice(),
      blockStateById,
      maskedImageIds,
      maskedGraphIds,
      maskedTableIds,
      maskedFloatIds,
      imageOffsetYById,
      graphOffsetYById,
      tableOffsetYById,
      floatOffsetYById,
    };
  }

  const pairByKey = new Map<string, PlacedCornellPair>();
  for (const p of placedPairs) {
    if (!pairByKey.has(p.pairKey)) pairByKey.set(p.pairKey, p);
  }

  const desiredBottomByPairKey = new Map<string, number>();

  for (const blk of blocks) {
    // 1. Prefer explicit pair attachment (follows text edits even if block temporarily sticks out)
    let owner: PlacedCornellPair | null =
      blk.cornellPairId ? pairByKey.get(blk.cornellPairId) ?? null : null;
    let followedExplicit = Boolean(owner);

    // 2. Fallback: geometric >50% overlap check for newly placed or unattached blocks
    if (!owner) {
      owner = findOwningCornellPair(blk, placedPairs);
      followedExplicit = false;
    }

    if (!owner) continue;

    const effectiveYWa =
      followedExplicit && typeof blk.cornellOffsetY === 'number'
        ? clampVal(owner.frameTop + blk.cornellOffsetY, 0, Math.max(0, maxBottomPx - blk.height))
        : blk.y;
    const deltaYWa = Math.round((effectiveYWa - blk.y) * 10) / 10;
    const neededBottom = Math.min(
      maxBottomPx,
      Math.max(
        owner.frameBottom,
        Math.ceil((effectiveYWa + blk.height - 2) / lineH) * lineH,
      ),
    );
    const prevDesired = desiredBottomByPairKey.get(owner.pairKey) ?? owner.frameBottom;
    if (neededBottom > prevDesired) {
      desiredBottomByPairKey.set(owner.pairKey, neededBottom);
    }

    const masked = isCueAnswerHidden(owner.cue, legacyPageNotesHidden);
    blockStateById.set(blk.id, {
      id: blk.id,
      kind: blk.kind,
      pairKey: owner.pairKey,
      masked,
      effectiveYWa,
      deltaYWa,
    });

    if (masked) {
      if (blk.kind === 'image') maskedImageIds.add(blk.id);
      else if (blk.kind === 'graph') maskedGraphIds.add(blk.id);
      else if (blk.kind === 'table') maskedTableIds.add(blk.id);
      else if (blk.kind === 'float') maskedFloatIds.add(blk.id);
    }

    if (Math.abs(deltaYWa) >= 0.5) {
      if (blk.kind === 'image') imageOffsetYById.set(blk.id, deltaYWa);
      else if (blk.kind === 'graph') graphOffsetYById.set(blk.id, deltaYWa);
      else if (blk.kind === 'table') tableOffsetYById.set(blk.id, deltaYWa);
      else if (blk.kind === 'float') floatOffsetYById.set(blk.id, deltaYWa);
    }
  }

  // Expand frameBottom for each owning pair while keeping consecutive frames non-overlapping
  const pairs = placedPairs.map((pair, idx) => {
    const desired = desiredBottomByPairKey.get(pair.pairKey);
    if (desired === undefined || desired <= pair.frameBottom) return pair;
    const nextPair = idx + 1 < placedPairs.length ? placedPairs[idx + 1] : null;
    const maxAllowed = nextPair
      ? Math.max(pair.frameBottom, Math.min(maxBottomPx, nextPair.frameTop))
      : maxBottomPx;
    const frameBottom = Math.min(maxAllowed, Math.max(pair.frameBottom, desired));
    return frameBottom === pair.frameBottom ? pair : {...pair, frameBottom};
  });

  return {
    pairs,
    blockStateById,
    maskedImageIds,
    maskedGraphIds,
    maskedTableIds,
    maskedFloatIds,
    imageOffsetYById,
    graphOffsetYById,
    tableOffsetYById,
    floatOffsetYById,
  };
}

/**
 * Moves Cornell-attached free blocks along with their owning cue/anchor block when a page
 * overflows or splits into multiple pages. Unattached free blocks stay untouched on page 0.
 */
export function distributeCornellBlocksAcrossPages(
  sourcePage: NotebookPage,
  remappedPages: NotebookPage[],
  collectIds: (content: NotebookPage['content']) => string[],
): NotebookPage[] {
  if (remappedPages.length <= 1) return remappedPages;
  const hasAnyBlocks =
    (sourcePage.images?.length ?? 0) > 0 ||
    (sourcePage.graphs?.length ?? 0) > 0 ||
    (sourcePage.tables?.length ?? 0) > 0 ||
    (sourcePage.floats?.length ?? 0) > 0;
  if (!hasAnyBlocks) return remappedPages;

  const blockToPageIdx = new Map<string, number>();
  const pairToPageIdx = new Map<string, number>();

  for (let i = 0; i < remappedPages.length; i += 1) {
    const pg = remappedPages[i];
    for (const bid of collectIds(pg.content)) {
      if (!blockToPageIdx.has(bid)) blockToPageIdx.set(bid, i);
    }
    for (const cue of pg.cornell?.cues ?? []) {
      const pk = getCuePairId(cue);
      if (!pairToPageIdx.has(pk)) pairToPageIdx.set(pk, i);
    }
  }

  const pickDestPageIdx = (item: CornellBlockAttachment): number => {
    if (item.cornellAnchorBlockId) {
      const hit = blockToPageIdx.get(item.cornellAnchorBlockId);
      if (hit !== undefined) return hit;
    }
    if (item.cornellPairId) {
      const hit = pairToPageIdx.get(item.cornellPairId);
      if (hit !== undefined) return hit;
    }
    return 0;
  };

  const out = remappedPages.map((pg, idx) =>
    idx === 0
      ? {
          ...pg,
          images: [] as NotebookPageImage[],
          graphs: [] as NotebookPageGraph[],
          tables: [] as NotebookPageTable[],
          floats: [] as NotebookPageFloat[],
        }
      : {
          ...pg,
          images: [...(pg.images ?? [])],
          graphs: [...(pg.graphs ?? [])],
          tables: [...(pg.tables ?? [])],
          floats: [...(pg.floats ?? [])],
        },
  );

  for (const img of sourcePage.images ?? []) {
    const destIdx = pickDestPageIdx(img);
    const nextImg: NotebookPageImage =
      destIdx === 0
        ? img
        : {
            ...img,
            y: Number(((TABLE_AREA_TOP_PX + 0) / A5_PAGE_HEIGHT_PX).toFixed(4)),
            cornellOffsetY: 0,
          };
    out[destIdx].images!.push(nextImg);
  }

  for (const graph of sourcePage.graphs ?? []) {
    const destIdx = pickDestPageIdx(graph);
    const nextGraph: NotebookPageGraph =
      destIdx === 0
        ? graph
        : {
            ...graph,
            y: Number(((TABLE_AREA_TOP_PX + 0) / A5_PAGE_HEIGHT_PX).toFixed(4)),
            cornellOffsetY: 0,
          };
    out[destIdx].graphs!.push(nextGraph);
  }

  for (const tbl of sourcePage.tables ?? []) {
    const destIdx = pickDestPageIdx(tbl);
    const nextTbl: NotebookPageTable =
      destIdx === 0 ? tbl : {...tbl, y: 0, cornellOffsetY: 0};
    out[destIdx].tables!.push(nextTbl);
  }

  for (const fl of sourcePage.floats ?? []) {
    const destIdx = pickDestPageIdx(fl);
    const nextFl: NotebookPageFloat =
      destIdx === 0 ? fl : {...fl, y: 0, cornellOffsetY: 0};
    out[destIdx].floats!.push(nextFl);
  }

  return out;
}
