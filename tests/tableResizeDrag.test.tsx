import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {PageTableLayer} from '../src/components/editor/PageTableLayer';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createEmptyCell,
  type NotebookPageTable,
} from '../src/types/notebook';

function dispatchPointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  clientX: number,
  clientY: number,
) {
  const evt = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX,
    clientY,
  });
  Object.defineProperty(evt, 'pointerId', {value: 1});
  Object.defineProperty(evt, 'pointerType', {value: 'mouse'});
  target.dispatchEvent(evt);
}

function makeInteractiveTable(overrides?: Partial<NotebookPageTable>): NotebookPageTable {
  return {
    id: 'tbl-drag',
    x: 80,
    y: 108, // 4 lines down
    colWidths: [120, 140, 120], // total = 380
    rowLines: [2, 1, 2], // total = 5 lines = 135px
    rows: [
      [createEmptyCell(), createEmptyCell(), createEmptyCell()],
      [createEmptyCell(), createEmptyCell(), createEmptyCell()],
      [createEmptyCell(), createEmptyCell(), createEmptyCell()],
    ],
    ...overrides,
  };
}

function assertAllRowsAreExactMultiplesOf27(container: HTMLElement) {
  const tableWrap = container.querySelector('.ntb-table-wrap') as HTMLElement;
  expect(tableWrap).not.toBeNull();
  const topPx = Number.parseFloat(tableWrap.style.top);
  expect(topPx % A5_LINE_HEIGHT_PX).toBe(0);
  expect(topPx).toBeGreaterThanOrEqual(0);

  const grid = container.querySelector('.ntb-table-grid') as HTMLElement;
  expect(grid).not.toBeNull();
  const gridHeight = Number.parseFloat(grid.style.height);
  expect(gridHeight % A5_LINE_HEIGHT_PX).toBe(0);
  expect(topPx + gridHeight).toBeLessThanOrEqual(A5_CONTENT_HEIGHT_PX);

  const cells = Array.from(container.querySelectorAll('.ntb-table-cell')) as HTMLElement[];
  expect(cells.length).toBeGreaterThan(0);
  let row0Sum = 0;
  for (const cell of cells) {
    const h = Number.parseFloat(cell.style.height);
    const t = Number.parseFloat(cell.style.top);
    expect(h).toBeGreaterThanOrEqual(A5_LINE_HEIGHT_PX);
    expect(h % A5_LINE_HEIGHT_PX).toBe(0);
    expect(t % A5_LINE_HEIGHT_PX).toBe(0);
    if (cell.getAttribute('data-cell-coord')?.endsWith(':0')) {
      row0Sum += h;
    }
  }
  expect(row0Sum).toBe(gridHeight);
}

