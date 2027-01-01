import {describe, expect, it} from 'vitest';
import {packNotebookToNtb, unpackNotebookFromNtb} from '../src/services/fileFormat/ntbCodec';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createEmptyCell,
  createNewNotebook,
  sanitizeTableRowHeights,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookPageTable,
} from '../src/types/notebook';
import {
  computeContentMinRowHeights,
  getColDividerSegments,
  getRowDividerSegments,
  mergeRowHeightsWithCustom,
  normalizeRowHeightsForStorage,
  resizeSingleColumnWidth,
  resizeSingleRowHeight,
  scaleTableColumnsProportionally,
  scaleTableRowsProportionally,
} from '../src/utils/tableOps';

function makeTable(
  rowCount: number,
  colWidths: number[],
  rowHeights?: number[],
): NotebookPageTable {
  return {
    id: 'tbl-resize-test',
    x: 40,
    y: 54,
    colWidths,
    ...(rowHeights ? {rowHeights} : {}),
    rows: Array.from({length: rowCount}, () => colWidths.map(() => createEmptyCell())),
  };
}

describe('Table resize math & persistence', () => {
  it('snaps single row resize to 27px multiples, respects content minimum & page bottom', () => {
    const base = [27, 54, 27];
    const singleMins = [27, 54, 27];

    // 70px snaps to 81px (3 × 27)
    expect(resizeSingleRowHeight(base, singleMins, 0, 70, 54)).toEqual([81, 54, 27]);

    // Cannot shrink row 1 below its content min (54px)
    expect(resizeSingleRowHeight(base, singleMins, 1, 10, 54)).toEqual([27, 54, 27]);

    // Cannot push total height past A5_CONTENT_HEIGHT_PX (810px - y)
    const tableY = 702; // remaining = 108px
    const clamped = resizeSingleRowHeight([27, 27], [27, 27], 0, 200, tableY);
    expect(clamped[0] + clamped[1]).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX - tableY);
    expect(clamped[0] % A5_LINE_HEIGHT_PX).toBe(0);
    expect(clamped[0]).toBe(81);
  });

  it('prevents shrinking a row across a vertically merged cell below its content height', () => {
    // Rows 0 and 1 merged with natural height 108px (4 lines)
    const merged = [{row: 0, rowSpan: 2, naturalHeight: 108}];
    const contentMins = computeContentMinRowHeights(3, [
      {row: 0, rowSpan: 1, naturalHeight: 27},
      {row: 0, rowSpan: 2, naturalHeight: 108},
      {row: 2, rowSpan: 1, naturalHeight: 27},
    ]);
    expect(contentMins).toEqual([27, 81, 27]);

    // Current heights [54, 54, 27] (sum 108 for merged rows 0..1)
    // Trying to shrink row 0 to 27px MUST stop at 54px because row 1 is 54px (54+27 < 108)
    const resized0 = resizeSingleRowHeight([54, 54, 27], [27, 27, 27], 0, 27, 0, merged);
    expect(resized0[0]).toBe(54);
    expect(resized0[0] + resized0[1]).toBeGreaterThanOrEqual(108);

    // Expanding row 0 to 81px succeeds cleanly
    const expanded0 = resizeSingleRowHeight([54, 54, 27], [27, 27, 27], 0, 81, 0, merged);
    expect(expanded0[0]).toBe(81);
  });

  it('resizes a single column with minimum width and right page margin clamping', () => {
    const base = [100, 120, 100];
    // Minimum width enforced
    expect(resizeSingleColumnWidth(base, 1, 10, 40)[1]).toBe(TABLE_MIN_COL_WIDTH_PX);

    // Right page margin enforced (620 - 4 - 40 = 576 max table width)
    const wide = resizeSingleColumnWidth(base, 2, 500, 40);
    const total = wide.reduce((s, w) => s + w, 0);
    expect(total).toBeLessThanOrEqual(Math.min(TABLE_MAX_WIDTH_PX, A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - 40));
  });

  it('scales columns proportionally while locking columns at min width', () => {
    const base = [100, 200, 100];
    const doubled = scaleTableColumnsProportionally(base, 560, 40);
    expect(doubled.reduce((s, w) => s + w, 0)).toBe(560);
    expect(doubled[1]).toBeGreaterThan(doubled[0]);
    expect(doubled[0]).toBe(doubled[2]);

    // Shrinking aggressively keeps every column >= TABLE_MIN_COL_WIDTH_PX
    const tiny = scaleTableColumnsProportionally(base, 60, 40);
    expect(tiny.every((w) => w >= TABLE_MIN_COL_WIDTH_PX)).toBe(true);
    expect(tiny.reduce((s, w) => s + w, 0)).toBe(base.length * TABLE_MIN_COL_WIDTH_PX);
  });

  it('scales rows proportionally in 27px multiples without violating content mins or page bounds', () => {
    const base = [27, 54, 27]; // sum = 108
    const scaled = scaleTableRowsProportionally(base, [27, 27, 27], 216, 0);
    expect(scaled).toEqual([54, 108, 54]);
    expect(scaled.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);

    // Cannot shrink below content minimums
    const clampedMin = scaleTableRowsProportionally(base, [27, 81, 27], 54, 0);
    expect(clampedMin).toEqual([27, 81, 27]);

    // Cannot exceed remaining page height (810 - 702 = 108)
    const clampedMax = scaleTableRowsProportionally(base, [27, 27, 27], 400, 702);
    expect(clampedMax.reduce((s, h) => s + h, 0)).toBeLessThanOrEqual(108);
    expect(clampedMax.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);
  });

  it('skips merged spans when computing horizontal and vertical resize divider segments', () => {
    const tbl = makeTable(3, [100, 100, 100]);
    // Horizontally merge row 0 cols 0..1
    const hAnchor = tbl.rows[0][0];
    hAnchor.colSpan = 2;
    tbl.rows[0][1].mergedInto = hAnchor.id;
    // Vertically merge rows 1..2 col 2
    const vAnchor = tbl.rows[1][2];
    vAnchor.rowSpan = 2;
    tbl.rows[2][2].mergedInto = vAnchor.id;

    const colLefts = [0, 100, 200];
    const rowTops = [0, 27, 54];
    const rowHeights = [27, 27, 27];

    // Vertical divider after col 0 must skip row 0 (horizontally merged)
    expect(getColDividerSegments(tbl, 0, rowTops, rowHeights)).toEqual([{top: 27, height: 54}]);
    // Horizontal divider after row 1 must skip col 2 (vertically merged)
    expect(getRowDividerSegments(tbl, 1, colLefts, tbl.colWidths)).toEqual([{left: 0, width: 200}]);
  });

  it('sanitizes, merges with content mins, and normalizes rowHeights cleanly', () => {
    expect(sanitizeTableRowHeights(undefined, 3)).toBeUndefined();
    expect(sanitizeTableRowHeights([27, 27, 27], 3)).toBeUndefined();
    expect(sanitizeTableRowHeights([50, 10, 82], 3)).toEqual([54, 27, 81]);
    // Total > 810px gets trimmed back down to <= 810px
    const overflow = sanitizeTableRowHeights([540, 540], 2)!;
    expect(overflow[0] + overflow[1]).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX);
    expect(overflow.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);

    // Content minimum wins when custom height is smaller
    expect(mergeRowHeightsWithCustom([54, 27], [27, 81])).toEqual([54, 81]);
    expect(normalizeRowHeightsForStorage([27, 27])).toBeUndefined();
    expect(normalizeRowHeightsForStorage([54, 27])).toEqual([54, 27]);
  });

  it('persists custom rowHeights in .ntb and still opens legacy tables without rowHeights', async () => {
    const doc = createNewNotebook('Vở bảng', 'navy');
    doc.pages[0].tables = [
      makeTable(3, [120, 160, 140], [54, 27, 81]),
      {...makeTable(2, [100, 100]), id: 'tbl-legacy'},
    ];

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    const tables = unpacked.document.pages[0].tables ?? [];
    expect(tables).toHaveLength(2);
    expect(tables[0].colWidths).toEqual([120, 160, 140]);
    expect(tables[0].rowHeights).toEqual([54, 27, 81]);
    expect(tables[1].rowHeights).toBeUndefined();
  });
});
