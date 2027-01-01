import type {JSONContent} from '@tiptap/react';
import {describe, expect, it} from 'vitest';
import {
  packNotebookToNtb,
  unpackNotebookFromNtb,
} from '../src/services/fileFormat/ntbCodec';
import {
  A5_LINE_HEIGHT_PX,
  createBlankPage,
  createNewCodeFloat,
  createNewGraph,
  createNewNotebook,
  createNewTable,
} from '../src/types/notebook';
import {Schema} from '@tiptap/pm/model';
import {EditorState, TextSelection} from '@tiptap/pm/state';
import {joinBackward, splitBlock} from '@tiptap/pm/commands';
import {BlockId} from '../src/editor/extensions/blockId';
import {
  applyPaperStyleToDocument,
  CORNELL_GEOMETRY,
  getWritingBoundsPx,
  layoutCornellCues,
  PAPER_STYLE_OPTIONS,
  remapCornellCuesAcrossPages,
  remapTocAfterPageReflow,
  resolvePagePaperStyle,
} from '../src/utils/paperStyles';
import {dedupeBlockIdsAcrossChunks} from '../src/utils/tocTree';

function makeParagraphs(count: number): JSONContent {
  return {
    type: 'doc',
    content: Array.from({length: count}, (_, i) => ({
      type: 'paragraph',
      attrs: {blockId: `blk-${i + 1}`},
      content: [{type: 'text', text: `Dòng nội dung số ${i + 1} có dấu tiếng Việt á à ả ã ạ.`}],
    })),
  };
}

function extractAllText(pages: Array<{content: JSONContent}>): string {
  const parts: string[] = [];
  for (const p of pages) {
    const blocks = Array.isArray(p.content?.content) ? p.content.content : [];
    for (const b of blocks) {
      if (Array.isArray(b.content)) {
        parts.push(
          b.content.map((n) => (typeof n.text === 'string' ? n.text : '')).join(''),
        );
      }
    }
  }
  return parts.join('\n');
}

function deterministicCornellSplit(content: JSONContent): JSONContent[] {
  const blocks = Array.isArray(content.content) ? content.content : [];
  const perPage = CORNELL_GEOMETRY.bodyLines; // 24 lines per Cornell page
  if (blocks.length <= perPage) return [content];
  const chunks: JSONContent[] = [];
  for (let i = 0; i < blocks.length; i += perPage) {
    chunks.push({
      type: 'doc',
      content: blocks.slice(i, i + perPage),
    });
  }
  return chunks;
}

