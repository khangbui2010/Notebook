import type {JSONContent} from '@tiptap/react';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createEmptyCell,
  createEmptyContent,
  createTableCellId,
  createTableId,
  TABLE_MAX_WIDTH_PX,
  TABLE_MIN_COL_WIDTH_PX,
  TABLE_SIDE_PAD_PX,
  type NotebookPageTable,
  type NotebookPageTableCell,
  type NotebookTableBorderStyle,
  type NotebookTableHAlign,
  type NotebookTableVAlign,
} from '../types/notebook';

export interface TableCellCoord {
  row: number;
  col: number;
}

export interface TableSelectionRange {
  anchor: TableCellCoord;
  focus: TableCellCoord;
}

export interface NormalizedTableRect {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export function getCellSpan(cell: NotebookPageTableCell): {colSpan: number; rowSpan: number} {
  return {
    colSpan: Math.max(1, cell.colSpan ?? 1),
    rowSpan: Math.max(1, cell.rowSpan ?? 1),
  };
}

/**
 * Finds the visible anchor coordinates of the cell at `(row, col)`.
 * If the cell is covered by a merge, resolves back to its anchor cell.
 */
export function findAnchorCoord(
  table: NotebookPageTable,
  row: number,
  col: number,
): TableCellCoord | null {
  const safeRow = Math.max(0, Math.min(table.rows.length - 1, row));
  const safeCol = Math.max(0, Math.min(table.colWidths.length - 1, col));
  const cell = table.rows[safeRow]?.[safeCol];
  if (!cell) return null;
  if (!cell.mergedInto) return {row: safeRow, col: safeCol};

  for (let r = 0; r < table.rows.length; r += 1) {
    const rowArr = table.rows[r];
    for (let c = 0; c < rowArr.length; c += 1) {
      if (rowArr[c]?.id === cell.mergedInto) {
        return {row: r, col: c};
      }
    }
  }
  return {row: safeRow, col: safeCol};
}

/**
 * Expands a rectangular selection so it never cuts halfway through a merged cell.
 */
export function expandSelectionToMerges(
  table: NotebookPageTable,
  rect: NormalizedTableRect,
): NormalizedTableRect {
  const rowCount = table.rows.length;
  const colCount = table.colWidths.length;
  let r1 = Math.max(0, Math.min(rowCount - 1, Math.min(rect.r1, rect.r2)));
  let r2 = Math.max(0, Math.min(rowCount - 1, Math.max(rect.r1, rect.r2)));
  let c1 = Math.max(0, Math.min(colCount - 1, Math.min(rect.c1, rect.c2)));
  let c2 = Math.max(0, Math.min(colCount - 1, Math.max(rect.c1, rect.c2)));

  let changed = true;
  let guard = 0;
  while (changed && guard < 100) {
    changed = false;
    guard += 1;
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        const anchor = findAnchorCoord(table, r, c);
        if (!anchor) continue;
        const anchorCell = table.rows[anchor.row]?.[anchor.col];
        if (!anchorCell) continue;
        const {rowSpan, colSpan} = getCellSpan(anchorCell);
        const nr1 = Math.min(r1, anchor.row);
        const nc1 = Math.min(c1, anchor.col);
        const nr2 = Math.max(r2, Math.min(rowCount - 1, anchor.row + rowSpan - 1));
        const nc2 = Math.max(c2, Math.min(colCount - 1, anchor.col + colSpan - 1));
        if (nr1 !== r1 || nc1 !== c1 || nr2 !== r2 || nc2 !== c2) {
          r1 = nr1;
          c1 = nc1;
          r2 = nr2;
          c2 = nc2;
          changed = true;
        }
      }
    }
  }

  return {r1, c1, r2, c2};
}

export function getNormalizedSelectionRect(
  table: NotebookPageTable,
  range: TableSelectionRange,
): NormalizedTableRect {
  return expandSelectionToMerges(table, {
    r1: range.anchor.row,
    c1: range.anchor.col,
    r2: range.focus.row,
    c2: range.focus.col,
  });
}

export function getVisibleCellsInRect(
  table: NotebookPageTable,
  rect: NormalizedTableRect,
): TableCellCoord[] {
  const expanded = expandSelectionToMerges(table, rect);
  const coords: TableCellCoord[] = [];
  for (let r = expanded.r1; r <= expanded.r2; r += 1) {
    for (let c = expanded.c1; c <= expanded.c2; c += 1) {
      const cell = table.rows[r]?.[c];
      if (cell && !cell.mergedInto) {
        coords.push({row: r, col: c});
      }
    }
  }
  return coords;
}

function paragraphHasContent(p: JSONContent): boolean {
  if (!Array.isArray(p.content) || p.content.length === 0) return false;
  return p.content.some((child) => {
    if (child.type === 'text') return typeof child.text === 'string' && child.text.length > 0;
    return true;
  });
}

function combineCellContents(cells: NotebookPageTableCell[]): JSONContent {
  const combined: JSONContent[] = [];
  for (const cell of cells) {
    const blocks = Array.isArray(cell.content?.content) ? cell.content.content : [];
    for (const block of blocks) {
      if (block.type === 'paragraph' && paragraphHasContent(block)) {
        combined.push(block);
      }
    }
  }
  return {
    type: 'doc',
    content: combined.length > 0 ? combined : [{type: 'paragraph'}],
  };
}

/**
 * Validates and repairs `colSpan`, `rowSpan`, and `mergedInto` pointers after structural
 * edits (insert/delete row/col) or loading untrusted `.ntb` files.
 */
