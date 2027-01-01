import {joinBackward, splitBlock} from '@tiptap/pm/commands';
import {Schema} from '@tiptap/pm/model';
import {EditorState, TextSelection} from '@tiptap/pm/state';
import {describe, expect, it} from 'vitest';
import {BlockId} from '../src/editor/extensions/blockId';
import {findAllMatchesInNotebook} from '../src/editor/search/notebookSearch';
import {packNotebookToNtb, unpackNotebookFromNtb} from '../src/services/fileFormat/ntbCodec';
import {
  A5_LINE_HEIGHT_PX,
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createBlankPage,
  createNewNotebook,
  sanitizePageCornell,
  type NotebookPage,
  type NotebookPageCodeFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageTable,
} from '../src/types/notebook';
import {
  createCornellPairCue,
  distributeCornellBlocksAcrossPages,
  distributeCornellPairsAcrossPages,
  findCueForEndAtBlockIndex,
  findCueToExtendOnSplit,
  findOverlappingCue,
  findOwningCornellPair,
  fitNewFloatToCornellNotes,
  fitNewGraphToCornellNotes,
  fitNewImageToCornellNotes,
  fitNewTableToCornellNotes,
  getCornellNotesInsertBounds,
  getCornellPairAdjacencyFlags,
  getCueBlockIds,
  getCuePairId,
  isCueAnswerHidden,
  layoutCornellPairs,
  relinkCornellCue,
  resolveCornellBlocksAndPairs,
  resolveCornellCueRanges,
  setAllCueAnswersHidden,
  setCueEndBlock,
  shouldClearExplicitEndBlock,
  snapPairBoundsToLineGrid,
  toggleCueAnswerHiddenById,
  unlinkCornellCue,
} from '../src/utils/cornellPairs';
import {remapCornellCuesAcrossPages} from '../src/utils/paperStyles';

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

