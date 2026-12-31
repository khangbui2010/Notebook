import {Editor} from '@tiptap/core';
import {describe, expect, it} from 'vitest';
import {createNotebookExtensions} from '../src/editor/extensions';
import {sanitizeTocItems, type NotebookPage, type TocItem} from '../src/types/notebook';
import {
  buildBlockLocationMap,
  buildPageIndexMap,
  getNonRedactedTextForToc,
  getTocSiblingMoveState,
  moveTocItem,
  resolveTocLocation,
} from '../src/utils/tocTree';

function sampleTree(): TocItem[] {
  return [
    {id: 'a', title: 'Chương 1', parentId: null, anchorPageId: 'p1'},
    {id: 'a1', title: 'Mục 1.1', parentId: 'a', anchorBlockId: 'b1'},
    {id: 'a2', title: 'Mục 1.2', parentId: 'a', anchorBlockId: 'b2'},
    {id: 'b', title: 'Chương 2', parentId: null, anchorPageId: 'p2'},
  ];
}

describe('tocTree', () => {
  it('di chuyển mục lên/xuống luôn mang theo mục con và không tạo vòng lặp cha-con', () => {
    const items = sampleTree();
    const moveState = getTocSiblingMoveState(items);
    expect(moveState.get('a')?.canMoveUp).toBe(false);
    expect(moveState.get('a')?.canMoveDown).toBe(true);
    expect(moveState.get('b')?.canMoveUp).toBe(true);
    expect(moveState.get('b')?.canMoveDown).toBe(false);

    // Move "a" (with children a1, a2) after "b"
    const moved = moveTocItem(items, 'a', 'b', 'after');
    expect(moved.map((i) => i.id)).toEqual(['b', 'a', 'a1', 'a2']);
    expect(moved.find((i) => i.id === 'a1')?.parentId).toBe('a');

    // Attempt cycle: move "a" inside its own child "a1" -> must be ignored
    const unchanged = moveTocItem(items, 'a', 'a1', 'inside');
    expect(unchanged).toEqual(items);
  });

  it('resolveTocLocation tìm đúng block, page, missing và unassigned', () => {
    const pages: NotebookPage[] = [
      {
        id: 'p1',
        bookmarked: false,
        content: {
          type: 'doc',
          content: [{type: 'paragraph', attrs: {blockId: 'b1'}, content: [{type: 'text', text: 'Hi'}]}],
        },
      },
      {
        id: 'p2',
        bookmarked: false,
        content: {type: 'doc', content: [{type: 'paragraph'}]},
      },
    ];
    const blockMap = buildBlockLocationMap(pages);
    const pageMap = buildPageIndexMap(pages);

    expect(resolveTocLocation({id: '1', title: 'B', parentId: null, anchorBlockId: 'b1'}, blockMap, pageMap)).toEqual({
      status: 'block',
      pageIndex: 0,
      pageNumber: 1,
      blockId: 'b1',
    });
    expect(resolveTocLocation({id: '2', title: 'P', parentId: null, anchorPageId: 'p2'}, blockMap, pageMap)).toEqual({
      status: 'page',
      pageIndex: 1,
      pageNumber: 2,
    });
    expect(resolveTocLocation({id: '3', title: 'M', parentId: null, anchorBlockId: 'missing'}, blockMap, pageMap).status).toBe('missing');
    expect(resolveTocLocation({id: '4', title: 'U', parentId: null}, blockMap, pageMap).status).toBe('unassigned');
  });

  it('sanitizeTocItems sửa id không hợp lệ thành id an toàn và tự tạo tiêu đề mặc định', () => {
    const clean = sanitizeTocItems([
      {id: 'good-1', title: '  Tiêu đề hợp lệ  ', parentId: 'nonexistent'},
      {id: 'bad id!', title: 'Giữ mục với ID mới', parentId: null},
      {id: 'good-2', title: '', parentId: 'good-1'},
    ]);
    expect(clean).toHaveLength(3);
    expect(clean[0].parentId).toBeNull();
    expect(clean[0].title).toBe('Tiêu đề hợp lệ');
    expect(clean[1].id).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(clean[2].title).toBe('Mục chưa đặt tên');
    expect(clean[2].parentId).toBe('good-1');
  });

  it('getNonRedactedTextForToc tuyệt đối không làm lộ chữ bị băng che', () => {
    const editor = new Editor({
      extensions: createNotebookExtensions(),
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {type: 'text', text: 'Công khai '},
              {type: 'text', text: 'MAT_KHAU', marks: [{type: 'redaction', attrs: {id: 'r1'}}]},
              {type: 'text', text: ' kết thúc'},
            ],
          },
        ],
      },
    });
    try {
      const text = getNonRedactedTextForToc(editor);
      expect(text).toContain('Công khai');
      expect(text).toContain('kết thúc');
      expect(text).not.toContain('MAT_KHAU');
    } finally {
      editor.destroy();
    }
  });
});