export function normalizeTableMerges(table: NotebookPageTable): NotebookPageTable {
  const rowCount = table.rows.length;
  const colCount = table.colWidths.length;

  const clonedRows = table.rows.map((row) =>
    Array.from({length: colCount}, (_, c) => {
      const cell = row[c] ?? createEmptyCell();
      return {...cell};
    }),
  );

  // First clear all mergedInto pointers; rebuild cleanly from valid anchors
  const claimed = Array.from({length: rowCount}, () => Array<string | null>(colCount).fill(null));
  const rawAnchors: Array<{r: number; c: number; rowSpan: number; colSpan: number; id: string}> = [];

  for (let r = 0; r < rowCount; r += 1) {
    for (let c = 0; c < colCount; c += 1) {
      const cell = clonedRows[r][c];
      const wasCovered = Boolean(cell.mergedInto);
      delete cell.mergedInto;
      if (wasCovered) {
        delete cell.colSpan;
        delete cell.rowSpan;
        continue;
      }
      const {rowSpan, colSpan} = getCellSpan(cell);
      const maxRowSpan = Math.min(rowSpan, rowCount - r);
      const maxColSpan = Math.min(colSpan, colCount - c);
      if (maxRowSpan > 1 || maxColSpan > 1) {
        rawAnchors.push({r, c, rowSpan: maxRowSpan, colSpan: maxColSpan, id: cell.id});
      } else {
        delete cell.colSpan;
        delete cell.rowSpan;
      }
    }
  }

  for (const anchor of rawAnchors) {
    if (claimed[anchor.r][anchor.c]) {
      delete clonedRows[anchor.r][anchor.c].colSpan;
      delete clonedRows[anchor.r][anchor.c].rowSpan;
      continue;
    }

    // Clamp span so it never overlaps another already-claimed anchor
    let validColSpan = 1;
    while (validColSpan < anchor.colSpan && !claimed[anchor.r][anchor.c + validColSpan]) {
      validColSpan += 1;
    }
    let validRowSpan = 1;
    outer: while (validRowSpan < anchor.rowSpan) {
      for (let cc = anchor.c; cc < anchor.c + validColSpan; cc += 1) {
        if (claimed[anchor.r + validRowSpan][cc]) break outer;
      }
      validRowSpan += 1;
    }

    const cell = clonedRows[anchor.r][anchor.c];
    if (validColSpan > 1) cell.colSpan = validColSpan;
    else delete cell.colSpan;
    if (validRowSpan > 1) cell.rowSpan = validRowSpan;
    else delete cell.rowSpan;

    for (let rr = anchor.r; rr < anchor.r + validRowSpan; rr += 1) {
      for (let cc = anchor.c; cc < anchor.c + validColSpan; cc += 1) {
        claimed[rr][cc] = anchor.id;
        if (rr !== anchor.r || cc !== anchor.c) {
          clonedRows[rr][cc].mergedInto = anchor.id;
          delete clonedRows[rr][cc].colSpan;
          delete clonedRows[rr][cc].rowSpan;
        }
      }
    }
  }

  return {...table, rows: clonedRows};
}

export function canMergeRect(table: NotebookPageTable, rect: NormalizedTableRect): boolean {
  const expanded = expandSelectionToMerges(table, rect);
  return expanded.r2 > expanded.r1 || expanded.c2 > expanded.c1;
}

/**
 * Merges all cells inside the expanded rectangle into the top-left anchor cell,
 * preserving non-empty paragraphs from covered cells. Returns null if selection is a single cell.
 */
export function mergeTableCells(
  table: NotebookPageTable,
  rect: NormalizedTableRect,
): {table: NotebookPageTable; anchor: TableCellCoord} | null {
  const expanded = expandSelectionToMerges(table, rect);
  if (expanded.r2 === expanded.r1 && expanded.c2 === expanded.c1) {
    return null;
  }

  const cellsToCombine: NotebookPageTableCell[] = [];
  for (let r = expanded.r1; r <= expanded.r2; r += 1) {
    for (let c = expanded.c1; c <= expanded.c2; c += 1) {
      const cell = table.rows[r]?.[c];
      if (cell && !cell.mergedInto) {
        cellsToCombine.push(cell);
      }
    }
  }

  const anchorCell = table.rows[expanded.r1][expanded.c1];
  const anchorId = anchorCell.id;
  const colSpan = expanded.c2 - expanded.c1 + 1;
  const rowSpan = expanded.r2 - expanded.r1 + 1;
  const combinedContent = combineCellContents(cellsToCombine);

  const nextRows = table.rows.map((row, r) =>
    row.map((cell, c) => {
      if (r < expanded.r1 || r > expanded.r2 || c < expanded.c1 || c > expanded.c2) {
        return cell;
      }
      if (r === expanded.r1 && c === expanded.c1) {
        const next: NotebookPageTableCell = {
          ...cell,
          content: combinedContent,
        };
        delete next.mergedInto;
        if (colSpan > 1) next.colSpan = colSpan;
        else delete next.colSpan;
        if (rowSpan > 1) next.rowSpan = rowSpan;
        else delete next.rowSpan;
        return next;
      }
      return {
        ...cell,
        content: createEmptyContent(),
        mergedInto: anchorId,
        colSpan: undefined,
        rowSpan: undefined,
      };
    }),
  );

  const cleanedRows = nextRows.map((row) =>
    row.map((cell) => {
      if (!cell.mergedInto) return cell;
      const copy: NotebookPageTableCell = {id: cell.id, content: cell.content, mergedInto: cell.mergedInto};
      return copy;
    }),
  );

  return {
    table: {...table, rows: cleanedRows},
    anchor: {row: expanded.r1, col: expanded.c1},
  };
}

export function canSplitCell(table: NotebookPageTable, coord: TableCellCoord): boolean {
  const anchor = findAnchorCoord(table, coord.row, coord.col);
  if (!anchor) return false;
  const cell = table.rows[anchor.row]?.[anchor.col];
  if (!cell) return false;
  const {rowSpan, colSpan} = getCellSpan(cell);
  return rowSpan > 1 || colSpan > 1;
}

/**
 * Splits a merged cell back into individual 1×1 cells, preserving the anchor cell's content
 * and style in the top-left slot.
 */
export function splitTableCell(
  table: NotebookPageTable,
  coord: TableCellCoord,
): NotebookPageTable | null {
  const anchor = findAnchorCoord(table, coord.row, coord.col);
  if (!anchor) return null;
  const anchorCell = table.rows[anchor.row]?.[anchor.col];
  if (!anchorCell) return null;
  const {rowSpan, colSpan} = getCellSpan(anchorCell);
  if (rowSpan <= 1 && colSpan <= 1) return null;

  const rEnd = Math.min(table.rows.length - 1, anchor.row + rowSpan - 1);
  const cEnd = Math.min(table.colWidths.length - 1, anchor.col + colSpan - 1);

  const nextRows = table.rows.map((row, r) =>
    row.map((cell, c) => {
      if (r < anchor.row || r > rEnd || c < anchor.col || c > cEnd) {
        return cell;
      }
      if (r === anchor.row && c === anchor.col) {
        const next: NotebookPageTableCell = {...cell};
        delete next.colSpan;
        delete next.rowSpan;
        delete next.mergedInto;
        return next;
      }
      if (cell.mergedInto === anchorCell.id) {
        return {
          id: cell.id,
          content: createEmptyContent(),
        };
      }
      return cell;
    }),
  );

  return {...table, rows: nextRows};
}