function createTrackedState(paragraphs: Array<{text: string; blockId?: string | null}>): EditorState {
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

describe('Cornell Cue-Answer Pairs', () => {
  it('prevents overlapping pairs across single and multi-block answers', () => {
    const p1 = createCornellPairCue(['blk-1', 'blk-2'], 'Câu hỏi 1');
    const p2 = createCornellPairCue(['blk-3'], 'Câu hỏi 2');

    expect(findOverlappingCue([p1, p2], ['blk-2'])?.id).toBe(p1.id);
    expect(findOverlappingCue([p1, p2], ['blk-3', 'blk-4'])?.id).toBe(p2.id);
    expect(findOverlappingCue([p1, p2], ['blk-4'])).toBeNull();
    // Excluding self allows editing/relinking over same block
    expect(findOverlappingCue([p1, p2], ['blk-2'], p1.id)).toBeNull();
  });

  it('relinks without overlap and unlinks while preserving cue text', () => {
    const p1 = createCornellPairCue(['blk-1'], 'Định luật Ohm là gì?');
    const p2 = createCornellPairCue(['blk-2'], 'Đơn vị điện trở?');

    // Conflict rejected
    const badRelink = relinkCornellCue([p1, p2], p1.id, ['blk-2']);
    expect(badRelink.ok).toBe(false);

    // Valid relink succeeds
    const goodRelink = relinkCornellCue([p1, p2], p1.id, ['blk-3', 'blk-4']);
    expect(goodRelink.ok).toBe(true);
    if (goodRelink.ok) {
      expect(getCueBlockIds(goodRelink.cues[0])).toEqual(['blk-3', 'blk-4']);
    }

    // Unlink keeps text and clears linked blockIds
    const unlinked = unlinkCornellCue([p1, p2], p1.id);
    expect(unlinked[0].unlinked).toBe(true);
    expect(unlinked[0].anchorBlockId).toBe('');
    expect(unlinked[0].text).toBe('Định luật Ohm là gì?');
    expect(getCueBlockIds(unlinked[0])).toEqual([]);
    // Block blk-1 is now free for a new pair
    expect(findOverlappingCue(unlinked, ['blk-1'])).toBeNull();
  });

  it('snaps answer frames cleanly to the 27px ruled line grid and prevents vertical frame overlap', () => {
    const snapped = snapPairBoundsToLineGrid(28, 106, A5_LINE_HEIGHT_PX, 0, 648);
    expect(snapped.frameTop).toBe(27);
    expect(snapped.frameBottom).toBe(108);

    const c1 = createCornellPairCue(['b1'], 'Q1');
    const c2 = createCornellPairCue(['b2'], 'Q2');
    const bounds = new Map([
      [c1.id, {top: 27, bottom: 90}], // snaps to 27..108
      [c2.id, {top: 85, bottom: 135}], // overlaps c1 edge -> must be pushed cleanly after c1
    ]);

    const laid = layoutCornellPairs([c1, c2], bounds, {
      lineHeightPx: A5_LINE_HEIGHT_PX,
      minCueTopPx: 27,
      maxBottomPx: 648,
    });

    expect(laid.placed).toHaveLength(2);
    expect(laid.placed[0].frameTop % A5_LINE_HEIGHT_PX).toBe(0);
    expect(laid.placed[0].frameBottom % A5_LINE_HEIGHT_PX).toBe(0);
    expect(laid.placed[1].frameTop).toBeGreaterThanOrEqual(laid.placed[0].frameBottom);
    expect(laid.placed[1].cueRenderY).toBeGreaterThanOrEqual(
      laid.placed[0].cueRenderY + laid.placed[0].cueHeight,
    );
  });

  it('follows answer text across insert/Enter/split/Backspace edits', () => {
    let state = createTrackedState([
      {text: 'Đoạn trên', blockId: 'top-1'},
      {text: 'Đáp án chính', blockId: 'ans-1'},
    ]);

    // Insert empty line before ans-1 -> ans-1 shifts down with its text
    const ansStart = state.doc.child(0).nodeSize + 1;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, ansStart)));
    splitBlock(state, (tr) => {
      state = state.apply(tr);
    });
    expect(state.doc.child(1).textContent).toBe('');
    expect(state.doc.child(1).attrs.blockId).toBeNull();
    expect(state.doc.child(2).textContent).toBe('Đáp án chính');
    expect(state.doc.child(2).attrs.blockId).toBe('ans-1');

    // Backspace merges empty line above -> ans-1 moves back up with its blockId
    const movedStart =
      state.doc.child(0).nodeSize + state.doc.child(1).nodeSize + 1;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, movedStart)));
    joinBackward(state, (tr) => {
      state = state.apply(tr);
    });
    expect(state.doc.child(1).textContent).toBe('Đáp án chính');
    expect(state.doc.child(1).attrs.blockId).toBe('ans-1');

    // Split inside ans-1 keeps blockId on the first half without duplicating it
    const midPos = state.doc.child(0).nodeSize + 1 + 6;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, midPos)));
    splitBlock(state, (tr) => {
      state = state.apply(tr);
    });
    expect(state.doc.child(1).attrs.blockId).toBe('ans-1');
    expect(state.doc.child(2).attrs.blockId).toBeNull();
  });

  it('splits multi-block and mid-paragraph pairs across pages while keeping the same pairId', () => {
    const multiCue = createCornellPairCue(['b1', 'b2', 'b3'], 'Giải thích quang hợp');
    const sourceCornell = {cueText: '', summaryText: '', cues: [multiCue]};

    const page1: NotebookPage = {
      ...createBlankPage('p1', 'cornell'),
      content: {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: 'Pha sáng'}]},
          {type: 'paragraph', attrs: {blockId: 'b2'}, content: [{type: 'text', text: 'ATP, NADPH'}]},
        ],
      },
    };
    const page2: NotebookPage = {
      ...createBlankPage('p2', 'cornell'),
      content: {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'b3'}, content: [{type: 'text', text: 'Pha tối'}]},
        ],
      },
    };

    const result = remapCornellCuesAcrossPages(sourceCornell, [page1, page2]);
    const c1 = result[0].cornell?.cues?.[0];
    const c2 = result[1].cornell?.cues?.[0];
    expect(c1).toBeDefined();
    expect(c2).toBeDefined();
    expect(getCuePairId(c1!)).toBe(getCuePairId(c2!));
    expect(c1!.isContinuation).toBeUndefined();
    expect(c2!.isContinuation).toBe(true);
    expect(getCueBlockIds(c1!)).toEqual(['b1', 'b2']);
    expect(getCueBlockIds(c2!)).toEqual(['b3']);

    // Mid-paragraph continuation split keeps the exact same pairId
    const singleCue = createCornellPairCue(['long-1'], 'Định nghĩa dài');
    const splitP1: NotebookPage = {
      ...createBlankPage('sp1', 'cornell'),
      content: {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'long-1'}, content: [{type: 'text', text: 'Nửa đầu'}]},
        ],
      },
    };
    const splitP2: NotebookPage = {
      ...createBlankPage('sp2', 'cornell'),
      content: {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'long-1-cont'}, content: [{type: 'text', text: 'Nửa sau'}]},
        ],
      },
    };
    const midResult = remapCornellCuesAcrossPages(
      {cueText: '', summaryText: '', cues: [singleCue]},
      [splitP1, splitP2],
      [{chunkIndex: 1, sourceBlockId: 'long-1', continuationBlockId: 'long-1-cont'}],
    );
    expect(getCuePairId(midResult[0].cornell!.cues![0])).toBe(
      getCuePairId(midResult[1].cornell!.cues![0]),
    );
    expect(midResult[1].cornell!.cues![0].isContinuation).toBe(true);
  });

  it('supports per-pair hide/reveal, hide-all, show-all, and never hides unlinked text', () => {
    const p1 = createCornellPairCue(['b1'], 'Câu 1');
    const p2 = createCornellPairCue(['b2'], 'Câu 2');
    const unlinked = unlinkCornellCue([createCornellPairCue(['b3'], 'Tự do')], p1.id);
    const free = {...unlinked[0], unlinked: true, anchorBlockId: ''};

    const hiddenAll = setAllCueAnswersHidden([p1, p2, free], true);
    expect(isCueAnswerHidden(hiddenAll[0])).toBe(true);
    expect(isCueAnswerHidden(hiddenAll[1])).toBe(true);
    expect(isCueAnswerHidden(hiddenAll[2])).toBe(false);

    // Clicking question 1 opens ONLY pair 1
    const openedOne = toggleCueAnswerHiddenById(hiddenAll, p1.id);
    expect(isCueAnswerHidden(openedOne[0])).toBe(false);
    expect(isCueAnswerHidden(openedOne[1])).toBe(true);

    // Show all clears all masks
    const shownAll = setAllCueAnswersHidden(openedOne, false);
    expect(isCueAnswerHidden(shownAll[0])).toBe(false);
    expect(isCueAnswerHidden(shownAll[1])).toBe(false);
  });

  it('persists cues-only Cornell pages, multi-block IDs, pairId, unlinked, and answerHidden in .ntb', async () => {
    const doc = createNewNotebook('Vở Cornell', 'navy');
    doc.pages[0].paperStyle = 'cornell';
    doc.pages[0].cornell = {
      cueText: '',
      summaryText: '',
      cues: [
        {
          id: 'cue-a',
          anchorBlockId: 'b1',
          anchorBlockIds: ['b1', 'b2'],
          pairId: 'pair-shared',
          isContinuation: true,
          answerHidden: true,
          text: 'Nguyên lý hoạt động?',
        },
        {
          id: 'cue-free',
          anchorBlockId: '',
          unlinked: true,
          text: 'Câu hỏi chưa gắn',
        },
      ],
    };

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    const loadedCornell = unpacked.document.pages[0].cornell;
    expect(loadedCornell).toBeDefined();
    expect(loadedCornell?.cues).toHaveLength(2);
    expect(loadedCornell?.cues?.[0]).toEqual({
      id: 'cue-a',
      anchorBlockId: 'b1',
      anchorBlockIds: ['b1', 'b2'],
      pairId: 'pair-shared',
      isContinuation: true,
      answerHidden: true,
      text: 'Nguyên lý hoạt động?',
    });
    expect(loadedCornell?.cues?.[1]).toEqual({
      id: 'cue-free',
      anchorBlockId: '',
      unlinked: true,
      text: 'Câu hỏi chưa gắn',
    });

    // Sanitize preserves unlinked cue directly too
    const sanitized = sanitizePageCornell(loadedCornell);
    expect(sanitized?.cues).toHaveLength(2);
  });

  it('finds Cornell cue questions and summary text in Ctrl+F search (Vietnamese NFC)', () => {
    const page: NotebookPage = {
      ...createBlankPage('p-search', 'cornell'),
      content: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: 'Nội dung'}]}]},
      cornell: {
        cueText: '',
        summaryText: 'Tóm tắt quang hợp ở thực vật',
        cues: [{id: 'q1', anchorBlockId: 'b1', text: 'Khái niệm diệp lục?'}],
      },
    };

    const cueMatches = findAllMatchesInNotebook([page], 'diệp lục', testSchema);
    expect(cueMatches).toHaveLength(1);
    expect(cueMatches[0].metaKind).toBe('cornellCue');

    const sumMatches = findAllMatchesInNotebook([page], 'QUANG HỢP', testSchema);
    expect(sumMatches).toHaveLength(1);
    expect(sumMatches[0].metaKind).toBe('cornellSummary');
  });

  it('auto-ranges from cue anchor until first empty paragraph or next cue, leaving free notes outside frames', () => {
    const content = {
      type: 'doc',
      content: [
        {type: 'paragraph', attrs: {blockId: 'q1-a'}, content: [{type: 'text', text: 'Dòng đáp án 1'}]},
        {type: 'paragraph', content: [{type: 'text', text: 'Dòng đáp án 2 (không có blockId)'}]},
        {type: 'paragraph', content: []}, // blank separator
        {type: 'paragraph', content: [{type: 'text', text: 'Ghi chú tự do ngoài khung'}]},
        {type: 'paragraph', attrs: {blockId: 'q2-a'}, content: [{type: 'text', text: 'Đáp án nhóm 2'}]},
        {type: 'paragraph', content: [{type: 'text', text: 'Tiếp nối nhóm 2'}]},
      ],
    };
    const q1 = createCornellPairCue(['q1-a'], 'Câu hỏi 1');
    const q2 = createCornellPairCue(['q2-a'], 'Câu hỏi 2');

    const ranges = resolveCornellCueRanges(content, [q1, q2]);
    expect(ranges).toHaveLength(2);
    expect(ranges[0].startIndex).toBe(0);
    expect(ranges[0].endIndex).toBe(1);
    expect(ranges[0].reachesPageBottom).toBe(false);
    // Block index 3 (free note) is outside every range
    expect(ranges.some((r) => 3 >= r.startIndex && 3 <= r.endIndex)).toBe(false);
    expect(ranges[1].startIndex).toBe(4);
    expect(ranges[1].endIndex).toBe(5);
    expect(ranges[1].reachesPageBottom).toBe(true);
  });

  it('supports explicit endBlockId (drag resize / Kết thúc đáp án tại đây) and stops auto-continuation', () => {
    const content = {
      type: 'doc',
      content: [
        {type: 'paragraph', attrs: {blockId: 'a1'}, content: [{type: 'text', text: 'Đoạn 1'}]},
        {type: 'paragraph', attrs: {blockId: 'a2'}, content: [{type: 'text', text: 'Đoạn 2'}]},
        {type: 'paragraph', attrs: {blockId: 'a3'}, content: [{type: 'text', text: 'Đoạn 3'}]},
      ],
    };
    const cue = createCornellPairCue(['a1'], 'Câu hỏi dài');
    const shortened = setCueEndBlock([cue], cue.id, 'a2');

    const ranges = resolveCornellCueRanges(content, shortened);
    expect(ranges[0].startIndex).toBe(0);
    expect(ranges[0].endIndex).toBe(1);
    expect(ranges[0].reachesPageBottom).toBe(false);

    // Context menu helper resolves exact cue at cursor index
    expect(findCueForEndAtBlockIndex(ranges, 2)?.cue.id).toBe(cue.id);
    expect(findCueForEndAtBlockIndex(ranges, 0)?.cue.id).toBe(cue.id);

    // Explicit endBlockId prevents auto-continuation onto page 2
    const page1: NotebookPage = {...createBlankPage('ep1', 'cornell'), content};
    const page2: NotebookPage = {
      ...createBlankPage('ep2', 'cornell'),
      content: {
        type: 'doc',
        content: [{type: 'paragraph', content: [{type: 'text', text: 'Đoạn sang trang'}]}],
      },
    };
    const distributed = distributeCornellPairsAcrossPages(
      {cueText: '', summaryText: '', cues: shortened},
      [page1, page2],
      (c) => (c.content ?? []).map((n) => n.attrs?.blockId).filter(Boolean),
    );
    expect(distributed[0].cornell?.cues?.[0].endBlockId).toBe('a2');
    expect(distributed[1].cornell?.cues ?? []).toHaveLength(0);
  });

  it('auto-continues bottom-reaching answers onto next page with same pairId and isContinuation even for plain blocks', () => {
    const cue = createCornellPairCue(['start-1'], 'Câu hỏi vắt trang');
    const page1: NotebookPage = {
      ...createBlankPage('cp1', 'cornell'),
      content: {
        type: 'doc',
        content: [
          {type: 'paragraph', attrs: {blockId: 'start-1'}, content: [{type: 'text', text: 'Phần 1'}]},
          {type: 'paragraph', content: [{type: 'text', text: 'Phần 2 chạm đáy'}]},
        ],
      },
    };
    // Plain paragraph on page 2 with NO pre-existing blockId
    const page2: NotebookPage = {
      ...createBlankPage('cp2', 'cornell'),
      content: {
        type: 'doc',
        content: [
          {type: 'paragraph', content: [{type: 'text', text: 'Phần 3 ở trang sau'}]},
        ],
      },
    };

    const distributed = distributeCornellPairsAcrossPages(
      {cueText: '', summaryText: '', cues: [cue]},
      [page1, page2],
      (c) => (c.content ?? []).map((n) => n.attrs?.blockId).filter(Boolean),
    );
    const c1 = distributed[0].cornell?.cues?.[0];
    const c2 = distributed[1].cornell?.cues?.[0];
    expect(c1).toBeDefined();
    expect(c2).toBeDefined();
    expect(c2!.isContinuation).toBe(true);
    expect(getCuePairId(c2!)).toBe(getCuePairId(c1!));
    // Assigned anchorId matches page 2's first paragraph blockId
    expect(c2!.anchorBlockId).toBe(distributed[1].content.content?.[0].attrs?.blockId);
    // Zero text loss
    expect(distributed[0].content.content?.[0].content?.[0].text).toBe('Phần 1');
    expect(distributed[0].content.content?.[1].content?.[0].text).toBe('Phần 2 chạm đáy');
    expect(distributed[1].content.content?.[0].content?.[0].text).toBe('Phần 3 ở trang sau');
  });

  it('persists endBlockId through .ntb save/load round-trip', async () => {
    const doc = createNewNotebook('Vở Cornell v2', 'navy');
    doc.pages[0].paperStyle = 'cornell';
    doc.pages[0].cornell = {
      cueText: '',
      summaryText: '',
      cues: [
        {
          id: 'cue-end',
          anchorBlockId: 'b1',
          endBlockId: 'b3',
          text: 'Câu hỏi có giới hạn',
        },
      ],
    };

    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    expect(unpacked.document.pages[0].cornell?.cues?.[0]).toEqual({
      id: 'cue-end',
      anchorBlockId: 'b1',
      endBlockId: 'b3',
      text: 'Câu hỏi có giới hạn',
    });
  });

  it('fits newly inserted images, graphs, tables, and floats into the Cornell notes column', () => {
    const bounds = getCornellNotesInsertBounds();
    expect(bounds.minX).toBe(174);
    expect(bounds.width).toBe(442);

    const wideImg: NotebookPageImage = {
      id: 'img-1',
      assetId: 'asset-1',
      x: 0.05,
      y: 0.2,
      width: 0.9,
      height: 0.45,
      layer: 'above',
    };
    const fitImg = fitNewImageToCornellNotes(wideImg);
    expect(Math.round(fitImg.x * A5_PAGE_WIDTH_PX)).toBeGreaterThanOrEqual(bounds.minX);
    expect(fitImg.width * A5_PAGE_WIDTH_PX).toBeLessThanOrEqual(bounds.width + 1);
    // Aspect ratio preserved
    expect(fitImg.width / fitImg.height).toBeCloseTo(wideImg.width / wideImg.height, 2);

    const wideGraph: NotebookPageGraph = {
      id: 'g-1',
      x: 0.05,
      y: 0.2,
      width: 0.85,
      height: 0.425,
      zIndex: 1,
      data: {mode: 'plot', functions: []},
    } as unknown as NotebookPageGraph;
    const fitGraph = fitNewGraphToCornellNotes(wideGraph);
    expect(Math.round(fitGraph.x * A5_PAGE_WIDTH_PX)).toBeGreaterThanOrEqual(bounds.minX);
    expect(fitGraph.width * A5_PAGE_WIDTH_PX).toBeLessThanOrEqual(bounds.width + 1);
    expect(fitGraph.width / fitGraph.height).toBeCloseTo(wideGraph.width / wideGraph.height, 2);

    const wideTbl: NotebookPageTable = {
      id: 't-1',
      x: 20,
      y: 0,
      colWidths: [200, 200, 200],
      rows: [
        [
          {id: 'c1', content: {type: 'doc', content: [{type: 'paragraph'}]}},
          {id: 'c2', content: {type: 'doc', content: [{type: 'paragraph'}]}},
          {id: 'c3', content: {type: 'doc', content: [{type: 'paragraph'}]}},
        ],
      ],
    };
    const fitTbl = fitNewTableToCornellNotes(wideTbl);
    expect(fitTbl.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(fitTbl.colWidths.reduce((s, w) => s + w, 0)).toBeLessThanOrEqual(bounds.width);

    const wideFloat: NotebookPageCodeFloat = {
      id: 'f-1',
      kind: 'code',
      x: 10,
      y: 0,
      width: 560,
      code: 'const x = 1;',
      language: 'ts',
      zIndex: 1,
    } as unknown as NotebookPageCodeFloat;
    const fitFloat = fitNewFloatToCornellNotes(wideFloat);
    expect(fitFloat.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(fitFloat.width).toBeLessThanOrEqual(bounds.width);
  });

  it('attaches free blocks only when >50% inside a Cornell answer frame, expands frame, tracks offset, and masks only owned blocks', () => {
    const cueHidden = createCornellPairCue(['a1'], 'Câu ẩn', {answerHidden: true});
    const cueOpen = createCornellPairCue(['a2'], 'Câu mở');
    const laid = layoutCornellPairs(
      [cueHidden, cueOpen],
      new Map([
        [cueHidden.id, {top: 27, bottom: 81}], // 27..81
        [cueOpen.id, {top: 243, bottom: 297}], // 243..297
      ]),
      {lineHeightPx: A5_LINE_HEIGHT_PX, minCueTopPx: 27, maxBottomPx: 648},
    );

    // Block with 75% overlap -> owned by cueHidden
    expect(
      findOwningCornellPair({x: 200, y: 30, width: 100, height: 60}, laid.placed)?.pairKey,
    ).toBe(getCuePairId(cueHidden));
    // Block with exact 50% overlap -> NOT owned (strictly >50% required)
    expect(
      findOwningCornellPair({x: 200, y: 51, width: 100, height: 60}, laid.placed),
    ).toBeNull();

    // Resolving attached block expands frameBottom (snapped to 27px grid), computes deltaYWa, and masks hidden pair's blocks
    const movedLaid = layoutCornellPairs(
      [cueHidden, cueOpen],
      new Map([
        [cueHidden.id, {top: 54, bottom: 108}], // shifted down by +27px after text insert above
        [cueOpen.id, {top: 243, bottom: 297}],
      ]),
      {lineHeightPx: A5_LINE_HEIGHT_PX, minCueTopPx: 27, maxBottomPx: 648},
    );
    const res = resolveCornellBlocksAndPairs(movedLaid.placed, [
      {
        id: 'img-owned',
        kind: 'image',
        x: 200,
        y: 37, // originally at offset 10 from old frameTop 27
        width: 120,
        height: 110, // extends to 64 + 110 = 174 -> snaps to 189
        cornellPairId: getCuePairId(cueHidden),
        cornellAnchorBlockId: 'a1',
        cornellOffsetY: 10,
      },
      {
        id: 'tbl-free',
        kind: 'table',
        x: 200,
        y: 190,
        width: 180,
        height: 40,
      },
    ]);

    expect(res.maskedImageIds.has('img-owned')).toBe(true);
    expect(res.imageOffsetYById.get('img-owned')).toBe(27);
    expect(res.pairs[0].frameBottom).toBe(189);
    expect(res.maskedTableIds.has('tbl-free')).toBe(false);
  });

  it('distributes Cornell-attached blocks across pages with their anchor/pair while keeping free blocks on page 0', () => {
    const cue1 = createCornellPairCue(['b1'], 'C1');
    const cue2 = createCornellPairCue(['b2'], 'C2');
    const sourcePage: NotebookPage = {
      ...createBlankPage('src', 'cornell'),
      images: [
        {
          id: 'img-p2',
          assetId: 'asset-a',
          x: 0.3,
          y: 0.5,
          width: 0.3,
          height: 0.15,
          layer: 'above',
          cornellPairId: getCuePairId(cue2),
          cornellAnchorBlockId: 'b2',
          cornellOffsetY: 12,
        },
        {
          id: 'img-free',
          assetId: 'asset-b',
          x: 0.3,
          y: 0.7,
          width: 0.25,
          height: 0.12,
          layer: 'above',
        },
      ],
    };
    const remapped: NotebookPage[] = [
      {
        ...createBlankPage('pg1', 'cornell'),
        content: {
          type: 'doc',
          content: [{type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: '1'}]}],
        },
        cornell: {cueText: '', summaryText: '', cues: [cue1]},
      },
      {
        ...createBlankPage('pg2', 'cornell'),
        content: {
          type: 'doc',
          content: [{type: 'paragraph', attrs: {blockId: 'b2'}, content: [{type: 'text', text: '2'}]}],
        },
        cornell: {cueText: '', summaryText: '', cues: [cue2]},
      },
    ];

    const out = distributeCornellBlocksAcrossPages(
      sourcePage,
      remapped,
      (c) => (c.content ?? []).map((n) => n.attrs?.blockId).filter(Boolean),
    );
    expect(out[0].images?.map((i) => i.id)).toEqual(['img-free']);
    expect(out[1].images?.map((i) => i.id)).toEqual(['img-p2']);
  });

  it('persists Cornell block attachment fields across .ntb round-trip', async () => {
    const doc = createNewNotebook('Cornell Blocks', 'navy');
    const tinyPng = new Blob(
      [
        new Uint8Array([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
          0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
          0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
          0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
          0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
          0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
          0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
          0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
          0x42, 0x60, 0x82,
        ]),
      ],
      {type: 'image/png'},
    );
    const assetEntry = {
      id: 'asset-x',
      path: 'assets/asset-x.png',
      mimeType: 'image/png' as const,
      width: 1,
      height: 1,
      byteSize: tinyPng.size,
      createdAt: new Date().toISOString(),
    };
    doc.pages[0].paperStyle = 'cornell';
    doc.pages[0].images = [
      {
        id: 'img-att',
        assetId: 'asset-x',
        x: 0.3,
        y: 0.2,
        width: 0.3,
        height: 0.2,
        layer: 'above',
        cornellPairId: 'pair-1',
        cornellAnchorBlockId: 'blk-1',
        cornellOffsetY: 18,
      },
    ];
    doc.pages[0].floats = [
      {
        id: 'fl-att',
        kind: 'math',
        x: 200,
        y: 54,
        width: 240,
        latex: 'x^2',
        cornellPairId: 'pair-1',
        cornellAnchorBlockId: 'blk-1',
        cornellOffsetY: 27,
      } as unknown as NotebookPageCodeFloat,
    ];
    doc.pages[0].tables = [
      {
        id: 'tbl-att',
        x: 180,
        y: 81,
        colWidths: [100, 100],
        rows: [
          [
            {id: 'c1', content: {type: 'doc', content: [{type: 'paragraph'}]}},
            {id: 'c2', content: {type: 'doc', content: [{type: 'paragraph'}]}},
          ],
        ],
        cornellPairId: 'pair-1',
        cornellAnchorBlockId: 'blk-1',
        cornellOffsetY: 54,
      },
    ];

    const assetMap = new Map([['asset-x', {...assetEntry, blob: tinyPng}]]);
    const blob = await packNotebookToNtb(doc, assetMap);
    const unpacked = await unpackNotebookFromNtb(blob);
    const p0 = unpacked.document.pages[0];
    expect(p0.images?.[0]).toMatchObject({
      cornellPairId: 'pair-1',
      cornellAnchorBlockId: 'blk-1',
      cornellOffsetY: 18,
    });
    expect(p0.floats?.[0]).toMatchObject({
      cornellPairId: 'pair-1',
      cornellAnchorBlockId: 'blk-1',
      cornellOffsetY: 27,
    });
    expect(p0.tables?.[0]).toMatchObject({
      cornellPairId: 'pair-1',
      cornellAnchorBlockId: 'blk-1',
      cornellOffsetY: 54,
    });
    expect(A5_PAGE_HEIGHT_PX).toBe(877);
  });

  it('keeps unlinked cue position via unlinkedTopPx, never auto-relinks, clears on relink, and persists in .ntb', async () => {
    const c1 = createCornellPairCue(['b1'], 'Câu giữ chỗ');
    const c2 = createCornellPairCue(['b2'], 'Câu còn lại');

    const unlinkedList = unlinkCornellCue([c1, c2], c1.id, 135);
    expect(unlinkedList[0].unlinked).toBe(true);
    expect(unlinkedList[0].unlinkedTopPx).toBe(135);
    expect(unlinkedList[0].anchorBlockId).toBe('');

    // resolveCornellCueRanges MUST ignore unlinked cues (never auto-relink)
    const content = {
      type: 'doc',
      content: [
        {type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: 'Nội dung 1'}]},
        {type: 'paragraph', attrs: {blockId: 'b2'}, content: [{type: 'text', text: 'Nội dung 2'}]},
      ],
    };
    const ranges = resolveCornellCueRanges(content, unlinkedList);
    expect(ranges.map((r) => r.cue.id)).toEqual([c2.id]);

    // Standalone eye toggle hides ONLY the targeted cue outside review mode
    const singleHidden = toggleCueAnswerHiddenById([c1, c2], c2.id);
    expect(isCueAnswerHidden(singleHidden[0])).toBe(false);
    expect(isCueAnswerHidden(singleHidden[1])).toBe(true);

    // Relinking clears unlinked & unlinkedTopPx
    const relinked = relinkCornellCue(unlinkedList, c1.id, ['b1']);
    expect(relinked.ok).toBe(true);
    if (relinked.ok) {
      expect(relinked.cues[0].unlinked).toBeUndefined();
      expect(relinked.cues[0].unlinkedTopPx).toBeUndefined();
      expect(relinked.cues[0].anchorBlockId).toBe('b1');
    }

    // Round-trip .ntb preserves unlinkedTopPx
    const doc = createNewNotebook('Cornell Unlinked', 'navy');
    doc.pages[0].paperStyle = 'cornell';
    doc.pages[0].cornell = {
      cueText: '',
      summaryText: '',
      cues: unlinkedList,
    };
    const blob = await packNotebookToNtb(doc, new Map());
    const unpacked = await unpackNotebookFromNtb(blob);
    expect(unpacked.document.pages[0].cornell?.cues?.[0]).toMatchObject({
      id: c1.id,
      unlinked: true,
      unlinkedTopPx: 135,
      text: 'Câu giữ chỗ',
    });
  });

  it('supports adjacent pairs without blank gap, shared borders, drag-up releasing free notes, and pushing lower pairs down on edits', () => {
    // 1) Adjacent pairs with NO blank line between them
    const q1 = createCornellPairCue(['a1'], 'Câu 1');
    const q2 = createCornellPairCue(['b1'], 'Câu 2');
    const adjacentContent = {
      type: 'doc',
      content: [
        {type: 'paragraph', attrs: {blockId: 'a1'}, content: [{type: 'text', text: 'Đáp án 1 dòng 1'}]},
        {type: 'paragraph', attrs: {blockId: 'a2'}, content: [{type: 'text', text: 'Đáp án 1 dòng 2'}]},
        {type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: 'Đáp án 2'}]},
      ],
    };
    const ranges = resolveCornellCueRanges(adjacentContent, [q1, q2]);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]).toMatchObject({startIndex: 0, endIndex: 1, reachesPageBottom: false});
    expect(ranges[1]).toMatchObject({startIndex: 2, endIndex: 2, reachesPageBottom: true});

    // Shared border adjacency flags: upper owns the seam, lower suppresses top border
    const adjFlags = getCornellPairAdjacencyFlags([
      {top: 0, bottom: 54},
      {top: 54, bottom: 81},
    ]);
    expect(adjFlags).toEqual([
      {touchingPrev: false, touchingNext: true},
      {touchingPrev: true, touchingNext: false},
    ]);

    // 2) Dragging shared border UP releases a2 as free notes and separates frames
    const shortenedQ1 = setCueEndBlock([q1, q2], q1.id, 'a1');
    const afterDragUp = resolveCornellCueRanges(adjacentContent, shortenedQ1);
    expect(afterDragUp[0]).toMatchObject({startIndex: 0, endIndex: 0});
    expect(afterDragUp[1]).toMatchObject({startIndex: 2, endIndex: 2});
    expect(afterDragUp.some((r) => 1 >= r.startIndex && 1 <= r.endIndex)).toBe(false);

    const separatedFlags = getCornellPairAdjacencyFlags([
      {top: 0, bottom: 27},
      {top: 54, bottom: 81},
    ]);
    expect(separatedFlags).toEqual([
      {touchingPrev: false, touchingNext: false},
      {touchingPrev: false, touchingNext: false},
    ]);

    // shouldClearExplicitEndBlock: false when stopped before free note, true at next cue boundary or blank line
    const blocks = adjacentContent.content;
    expect(shouldClearExplicitEndBlock(blocks, 0, 0, 2)).toBe(false);
    expect(shouldClearExplicitEndBlock(blocks, 0, 1, 2)).toBe(true);
    const withBlank = [
      {type: 'paragraph', attrs: {blockId: 'a1'}, content: [{type: 'text', text: '1'}]},
      {type: 'paragraph', content: []},
      {type: 'paragraph', attrs: {blockId: 'a2'}, content: [{type: 'text', text: '2'}]},
      {type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: '3'}]},
    ];
    expect(shouldClearExplicitEndBlock(withBlank, 0, 0, 3)).toBe(true);
    expect(shouldClearExplicitEndBlock(withBlank, 0, 2, 3)).toBe(false); // includes blank line -> keep explicit end

    // 3) Typing/Enter inside pair 1 pushes pair 2 down without merging
    const afterInsert = {
      type: 'doc',
      content: [
        {type: 'paragraph', attrs: {blockId: 'a1'}, content: [{type: 'text', text: 'Đáp án 1 dòng 1'}]},
        {type: 'paragraph', attrs: {blockId: 'a2'}, content: [{type: 'text', text: 'Đáp án 1 dòng 2'}]},
        {type: 'paragraph', content: [{type: 'text', text: 'Dòng gõ thêm'}]},
        {type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: 'Đáp án 2'}]},
      ],
    };
    const pushedRanges = resolveCornellCueRanges(afterInsert, [q1, q2]);
    expect(pushedRanges[0]).toMatchObject({startIndex: 0, endIndex: 2});
    expect(pushedRanges[1]).toMatchObject({startIndex: 3, endIndex: 3});

    // 4) Mid-block split inside explicit endBlockId moves endBlockId onto the trailing split block
    expect(findCueToExtendOnSplit(shortenedQ1, 'a1', null)?.id).toBe(q1.id);
    expect(findCueToExtendOnSplit(shortenedQ1, 'a1', 'b1')).toBeNull();
    expect(findCueToExtendOnSplit([q1, q2], 'a1', null)).toBeNull();
  });
});
