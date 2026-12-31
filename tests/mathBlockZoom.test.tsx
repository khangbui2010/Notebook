import {Editor, EditorContent} from '@tiptap/react';
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {createNotebookExtensions} from '../src/editor/extensions';
import {A5_LINE_HEIGHT_PX} from '../src/types/notebook';

(globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

describe('MathBlockView zoom invariance', () => {
  // Bug #14: MathBlockView reads inner.getBoundingClientRect().height (zoomed) instead of offsetHeight
  it('BUG #14: tính chiều cao khối công thức theo offsetHeight thay vì getBoundingClientRect() khi zoom 150%', async () => {
    const rafQueue: FrameRequestCallback[] = [];
    const origRaf = window.requestAnimationFrame;
    const origCaf = window.cancelAnimationFrame;
    window.requestAnimationFrame = (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    };
    window.cancelAnimationFrame = () => {};

    const origOffsetH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    const origBCR = HTMLElement.prototype.getBoundingClientRect;

    // Unscaled layout height = 40px -> ceil((40+10)/27) = 2 lines = 54px
    // Scaled 150% getBoundingClientRect height = 60px -> ceil((60+10)/27) = 3 lines = 81px
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        return 40;
      },
    });
    HTMLElement.prototype.getBoundingClientRect = vi.fn(() => ({
      top: 0,
      left: 0,
      right: 200,
      bottom: 60,
      width: 200,
      height: 60,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })) as unknown as () => DOMRect;

    const mount = document.createElement('div');
    document.body.appendChild(mount);
    const root = createRoot(mount);
    const editor = new Editor({
      extensions: createNotebookExtensions(),
      content: {
        type: 'doc',
        content: [{type: 'mathBlock', attrs: {latex: 'x^2'}}],
      },
    });

    try {
      await act(async () => {
        root.render(<EditorContent editor={editor} />);
      });
      await act(async () => {
        while (rafQueue.length > 0) {
          const cb = rafQueue.shift()!;
          cb(0);
        }
      });
      const outer = mount.querySelector<HTMLElement>('.ntb-math-block');
      expect(outer).not.toBeNull();
      // Expected unscaled height: max(2, ceil((40+10)/27)) * 27 = 54px
      expect(outer!.style.height).toBe(`${2 * A5_LINE_HEIGHT_PX}px`);
    } finally {
      await act(async () => {
        root.unmount();
      });
      editor.destroy();
      mount.remove();
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCaf;
      if (origOffsetH) {
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', origOffsetH);
      }
      HTMLElement.prototype.getBoundingClientRect = origBCR;
    }
  });
});