describe('PageTableLayer interactive drag resizing', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function renderLayer(initialTable: NotebookPageTable) {
    const onUpdateTableGeometry = vi.fn();
    const current = {table: initialTable};

    const mount = (tbl: NotebookPageTable) => {
      act(() => {
        root.render(
          <PageTableLayer
            tables={[tbl]}
            pageId="page-1"
            pageIndex={0}
            syncNonce={0}
            activeCell={null}
            selectedTable={{pageId: 'page-1', tableId: tbl.id}}
            revealedIds={new Set()}
            searchQuery=""
            activeSearchMatch={null}
            presetMarksRef={{current: null}}
            onActivateCellEditor={vi.fn()}
            onFocusCell={vi.fn()}
            onSelectTable={vi.fn()}
            onUpdateTableGeometry={(pageId, tableId, next) => {
              onUpdateTableGeometry(pageId, tableId, next);
              current.table = {
                ...current.table,
                x: next.x,
                y: next.y,
                colWidths: next.colWidths,
                ...(next.rowLines ? {rowLines: next.rowLines} : {}),
                ...( 'rowLines' in next && !next.rowLines ? {rowLines: undefined} : {}),
              };
              mount(current.table);
            }}
            onUpdateCellContent={vi.fn()}
            onInsertRow={vi.fn()}
            onInsertCol={vi.fn()}
            onDeleteRow={vi.fn()}
            onDeleteCol={vi.fn()}
            onDeleteTable={vi.fn()}
            onTabAppendRow={vi.fn()}
            onToggleRedactionId={vi.fn()}
            onSelectionTick={vi.fn()}
            onToast={vi.fn()}
          />,
        );
      });
    };

    mount(initialTable);

    const layerEl = host.firstElementChild as HTMLElement;
    vi.spyOn(layerEl, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: A5_PAGE_WIDTH_PX,
      bottom: A5_CONTENT_HEIGHT_PX,
      width: A5_PAGE_WIDTH_PX,
      height: A5_CONTENT_HEIGHT_PX,
      toJSON: () => ({}),
    });

    return {onUpdateTableGeometry, getTable: () => current.table};
  }

  it('has no tooltips or Microsoft Word references on any resize handle', () => {
    renderLayer(makeInteractiveTable());
    const handles = Array.from(host.querySelectorAll('[data-resize-handle]'));
    expect(handles.length).toBeGreaterThanOrEqual(8);
    for (const handle of handles) {
      expect(handle.hasAttribute('title')).toBe(false);
      expect(handle.textContent?.trim()).toBe('');
    }
    expect(host.innerHTML.toLowerCase()).not.toContain('microsoft');
    expect(host.innerHTML.toLowerCase()).not.toContain('word');
  });

  it('keeps every row an exact multiple of 27px during and after every drag operation', () => {
    const {onUpdateTableGeometry, getTable} = renderLayer(makeInteractiveTable());

    const handlesToDrag: Array<{selector: string; start: [number, number]; moves: Array<[number, number]>}> = [
      {selector: '[data-resize-handle="row-0"]', start: [150, 162], moves: [[150, 175], [150, 200], [150, 220]]},
      {selector: '[data-resize-handle="row-1"]', start: [150, 240], moves: [[150, 255], [150, 285]]},
      {selector: '[data-resize-handle="col-0"]', start: [200, 140], moves: [[243, 140], [218, 140]]},
      {selector: '[data-resize-handle="edge-bottom"]', start: [200, 300], moves: [[200, 340], [200, 392], [200, 360]]},
      {selector: '[data-resize-handle="edge-top"]', start: [200, 108], moves: [[200, 91], [200, 60], [200, 20]]},
      {selector: '[data-resize-handle="edge-right"]', start: [460, 180], moves: [[510, 180], [590, 180]]},
      {selector: '[data-resize-handle="edge-left"]', start: [80, 180], moves: [[45, 180], [12, 180]]},
      {selector: '[data-resize-handle="edge-corner"]', start: [460, 300], moves: [[490, 355], [430, 315]]},
      {selector: '[data-resize-handle="edge-nw"]', start: [80, 108], moves: [[50, 75], [90, 130]]},
      {selector: '[data-resize-handle="edge-ne"]', start: [460, 108], moves: [[500, 65], [440, 120]]},
      {selector: '[data-resize-handle="edge-sw"]', start: [80, 300], moves: [[40, 345], [70, 290]]},
    ];

    for (const op of handlesToDrag) {
      const el = host.querySelector(op.selector) as HTMLElement | null;
      expect(el).not.toBeNull();
      act(() => {
        dispatchPointer(el!, 'pointerdown', op.start[0], op.start[1]);
      });
      for (const [mx, my] of op.moves) {
        act(() => {
          dispatchPointer(window, 'pointermove', mx, my);
        });
        // Every row MUST be an exact multiple of 27px live DURING drag
        assertAllRowsAreExactMultiplesOf27(host);
      }
      act(() => {
        dispatchPointer(window, 'pointerup', op.moves[op.moves.length - 1][0], op.moves[op.moves.length - 1][1]);
      });
      // Every row MUST be an exact multiple of 27px AFTER release
      assertAllRowsAreExactMultiplesOf27(host);

      const saved = getTable();
      expect(saved.y % A5_LINE_HEIGHT_PX).toBe(0);
      expect(saved.rowHeights).toBeUndefined();
      if (saved.rowLines) {
        for (const n of saved.rowLines) {
          expect(Number.isInteger(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(1);
        }
      }
    }

    // Moving the table snaps immediately to ruled lines during drag
    const moveHandle = host.querySelector('.ntb-table-drag-handle') as HTMLElement;
    expect(moveHandle).not.toBeNull();
    const startY = getTable().y;
    act(() => {
      dispatchPointer(moveHandle, 'pointerdown', 100, startY);
    });
    for (const delta of [7, 15, 29, 44, -18, -33]) {
      act(() => {
        dispatchPointer(window, 'pointermove', 120, startY + delta);
      });
      assertAllRowsAreExactMultiplesOf27(host);
    }
    act(() => {
      dispatchPointer(window, 'pointerup', 120, startY + 44);
    });
    assertAllRowsAreExactMultiplesOf27(host);
    expect(onUpdateTableGeometry).toHaveBeenCalled();
  });

  it('preserves rowLines [1, 3, 2] for empty cells without shrinking back to 1 line across remount/rerender', () => {
    const tbl = makeInteractiveTable({
      rowLines: [1, 3, 2],
      y: 81,
    });
    renderLayer(tbl);
    assertAllRowsAreExactMultiplesOf27(host);

    const grid = host.querySelector('.ntb-table-grid') as HTMLElement;
    expect(Number.parseFloat(grid.style.height)).toBe(6 * A5_LINE_HEIGHT_PX);

    const r0 = host.querySelector('[data-cell-coord="0:0"]') as HTMLElement;
    const r1 = host.querySelector('[data-cell-coord="1:0"]') as HTMLElement;
    const r2 = host.querySelector('[data-cell-coord="2:0"]') as HTMLElement;
    expect(Number.parseFloat(r0.style.height)).toBe(1 * A5_LINE_HEIGHT_PX);
    expect(Number.parseFloat(r1.style.height)).toBe(3 * A5_LINE_HEIGHT_PX);
    expect(Number.parseFloat(r2.style.height)).toBe(2 * A5_LINE_HEIGHT_PX);

    // Simulate switching away and back (unmount + remount with same table data)
    act(() => root.unmount());
    root = createRoot(host);
    renderLayer(tbl);

    const r0After = host.querySelector('[data-cell-coord="0:0"]') as HTMLElement;
    const r1After = host.querySelector('[data-cell-coord="1:0"]') as HTMLElement;
    const r2After = host.querySelector('[data-cell-coord="2:0"]') as HTMLElement;
    expect(Number.parseFloat(r0After.style.height)).toBe(1 * A5_LINE_HEIGHT_PX);
    expect(Number.parseFloat(r1After.style.height)).toBe(3 * A5_LINE_HEIGHT_PX);
    expect(Number.parseFloat(r2After.style.height)).toBe(2 * A5_LINE_HEIGHT_PX);
  });

  it('dragging the bottom edge of a 3 | 1 | 1 | 1 table down 2 lines produces 3 | 1 | 1 | 3', () => {
    const tbl = makeInteractiveTable({
      y: 54,
      rowLines: [3, 1, 1, 1],
      rows: [
        [createEmptyCell(), createEmptyCell(), createEmptyCell()],
        [createEmptyCell(), createEmptyCell(), createEmptyCell()],
        [createEmptyCell(), createEmptyCell(), createEmptyCell()],
        [createEmptyCell(), createEmptyCell(), createEmptyCell()],
      ],
    });
    const {getTable} = renderLayer(tbl);

    const startBottomY = 54 + (3 + 1 + 1 + 1) * A5_LINE_HEIGHT_PX; // 216
    const bottomEdge = host.querySelector('[data-resize-handle="edge-bottom"]') as HTMLElement;
    expect(bottomEdge).not.toBeNull();

    act(() => {
      dispatchPointer(bottomEdge, 'pointerdown', 200, startBottomY);
    });
    act(() => {
      dispatchPointer(window, 'pointermove', 200, startBottomY + 2 * A5_LINE_HEIGHT_PX);
    });

    // Live during drag: 3 | 1 | 1 | 3
    for (const [rowIdx, expectedLines] of [3, 1, 1, 3].entries()) {
      const cell = host.querySelector(`[data-cell-coord="${rowIdx}:0"]`) as HTMLElement;
      expect(Number.parseFloat(cell.style.height)).toBe(expectedLines * A5_LINE_HEIGHT_PX);
    }

    act(() => {
      dispatchPointer(window, 'pointerup', 200, startBottomY + 2 * A5_LINE_HEIGHT_PX);
    });

    // After release: persisted rowLines is [3, 1, 1, 3] and DOM matches exactly
    expect(getTable().rowLines).toEqual([3, 1, 1, 3]);
    assertAllRowsAreExactMultiplesOf27(host);
    for (const [rowIdx, expectedLines] of [3, 1, 1, 3].entries()) {
      const cell = host.querySelector(`[data-cell-coord="${rowIdx}:0"]`) as HTMLElement;
      expect(Number.parseFloat(cell.style.height)).toBe(expectedLines * A5_LINE_HEIGHT_PX);
    }
  });
});
