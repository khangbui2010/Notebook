import {beforeEach, describe, expect, it} from 'vitest';
import {
  clearNotebookViewState,
  getLastOpenNotebookId,
  loadNotebookViewState,
  saveNotebookViewState,
  setLastOpenNotebookId,
} from '../src/utils/viewState';

describe('viewState', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('lưu và khôi phục riêng trạng thái xem, trang, con trỏ, zoom, ribbon, sidebar và presetMarks cho từng vở', () => {
    saveNotebookViewState('nb-1', {
      pageIndex: 3,
      pageId: 'pg-3',
      cursorPos: 42,
      scrollLeft: 12,
      scrollTop: 340,
      layoutMode: 'spread',
      fitToScreen: false,
      manualZoom: 1.5,
      ribbonTab: 'insert',
      sidebarOpen: true,
      sidebarTab: 'bookmarks',
      presetMarks: [
        {type: 'bold'},
        {type: 'italic'},
        {type: 'textStyle', attrs: {color: '#dc2626', fontSize: '20px', fontFamily: 'Be Vietnam Pro'}},
        {type: 'highlight', attrs: {color: '#fef08a'}},
      ],
      lastHighlightColor: '#fef08a',
    });

    saveNotebookViewState('nb-2', {
      pageIndex: 0,
      cursorPos: 1,
      layoutMode: 'single',
      fitToScreen: true,
      manualZoom: 1,
    });

    const s1 = loadNotebookViewState('nb-1');
    const s2 = loadNotebookViewState('nb-2');

    expect(s1).toMatchObject({
      pageIndex: 3,
      pageId: 'pg-3',
      cursorPos: 42,
      scrollLeft: 12,
      scrollTop: 340,
      layoutMode: 'spread',
      fitToScreen: false,
      manualZoom: 1.5,
      ribbonTab: 'insert',
      sidebarOpen: true,
      sidebarTab: 'bookmarks',
      lastHighlightColor: '#fef08a',
    });
    expect(s1?.presetMarks).toHaveLength(4);
    expect(s2?.pageIndex).toBe(0);
    expect(s2?.layoutMode).toBe('single');
    expect(s2?.fitToScreen).toBe(true);

    clearNotebookViewState('nb-1');
    expect(loadNotebookViewState('nb-1')).toBeNull();
    expect(loadNotebookViewState('nb-2')).not.toBeNull();
  });

  it('giới hạn giá trị zoom và scroll hợp lệ, nhớ lastOpenNotebookId', () => {
    saveNotebookViewState('nb-clamp', {
      pageIndex: -5,
      cursorPos: 0,
      scrollLeft: -20,
      scrollTop: 999999,
      layoutMode: 'single',
      manualZoom: 10,
    });

    const loaded = loadNotebookViewState('nb-clamp');
    expect(loaded?.pageIndex).toBe(0);
    expect(loaded?.cursorPos).toBe(1);
    expect(loaded?.scrollLeft).toBe(0);
    expect(loaded?.scrollTop).toBe(100000);
    expect(loaded?.manualZoom).toBe(2);

    setLastOpenNotebookId('nb-clamp');
    expect(getLastOpenNotebookId()).toBe('nb-clamp');
    setLastOpenNotebookId(null);
    expect(getLastOpenNotebookId()).toBeNull();
  });

  // Bug #8: localStorage tampering injects arbitrary CSS via presetMarks.attrs & lastHighlightColor
  it('BUG #8: lọc bỏ thuộc tính CSS không an toàn trong presetMarks và lastHighlightColor', () => {
    window.localStorage.setItem(
      'ntb-view-state:nb-sec',
      JSON.stringify({
        pageIndex: 0,
        cursorPos: 1,
        layoutMode: 'single',
        presetMarks: [
          {
            type: 'textStyle',
            attrs: {
              color: 'red; background-image: url(https://evil.example/x)',
              fontSize: '999px;position:fixed',
              fontFamily: 'Arial; background: url(javascript:alert(1))',
            },
          },
          {
            type: 'highlight',
            attrs: {color: 'expression(alert(1))'},
          },
        ],
        lastHighlightColor: '#fff;background:url(https://evil.example)',
      }),
    );

    const loaded = loadNotebookViewState('nb-sec');
    expect(loaded?.presetMarks?.[0].attrs).toBeUndefined();
    expect(loaded?.presetMarks?.[1].attrs).toBeUndefined();
    expect(loaded?.lastHighlightColor).toBeUndefined();
  });
});
