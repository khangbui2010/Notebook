import {getSchema} from '@tiptap/core';
import type {JSONContent} from '@tiptap/react';
import {describe, expect, it} from 'vitest';
import {createNotebookExtensions} from '../src/editor/extensions';
import {splitDocIntoA5Pages} from '../src/editor/pagination/overflowEngine';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  isPageEmpty,
} from '../src/types/notebook';
import {dedupeBlockIdsAcrossChunks} from '../src/utils/tocTree';

function extractAllText(chunks: JSONContent[]): string {
  const parts: string[] = [];
  const walk = (node: JSONContent | undefined) => {
    if (!node) return;
    if (node.type === 'text' && typeof node.text === 'string') {
      parts.push(node.text);
    }
    if (Array.isArray(node.content)) {
      node.content.forEach(walk);
    }
  };
  chunks.forEach(walk);
  return parts.join('');
}

describe('pagination & overflowEngine', () => {
  it('dedupeBlockIdsAcrossChunks chỉ giữ lại blockId ở phần đầu tiên', () => {
    const chunks: JSONContent[] = [
      {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'b-1'}, content: [{type: 'text', text: 'A'}]},
          {type: 'paragraph', attrs: {blockId: 'b-2'}, content: [{type: 'text', text: 'B'}]},
        ],
      },
      {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'b-1'}, content: [{type: 'text', text: 'A tiếp'}]},
          {type: 'paragraph', attrs: {blockId: 'b-3'}, content: [{type: 'text', text: 'C'}]},
        ],
      },
    ];

    const deduped = dedupeBlockIdsAcrossChunks(chunks);
    expect(deduped[0].content?.[0].attrs?.blockId).toBe('b-1');
    expect(deduped[0].content?.[1].attrs?.blockId).toBe('b-2');
    expect(deduped[1].content?.[0].attrs?.blockId).toBeUndefined();
    expect(deduped[1].content?.[1].attrs?.blockId).toBe('b-3');
  });

  it('isPageEmpty nhận biết đúng trang có đồ thị hoặc khối thả tự do là không rỗng', () => {
    const emptyDoc: JSONContent = {type: 'doc', content: [{type: 'paragraph'}]};
    expect(isPageEmpty(emptyDoc, [], [], [], [])).toBe(true);
    expect(
      isPageEmpty(emptyDoc, [], [], [
        {
          id: 'g1',
          x: 0.1,
          y: 0.1,
          width: 0.5,
          height: 0.3,
          layer: 'above',
          mode: 'network',
          network: {directed: false, nodes: [], edges: []},
          plot: {functions: [], xMin: -5, xMax: 5, yMin: -5, yMax: 5},
        },
      ]),
    ).toBe(false);
    expect(
      isPageEmpty(emptyDoc, [], [], [], [
        {id: 'f1', kind: 'math', x: 10, y: 27, width: 200, latex: 'x=1'},
      ]),
    ).toBe(false);
  });

  it('chia văn bản dài tràn nhiều trang không mất và không lặp chữ (mô phỏng layout trong jsdom)', () => {
    const schema = getSchema(createNotebookExtensions());
    const paragraphs = Array.from({length: 12}, (_, i) => ({
      type: 'paragraph',
      attrs: {blockId: `p-${i}`},
      content: [{type: 'text', text: `Dòng-${i}: nội dung dài kiểm thử phân trang.`}],
    }));
    const fullDoc: JSONContent = {type: 'doc', content: paragraphs};
    const originalText = extractAllText([fullDoc]);

    // Mock scrollHeight & coordsAtPos because jsdom has no layout engine
    const origScrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    const origRangeGetClientRects = Range.prototype.getClientRects;
    const origGetBCR = HTMLElement.prototype.getBoundingClientRect;

    const lineHeight = A5_LINE_HEIGHT_PX;
    const maxHeight = A5_CONTENT_HEIGHT_PX; // 30 lines

    // Each paragraph simulates 12 lines (324px), so ~2 paragraphs fit per page
    const calcHeight = (el: HTMLElement): number => {
      const pCount = el.querySelectorAll('p').length;
      return pCount * 12 * lineHeight;
    };

    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get() {
        if ((this as HTMLElement).classList?.contains('ProseMirror')) {
          return calcHeight(this as HTMLElement);
        }
        return 0;
      },
    });
    HTMLElement.prototype.getBoundingClientRect = function () {
      const h = (this as HTMLElement).classList?.contains('ProseMirror')
        ? calcHeight(this as HTMLElement)
        : 0;
      return {
        top: 0,
        left: 0,
        right: 600,
        bottom: h,
        width: 600,
        height: h,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    };
    Range.prototype.getClientRects = function () {
      const node = this.startContainer;
      const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
      const pm = el?.closest('.ProseMirror');
      const pEl = el?.closest('p');
      let idx = 0;
      if (pm && pEl) {
        idx = Array.from(pm.querySelectorAll('p')).indexOf(pEl);
        if (idx < 0) idx = 0;
      }
      const bottom = (idx + 1) * 12 * lineHeight;
      const rect = {
        top: idx * 12 * lineHeight,
        bottom,
        left: 0,
        right: 100,
        width: 100,
        height: 12 * lineHeight,
        x: 0,
        y: idx * 12 * lineHeight,
        toJSON: () => ({}),
      } as DOMRect;
      return [rect] as unknown as DOMRectList;
    };

    try {
      const chunks = splitDocIntoA5Pages(fullDoc, schema, true, lineHeight, maxHeight);
      expect(chunks.length).toBeGreaterThan(1);
      expect(extractAllText(chunks)).toBe(originalText);
    } finally {
      if (origScrollHeight) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScrollHeight);
      }
      HTMLElement.prototype.getBoundingClientRect = origGetBCR;
      Range.prototype.getClientRects = origRangeGetClientRects;
    }
  });

  // Bug #2: splitDocIntoA5Pages silently drops all remaining text past MAX_SPLIT_PAGES (300)
  it('BUG #2: không làm mất phần nội dung còn lại khi vượt quá 300 trang trong splitDocIntoA5Pages', async () => {
    const schema = getSchema(createNotebookExtensions());
    const totalParas = 310;
    const paragraphs = Array.from({length: totalParas}, (_, i) => ({
      type: 'paragraph',
      content: [{type: 'text', text: `P${i}`}],
    }));
    const fullDoc: JSONContent = {type: 'doc', content: paragraphs};
    const originalText = extractAllText([fullDoc]);

    const origScrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    const origRangeGetClientRects = Range.prototype.getClientRects;
    const origGetBCR = HTMLElement.prototype.getBoundingClientRect;

    const lineHeight = A5_LINE_HEIGHT_PX;
    const maxHeight = A5_CONTENT_HEIGHT_PX;

    // Force every single paragraph to take a full page (31 lines > 30 lines)
    const calcHeight = (el: HTMLElement): number =>
      el.querySelectorAll('p').length > 1 ? el.querySelectorAll('p').length * (maxHeight + 10) : maxHeight - 10;

    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get() {
        if ((this as HTMLElement).classList?.contains('ProseMirror')) {
          return calcHeight(this as HTMLElement);
        }
        return 0;
      },
    });
    HTMLElement.prototype.getBoundingClientRect = function () {
      const h = (this as HTMLElement).classList?.contains('ProseMirror')
        ? calcHeight(this as HTMLElement)
        : 0;
      return {
        top: 0,
        left: 0,
        right: 600,
        bottom: h,
        width: 600,
        height: h,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    };
    // Mock coordsAtPos deterministically so each paragraph consumes > 1 page height
    const {EditorView} = await import('@tiptap/pm/view');
    const origCoordsAtPos = EditorView.prototype.coordsAtPos;
    EditorView.prototype.coordsAtPos = function (pos: number) {
      const $pos = this.state.doc.resolve(Math.max(0, Math.min(this.state.doc.content.size, pos)));
      const idx = $pos.depth >= 1 ? $pos.index(0) : Math.max(0, $pos.index(0) - 1);
      const bottom = (idx + 1) * (maxHeight + 5) - (idx === 0 ? 10 : 0);
      return {
        top: bottom - 20,
        bottom,
        left: 0,
        right: 100,
      };
    };

    try {
      const chunks = splitDocIntoA5Pages(fullDoc, schema, true, lineHeight, maxHeight);
      expect(chunks.length).toBeGreaterThan(300);
      expect(extractAllText(chunks)).toBe(originalText);
    } finally {
      EditorView.prototype.coordsAtPos = origCoordsAtPos;
      if (origScrollHeight) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScrollHeight);
      }
      HTMLElement.prototype.getBoundingClientRect = origGetBCR;
      Range.prototype.getClientRects = origRangeGetClientRects;
    }
  });
});