export interface TableCellStylePatch {
  bgColor?: string | null;
  textAlign?: NotebookTableHAlign | null;
  verticalAlign?: NotebookTableVAlign | null;
}

export function applyCellStyleToRect(
  table: NotebookPageTable,
  rect: NormalizedTableRect,
  patch: TableCellStylePatch,
): NotebookPageTable {
  const targets = getVisibleCellsInRect(table, rect);
  if (targets.length === 0) return table;
  const targetKeys = new Set(targets.map((t) => `${t.row}:${t.col}`));

  const nextRows = table.rows.map((row, r) =>
    row.map((cell, c) => {
      if (!targetKeys.has(`${r}:${c}`)) return cell;
      const next: NotebookPageTableCell = {...cell};
      if (patch.bgColor !== undefined) {
        if (patch.bgColor) next.bgColor = patch.bgColor;
        else delete next.bgColor;
      }
      if (patch.textAlign !== undefined) {
        if (patch.textAlign && patch.textAlign !== 'left') next.textAlign = patch.textAlign;
        else delete next.textAlign;
      }
      if (patch.verticalAlign !== undefined) {
        if (patch.verticalAlign && patch.verticalAlign !== 'top') {
          next.verticalAlign = patch.verticalAlign;
        } else {
          delete next.verticalAlign;
        }
      }
      return next;
    }),
  );

  return {...table, rows: nextRows};
}

export function updateTableStyleOptions(
  table: NotebookPageTable,
  patch: {
    headerRow?: boolean;
    borderStyle?: NotebookTableBorderStyle;
    borderColor?: string | null;
    borderWidth?: number;
  },
): NotebookPageTable {
  const next: NotebookPageTable = {...table};
  if (patch.headerRow !== undefined) {
    if (patch.headerRow) next.headerRow = true;
    else delete next.headerRow;
  }
  if (patch.borderStyle !== undefined) {
    if (patch.borderStyle === 'all') delete next.borderStyle;
    else next.borderStyle = patch.borderStyle;
  }
  if (patch.borderColor !== undefined) {
    if (patch.borderColor) next.borderColor = patch.borderColor;
    else delete next.borderColor;
  }
  if (patch.borderWidth !== undefined) {
    const clamped = Math.max(1, Math.min(4, Math.round(patch.borderWidth)));
    if (clamped === 1) delete next.borderWidth;
    else next.borderWidth = clamped;
  }
  return next;
}

/**
 * Evenly distributes the table's current total width across all columns while
 * keeping integer pixel widths and respecting `TABLE_MIN_COL_WIDTH_PX`.
 */
export function distributeTableColWidths(table: NotebookPageTable): number[] {
  const colCount = table.colWidths.length;
  if (colCount <= 1) return [...table.colWidths];
  const minTotal = colCount * TABLE_MIN_COL_WIDTH_PX;
  const currentTotal = table.colWidths.reduce((s, w) => s + w, 0);
  const targetTotal = Math.max(minTotal, Math.min(TABLE_MAX_WIDTH_PX, Math.round(currentTotal)));

  const base = Math.floor(targetTotal / colCount);
  let remainder = targetTotal - base * colCount;
  return Array.from({length: colCount}, () => {
    const add = remainder > 0 ? 1 : 0;
    remainder -= add;
    return base + add;
  });
}

/**
 * Computes minimum row heights (multiples of 27px) from measured cell contents.
 * Pass 1 satisfies single-row cells; pass 2 expands the last row of any vertically
 * merged cell whose content exceeds the sum of its spanned rows.
 */
export function computeContentMinRowHeights(
  rowCount: number,
  cells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}>,
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] {
  const heights = Array.from({length: Math.max(0, rowCount)}, () => lineH);
  if (rowCount <= 0) return heights;

  for (const cell of cells) {
    if (cell.rowSpan > 1 || cell.row < 0 || cell.row >= rowCount) continue;
    const needed = Math.max(1, Math.ceil((cell.naturalHeight - 0.5) / lineH)) * lineH;
    if (needed > heights[cell.row]) heights[cell.row] = needed;
  }

  for (const cell of cells) {
    if (cell.rowSpan <= 1 || cell.row < 0 || cell.row >= rowCount) continue;
    const endR = Math.min(rowCount - 1, cell.row + cell.rowSpan - 1);
    let spanSum = 0;
    for (let rr = cell.row; rr <= endR; rr += 1) {
      spanSum += heights[rr];
    }
    const needed = Math.max(1, Math.ceil((cell.naturalHeight - 0.5) / lineH)) * lineH;
    if (needed > spanSum) {
      heights[endR] += needed - spanSum;
    }
  }

  return heights;
}

/**
 * Merges measured content minimum row heights with persisted custom row heights.
 * Custom heights never shrink below content minimums; odd/fractional legacy values round UP,
 * and every row stays an exact multiple of 27px.
 */
export function mergeRowHeightsWithCustom(
  contentMinHeights: readonly number[],
  customRowHeights?: readonly number[],
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] {
  return contentMinHeights.map((minH, idx) => {
    const rawCustom = customRowHeights?.[idx];
    if (typeof rawCustom !== 'number' || !Number.isFinite(rawCustom) || rawCustom <= 0) {
      return minH;
    }
    const snapped = Math.max(1, Math.ceil((rawCustom - 1e-6) / lineH)) * lineH;
    return Math.max(minH, snapped);
  });
}

/**
 * Ensures vertically merged cells still satisfy their minimum total content height
 * after any row resize or proportional scale.
 */
export function enforceMergedCellMinHeights(
  heights: number[],
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}>,
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] {
  const out = heights.slice();
  for (const cell of mergedCells) {
    if (cell.rowSpan <= 1 || cell.row < 0 || cell.row >= out.length) continue;
    const endR = Math.min(out.length - 1, cell.row + cell.rowSpan - 1);
    let spanSum = 0;
    for (let rr = cell.row; rr <= endR; rr += 1) spanSum += out[rr];
    const needed = Math.max(1, Math.ceil((cell.naturalHeight - 0.5) / lineH)) * lineH;
    if (needed > spanSum) {
      out[endR] += needed - spanSum;
    }
  }
  return out;
}

/**
 * Minimum allowed height for resizing a single row `rowIndex`, accounting for both
 * single-row cell content AND any vertically merged cell spanning across `rowIndex`.
 */