describe('paperStyles: lined, cornell, blank only and lossless reflow', () => {
  it('offers strictly lined, cornell, and blank paper styles (no grid/dot/square)', () => {
    const ids = PAPER_STYLE_OPTIONS.map((o) => o.id);
    expect(ids).toEqual(['lined', 'cornell', 'blank']);
  });

  it('switches Kẻ ngang → Cornell → Kẻ ngang on a full-text page with zero lost or duplicated characters', () => {
    const doc = createNewNotebook('Kiểm thử Cornell', '#2E6288');
    // Full 30-line lined page
    doc.pages[0].content = makeParagraphs(30);
    // Second existing page whose content must NOT be overwritten
    const page2 = createBlankPage('page-2');
    page2.content = {
      type: 'doc',
      content: [{type: 'paragraph', attrs: {blockId: 'p2-b1'}, content: [{type: 'text', text: 'Nội dung trang 2 giữ nguyên'}]}],
    };
    doc.pages.push(page2);

    const originalPage1Text = extractAllText([doc.pages[0]]);
    const originalTotalText = extractAllText(doc.pages);

    // Step 1: Switch page 0 Kẻ ngang -> Cornell
    const toCornell = applyPaperStyleToDocument({
      doc,
      scope: 'page',
      pageIndex: 0,
      style: 'cornell',
      splitOverflow: (content) => deterministicCornellSplit(content),
    });
    expect(toCornell.changed).toBe(true);
    expect(toCornell.pushedPageCount).toBe(1);
    expect(toCornell.document.pages.length).toBe(3);

    // Overflow page inserted immediately after page 0 with 'cornell' style, page 2 untouched
    expect(toCornell.document.pages[0].paperStyle).toBe('cornell');
    expect(toCornell.document.pages[1].paperStyle).toBe('cornell');
    expect(toCornell.document.pages[2].id).toBe('page-2');
    expect(extractAllText([toCornell.document.pages[2]])).toBe('Nội dung trang 2 giữ nguyên');

    // Zero lost or duplicated characters across all pages
    expect(extractAllText(toCornell.document.pages.slice(0, 2))).toBe(originalPage1Text);
    expect(extractAllText(toCornell.document.pages)).toBe(originalTotalText);

    // Step 2: Switch both Cornell pages back -> Kẻ ngang
    const backStep1 = applyPaperStyleToDocument({
      doc: toCornell.document,
      scope: 'page',
      pageIndex: 0,
      style: 'lined',
    });
    const backStep2 = applyPaperStyleToDocument({
      doc: backStep1.document,
      scope: 'page',
      pageIndex: 1,
      style: 'lined',
    });
    expect(backStep2.document.pages[0].paperStyle).toBe('lined');
    expect(backStep2.document.pages[1].paperStyle).toBe('lined');
    expect(extractAllText(backStep2.document.pages.slice(0, 2))).toBe(originalPage1Text);
    expect(extractAllText(backStep2.document.pages)).toBe(originalTotalText);
  });

  it('preserves Cornell cue text, anchored cues, summary, and notesHidden when switching away and back', () => {
    const doc = createNewNotebook('Cornell ghi chú', '#2E6288');
    doc.pages[0].paperStyle = 'cornell';
    doc.pages[0].content = makeParagraphs(5);
    doc.pages[0].cornell = {
      cueText: 'Ghi chú câu hỏi cũ',
      cues: [
        {id: 'cue-1', anchorBlockId: 'blk-2', text: 'Định nghĩa quang hợp là gì?'},
      ],
      summaryText: 'Tóm tắt trọng tâm bài học',
      notesHidden: true,
    };

    const toBlank = applyPaperStyleToDocument({
      doc,
      scope: 'page',
      pageIndex: 0,
      style: 'blank',
    });
    expect(toBlank.document.pages[0].paperStyle).toBe('blank');
    expect(toBlank.document.pages[0].cornell?.cueText).toBe('Ghi chú câu hỏi cũ');
    expect(toBlank.document.pages[0].cornell?.summaryText).toBe('Tóm tắt trọng tâm bài học');
    expect(toBlank.document.pages[0].cornell?.cues?.[0].text).toBe('Định nghĩa quang hợp là gì?');
    expect(toBlank.document.pages[0].cornell?.notesHidden).toBe(true);

    const backToCornell = applyPaperStyleToDocument({
      doc: toBlank.document,
      scope: 'page',
      pageIndex: 0,
      style: 'cornell',
    });
    expect(backToCornell.document.pages[0].cornell?.summaryText).toBe('Tóm tắt trọng tâm bài học');
    expect(backToCornell.document.pages[0].cornell?.cues?.length).toBe(1);
  });

  it('moves anchored Cornell cues along with their paragraph across overflow pages', () => {
    const doc = createNewNotebook('Neo câu hỏi', '#2E6288');
    doc.pages[0].content = makeParagraphs(30);
    doc.pages[0].cornell = {
      cueText: '',
      summaryText: 'Tóm tắt',
      cues: [
        {id: 'c-early', anchorBlockId: 'blk-3', text: 'Câu hỏi dòng 3'},
        {id: 'c-late', anchorBlockId: 'blk-28', text: 'Câu hỏi dòng 28'},
        {id: 'c-orphan', anchorBlockId: 'deleted-blk', text: 'Câu hỏi không còn dòng'},
      ],
    };

    const chunks = deterministicCornellSplit(doc.pages[0].content);
    const pages = chunks.map((chunk, i) => ({
      ...createBlankPage(`pg-${i}`, 'cornell'),
      content: chunk,
      ...(i === 0 ? {cornell: doc.pages[0].cornell} : {}),
    }));

    const remapped = remapCornellCuesAcrossPages(doc.pages[0].cornell, pages);
    expect(remapped[0].cornell?.cues?.map((c) => c.id)).toEqual(['c-early', 'c-orphan']);
    const page2Cues = remapped[1].cornell?.cues ?? [];
    expect(page2Cues).toHaveLength(2);
    expect(page2Cues[0].isContinuation).toBe(true);
    expect(page2Cues[0].pairId).toBe('c-early');
    expect(page2Cues[1].id).toBe('c-late');
  });

  it('scales/moves images, tables, graphs, and code floats inside Cornell bounds and never deletes oversized blocks', () => {
    const doc = createNewNotebook('Khối trong Cornell', '#2E6288');
    const bounds = getWritingBoundsPx('cornell');
    doc.pages[0].images = [
      {
        id: 'img-1',
        assetId: 'asset-1',
        x: 0.02,
        y: 0.05,
        width: 0.9,
        height: 0.5,
        layer: 'above',
      },
    ];
    doc.pages[0].graphs = [
      {
        ...createNewGraph({
          mode: 'function',
          title: 'y = x^2',
          network: {nodes: [], edges: [], directed: false},
          plot: {
            xMin: -5,
            xMax: 5,
            yMin: -5,
            yMax: 5,
            functions: [],
          },
        }),
        x: 0.02,
        y: 0.2,
        width: 0.92,
        height: 0.45,
      },
    ];
    const wideTable = createNewTable(4, 4);
    wideTable.x = 10;
    wideTable.y = A5_LINE_HEIGHT_PX * 26; // near bottom, overflows 24-line Cornell height
    doc.pages[0].tables = [wideTable];

    const wideCode = createNewCodeFloat('javascript', 'const x = 1;\nconst y = 2;');
    wideCode.x = 12;
    wideCode.width = 560;
    wideCode.y = A5_LINE_HEIGHT_PX * 25;
    doc.pages[0].floats = [wideCode];

    const res = applyPaperStyleToDocument({
      doc,
      scope: 'page',
      pageIndex: 0,
      style: 'cornell',
    });

    const p0 = res.document.pages[0];
    // Image stayed strictly inside Cornell horizontal bounds (x >= 174/620)
    expect(p0.images![0].x).toBeGreaterThanOrEqual(bounds.minX / 620 - 1e-4);
    expect(p0.images![0].x + p0.images![0].width).toBeLessThanOrEqual(bounds.maxX / 620 + 1e-4);

    // Graph stayed strictly inside Cornell horizontal bounds
    expect(p0.graphs![0].x).toBeGreaterThanOrEqual(bounds.minX / 620 - 1e-4);
    expect(p0.graphs![0].x + p0.graphs![0].width).toBeLessThanOrEqual(bounds.maxX / 620 + 1e-4);

    // Table and code float were kept (never dropped) and clamped inside Cornell bounds
    const allTables = res.document.pages.flatMap((p) => p.tables ?? []);
    const allFloats = res.document.pages.flatMap((p) => p.floats ?? []);
    expect(allTables.length).toBe(1);
    expect(allFloats.length).toBe(1);
    expect(allTables[0].x).toBeGreaterThanOrEqual(bounds.minX);
    expect(allTables[0].colWidths.reduce((s, w) => s + w, 0)).toBeLessThanOrEqual(bounds.width);
    expect(allFloats[0].x).toBeGreaterThanOrEqual(bounds.minX);
    expect(allFloats[0].width).toBeLessThanOrEqual(bounds.width);
  });

  it('remaps TOC items accurately after page split/insertion', () => {
    const doc = createNewNotebook('Mục lục Cornell', '#2E6288');
    doc.pages[0].content = makeParagraphs(30);
    doc.toc = [
      {
        id: 't1',
        title: 'Mục dòng 2',
        parentId: null,
        anchorPageId: doc.pages[0].id,
        anchorPageNumber: 1,
        anchorBlockId: 'blk-2',
      },
      {
        id: 't2',
        title: 'Mục dòng 27',
        parentId: null,
        anchorPageId: doc.pages[0].id,
        anchorPageNumber: 1,
        anchorBlockId: 'blk-27',
      },
    ];

    const res = applyPaperStyleToDocument({
      doc,
      scope: 'page',
      pageIndex: 0,
      style: 'cornell',
      splitOverflow: (content) => deterministicCornellSplit(content),
    });

    const remapped = remapTocAfterPageReflow(res.document.toc, res.document.pages);
    expect(remapped[0].anchorPageId).toBe(res.document.pages[0].id);
    expect(remapped[0].anchorPageNumber).toBe(1);
    expect(remapped[1].anchorPageId).toBe(res.document.pages[1].id);
    expect(remapped[1].anchorPageNumber).toBe(2);
  });

  it('updates notebook default paperStyle only for scope="all" and strips redundant overrides', () => {
    const doc = createNewNotebook('Đổi cả vở', '#2E6288');
    doc.pages.push(createBlankPage('p2'));
    doc.pages[0].paperStyle = 'blank';

    const pageOnly = applyPaperStyleToDocument({
      doc,
      scope: 'page',
      pageIndex: 0,
      style: 'cornell',
    });
    expect(pageOnly.document.meta.pageSettings.paperStyle ?? 'lined').toBe('lined');
    expect(resolvePagePaperStyle(pageOnly.document.pages[0], pageOnly.document.meta.pageSettings)).toBe('cornell');
    expect(resolvePagePaperStyle(pageOnly.document.pages[1], pageOnly.document.meta.pageSettings)).toBe('lined');

    const allScope = applyPaperStyleToDocument({
      doc,
      scope: 'all',
      pageIndex: 0,
      style: 'cornell',
    });
    expect(allScope.document.meta.pageSettings.paperStyle).toBe('cornell');
    expect(allScope.document.pages[0].paperStyle).toBeUndefined();
    expect(allScope.document.pages[1].paperStyle).toBeUndefined();
    expect(resolvePagePaperStyle(allScope.document.pages[0], allScope.document.meta.pageSettings)).toBe('cornell');
    expect(resolvePagePaperStyle(allScope.document.pages[1], allScope.document.meta.pageSettings)).toBe('cornell');
  });

  it('round-trips paperStyle and anchored Cornell cues through .ntb format', async () => {
    const doc = createNewNotebook('Lưu Cornell', '#2E6288');
    doc.meta.pageSettings.paperStyle = 'blank';
    doc.pages[0].paperStyle = 'cornell';
    doc.pages[0].cornell = {
      cueText: 'Ghi chú chung',
      cues: [{id: 'q1', anchorBlockId: 'blk-1', text: 'Ý chính là gì?'}],
      summaryText: 'Tóm tắt cuối trang',
      notesHidden: true,
    };

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);

    expect(unpacked.document.meta.pageSettings.paperStyle).toBe('blank');
    expect(unpacked.document.pages[0].paperStyle).toBe('cornell');
    expect(unpacked.document.pages[0].cornell).toEqual({
      cueText: 'Ghi chú chung',
      cues: [{id: 'q1', anchorBlockId: 'blk-1', text: 'Ý chính là gì?'}],
      summaryText: 'Tóm tắt cuối trang',
      notesHidden: true,
    });
  });
});

