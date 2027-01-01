import {beforeEach, describe, expect, it} from 'vitest';
import {
  clearNotebookViewState,
  getLastOpenNotebookId,
  loadNotebookViewState,
  pickNewerViewState,
  sanitizeNotebookViewState,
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

  it('ưu tiên trạng thái có thời gian updatedAt mới hơn giữa local và view.json trong tệp', () => {
    const older = sanitizeNotebookViewState({
      pageIndex: 1,
      cursorPos: 5,
      layoutMode: 'single',
      sidebarOpen: false,
      pageFlipEnabled: true,
      updatedAt: '2026-01-01T10:00:00.000Z',
    })!;
    const newer = sanitizeNotebookViewState({
      pageIndex: 4,
      cursorPos: 20,
      layoutMode: 'spread',
      sidebarOpen: true,
      pageFlipEnabled: false,
      updatedAt: '2026-02-01T10:00:00.000Z',
    })!;

    expect(pickNewerViewState(older, newer)).toBe(newer);
    expect(pickNewerViewState(newer, older)).toBe(newer);
    expect(pickNewerViewState(null, older)).toBe(older);
    expect(pickNewerViewState(older, null)).toBe(older);
    expect(pickNewerViewState(null, null)).toBeNull();
  });

  it('hoạt động an toàn khi môi trường không có localStorage', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        return undefined;
      },
    });
    try {
      expect(() =>
        saveNotebookViewState('nb-no-ls', {
          pageIndex: 2,
          cursorPos: 10,
          layoutMode: 'single',
        }),
      ).not.toThrow();
      expect(loadNotebookViewState('nb-no-ls')).toBeNull();
      expect(() => clearNotebookViewState('nb-no-ls')).not.toThrow();
      expect(() => setLastOpenNotebookId('nb-no-ls')).not.toThrow();
      expect(getLastOpenNotebookId()).toBeNull();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor);
      }
    }
  });
});