export function getMinAllowedRowHeight(
  rowIndex: number,
  currentHeights: readonly number[],
  singleRowMinHeights: readonly number[],
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}> = [],
  lineH: number = A5_LINE_HEIGHT_PX,
): number {
  let minH = Math.max(lineH, singleRowMinHeights[rowIndex] ?? lineH);
  for (const cell of mergedCells) {
    if (cell.rowSpan <= 1) continue;
    const endR = Math.min(currentHeights.length - 1, cell.row + cell.rowSpan - 1);
    if (rowIndex < cell.row || rowIndex > endR) continue;
    let otherSum = 0;
    for (let rr = cell.row; rr <= endR; rr += 1) {
      if (rr !== rowIndex) otherSum += currentHeights[rr] ?? lineH;
    }
    const needed = Math.max(1, Math.ceil((cell.naturalHeight - 0.5) / lineH)) * lineH;
    const reqForRow = Math.max(lineH, needed - otherSum);
    if (reqForRow > minH) minH = reqForRow;
  }
  return Math.max(1, Math.ceil((minH - 0.5) / lineH)) * lineH;
}

/**
 * Resizes a single row height, snapped to multiples of 27px, never smaller than content
 * (including spanning merged cells) and never pushing the table past the page bottom.
 */
export function resizeSingleRowHeight(
  baseHeights: readonly number[],
  singleRowMinHeights: readonly number[],
  rowIndex: number,
  targetHeightPx: number,
  tableY: number,
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}> = [],
  lineH: number = A5_LINE_HEIGHT_PX,
  maxContentH: number = A5_CONTENT_HEIGHT_PX,
): number[] {
  if (rowIndex < 0 || rowIndex >= baseHeights.length) return baseHeights.slice();
  const minH = getMinAllowedRowHeight(
    rowIndex,
    baseHeights,
    singleRowMinHeights,
    mergedCells,
    lineH,
  );
  const otherSum = baseHeights.reduce((sum, h, i) => (i === rowIndex ? sum : sum + h), 0);
  const availForRow = Math.max(
    minH,
    Math.floor((Math.max(0, maxContentH - tableY) - otherSum) / lineH) * lineH,
  );
  const snapped = Math.round(targetHeightPx / lineH) * lineH;
  const nextH = Math.max(minH, Math.min(availForRow, snapped));
  return baseHeights.map((h, i) => (i === rowIndex ? nextH : h));
}

/**
 * Resizes a single column width while respecting minimum column width and page bounds.
 */
export function resizeSingleColumnWidth(
  baseColWidths: readonly number[],
  colIndex: number,
  targetWidthPx: number,
  tableX: number,
  minColW: number = TABLE_MIN_COL_WIDTH_PX,
  maxTableW: number = TABLE_MAX_WIDTH_PX,
  pageW: number = A5_PAGE_WIDTH_PX,
  sidePad: number = TABLE_SIDE_PAD_PX,
): number[] {
  if (colIndex < 0 || colIndex >= baseColWidths.length) return baseColWidths.slice();
  const otherSum = baseColWidths.reduce((sum, w, i) => (i === colIndex ? sum : sum + w), 0);
  const maxColW = Math.max(
    minColW,
    Math.min(maxTableW - otherSum, pageW - sidePad - tableX - otherSum),
  );
  const nextW = Math.max(minColW, Math.min(maxColW, Math.round(targetWidthPx)));
  return baseColWidths.map((w, i) => (i === colIndex ? nextW : w));
}

/**
 * Scales all column widths proportionally to match `targetTotalWidth`, clamping each column
 * to >= TABLE_MIN_COL_WIDTH_PX and keeping the table inside the page margins.
 */
export function scaleTableColumnsProportionally(
  baseColWidths: readonly number[],
  targetTotalWidth: number,
  tableX: number,
  minColW: number = TABLE_MIN_COL_WIDTH_PX,
  maxTableW: number = TABLE_MAX_WIDTH_PX,
  pageW: number = A5_PAGE_WIDTH_PX,
  sidePad: number = TABLE_SIDE_PAD_PX,
): number[] {
  const count = baseColWidths.length;
  if (count === 0) return [];
  const baseSum = baseColWidths.reduce((s, w) => s + w, 0);
  if (baseSum <= 0) return baseColWidths.slice();

  const minTotal = count * minColW;
  const maxAllowed = Math.max(minTotal, Math.min(maxTableW, pageW - sidePad - tableX));
  const clampedTarget = Math.max(minTotal, Math.min(maxAllowed, Math.round(targetTotalWidth)));

  // Iteratively lock columns that hit `minColW` so remaining columns scale strictly proportionally
  const locked = new Array<boolean>(count).fill(false);
  const result = new Array<number>(count).fill(minColW);
  let remainingTarget = clampedTarget;

  while (true) {
    let unlockedBaseSum = 0;
    for (let i = 0; i < count; i += 1) {
      if (!locked[i]) unlockedBaseSum += baseColWidths[i];
    }
    if (unlockedBaseSum <= 0) break;

    let newlyLocked = false;
    for (let i = 0; i < count; i += 1) {
      if (locked[i]) continue;
      const ideal = (baseColWidths[i] / unlockedBaseSum) * remainingTarget;
      if (ideal < minColW) {
        locked[i] = true;
        result[i] = minColW;
        remainingTarget -= minColW;
        newlyLocked = true;
      }
    }
    if (!newlyLocked) {
      const ideals: Array<{idx: number; frac: number}> = [];
      let intSum = 0;
      for (let i = 0; i < count; i += 1) {
        if (locked[i]) continue;
        const exact = (baseColWidths[i] / unlockedBaseSum) * remainingTarget;
        const floored = Math.max(minColW, Math.floor(exact));
        result[i] = floored;
        intSum += floored;
        ideals.push({idx: i, frac: exact - floored});
      }
      let diff = Math.round(remainingTarget) - intSum;
      ideals.sort((a, b) => b.frac - a.frac);
      let cursor = 0;
      while (diff > 0 && ideals.length > 0) {
        result[ideals[cursor % ideals.length].idx] += 1;
        diff -= 1;
        cursor += 1;
      }
      if (diff < 0 && ideals.length > 0) {
        ideals.sort((a, b) => a.frac - b.frac);
        for (let guard = 0; diff < 0 && guard < count * 4; guard += 1) {
          const targetIdx = ideals[guard % ideals.length].idx;
          if (result[targetIdx] > minColW) {
            result[targetIdx] -= 1;
            diff += 1;
          }
        }
      }
      break;
    }
  }

  return result;
}

