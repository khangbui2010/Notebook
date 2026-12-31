import type {JSONContent} from '@tiptap/react';
import {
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
