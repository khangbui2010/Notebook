import {describe, expect, it} from 'vitest';
import {packNotebookToNtb, unpackNotebookFromNtb} from '../src/services/fileFormat/ntbCodec';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createEmptyCell,
  createNewNotebook,
  getTableRowHeightsPx,
  getTableRowLines,
  sanitizeTableRowHeights,
  sanitizeTableRowLines,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookPageTable,
} from '../src/types/notebook';
import {
  computeContentMinRowHeights,
  computeMoveTablePosition,
  getColDividerSegments,
  getRowDividerSegments,
  heightsPxToRowLines,
  mergeRowHeightsWithCustom,
  normalizeRowHeightsForStorage,
  normalizeRowLinesForStorage,
  resizeSingleColumnWidth,
  resizeSingleRowHeight,
  resizeTableColumnsFromLeft,
  resizeTableRowsFromBottom,
  resizeTableRowsFromTop,
  scaleTableColumnsProportionally,
  scaleTableRowsFromTop,
  scaleTableRowsProportionally,
  snapTableYToLine,
} from '../src/utils/tableOps';

function makeTable(
  rowCount: number,
  colWidths: number[],
  extra?: Partial<Pick<NotebookPageTable, 'rowLines' | 'rowHeights' | 'y'>>,
): NotebookPageTable {
  return {
    id: 'tbl-resize-test',
    x: 40,
    y: extra?.y ?? 54,
    colWidths,
    ...(extra?.rowLines ? {rowLines: extra.rowLines} : {}),
    ...(extra?.rowHeights ? {rowHeights: extra.rowHeights} : {}),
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

  it('resizes columns from the left edge while keeping the right edge anchored', () => {
    const base = [100, 200, 100]; // total = 400
    const anchorRightX = 480; // startX = 80
    const expanded = resizeTableColumnsFromLeft(base, 40, anchorRightX);
    expect(expanded.x + expanded.colWidths.reduce((s, w) => s + w, 0)).toBe(anchorRightX);
    expect(expanded.x).toBe(40);
    expect(expanded.colWidths.every((w) => w >= TABLE_MIN_COL_WIDTH_PX)).toBe(true);

    // Cannot pass left page margin (TABLE_SIDE_PAD_PX)
    const clampedLeft = resizeTableColumnsFromLeft(base, -200, anchorRightX);
    expect(clampedLeft.x).toBe(TABLE_SIDE_PAD_PX);
    expect(clampedLeft.x + clampedLeft.colWidths.reduce((s, w) => s + w, 0)).toBe(anchorRightX);

    // Shrinking past minimum keeps right edge anchored
    const clampedMin = resizeTableColumnsFromLeft(base, 460, anchorRightX);
    expect(clampedMin.colWidths).toEqual([
      TABLE_MIN_COL_WIDTH_PX,
      TABLE_MIN_COL_WIDTH_PX,
      TABLE_MIN_COL_WIDTH_PX,
    ]);
    expect(clampedMin.x + clampedMin.colWidths.reduce((s, w) => s + w, 0)).toBe(anchorRightX);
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

  it('scales rows from the top edge while keeping the bottom edge anchored on a ruled line', () => {
    const base = [27, 54, 27]; // sum = 108
    const anchorBottomY = 270; // startY = 162
    const expanded = scaleTableRowsFromTop(base, [27, 27, 27], 54, anchorBottomY);
    expect(expanded.y).toBe(54);
    expect(expanded.y % A5_LINE_HEIGHT_PX).toBe(0);
    expect(expanded.rowHeights.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);
    expect(expanded.y + expanded.rowHeights.reduce((s, h) => s + h, 0)).toBe(anchorBottomY);

    // Cannot go above y = 0
    const clampedTop = scaleTableRowsFromTop(base, [27, 27, 27], -120, anchorBottomY);
    expect(clampedTop.y).toBe(0);
    expect(clampedTop.rowHeights.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);
    expect(clampedTop.y + clampedTop.rowHeights.reduce((s, h) => s + h, 0)).toBe(anchorBottomY);
  });

  it('expands only the last row when dragging the bottom edge (3 | 1 | 1 | 1 down 2 lines -> 3 | 1 | 1 | 3)', () => {
    const base = [3, 1, 1, 1].map((n) => n * A5_LINE_HEIGHT_PX);
    const mins = [1, 1, 1, 1].map((n) => n * A5_LINE_HEIGHT_PX);
    const targetDown2Lines = (3 + 1 + 1 + 1 + 2) * A5_LINE_HEIGHT_PX;

    const expanded = resizeTableRowsFromBottom(base, mins, targetDown2Lines, 54);
    expect(heightsPxToRowLines(expanded)).toEqual([3, 1, 1, 3]);
    expect(expanded).toEqual([81, 27, 27, 81]);
    expect(expanded.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);

    // Dragging back up 2 lines restores 3 | 1 | 1 | 1
    const restored = resizeTableRowsFromBottom(expanded, mins, 6 * A5_LINE_HEIGHT_PX, 54);
    expect(heightsPxToRowLines(restored)).toEqual([3, 1, 1, 1]);

    // Dragging top edge up 2 lines expands only the first row: 1 | 1 | 1 | 3 -> 3 | 1 | 1 | 3
    const baseTop = [1, 1, 1, 3].map((n) => n * A5_LINE_HEIGHT_PX);
    const anchorBottomY = 108 + 6 * A5_LINE_HEIGHT_PX;
    const expandedTop = resizeTableRowsFromTop(baseTop, mins, 108 - 2 * A5_LINE_HEIGHT_PX, anchorBottomY);
    expect(heightsPxToRowLines(expandedTop.rowHeights)).toEqual([3, 1, 1, 3]);
    expect(expandedTop.y).toBe(54);
  });

  it('snaps table move Y immediately to ruled lines within page bounds', () => {
    for (let rawY = -50; rawY <= 900; rawY += 7) {
      const moved = computeMoveTablePosition(100, rawY, 300, 108);
      expect(moved.y % A5_LINE_HEIGHT_PX).toBe(0);
      expect(moved.y).toBeGreaterThanOrEqual(0);
      expect(moved.y + 108).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX);
    }
    expect(snapTableYToLine(41, 108)).toBe(54);
    expect(snapTableYToLine(39, 108)).toBe(27);
  });

  it('keeps every row an exact multiple of 27px across arbitrary drag targets', () => {
    const base = [27, 54, 27];
    const mins = [27, 27, 27];
    for (let target = -20; target <= 900; target += 11) {
      for (let r = 0; r < base.length; r += 1) {
        const res = resizeSingleRowHeight(base, mins, r, target, 54);
        expect(res.every((h) => h >= A5_LINE_HEIGHT_PX && h % A5_LINE_HEIGHT_PX === 0)).toBe(true);
        expect(res.reduce((s, h) => s + h, 0) + 54).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX);
      }
      const fromBottom = scaleTableRowsProportionally(base, mins, target, 54);
      expect(fromBottom.every((h) => h >= A5_LINE_HEIGHT_PX && h % A5_LINE_HEIGHT_PX === 0)).toBe(true);
      expect(fromBottom.reduce((s, h) => s + h, 0) + 54).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX);

      const fromTop = scaleTableRowsFromTop(base, mins, target, 270);
      expect(fromTop.y % A5_LINE_HEIGHT_PX).toBe(0);
      expect(fromTop.y).toBeGreaterThanOrEqual(0);
      expect(fromTop.rowHeights.every((h) => h >= A5_LINE_HEIGHT_PX && h % A5_LINE_HEIGHT_PX === 0)).toBe(true);
      expect(fromTop.y + fromTop.rowHeights.reduce((s, h) => s + h, 0)).toBe(270);
    }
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

  it('rounds odd/fractional heights UP and normalizes integer rowLines cleanly', () => {
    expect(sanitizeTableRowHeights(undefined, 3)).toBeUndefined();
    expect(sanitizeTableRowHeights([27, 27, 27], 3)).toBeUndefined();
    // Odd heights ALWAYS round UP: 50 -> 54 (2 lines), 10 -> 27 (1 line), 82 -> 108 (4 lines)
    expect(sanitizeTableRowHeights([50, 10, 82], 3)).toEqual([54, 27, 108]);
    expect(sanitizeTableRowLines(undefined, [50, 30, 82], 3)).toEqual([2, 2, 4]);
    expect(sanitizeTableRowLines([1.2, 2, 0], undefined, 3)).toEqual([2, 2, 1]);
    expect(sanitizeTableRowLines([1, 1, 1], undefined, 3)).toBeUndefined();
    expect(heightsPxToRowLines([27, 28, 54, 55])).toEqual([1, 2, 2, 3]);
    expect(normalizeRowLinesForStorage([27, 27])).toBeUndefined();
    expect(normalizeRowLinesForStorage([54, 28])).toEqual([2, 2]);
    expect(normalizeRowLinesForStorage([1, 1], {isLines: true})).toBeUndefined();
    expect(normalizeRowLinesForStorage([2, 1, 3], {isLines: true})).toEqual([2, 1, 3]);

    // Total > 810px gets trimmed back down to <= 810px
    const overflow = sanitizeTableRowHeights([540, 540], 2)!;
    expect(overflow[0] + overflow[1]).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX);
    expect(overflow.every((h) => h % A5_LINE_HEIGHT_PX === 0)).toBe(true);

    // Content minimum wins when custom height is smaller; odd custom height rounds UP
    expect(mergeRowHeightsWithCustom([54, 27], [27, 82])).toEqual([54, 108]);
    expect(normalizeRowHeightsForStorage([27, 27])).toBeUndefined();
    expect(normalizeRowHeightsForStorage([54, 27])).toEqual([54, 27]);
  });

  it('persists integer rowLines in .ntb and converts legacy odd rowHeights by rounding up', async () => {
    const doc = createNewNotebook('Vở bảng', 'navy');
    doc.pages[0].tables = [
      makeTable(3, [120, 160, 140], {rowLines: [2, 1, 3]}),
      {...makeTable(3, [100, 100, 100], {rowHeights: [50, 30, 82]}), id: 'tbl-legacy-odd'},
      {...makeTable(2, [100, 100]), id: 'tbl-legacy-default'},
    ];

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    const tables = unpacked.document.pages[0].tables ?? [];
    expect(tables).toHaveLength(3);

    expect(tables[0].colWidths).toEqual([120, 160, 140]);
    expect(tables[0].rowLines).toEqual([2, 1, 3]);
    expect(tables[0].rowHeights).toBeUndefined();

    // Legacy odd heights [50, 30, 82] round UP to [2, 2, 4] lines ([54, 54, 108]px)
    expect(tables[1].rowLines).toEqual([2, 2, 4]);
    expect(tables[1].rowHeights).toBeUndefined();
    expect(getTableRowLines(tables[1])).toEqual([2, 2, 4]);
    expect(getTableRowHeightsPx(tables[1])).toEqual([54, 54, 108]);

    expect(tables[2].rowLines).toBeUndefined();
    expect(tables[2].rowHeights).toBeUndefined();
  });

  it('saves rows [1, 3, 2], colWidths, position, and merged cells to .ntb and reloads identically', async () => {
    const doc = createNewNotebook('Vở bảng 1-3-2', 'navy');
    const tbl = makeTable(3, [96, 180, 144], {rowLines: [1, 3, 2], y: 135});
    tbl.x = 72;
    const anchor = tbl.rows[0][0];
    anchor.colSpan = 2;
    tbl.rows[0][1].mergedInto = anchor.id;
    const vAnchor = tbl.rows[1][2];
    vAnchor.rowSpan = 2;
    tbl.rows[2][2].mergedInto = vAnchor.id;
    doc.pages[0].tables = [tbl];

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    const loaded = unpacked.document.pages[0].tables?.[0]!;

    expect(loaded.x).toBe(72);
    expect(loaded.y).toBe(135);
    expect(loaded.colWidths).toEqual([96, 180, 144]);
    expect(loaded.rowLines).toEqual([1, 3, 2]);
    expect(loaded.rowHeights).toBeUndefined();
    expect(loaded.rows[0][0].colSpan).toBe(2);
    expect(loaded.rows[0][1].mergedInto).toBe(loaded.rows[0][0].id);
    expect(loaded.rows[1][2].rowSpan).toBe(2);
    expect(loaded.rows[2][2].mergedInto).toBe(loaded.rows[1][2].id);
  });
});