/**
 * Scales all row heights proportionally to match `targetTotalHeight`.
 * Every row remains a multiple of 27px, never shrinks below its content minimum
 * (including spanning merged cells), and the total height never exceeds the page bottom.
 */
export function scaleTableRowsProportionally(
  baseRowHeights: readonly number[],
  singleRowMinHeights: readonly number[],
  targetTotalHeight: number,
  tableY: number,
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}> = [],
  lineH: number = A5_LINE_HEIGHT_PX,
  maxContentH: number = A5_CONTENT_HEIGHT_PX,
): number[] {
  const count = baseRowHeights.length;
  if (count === 0) return [];
  const baseSum = baseRowHeights.reduce((s, h) => s + h, 0);
  if (baseSum <= 0) return baseRowHeights.slice();

  const floorHeights = enforceMergedCellMinHeights(
    singleRowMinHeights.map((h) => Math.max(lineH, Math.ceil((h - 0.5) / lineH) * lineH)),
    mergedCells,
    lineH,
  );
  const minTotal = floorHeights.reduce((s, h) => s + h, 0);
  const maxAllowed = Math.max(
    minTotal,
    Math.floor(Math.max(0, maxContentH - tableY) / lineH) * lineH,
  );
  const snappedTarget = Math.max(
    minTotal,
    Math.min(maxAllowed, Math.round(targetTotalHeight / lineH) * lineH),
  );

  const scale = snappedTarget / baseSum;
  const exacts = baseRowHeights.map((h, i) => Math.max(floorHeights[i], h * scale));
  const out = exacts.map((e, i) =>
    Math.max(floorHeights[i], Math.round(e / lineH) * lineH),
  );

  let currentTotal = out.reduce((s, h) => s + h, 0);

  // Add 27px steps to rows most below their proportional target
  while (currentTotal < snappedTarget) {
    let bestIdx = -1;
    let bestDeficit = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const deficit = exacts[i] - out[i];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    out[bestIdx] += lineH;
    currentTotal += lineH;
  }

  // Remove 27px steps from rows most above their proportional target (respecting floors & merges)
  while (currentTotal > snappedTarget) {
    let bestIdx = -1;
    let bestSurplus = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const rowFloor = getMinAllowedRowHeight(
        i,
        out,
        singleRowMinHeights,
        mergedCells,
        lineH,
      );
      if (out[i] - lineH < rowFloor) continue;
      const surplus = out[i] - exacts[i];
      if (surplus > bestSurplus) {
        bestSurplus = surplus;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    out[bestIdx] -= lineH;
    currentTotal -= lineH;
  }

  return enforceMergedCellMinHeights(out, mergedCells, lineH);
}

/**
 * Resizes a table from the bottom edge by expanding the last row (and shrinking
 * from the last row upward when dragged up past row minimums).
 * Example: [3, 1, 1, 1] lines dragged down 2 lines => [3, 1, 1, 3] lines.
 */
export function resizeTableRowsFromBottom(
  baseRowHeights: readonly number[],
  singleRowMinHeights: readonly number[],
  targetTotalHeight: number,
  tableY: number,
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}> = [],
  lineH: number = A5_LINE_HEIGHT_PX,
  maxContentH: number = A5_CONTENT_HEIGHT_PX,
): number[] {
  const count = baseRowHeights.length;
  if (count === 0) return [];
  const baseSum = baseRowHeights.reduce((s, h) => s + h, 0);
  if (baseSum <= 0) return baseRowHeights.slice();

  const floorHeights = enforceMergedCellMinHeights(
    singleRowMinHeights.map((h) => Math.max(lineH, Math.ceil((h - 0.5) / lineH) * lineH)),
    mergedCells,
    lineH,
  );
  const minTotal = floorHeights.reduce((s, h) => s + h, 0);
  const maxAllowed = Math.max(
    minTotal,
    Math.floor(Math.max(0, maxContentH - tableY) / lineH) * lineH,
  );
  const snappedTarget = Math.max(
    minTotal,
    Math.min(maxAllowed, Math.round(targetTotalHeight / lineH) * lineH),
  );

  const out = baseRowHeights.map((h) => Math.max(lineH, Math.ceil((h - 1e-6) / lineH) * lineH));
  const currentTotal = out.reduce((s, h) => s + h, 0);
  const delta = snappedTarget - currentTotal;

  if (delta > 0) {
    out[count - 1] += delta;
  } else if (delta < 0) {
    let toRemove = -delta;
    for (let i = count - 1; i >= 0 && toRemove > 0; i -= 1) {
      const rowFloor = getMinAllowedRowHeight(
        i,
        out,
        singleRowMinHeights,
        mergedCells,
        lineH,
      );
      const canRemove = Math.max(0, out[i] - rowFloor);
      const take = Math.min(canRemove, toRemove);
      if (take > 0) {
        out[i] -= take;
        toRemove -= take;
      }
    }
  }

  return enforceMergedCellMinHeights(out, mergedCells, lineH);
}

/**
 * Resizes a table from the top edge while keeping the bottom edge anchored on a ruled line,
 * expanding the first row (and shrinking from the first row downward past minimums).
 */
