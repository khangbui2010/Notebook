import type {JSONContent} from '@tiptap/react';
import {describe, expect, it} from 'vitest';
import {
  packNotebookToNtb,
  unpackNotebookFromNtb,
} from '../src/services/fileFormat/ntbCodec';
import {
  createNewNotebook,
  createNewTable,
  createTableCellId,
  TABLE_MIN_COL_WIDTH_PX,
  type NotebookPageTable,
} from '../src/types/notebook';
import {
  applyCellStyleToRect,
  canMergeRect,
  canSplitCell,
  distributeTableColWidths,
  expandSelectionToMerges,
  findAnchorCoord,
  mergeTableCells,
  normalizeTableMerges,
  splitTableCell,
  TABLE_TEMPLATES,
  updateTableStyleOptions,
} from '../src/utils/tableOps';

function setText(table: NotebookPageTable, r: number, c: number, text: string): void {
  table.rows[r][c].content = {
    type: 'doc',
    content: [{type: 'paragraph', content: [{type: 'text', text}]}],
  };
}

function getAllText(content: JSONContent | undefined): string {
  const blocks = Array.isArray(content?.content) ? content.content : [];
  return blocks
    .map((b) =>
      Array.isArray(b.content)
        ? b.content.map((n) => (typeof n.text === 'string' ? n.text : '')).join('')
        : '',
    )
    .filter(Boolean)
    .join('\n');
}

