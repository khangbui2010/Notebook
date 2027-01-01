import type {JSONContent} from '@tiptap/react';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createBlankPage,
  FLOAT_MIN_WIDTH_PX,
  TABLE_AREA_TOP_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type CornellCueItem,
  type NotebookDocument,
  type NotebookPage,
  type NotebookPageCornell,
  type NotebookPageFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageSettings,
  type NotebookPageTable,
  type NotebookPaperStyle,
  type TocItem,
} from '../types/notebook';

export interface PaperStyleOption {
  id: NotebookPaperStyle;
  label: string;
  description: string;
}

export const PAPER_STYLE_OPTIONS: PaperStyleOption[] = [
  {
    id: 'lined',
    label: 'Kẻ ngang',
    description: 'Mặc định, 30 dòng kẻ ngang 27px',
  },
  {
    id: 'cornell',
    label: 'Cornell',
    description: 'Cột câu hỏi trái, ghi chép phải, tóm tắt dưới',
  },
  {
    id: 'blank',
    label: 'Trơn',
    description: 'Giấy trơn không dòng kẻ, giữ khung 620×877',
  },
];

/**
 * Exact Cornell layout geometry snapped to the 620 × 877px page and 27px line grid.
 * Body lines (24) + Summary lines (6) = 30 lines (810px total).
 */
export const CORNELL_GEOMETRY = {
  cueWidthPx: 184,
  notesWidthPx: A5_PAGE_WIDTH_PX - 184, // 436px
  notesPadLeftPx: 16,
  notesPadRightPx: 24,
  bodyLines: 24,
  bodyHeightPx: 24 * A5_LINE_HEIGHT_PX, // 648px
  summaryLines: A5_LINES_PER_PAGE - 24, // 6
  summaryHeightPx: (A5_LINES_PER_PAGE - 24) * A5_LINE_HEIGHT_PX, // 162px
} as const;

export interface WritingBoundsPx {
  minX: number;
  maxX: number;
  minY: number; // relative to writing area top (0..810)
  maxY: number;
  width: number;
  height: number;
}

export function getWritingBoundsPx(paperStyle: NotebookPaperStyle): WritingBoundsPx {
  if (paperStyle === 'cornell') {
    const minX = CORNELL_GEOMETRY.cueWidthPx + TABLE_SIDE_PAD_PX; // 188
    const maxX = A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX; // 616
    return {
      minX,
      maxX,
      minY: 0,
      maxY: CORNELL_GEOMETRY.bodyHeightPx, // 648
      width: maxX - minX, // 428
      height: CORNELL_GEOMETRY.bodyHeightPx,
    };
  }
  const minX = TABLE_SIDE_PAD_PX; // 4
  const maxX = A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX; // 616
  return {
    minX,
    maxX,
    minY: 0,
    maxY: A5_CONTENT_HEIGHT_PX, // 810
    width: maxX - minX, // 612
    height: A5_CONTENT_HEIGHT_PX,
  };
}

export function getPaperWritingHeightPx(paperStyle: NotebookPaperStyle): number {
  return paperStyle === 'cornell' ? CORNELL_GEOMETRY.bodyHeightPx : A5_CONTENT_HEIGHT_PX;
}

export function resolvePagePaperStyle(
  page: Pick<NotebookPage, 'paperStyle'> | null | undefined,
  pageSettings?: Pick<NotebookPageSettings, 'paperStyle'> | null,
): NotebookPaperStyle {
  if (page?.paperStyle === 'lined' || page?.paperStyle === 'cornell' || page?.paperStyle === 'blank') {
    return page.paperStyle;
  }
  if (
    pageSettings?.paperStyle === 'lined' ||
    pageSettings?.paperStyle === 'cornell' ||
    pageSettings?.paperStyle === 'blank'
  ) {
    return pageSettings.paperStyle;
  }
  return 'lined';
}