describe('Cornell anchored cues: block tracking, split dedupe, and collision-free layout', () => {
  const testSchema = new Schema({
    nodes: {
      doc: {content: 'block+'},
      paragraph: {
        group: 'block',
        content: 'inline*',
        attrs: {blockId: {default: null}},
      },
      text: {group: 'inline'},
    },
  });

  function createBlockIdState(paragraphs: Array<{text: string; blockId?: string | null}>): EditorState {
    const doc = testSchema.node(
      'doc',
      null,
      paragraphs.map((p) =>
        testSchema.node(
          'paragraph',
          {blockId: p.blockId ?? null},
          p.text ? [testSchema.text(p.text)] : [],
        ),
      ),
    );
    const plugins = BlockId.config.addProseMirrorPlugins!.call({
      name: BlockId.name,
      options: {types: ['paragraph']},
      storage: {},
      editor: null as any,
      type: null as any,
      parent: null as any,
    });
    return EditorState.create({doc, schema: testSchema, plugins});
  }

  function snapshotParagraphs(state: EditorState) {
    const out: Array<{text: string; blockId: string | null}> = [];
    state.doc.forEach((node) => {
      out.push({text: node.textContent, blockId: node.attrs.blockId ?? null});
    });
    return out;
  }

  it('moves blockId down with the line when pressing Enter at the start of a cued paragraph', () => {
    let state = createBlockIdState([{text: 'Dòng quan trọng', blockId: 'cue-anchor-1'}]);
    // Put cursor at position 1 (start of paragraph 1, right before "Dòng")
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1)));
    splitBlock(state, (tr) => {
      state = state.apply(tr);
    });

    expect(snapshotParagraphs(state)).toEqual([
      {text: '', blockId: null},
      {text: 'Dòng quan trọng', blockId: 'cue-anchor-1'},
    ]);
  });

  it('keeps blockId on the first line without duplicating when splitting in the middle or end', () => {
    let state = createBlockIdState([{text: 'Xin chào thế giới', blockId: 'cue-anchor-2'}]);
    // Split right after "Xin chào"
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 9)));
    splitBlock(state, (tr) => {
      state = state.apply(tr);
    });

    expect(snapshotParagraphs(state)).toEqual([
      {text: 'Xin chào', blockId: 'cue-anchor-2'},
      {text: ' thế giới', blockId: null},
    ]);
  });

  it('preserves blockId when pressing Backspace at the start of a cued line into an empty line above', () => {
    let state = createBlockIdState([
      {text: '', blockId: null},
      {text: 'Nội dung cần nhớ', blockId: 'cue-anchor-3'},
    ]);
    // Cursor at start of paragraph 2 (pos 3: doc -> <p></p> is size 2, start of p2 is 3)
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 3)));
    joinBackward(state, (tr) => {
      state = state.apply(tr);
    });

    expect(snapshotParagraphs(state)).toEqual([
      {text: 'Nội dung cần nhớ', blockId: 'cue-anchor-3'},
    ]);
  });

  it('transfers blockId out of an empty stub chunk to the real content chunk on page split', () => {
    const chunks: JSONContent[] = [
      {
        type: 'doc',
        content: [
          {type: 'paragraph', content: [{type: 'text', text: 'Trang 1'}]},
          {type: 'paragraph', attrs: {blockId: 'blk-moved'}},
        ],
      },
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: {blockId: 'blk-moved'},
            content: [{type: 'text', text: 'Đoạn chuyển sang trang 2'}],
          },
        ],
      },
    ];

    const deduped = dedupeBlockIdsAcrossChunks(chunks);
    expect(deduped[0].content?.[1].attrs?.blockId).toBeUndefined();
    expect(deduped[1].content?.[0].attrs?.blockId).toBe('blk-moved');

    // When a real paragraph splits with text in both chunks, keep blockId on chunk 0
    const nonEmptySplit: JSONContent[] = [
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: {blockId: 'blk-split'},
            content: [{type: 'text', text: 'Nửa đầu'}],
          },
        ],
      },
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: {blockId: 'blk-split'},
            content: [{type: 'text', text: 'Nửa sau'}],
          },
        ],
      },
    ];
    const dedupedSplit = dedupeBlockIdsAcrossChunks(nonEmptySplit);
    expect(dedupedSplit[0].content?.[0].attrs?.blockId).toBe('blk-split');
    expect(dedupedSplit[1].content?.[0].attrs?.blockId).toBeUndefined();
  });

  it('sorts Cornell cues by line position, respects header/bottom bounds, avoids multi-line overlap, and separates orphans', () => {
    const cues = [
      {id: 'late', anchorBlockId: 'b-late', text: 'Câu hỏi cuối'},
      {id: 'first', anchorBlockId: 'b-first', text: 'Câu hỏi dòng 1 rất dài nhiều dòng'},
      {id: 'second', anchorBlockId: 'b-second', text: 'Câu hỏi dòng 2'},
      {id: 'orphan', anchorBlockId: 'deleted', text: 'Câu hỏi mất dòng'},
    ];
    const anchorTop = new Map<string, number>([
      ['first', 0],
      ['second', 27],
      ['late', 640],
    ]);
    const heights = new Map<string, number>([
      ['first', 40],
      ['second', 24],
      ['late', 24],
    ]);

    const laid = layoutCornellCues(cues, anchorTop, {
      minTopPx: 22,
      maxBottomPx: 648,
      heightsByCueId: heights,
      gapPx: 3,
    });

    expect(laid.orphaned.map((c) => c.id)).toEqual(['orphan']);
    expect(laid.placed.map((p) => p.cue.id)).toEqual(['first', 'second', 'late']);
    // Clamped below header
    expect(laid.placed[0].renderY).toBe(22);
    // Pushed below tall multi-line first cue (22 + 40 + 3 = 65)
    expect(laid.placed[1].renderY).toBe(65);
    // Pulled upward to stay inside maxBottomPx (648 - 24 = 624)
    expect(laid.placed[2].renderY).toBe(624);
  });

  it('uses exact 170px cue column, 450px notes column, and 6-line summary without losing text on style cycle', () => {
    expect(CORNELL_GEOMETRY.cueWidthPx).toBe(170);
    expect(CORNELL_GEOMETRY.notesWidthPx).toBe(450);
    expect(CORNELL_GEOMETRY.summaryLines).toBe(6);
    expect(CORNELL_GEOMETRY.bodyHeightPx + CORNELL_GEOMETRY.summaryHeightPx).toBe(810);

    const doc = createNewNotebook('Kiểm thử 3 kiểu giấy', 'navy');
    doc.pages[0].content = {
      type: 'doc',
      content: [{type: 'paragraph', content: [{type: 'text', text: 'Nội dung không bao giờ mất'}]}],
    };
    doc.pages[0].cornell = {
      cueText: '',
      summaryText: 'Tóm tắt 6 dòng',
      cues: [{id: 'q1', anchorBlockId: 'b1', text: 'Câu hỏi?'}],
    };

    const toCornell = applyPaperStyleToDocument({
      doc,
      scope: 'page',
      pageIndex: 0,
      style: 'cornell',
    });
    const toBlank = applyPaperStyleToDocument({
      doc: toCornell.document,
      scope: 'page',
      pageIndex: 0,
      style: 'blank',
    });
    const backLined = applyPaperStyleToDocument({
      doc: toBlank.document,
      scope: 'all',
      pageIndex: 0,
      style: 'lined',
    });

    const p0 = backLined.document.pages[0];
    expect(p0.content.content?.[0].content?.[0].text).toBe('Nội dung không bao giờ mất');
    expect(p0.cornell?.summaryText).toBe('Tóm tắt 6 dòng');
    expect(p0.cornell?.cues?.[0].text).toBe('Câu hỏi?');
  });
});