export function resizeTableRowsFromTop(
  baseRowHeights: readonly number[],
  singleRowMinHeights: readonly number[],
  targetTopY: number,
  anchorBottomY: number,
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}> = [],
  lineH: number = A5_LINE_HEIGHT_PX,
): {y: number; rowHeights: number[]} {
  const count = baseRowHeights.length;
  if (count === 0) return {y: 0, rowHeights: []};

  const snappedBottom = Math.max(lineH, Math.round(anchorBottomY / lineH) * lineH);
  const snappedTop = Math.max(0, Math.round(targetTopY / lineH) * lineH);
  const desiredHeight = Math.max(lineH, snappedBottom - snappedTop);

  const floorHeights = enforceMergedCellMinHeights(
    singleRowMinHeights.map((h) => Math.max(lineH, Math.ceil((h - 0.5) / lineH) * lineH)),
    mergedCells,
    lineH,
  );
  const minTotal = floorHeights.reduce((s, h) => s + h, 0);
  const maxAllowed = Math.max(minTotal, snappedBottom);
  const snappedTarget = Math.max(
    minTotal,
    Math.min(maxAllowed, Math.round(desiredHeight / lineH) * lineH),
  );

  const out = baseRowHeights.map((h) => Math.max(lineH, Math.ceil((h - 1e-6) / lineH) * lineH));
  const currentTotal = out.reduce((s, h) => s + h, 0);
  const delta = snappedTarget - currentTotal;

  if (delta > 0) {
    out[0] += delta;
  } else if (delta < 0) {
    let toRemove = -delta;
    for (let i = 0; i < count && toRemove > 0; i += 1) {
      const rowFloor = getMinAllowedRowHeight(
        i,
        out,
        singleRowMinHeights,
        mergedCells,
        lineH,
      );
      const canRemove = Math.max(0, out[i] - rowFloor);
      const take = Math.min(canRemove, toRemove);
      if (take > 0) {
        out[i] -= take;
        toRemove -= take;
      }
    }
  }

  const rowHeights = enforceMergedCellMinHeights(out, mergedCells, lineH);
  const totalH = rowHeights.reduce((s, h) => s + h, 0);
  const y = Math.max(0, Math.floor((snappedBottom - totalH) / lineH) * lineH);
  return {y, rowHeights};
}

/**
 * Snaps a table's vertical position to an exact ruled line inside [0, maxContentH - tableHeight].
 */
export function snapTableYToLine(
  targetY: number,
  tableHeightPx: number,
  lineH: number = A5_LINE_HEIGHT_PX,
  maxContentH: number = A5_CONTENT_HEIGHT_PX,
): number {
  const safeTableH = Math.max(lineH, Math.ceil((tableHeightPx - 1e-6) / lineH) * lineH);
  const maxY = Math.max(0, Math.floor((maxContentH - safeTableH) / lineH) * lineH);
  const snapped = Math.round(targetY / lineH) * lineH;
  return Math.max(0, Math.min(maxY, snapped));
}

/**
 * Computes the live dragged position of a table:
 * `x` stays inside page side pads; `y` jumps immediately to exact ruled lines during drag.
 */
export function computeMoveTablePosition(
  rawX: number,
  rawY: number,
  tableWidthPx: number,
  tableHeightPx: number,
  lineH: number = A5_LINE_HEIGHT_PX,
  maxContentH: number = A5_CONTENT_HEIGHT_PX,
  pageW: number = A5_PAGE_WIDTH_PX,
  sidePad: number = TABLE_SIDE_PAD_PX,
): {x: number; y: number} {
  const maxX = Math.max(sidePad, pageW - sidePad - tableWidthPx);
  const x = Math.max(sidePad, Math.min(maxX, Math.round(rawX)));
  const y = snapTableYToLine(rawY, tableHeightPx, lineH, maxContentH);
  return {x, y};
}

/**
 * Scales all column widths proportionally while keeping the RIGHT edge anchored at `anchorRightX`.
 * Clamps `x >= sidePad` and keeps every column `>= minColW`.
 */
export function resizeTableColumnsFromLeft(
  baseColWidths: readonly number[],
  targetLeftX: number,
  anchorRightX: number,
  minColW: number = TABLE_MIN_COL_WIDTH_PX,
  maxTableW: number = TABLE_MAX_WIDTH_PX,
  sidePad: number = TABLE_SIDE_PAD_PX,
): {x: number; colWidths: number[]} {
  const count = baseColWidths.length;
  if (count === 0) return {x: sidePad, colWidths: []};
  const minTotal = count * minColW;
  const maxFromRight = Math.max(minTotal, Math.min(maxTableW, anchorRightX - sidePad));
  const clampedTargetW = Math.max(
    minTotal,
    Math.min(maxFromRight, Math.round(anchorRightX - targetLeftX)),
  );
  const colWidths = scaleTableColumnsProportionally(
    baseColWidths,
    clampedTargetW,
    Math.max(sidePad, anchorRightX - clampedTargetW),
    minColW,
    maxTableW,
    anchorRightX + sidePad,
    sidePad,
  );
  const actualTotalW = colWidths.reduce((s, w) => s + w, 0);
  const x = Math.max(sidePad, Math.round(anchorRightX - actualTotalW));
  return {x, colWidths};
}

/**
 * Scales all row heights proportionally in exact 27px multiples while keeping the BOTTOM edge
 * anchored at `anchorBottomY`. `y` always snaps to an exact ruled line >= 0.
 */
export function scaleTableRowsFromTop(
  baseRowHeights: readonly number[],
  singleRowMinHeights: readonly number[],
  targetTopY: number,
  anchorBottomY: number,
  mergedCells: ReadonlyArray<{row: number; rowSpan: number; naturalHeight: number}> = [],
  lineH: number = A5_LINE_HEIGHT_PX,
): {y: number; rowHeights: number[]} {
  const snappedBottom = Math.max(lineH, Math.round(anchorBottomY / lineH) * lineH);
  const snappedTop = Math.max(0, Math.round(targetTopY / lineH) * lineH);
  const desiredHeight = Math.max(lineH, snappedBottom - snappedTop);
  const rowHeights = scaleTableRowsProportionally(
    baseRowHeights,
    singleRowMinHeights,
    desiredHeight,
    0,
    mergedCells,
    lineH,
    snappedBottom,
  );
  const totalH = rowHeights.reduce((s, h) => s + h, 0);
  const y = Math.max(0, Math.floor((snappedBottom - totalH) / lineH) * lineH);
  return {y, rowHeights};
}

/**
 * Computes non-overlapping horizontal divider segments for the bottom edge of row `rowIndex`,
 * automatically skipping columns that are spanned through by a vertically merged cell.
 */
export function getRowDividerSegments(
  table: NotebookPageTable,
  rowIndex: number,
  colLefts: readonly number[],
  colWidths: readonly number[],
): Array<{left: number; width: number}> {
  if (rowIndex < 0 || rowIndex >= table.rows.length - 1) return [];
  const colCount = colWidths.length;
  const blocked = new Array<boolean>(colCount).fill(false);

  for (let r = 0; r <= rowIndex; r += 1) {
    const row = table.rows[r];
    if (!row) continue;
    for (let c = 0; c < colCount; c += 1) {
      const cell = row[c];
      if (!cell || cell.mergedInto) continue;
      const {rowSpan, colSpan} = getCellSpan(cell);
      if (r + rowSpan - 1 > rowIndex) {
        const cEnd = Math.min(colCount - 1, c + colSpan - 1);
        for (let cc = c; cc <= cEnd; cc += 1) blocked[cc] = true;
      }
    }
  }

  const segments: Array<{left: number; width: number}> = [];
  let start = -1;
  for (let c = 0; c < colCount; c += 1) {
    if (!blocked[c]) {
      if (start === -1) start = c;
    } else if (start !== -1) {
      const left = colLefts[start] ?? 0;
      let width = 0;
      for (let k = start; k < c; k += 1) width += colWidths[k] ?? 0;
      if (width > 0) segments.push({left, width});
      start = -1;
    }
  }
  if (start !== -1) {
    const left = colLefts[start] ?? 0;
    let width = 0;
    for (let k = start; k < colCount; k += 1) width += colWidths[k] ?? 0;
    if (width > 0) segments.push({left, width});
  }
  return segments;
}