describe('tableOps: merge, split, styling, and normalization', () => {
  it('merges a rectangular selection and preserves non-empty text from all covered cells', () => {
    const tbl = createNewTable(3, 3);
    setText(tbl, 0, 0, 'A1');
    setText(tbl, 0, 1, 'B1');
    setText(tbl, 1, 0, 'A2');
    setText(tbl, 1, 1, 'B2');
    setText(tbl, 2, 2, 'C3');

    expect(canMergeRect(tbl, {r1: 0, c1: 0, r2: 1, c2: 1})).toBe(true);
    const merged = mergeTableCells(tbl, {r1: 0, c1: 0, r2: 1, c2: 1});
    expect(merged).not.toBeNull();
    const res = merged!.table;

    const anchor = res.rows[0][0];
    expect(anchor.colSpan).toBe(2);
    expect(anchor.rowSpan).toBe(2);
    expect(anchor.mergedInto).toBeUndefined();
    expect(getAllText(anchor.content)).toBe('A1\nB1\nA2\nB2');

    expect(res.rows[0][1].mergedInto).toBe(anchor.id);
    expect(res.rows[1][0].mergedInto).toBe(anchor.id);
    expect(res.rows[1][1].mergedInto).toBe(anchor.id);
    expect(getAllText(res.rows[2][2].content)).toBe('C3');
  });

  it('expands a selection so it never cuts halfway through an existing merged cell', () => {
    const tbl = createNewTable(3, 3);
    const m = mergeTableCells(tbl, {r1: 0, c1: 0, r2: 1, c2: 1})!.table;

    const expanded = expandSelectionToMerges(m, {r1: 1, c1: 1, r2: 1, c2: 2});
    expect(expanded).toEqual({r1: 0, c1: 0, r2: 1, c2: 2});

    const anchorCoord = findAnchorCoord(m, 1, 1);
    expect(anchorCoord).toEqual({row: 0, col: 0});
  });

  it('splits a merged cell back into individual 1x1 cells keeping anchor content and style', () => {
    const tbl = createNewTable(2, 3);
    setText(tbl, 0, 0, 'Tiêu đề');
    const styled = applyCellStyleToRect(tbl, {r1: 0, c1: 0, r2: 0, c2: 0}, {
      bgColor: '#E0F2FE',
      textAlign: 'center',
      verticalAlign: 'middle',
    });
    const merged = mergeTableCells(styled, {r1: 0, c1: 0, r2: 1, c2: 1})!.table;
    expect(canSplitCell(merged, {row: 1, col: 1})).toBe(true);
    expect(canSplitCell(merged, {row: 0, col: 2})).toBe(false);

    const split = splitTableCell(merged, {row: 1, col: 1});
    expect(split).not.toBeNull();
    expect(split!.rows[0][0].colSpan).toBeUndefined();
    expect(split!.rows[0][0].rowSpan).toBeUndefined();
    expect(split!.rows[0][0].bgColor).toBe('#E0F2FE');
    expect(getAllText(split!.rows[0][0].content)).toBe('Tiêu đề');
    expect(split!.rows[0][1].mergedInto).toBeUndefined();
    expect(split!.rows[1][0].mergedInto).toBeUndefined();
    expect(split!.rows[1][1].mergedInto).toBeUndefined();
  });

  it('repairs out-of-bounds and overlapping spans with normalizeTableMerges', () => {
    const tbl = createNewTable(2, 2);
    tbl.rows[0][0].colSpan = 5;
    tbl.rows[0][0].rowSpan = 5;
    tbl.rows[1][1].colSpan = 3;
    tbl.rows[1][1].mergedInto = 'non-existent-anchor';

    const repaired = normalizeTableMerges(tbl);
    expect(repaired.rows[0][0].colSpan).toBe(2);
    expect(repaired.rows[0][0].rowSpan).toBe(2);
    expect(repaired.rows[0][1].mergedInto).toBe(repaired.rows[0][0].id);
    expect(repaired.rows[1][0].mergedInto).toBe(repaired.rows[0][0].id);
    expect(repaired.rows[1][1].mergedInto).toBe(repaired.rows[0][0].id);
    expect(repaired.rows[1][1].colSpan).toBeUndefined();
  });

  it('distributes column widths evenly with exact integer sum and minimum width', () => {
    const tbl = createNewTable(2, 3);
    tbl.colWidths = [80, 220, 100];
    const even = distributeTableColWidths(tbl);
    expect(even.length).toBe(3);
    expect(even.reduce((s, w) => s + w, 0)).toBe(400);
    expect(Math.max(...even) - Math.min(...even)).toBeLessThanOrEqual(1);
    expect(even.every((w) => w >= TABLE_MIN_COL_WIDTH_PX)).toBe(true);
  });

  it('applies cell formatting and table border/header options cleanly', () => {
    const tbl = createNewTable(2, 2);
    const withCells = applyCellStyleToRect(tbl, {r1: 0, c1: 0, r2: 0, c2: 1}, {
      bgColor: '#FEF3C7',
      textAlign: 'center',
      verticalAlign: 'bottom',
    });
    expect(withCells.rows[0][0].bgColor).toBe('#FEF3C7');
    expect(withCells.rows[0][1].textAlign).toBe('center');
    expect(withCells.rows[0][1].verticalAlign).toBe('bottom');
    expect(withCells.rows[1][0].bgColor).toBeUndefined();

    const withTableOpts = updateTableStyleOptions(withCells, {
      headerRow: true,
      borderStyle: 'outer',
      borderColor: '#1e3a5f',
      borderWidth: 3,
    });
    expect(withTableOpts.headerRow).toBe(true);
    expect(withTableOpts.borderStyle).toBe('outer');
    expect(withTableOpts.borderColor).toBe('#1e3a5f');
    expect(withTableOpts.borderWidth).toBe(3);
  });

  it('provides valid built-in table templates', () => {
    expect(TABLE_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const tpl of TABLE_TEMPLATES) {
      const built = tpl.build();
      expect(built.rows.length).toBeGreaterThanOrEqual(2);
      expect(built.colWidths.length).toBeGreaterThanOrEqual(2);
      for (const row of built.rows) {
        expect(row.length).toBe(built.colWidths.length);
      }
      const normalized = normalizeTableMerges(built);
      expect(normalized.rows.length).toBe(built.rows.length);
    }
  });

  it('round-trips merged & styled tables through .ntb format and keeps legacy tables intact', async () => {
    const doc = createNewNotebook('Bảng kiểm thử', '#2E6288');
    const tbl = createNewTable(2, 3);
    setText(tbl, 0, 0, 'Gộp 2 cột');
    const styled = updateTableStyleOptions(
      applyCellStyleToRect(tbl, {r1: 0, c1: 0, r2: 0, c2: 1}, {
        bgColor: '#DCFCE7',
        textAlign: 'right',
        verticalAlign: 'middle',
      }),
      {headerRow: true, borderStyle: 'outer', borderColor: '#334155', borderWidth: 2},
    );
    const merged = mergeTableCells(styled, {r1: 0, c1: 0, r2: 0, c2: 1})!.table;

    const legacyTable: NotebookPageTable = {
      id: 'legacy-tbl',
      x: 20,
      y: 270,
      colWidths: [100, 100],
      rows: [
        [
          {
            id: createTableCellId(),
            content: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: 'Cũ'}]}]},
          },
          {id: createTableCellId(), content: {type: 'doc', content: [{type: 'paragraph'}]}},
        ],
      ],
    };

    doc.pages[0].tables = [merged, legacyTable];

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);

    const rtMerged = unpacked.document.pages[0].tables![0];
    expect(rtMerged.headerRow).toBe(true);
    expect(rtMerged.borderStyle).toBe('outer');
    expect(rtMerged.borderColor).toBe('#334155');
    expect(rtMerged.borderWidth).toBe(2);
    expect(rtMerged.rows[0][0].colSpan).toBe(2);
    expect(rtMerged.rows[0][0].bgColor).toBe('#DCFCE7');
    expect(rtMerged.rows[0][0].textAlign).toBe('right');
    expect(rtMerged.rows[0][0].verticalAlign).toBe('middle');
    expect(rtMerged.rows[0][1].mergedInto).toBe(rtMerged.rows[0][0].id);

    const rtLegacy = unpacked.document.pages[0].tables![1];
    expect(rtLegacy.headerRow).toBeUndefined();
    expect(rtLegacy.borderStyle).toBeUndefined();
    expect(getAllText(rtLegacy.rows[0][0].content)).toBe('Cũ');
  });
});