export type PaperStyleScope = 'page' | 'all';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function snapDownLine(px: number): number {
  return Math.max(0, Math.floor(px / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX);
}

function estimateTableHeightSimple(table: NotebookPageTable): number {
  const rowCount = Math.max(1, table.rows.length);
  return rowCount * A5_LINE_HEIGHT_PX;
}

function estimateFloatHeightSimple(fl: NotebookPageFloat): number {
  if (fl.kind === 'math') return A5_LINE_HEIGHT_PX * 2;
  const lines = Math.max(1, fl.code.split('\n').length);
  const rawPx = 28 + 16 + lines * 20;
  return Math.max(2, Math.ceil(rawPx / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
}

function fitRatioBoxToBounds(
  box: {x: number; y: number; width: number; height: number},
  bounds: WritingBoundsPx,
): {x: number; y: number; width: number; height: number; fits: boolean} {
  const minRX = bounds.minX / A5_PAGE_WIDTH_PX;
  const maxRX = bounds.maxX / A5_PAGE_WIDTH_PX;
  const availRW = maxRX - minRX;
  const minRY = (TABLE_AREA_TOP_PX + bounds.minY) / A5_PAGE_HEIGHT_PX;
  const maxRY = (TABLE_AREA_TOP_PX + bounds.maxY) / A5_PAGE_HEIGHT_PX;
  const availRH = maxRY - minRY;

  let w = Math.max(0.04, box.width);
  let h = Math.max(0.03, box.height);
  const scale = Math.min(1, availRW / w, availRH / h);
  if (scale < 1) {
    w = Number((w * scale).toFixed(4));
    h = Number((h * scale).toFixed(4));
  }
  w = Math.min(w, availRW);
  h = Math.min(h, availRH);

  const x = Number(clampNumber(box.x, minRX, Math.max(minRX, maxRX - w)).toFixed(4));
  const y = Number(clampNumber(box.y, minRY, Math.max(minRY, maxRY - h)).toFixed(4));
  return {x, y, width: w, height: h, fits: w <= availRW + 1e-4 && h <= availRH + 1e-4};
}

function fitTableToBounds(
  table: NotebookPageTable,
  bounds: WritingBoundsPx,
): {table: NotebookPageTable; heightPx: number; overflowsHeight: boolean} {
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
  const totalW = colWidths.reduce((s, w) => s + w, 0);
  const heightPx = estimateTableHeightSimple({...table, colWidths});
  const overflowsHeight = heightPx > bounds.height;
  const maxX = Math.max(bounds.minX, bounds.maxX - totalW);
  const x = Math.round(clampNumber(table.x, bounds.minX, maxX));
  const maxY = overflowsHeight ? 0 : snapDownLine(bounds.maxY - heightPx);
  const y = Math.round(clampNumber(snapDownLine(table.y), 0, maxY));

  return {
    table: {...table, x, y, colWidths},
    heightPx,
    overflowsHeight,
  };
}

function fitFloatToBounds(
  fl: NotebookPageFloat,
  bounds: WritingBoundsPx,
): {float: NotebookPageFloat; heightPx: number; overflowsHeight: boolean} {
  const maxW = Math.max(FLOAT_MIN_WIDTH_PX, bounds.width);
  const width = Math.round(clampNumber(fl.width, Math.min(FLOAT_MIN_WIDTH_PX, maxW), maxW));
  const maxX = Math.max(bounds.minX, bounds.maxX - width);
  const x = Math.round(clampNumber(fl.x, bounds.minX, maxX));
  const heightPx = estimateFloatHeightSimple({...fl, width});
  const overflowsHeight = heightPx > bounds.height;
  const maxY = overflowsHeight ? 0 : snapDownLine(bounds.maxY - heightPx);
  const y = Math.round(clampNumber(snapDownLine(fl.y), 0, maxY));

  return {
    float: {...fl, x, y, width},
    heightPx,
    overflowsHeight,
  };
}

/**
 * Collects all `blockId` values present in a TipTap JSONContent tree.
 */
function collectBlockIds(content: JSONContent | null | undefined): string[] {
  const ids: string[] = [];
  if (!content || !Array.isArray(content.content)) return ids;
  for (const node of content.content) {
    const id = node.attrs?.blockId;
    if (typeof id === 'string' && id) ids.push(id);
  }
  return ids;
}

/**
 * Moves anchored Cornell cues along with their exact `anchorBlockId` paragraph
 * across pages when a page splits/overflows into `[primary, ...extras]`.
 * Unmatched cues (whose paragraph was deleted) remain on `primary` so no question is lost.
 */
export function remapCornellCuesAcrossPages(
  sourceCornell: NotebookPageCornell | undefined,
  splitPages: NotebookPage[],
): NotebookPage[] {
  const cues = sourceCornell?.cues;
  if (!cues || cues.length === 0 || splitPages.length === 0) {
    return splitPages;
  }

  const blockToPageIdx = new Map<string, number>();
  for (let i = 0; i < splitPages.length; i += 1) {
    for (const id of collectBlockIds(splitPages[i].content)) {
      if (!blockToPageIdx.has(id)) {
        blockToPageIdx.set(id, i);
      }
    }
  }

  const buckets: CornellCueItem[][] = splitPages.map(() => []);
  for (const cue of cues) {
    const destIdx = blockToPageIdx.get(cue.anchorBlockId) ?? 0;
    buckets[destIdx].push(cue);
  }

  return splitPages.map((pg, idx) => {
    const existing = idx === 0 ? sourceCornell : pg.cornell;
    const pageCues = buckets[idx];
    if (idx === 0) {
      return {
        ...pg,
        cornell: {
          cueText: existing?.cueText ?? '',
          summaryText: existing?.summaryText ?? '',
          ...(existing?.notesHidden ? {notesHidden: true} : {}),
          ...(pageCues.length > 0 ? {cues: pageCues} : {}),
        },
      };
    }
    if (pageCues.length === 0) return pg;
    return {
      ...pg,
      cornell: {
        cueText: existing?.cueText ?? '',
        summaryText: existing?.summaryText ?? '',
        ...(existing?.notesHidden ? {notesHidden: true} : {}),
        cues: [...(existing?.cues ?? []), ...pageCues],
      },
    };
  });
}

export interface PlacedCornellCue {
  cue: CornellCueItem;
  /** Exact vertical offset (px) of the anchored paragraph inside the notes area. */
  anchorY: number;
  /** Final collision-free vertical offset (px) inside the cue column coordinate space. */
  renderY: number;
  height: number;
}

export interface CornellCueLayoutResult {
  placed: PlacedCornellCue[];
  orphaned: CornellCueItem[];
}

/**
 * Computes exact, sorted, collision-free vertical placement for anchored Cornell cues.
 * Shared between NotebookEditor and PrintDocument so screen and PDF output stay aligned.
 */
export function layoutCornellCues(
  cues: CornellCueItem[],
  anchorTopByCueId: ReadonlyMap<string, number>,
  options: {
    minTopPx?: number;
    maxBottomPx?: number;
    heightsByCueId?: ReadonlyMap<string, number>;
    defaultHeightPx?: number;
    gapPx?: number;
  } = {},
): CornellCueLayoutResult {
  const minTopPx = options.minTopPx ?? 20;
  const maxBottomPx = options.maxBottomPx ?? CORNELL_GEOMETRY.bodyHeightPx;
  const defaultHeightPx = options.defaultHeightPx ?? 24;
  const gapPx = options.gapPx ?? 3;

  const anchored: Array<{cue: CornellCueItem; anchorY: number; height: number}> = [];
  const orphaned: CornellCueItem[] = [];

  for (const cue of cues) {
    const rawY = cue.anchorBlockId ? anchorTopByCueId.get(cue.id) : undefined;
    if (rawY === undefined) {
      orphaned.push(cue);
      continue;
    }
    const measuredH = options.heightsByCueId?.get(cue.id);
    const height =
      typeof measuredH === 'number' && Number.isFinite(measuredH) && measuredH > 0
        ? Math.ceil(measuredH)
        : defaultHeightPx;
    anchored.push({cue, anchorY: rawY, height});
  }

  anchored.sort((a, b) => a.anchorY - b.anchorY);

  // Forward pass: keep each cue at its line (never above column header or previous cue)
  let minNextY = minTopPx;
  const placed: PlacedCornellCue[] = anchored.map((entry) => {
    const renderY = Math.max(minNextY, entry.anchorY);
    minNextY = renderY + entry.height + gapPx;
    return {
      cue: entry.cue,
      anchorY: entry.anchorY,
      renderY,
      height: entry.height,
    };
  });

  // Backward pass: if the stack overflows `maxBottomPx`, pull overlapping tail upward
  // while keeping cues below `minTopPx` and non-overlapping.
  if (placed.length > 0) {
    let nextCeiling = Math.max(minTopPx, maxBottomPx);
    for (let i = placed.length - 1; i >= 0; i -= 1) {
      const item = placed[i];
      const maxTop = nextCeiling - item.height;
      if (item.renderY > maxTop) {
        item.renderY = Math.max(minTopPx, maxTop);
      }
      nextCeiling = item.renderY - gapPx;
    }
  }

  return {placed, orphaned};
}

/**
 * Remaps TOC items after pages are split/inserted so every entry still points
 * to its exact text block (or original page) with the updated page number.
 */
export function remapTocAfterPageReflow(
  toc: TocItem[] | undefined,
  nextPages: NotebookPage[],
): TocItem[] {
  if (!toc || toc.length === 0) return [];

  const pageIndexById = new Map<string, number>();
  const blockLocation = new Map<string, {pageId: string; pageNumber: number}>();

  for (let i = 0; i < nextPages.length; i += 1) {
    const page = nextPages[i];
    pageIndexById.set(page.id, i + 1);
    for (const blockId of collectBlockIds(page.content)) {
      if (!blockLocation.has(blockId)) {
        blockLocation.set(blockId, {pageId: page.id, pageNumber: i + 1});
      }
    }
  }

  return toc.map((item) => {
    if (item.anchorBlockId) {
      const hit = blockLocation.get(item.anchorBlockId);
      if (hit) {
        if (item.anchorPageId === hit.pageId && item.anchorPageNumber === hit.pageNumber) {
          return item;
        }
        return {
          ...item,
          anchorPageId: hit.pageId,
          anchorPageNumber: hit.pageNumber,
        };
      }
    }
    if (item.anchorPageId) {
      const newPageNum = pageIndexById.get(item.anchorPageId);
      if (newPageNum !== undefined && newPageNum !== item.anchorPageNumber) {
        return {...item, anchorPageNumber: newPageNum};
      }
    }
    return item;
  });
}

/**
 * Distributes images, tables, graphs, and floating code/math blocks into the target
 * page writing bounds (scaling/moving as needed). Any block that exceeds the vertical
 * writing height on the target page is moved to a newly inserted overflow page right
 * after — NEVER deleted, NEVER left outside page bounds.
 */
function reflowBlocksIntoPages(
  page: NotebookPage,
  overflowPages: NotebookPage[],
  targetStyle: NotebookPaperStyle,
): {primary: NotebookPage; extras: NotebookPage[]} {
  if (targetStyle !== 'cornell') {
    return {primary: page, extras: overflowPages};
  }

  const bounds = getWritingBoundsPx('cornell');
  const extras = overflowPages.slice();

  const ensureOverflowPage = (index: number): NotebookPage => {
    while (extras.length <= index) {
      extras.push(createBlankPage(undefined, 'cornell'));
    }
    return extras[index];
  };

  // Images
  const keptImages: NotebookPageImage[] = [];
  for (const img of page.images ?? []) {
    const fitted = fitRatioBoxToBounds(img, bounds);
    keptImages.push({
      ...img,
      x: fitted.x,
      y: fitted.y,
      width: fitted.width,
      height: fitted.height,
    });
  }

  // Graphs
  const keptGraphs: NotebookPageGraph[] = [];
  for (const graph of page.graphs ?? []) {
    const fitted = fitRatioBoxToBounds(graph, bounds);
    keptGraphs.push({
      ...graph,
      x: fitted.x,
      y: fitted.y,
      width: fitted.width,
      height: fitted.height,
    });
  }

  // Tables: move to next page if vertical overflow or overlaps an already-moved table
  const keptTables: NotebookPageTable[] = [];
  const usedTableBands: Array<{top: number; bottom: number}> = [];
  for (const tbl of page.tables ?? []) {
    const fitted = fitTableToBounds(tbl, bounds);
    const desiredTop = fitted.table.y;
    const desiredBottom = desiredTop + fitted.heightPx;
    const fitsCurrent =
      !fitted.overflowsHeight &&
      desiredBottom <= bounds.height &&
      !usedTableBands.some((b) => desiredTop < b.bottom && desiredBottom > b.top);

    if (fitsCurrent || extras.length === 0 && !fitted.overflowsHeight && desiredBottom <= bounds.height) {
      keptTables.push(fitted.table);
      usedTableBands.push({top: desiredTop, bottom: desiredBottom});
    } else if (!fitted.overflowsHeight && desiredBottom <= bounds.height) {
      // Shift down to first free slot on current page before pushing to a new page
      let candidateY = 0;
      let placed = false;
      while (candidateY + fitted.heightPx <= bounds.height) {
        const hit = usedTableBands.find(
          (b) => candidateY < b.bottom && candidateY + fitted.heightPx > b.top,
        );
        if (!hit) {
          keptTables.push({...fitted.table, y: candidateY});
          usedTableBands.push({top: candidateY, bottom: candidateY + fitted.heightPx});
          placed = true;
          break;
        }
        candidateY = snapDownLine(hit.bottom);
      }
      if (!placed) {
        const target = ensureOverflowPage(0);
        target.tables = [...(target.tables ?? []), {...fitted.table, y: 0}];
      }
    } else {
      const target = ensureOverflowPage(0);
      target.tables = [...(target.tables ?? []), {...fitted.table, y: 0}];
    }
  }

  // Floating code & math blocks
  const keptFloats: NotebookPageFloat[] = [];
  const usedFloatBands: Array<{top: number; bottom: number}> = [...usedTableBands];
  for (const fl of page.floats ?? []) {
    const fitted = fitFloatToBounds(fl, bounds);
    const desiredTop = fitted.float.y;
    const desiredBottom = desiredTop + fitted.heightPx;

    if (
      !fitted.overflowsHeight &&
      desiredBottom <= bounds.height &&
      !usedFloatBands.some((b) => desiredTop < b.bottom && desiredBottom > b.top)
    ) {
      keptFloats.push(fitted.float);
      usedFloatBands.push({top: desiredTop, bottom: desiredBottom});
    } else if (!fitted.overflowsHeight) {
      let candidateY = 0;
      let placed = false;
      while (candidateY + fitted.heightPx <= bounds.height) {
        const hit = usedFloatBands.find(
          (b) => candidateY < b.bottom && candidateY + fitted.heightPx > b.top,
        );
        if (!hit) {
          keptFloats.push({...fitted.float, y: candidateY});
          usedFloatBands.push({top: candidateY, bottom: candidateY + fitted.heightPx});
          placed = true;
          break;
        }
        candidateY = snapDownLine(hit.bottom);
      }
      if (!placed) {
        const target = ensureOverflowPage(0);
        target.floats = [...(target.floats ?? []), {...fitted.float, y: 0}];
      }
    } else {
      const target = ensureOverflowPage(0);
      target.floats = [...(target.floats ?? []), {...fitted.float, y: 0}];
    }
  }

  // Double-check any block placed on overflow pages stays clamped within Cornell bounds
  const normalizedExtras = extras.map((ex) => ({
    ...ex,
    paperStyle: 'cornell' as const,
    tables: (ex.tables ?? []).map((t) => fitTableToBounds(t, bounds).table),
    floats: (ex.floats ?? []).map((f) => fitFloatToBounds(f, bounds).float),
  }));

  return {
    primary: {
      ...page,
      images: keptImages,
      graphs: keptGraphs,
      tables: keptTables,
      floats: keptFloats,
    },
    extras: normalizedExtras,
  };
}

export interface ApplyPaperStyleResult {
  document: NotebookDocument;
  pushedPageCount: number;
  changed: boolean;
}

/**
 * Applies a paper style change to either the active page (`scope: 'page'`) or
 * the entire notebook (`scope: 'all'`, also updating `meta.pageSettings.paperStyle`
 * so newly created pages inherit the style).
 *
 * - Never drops `page.cornell` when switching away from Cornell so cue/summary text
 *   is preserved and immediately restored if switched back.
 * - When switching to Cornell and `splitOverflow` is provided, splits overflowing
 *   text into NEW pages inserted immediately after (same paper style `'cornell'`),
 *   never touching or colliding with the next existing page's text.
 * - Scales/moves images, tables, graphs, code/math floats inside Cornell's writing
 *   region; any block that doesn't fit moves to an inserted overflow page.
 * - Remaps TOC items so headings/blocks continue pointing to exact text & page number.
 */
export function applyPaperStyleToDocument(params: {
  doc: NotebookDocument;
  scope: PaperStyleScope;
  pageIndex: number;
  style: NotebookPaperStyle;
  splitOverflow?: (content: JSONContent, page: NotebookPage) => JSONContent[];
}): ApplyPaperStyleResult {
  const {doc, scope, pageIndex, style, splitOverflow} = params;
  const safeIdx = Math.max(0, Math.min(doc.pages.length - 1, pageIndex));

  const nextSettings: NotebookPageSettings =
    scope === 'all'
      ? {...doc.meta.pageSettings, paperStyle: style}
      : doc.meta.pageSettings;

  let changed = scope === 'all' && (doc.meta.pageSettings.paperStyle ?? 'lined') !== style;
  let pushedPageCount = 0;
  const nextPages: NotebookPage[] = [];

  for (let i = 0; i < doc.pages.length; i += 1) {
    const page = doc.pages[i];
    const shouldUpdate = scope === 'all' || i === safeIdx;
    if (!shouldUpdate) {
      nextPages.push(page);
      continue;
    }

    const prevEffective = resolvePagePaperStyle(page, doc.meta.pageSettings);
    if (prevEffective !== style || (scope === 'all' && page.paperStyle !== undefined)) {
      changed = true;
    }

    // Preserve page.cornell unconditionally so switching away & back never loses text.
    const updatedPage: NotebookPage = {
      ...page,
      paperStyle: style,
    };

    let overflowPages: NotebookPage[] = [];
    if (style === 'cornell' && splitOverflow) {
      const chunks = splitOverflow(updatedPage.content, updatedPage);
      if (chunks.length > 1) {
        changed = true;
        updatedPage.content = chunks[0];
        overflowPages = chunks.slice(1).map((chunk) => ({
          ...createBlankPage(undefined, 'cornell'),
          paperStyle: 'cornell' as const,
          content: chunk,
        }));
      }
    }

    const reflowed = reflowBlocksIntoPages(updatedPage, overflowPages, style);
    const allSplitPages = remapCornellCuesAcrossPages(
      page.cornell,
      [reflowed.primary, ...reflowed.extras],
    );
    const primaryAfterCues = allSplitPages[0];
    const extrasAfterCues = allSplitPages.slice(1);
    if (extrasAfterCues.length > 0) {
      changed = true;
      pushedPageCount += extrasAfterCues.length;
    }

    // When setting 'all', omit redundant per-page override if it matches notebook default
    if (scope === 'all') {
      const cleanedPrimary: NotebookPage = {...primaryAfterCues};
      delete cleanedPrimary.paperStyle;
      nextPages.push(cleanedPrimary);
      for (const extra of extrasAfterCues) {
        const cleanedExtra: NotebookPage = {...extra};
        delete cleanedExtra.paperStyle;
        nextPages.push(cleanedExtra);
      }
    } else {
      nextPages.push(primaryAfterCues, ...extrasAfterCues);
    }
  }

  const nextToc = remapTocAfterPageReflow(doc.toc, nextPages);

  return {
    document: {
      ...doc,
      meta: {
        ...doc.meta,
        pageSettings: nextSettings,
      },
      pages: nextPages,
      toc: nextToc,
    },
    pushedPageCount,
    changed,
  };
}