/**
 * Computes non-overlapping vertical divider segments for the right edge of column `colIndex`,
 * automatically skipping rows that are spanned through by a horizontally merged cell.
 */
export function getColDividerSegments(
  table: NotebookPageTable,
  colIndex: number,
  rowTops: readonly number[],
  rowHeights: readonly number[],
): Array<{top: number; height: number}> {
  if (colIndex < 0 || colIndex >= table.colWidths.length - 1) return [];
  const rowCount = rowHeights.length;
  const blocked = new Array<boolean>(rowCount).fill(false);

  for (let r = 0; r < rowCount; r += 1) {
    const row = table.rows[r];
    if (!row) continue;
    for (let c = 0; c <= colIndex; c += 1) {
      const cell = row[c];
      if (!cell || cell.mergedInto) continue;
      const {rowSpan, colSpan} = getCellSpan(cell);
      if (c + colSpan - 1 > colIndex) {
        const rEnd = Math.min(rowCount - 1, r + rowSpan - 1);
        for (let rr = r; rr <= rEnd; rr += 1) blocked[rr] = true;
      }
    }
  }

  const segments: Array<{top: number; height: number}> = [];
  let start = -1;
  for (let r = 0; r < rowCount; r += 1) {
    if (!blocked[r]) {
      if (start === -1) start = r;
    } else if (start !== -1) {
      const top = rowTops[start] ?? 0;
      let height = 0;
      for (let k = start; k < r; k += 1) height += rowHeights[k] ?? 0;
      if (height > 0) segments.push({top, height});
      start = -1;
    }
  }
  if (start !== -1) {
    const top = rowTops[start] ?? 0;
    let height = 0;
    for (let k = start; k < rowCount; k += 1) height += rowHeights[k] ?? 0;
    if (height > 0) segments.push({top, height});
  }
  return segments;
}

/**
 * Converts pixel row heights into positive integer ruled-line counts (rounding UP any odd value).
 */
export function heightsPxToRowLines(
  heights: readonly number[],
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] {
  return heights.map((h) => {
    if (!Number.isFinite(h) || h <= 0) return 1;
    return Math.max(1, Math.ceil((h - 1e-6) / lineH));
  });
}

/**
 * Returns undefined when every row height is 1 line so `.ntb` stays compact.
 * Otherwise returns positive integer line counts (1, 2, 3...).
 */
export function normalizeRowLinesForStorage(
  heightsOrLines: readonly number[] | undefined,
  options?: {isLines?: boolean; lineH?: number},
): number[] | undefined {
  if (!heightsOrLines || heightsOrLines.length === 0) return undefined;
  const lineH = options?.lineH ?? A5_LINE_HEIGHT_PX;
  const lines = options?.isLines
    ? heightsOrLines.map((n) => (Number.isFinite(n) && n > 0 ? Math.max(1, Math.ceil(n - 1e-6)) : 1))
    : heightsPxToRowLines(heightsOrLines, lineH);
  return lines.some((n) => n !== 1) ? lines : undefined;
}

/**
 * Returns undefined when every row height matches the default 27px so `.ntb` stays compact.
 */
export function normalizeRowHeightsForStorage(
  heights: readonly number[] | undefined,
  lineH: number = A5_LINE_HEIGHT_PX,
): number[] | undefined {
  if (!heights || heights.length === 0) return undefined;
  return heights.some((h) => h !== lineH) ? heights.slice() : undefined;
}

/**
 * Computes relative luminance of a hex/rgb color to pick readable foreground ink
 * for explicitly colored table cells in both light and dark modes.
 */
export function getReadableCellInkColor(bgColor: string | undefined): string | undefined {
  if (!bgColor) return undefined;
  const trimmed = bgColor.trim();
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 1;

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      r = Number.parseInt(hex[0] + hex[0], 16);
      g = Number.parseInt(hex[1] + hex[1], 16);
      b = Number.parseInt(hex[2] + hex[2], 16);
    } else if (hex.length === 6 || hex.length === 8) {
      r = Number.parseInt(hex.slice(0, 2), 16);
      g = Number.parseInt(hex.slice(2, 4), 16);
      b = Number.parseInt(hex.slice(4, 6), 16);
      if (hex.length === 8) a = Number.parseInt(hex.slice(6, 8), 16) / 255;
    } else {
      return undefined;
    }
  } else {
    const m = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (!m) return undefined;
    r = Number.parseInt(m[1], 10);
    g = Number.parseInt(m[2], 10);
    b = Number.parseInt(m[3], 10);
    if (m[4] !== undefined) a = Number.parseFloat(m[4]);
  }

  if (a < 0.35) return undefined;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum >= 0.55 ? '#1f242b' : '#f1f5f9';
}

export const TABLE_CELL_BG_SWATCHES: Array<{label: string; color: string | null}> = [
  {label: 'Không màu', color: null},
  {label: 'Xanh nhạt', color: '#E0F2FE'},
  {label: 'Vàng nhạt', color: '#FEF3C7'},
  {label: 'Xanh lá nhạt', color: '#DCFCE7'},
  {label: 'Hồng nhạt', color: '#FCE7F3'},
  {label: 'Tím nhạt', color: '#EDE9FE'},
  {label: 'Cam nhạt', color: '#FFEDD5'},
  {label: 'Xám nhạt', color: '#F1F5F9'},
  {label: 'Xanh đậm', color: '#1E3A5F'},
  {label: 'Xám đậm', color: '#334155'},
];

export const TABLE_BORDER_COLOR_SWATCHES: Array<{label: string; color: string}> = [
  {label: 'Xanh xám', color: '#7a8fa6'},
  {label: 'Đen xám', color: '#334155'},
  {label: 'Xanh dương', color: '#1e3a5f'},
  {label: 'Đỏ đất', color: '#b91c1c'},
  {label: 'Xanh lá', color: '#15803d'},
  {label: 'Xám nhạt', color: '#cbd5e1'},
];

function makeTextCell(
  text: string,
  extra?: Partial<Omit<NotebookPageTableCell, 'id' | 'content'>>,
): NotebookPageTableCell {
  return {
    id: createTableCellId(),
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          ...(text ? {content: [{type: 'text', text}]} : {}),
        },
      ],
    },
    ...extra,
  };
}

export interface TableTemplateDef {
  id: string;
  label: string;
  description: string;
  build: () => NotebookPageTable;
}

function centerXForWidths(colWidths: number[]): number {
  const totalW = colWidths.reduce((s, w) => s + w, 0);
  return Math.max(
    TABLE_SIDE_PAD_PX,
    Math.min(
      A5_PAGE_WIDTH_PX - TABLE_SIDE_PAD_PX - totalW,
      Math.round((A5_PAGE_WIDTH_PX - totalW) / 2),
    ),
  );
}

export const TABLE_TEMPLATES: TableTemplateDef[] = [
  {
    id: 'header-standard',
    label: 'Bảng có tiêu đề',
    description: '3 cột × 4 hàng, hàng đầu in đậm có nền nhẹ',
    build: () => {
      const colWidths = [160, 180, 180];
      return {
        id: createTableId(),
        x: centerXForWidths(colWidths),
        y: A5_LINE_HEIGHT_PX * 2,
        colWidths,
        headerRow: true,
        borderColor: '#7a8fa6',
        rows: [
          [
            makeTextCell('Hạng mục', {bgColor: '#E0F2FE', textAlign: 'center'}),
            makeTextCell('Nội dung', {bgColor: '#E0F2FE', textAlign: 'center'}),
            makeTextCell('Ghi chú', {bgColor: '#E0F2FE', textAlign: 'center'}),
          ],
          [makeTextCell(''), makeTextCell(''), makeTextCell('')],
          [makeTextCell(''), makeTextCell(''), makeTextCell('')],
          [makeTextCell(''), makeTextCell(''), makeTextCell('')],
        ],
      };
    },
  },
  {
    id: 'comparison',
    label: 'Bảng so sánh 2 cột',
    description: 'So sánh ưu / nhược điểm hoặc khái niệm A và B',
    build: () => {
      const colWidths = [120, 200, 200];
      return {
        id: createTableId(),
        x: centerXForWidths(colWidths),
        y: A5_LINE_HEIGHT_PX * 2,
        colWidths,
        headerRow: true,
        rows: [
          [
            makeTextCell('Tiêu chí', {bgColor: '#F1F5F9', textAlign: 'center'}),
            makeTextCell('Ưu điểm', {bgColor: '#DCFCE7', textAlign: 'center'}),
            makeTextCell('Hạn chế', {bgColor: '#FCE7F3', textAlign: 'center'}),
          ],
          [makeTextCell(''), makeTextCell(''), makeTextCell('')],
          [makeTextCell(''), makeTextCell(''), makeTextCell('')],
          [makeTextCell(''), makeTextCell(''), makeTextCell('')],
        ],
      };
    },
  },
  {
    id: 'todo',
    label: 'Danh sách công việc',
    description: 'Theo dõi việc cần làm, hạn và trạng thái',
    build: () => {
      const colWidths = [240, 120, 120];
      return {
        id: createTableId(),
        x: centerXForWidths(colWidths),
        y: A5_LINE_HEIGHT_PX * 2,
        colWidths,
        headerRow: true,
        rows: [
          [
            makeTextCell('Việc cần làm', {bgColor: '#FEF3C7'}),
            makeTextCell('Hạn', {bgColor: '#FEF3C7', textAlign: 'center'}),
            makeTextCell('Trạng thái', {bgColor: '#FEF3C7', textAlign: 'center'}),
          ],
          [makeTextCell(''), makeTextCell('', {textAlign: 'center'}), makeTextCell('', {textAlign: 'center'})],
          [makeTextCell(''), makeTextCell('', {textAlign: 'center'}), makeTextCell('', {textAlign: 'center'})],
          [makeTextCell(''), makeTextCell('', {textAlign: 'center'}), makeTextCell('', {textAlign: 'center'})],
        ],
      };
    },
  },
  {
    id: 'schedule',
    label: 'Lịch trình / Thời khóa biểu',
    description: 'Có ô tiêu đề gộp ở hàng trên cùng',
    build: () => {
      const colWidths = [88, 112, 112, 112, 112];
      const titleId = createTableCellId();
      return {
        id: createTableId(),
        x: centerXForWidths(colWidths),
        y: A5_LINE_HEIGHT_PX * 2,
        colWidths,
        headerRow: true,
        rows: [
          [
            {
              id: titleId,
              colSpan: 5,
              bgColor: '#1E3A5F',
              textAlign: 'center',
              verticalAlign: 'middle',
              content: {
                type: 'doc',
                content: [{type: 'paragraph', content: [{type: 'text', text: 'LỊCH HỌC TUẦN'}]}],
              },
            },
            {id: createTableCellId(), content: createEmptyContent(), mergedInto: titleId},
            {id: createTableCellId(), content: createEmptyContent(), mergedInto: titleId},
            {id: createTableCellId(), content: createEmptyContent(), mergedInto: titleId},
            {id: createTableCellId(), content: createEmptyContent(), mergedInto: titleId},
          ],
          [
            makeTextCell('Buổi', {bgColor: '#F1F5F9', textAlign: 'center'}),
            makeTextCell('Thứ 2', {bgColor: '#E0F2FE', textAlign: 'center'}),
            makeTextCell('Thứ 3', {bgColor: '#E0F2FE', textAlign: 'center'}),
            makeTextCell('Thứ 4', {bgColor: '#E0F2FE', textAlign: 'center'}),
            makeTextCell('Thứ 5', {bgColor: '#E0F2FE', textAlign: 'center'}),
          ],
          [makeTextCell('Sáng', {textAlign: 'center'}), makeTextCell(''), makeTextCell(''), makeTextCell(''), makeTextCell('')],
          [makeTextCell('Chiều', {textAlign: 'center'}), makeTextCell(''), makeTextCell(''), makeTextCell(''), makeTextCell('')],
        ],
      };
    },
  },
];
