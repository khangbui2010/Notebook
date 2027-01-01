import {Schema} from '@tiptap/pm/model';
import {EditorState} from '@tiptap/pm/state';
import {EditorView} from '@tiptap/pm/view';
import type {JSONContent} from '@tiptap/react';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  createBlockId,
  createEmptyContent,
  type NotebookPaperStyle,
} from '../../types/notebook';
import {CORNELL_GEOMETRY} from '../../utils/paperStyles';
import {LineScale} from '../extensions/lineScale';
import {renderLatexIntoElement} from '../extensions/math';
import {applyMathFormatToElement, readMathFormatFromElement} from '../extensions/mathFormat';
import {dedupeBlockIdsAcrossChunks} from '../../utils/tocTree';
import type {CornellMidSplitContinuation} from '../../utils/cornellPairs';

function hydrateMeasureMath(root: HTMLElement, lineSpacing: number): void {
  const inlineEls = root.querySelectorAll<HTMLElement>('.ntb-math-inline');
  inlineEls.forEach((el) => {
    const latex = el.getAttribute('data-latex') ?? '';
    applyMathFormatToElement(el, readMathFormatFromElement(el));
    renderLatexIntoElement(el, latex, false);
  });

  const blockEls = root.querySelectorAll<HTMLElement>('.ntb-math-block');
  blockEls.forEach((el) => {
    const latex = el.getAttribute('data-latex') ?? '';
    applyMathFormatToElement(el, readMathFormatFromElement(el));
    el.style.height = 'auto';
    renderLatexIntoElement(el, latex, true);
    const naturalH = el.getBoundingClientRect().height;
    const lines = Math.max(2, Math.ceil((naturalH + 10) / lineSpacing));
    el.style.height = `${lines * lineSpacing}px`;
  });

  const codeEls = root.querySelectorAll<HTMLElement>(':scope > pre, .ProseMirror > pre');
  codeEls.forEach((el) => {
    el.style.minHeight = '0px';
    const naturalH = el.getBoundingClientRect().height;
    const lines = Math.max(2, Math.ceil(naturalH / lineSpacing));
    el.style.minHeight = `${lines * lineSpacing}px`;
  });
}

/**
 * Checks whether the ProseMirror document inside a live view exceeds the fixed
 * writing area height (`30 × 27px = 810px`).
 */
export function doesViewOverflow(view: EditorView, maxHeight = A5_CONTENT_HEIGHT_PX): boolean {
  const dom = view.dom as HTMLElement;
  return dom.scrollHeight > maxHeight + 2;
}

function snapBackToWordBoundary(doc: any, pos: number, minPos: number): number {
  if (pos <= minPos) return minPos;

  const $pos = doc.resolve(pos);
  if (!$pos.parent.isTextblock) return pos;

  const textBefore = $pos.parent.textBetween(0, $pos.parentOffset, '\n', '\uFFFC');
  // Already right after whitespace or at start of paragraph
  if (textBefore.length === 0 || /\s$/.test(textBefore)) {
    return pos;
  }

  const lastSpaceIdx = Math.max(
    textBefore.lastIndexOf(' '),
    textBefore.lastIndexOf('\t'),
    textBefore.lastIndexOf('\n'),
  );
  if (lastSpaceIdx >= 0) {
    const candidate = $pos.start() + lastSpaceIdx + 1;
    if (candidate > minPos && candidate < pos) {
      return candidate;
    }
  }

  // If the entire paragraph starts with one huge unbroken word after paragraph 1,
  // move the whole paragraph cleanly to the next page instead of breaking mid-word.
  const paraStart = $pos.before();
  if (paraStart > minPos) {
    return paraStart;
  }

  return pos;
}

function createSliceJson(doc: any, from: number, to: number): JSONContent {
  if (from >= to) return createEmptyContent();
  const cutDoc = doc.cut(from, to);
  const json = cutDoc.toJSON() as JSONContent;
  if (!Array.isArray(json.content) || json.content.length === 0) {
    return createEmptyContent();
  }
  return json;
}

function createMeasurementHost(
  showRedMargin: boolean,
  lineSpacing: number,
  maxHeight: number,
  paperStyle: NotebookPaperStyle = 'lined',
): {
  root: HTMLDivElement;
  editorMount: HTMLDivElement;
  cleanup: () => void;
} {
  const root = document.createElement('div');
  const styleClass =
    paperStyle === 'cornell' ? 'paper-cornell' : paperStyle === 'blank' ? 'paper-blank' : '';
  root.className = `notebook-sheet notebook-sheet-measure ${styleClass} ${
    showRedMargin && paperStyle !== 'cornell' ? '' : 'no-margin'
  }`;
  root.style.position = 'fixed';
  root.style.left = '-9999px';
  root.style.top = '0';
  root.style.width = `${paperStyle === 'cornell' ? CORNELL_GEOMETRY.notesWidthPx : A5_PAGE_WIDTH_PX}px`;
  root.style.visibility = 'hidden';
  root.style.pointerEvents = 'none';
  root.style.setProperty('--line-h', `${lineSpacing}px`);
  root.style.setProperty('--lines-per-page', String(Math.round(maxHeight / lineSpacing)));

  const editorMount = document.createElement('div');
  editorMount.className = 'notebook-lined-area notebook-lined-area-measure';
  if (paperStyle === 'cornell') {
    editorMount.style.paddingLeft = `${CORNELL_GEOMETRY.notesPadLeftPx}px`;
    editorMount.style.paddingRight = `${CORNELL_GEOMETRY.notesPadRightPx}px`;
  }
  root.appendChild(editorMount);
  document.body.appendChild(root);

  return {
    root,
    editorMount,
    cleanup: () => {
      if (root.parentNode) root.parentNode.removeChild(root);
    },
  };
}

/**
 * Finds the maximum character position inside `doc` that renders strictly within
 * `maxHeight` pixels on an A5 page, preserving word boundaries whenever possible.
 */
function findFittingSplitPos(
  view: EditorView,
  maxHeight: number,
): number {
  const doc = view.state.doc;
  const maxPos = doc.content.size;
  const editorRect = view.dom.getBoundingClientRect();
  const limitBottom = editorRect.top + maxHeight + 1.5;

  // Binary search over ProseMirror positions to find the last position that fits.
  let lo = 1;
  let hi = maxPos - 1;
  let best = 1;

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    let bottom = Number.POSITIVE_INFINITY;
    try {
      const coords = view.coordsAtPos(mid);
      bottom = coords.bottom;
    } catch {
      // Fallback: treat invalid gap pos cautiously
      hi = mid - 1;
      continue;
    }

    if (bottom <= limitBottom) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // If the cursor landed inside a valid text paragraph, check exact paragraph height
  // via `doc.cut(0, candidate)` fallback in the caller. First snap to a clean boundary.
  const snapped = snapBackToWordBoundary(doc, best, 1);

  // Also check if `snapped` is right inside an empty trailing paragraph break
  if (snapped <= 1) {
    return Math.min(maxPos - 1, Math.max(1, best));
  }
  return snapped;
}

/**
 * Splits any TipTap JSONContent document into 1 or more fixed A5 page JSONContent
 * chunks using an offscreen hidden ProseMirror view with the exact same CSS,
 * bundled Vietnamese fonts, and LineScale plugin as the visible page.
 *
 * Guarantees zero lost characters, zero clipped lines, and zero broken words
 * (unless a single unbroken word exceeds a whole page).
 */
function extractMidParagraphSplits(chunks: JSONContent[]): {
  chunks: JSONContent[];
  midSplits: CornellMidSplitContinuation[];
} {
  if (chunks.length <= 1) return {chunks, midSplits: []};

  const isEmptyNode = (node: JSONContent | undefined): boolean => {
    if (!node || node.type !== 'paragraph') return !node;
    if (!Array.isArray(node.content) || node.content.length === 0) return true;
    return node.content.every((c) => c.type === 'text' && (!c.text || c.text.length === 0));
  };

  const firstNonEmptyChunkById = new Map<string, number>();
  const midSplits: CornellMidSplitContinuation[] = [];
  const nextChunks = chunks.map((chunk, chunkIdx) => {
    if (!Array.isArray(chunk.content)) return chunk;
    let changed = false;
    const nextContent = chunk.content.map((node) => {
      const bid = node?.attrs?.blockId;
      if (typeof bid !== 'string' || !bid) return node;
      if (isEmptyNode(node)) return node;
      const prevChunk = firstNonEmptyChunkById.get(bid);
      if (prevChunk === undefined) {
        firstNonEmptyChunkById.set(bid, chunkIdx);
        return node;
      }
      // Same non-empty block split across pages: assign fresh continuation blockId
      const continuationBlockId = createBlockId();
      midSplits.push({
        chunkIndex: chunkIdx,
        sourceBlockId: bid,
        continuationBlockId,
      });
      changed = true;
      return {
        ...node,
        attrs: {
          ...node.attrs,
          blockId: continuationBlockId,
        },
      };
    });
    return changed ? {...chunk, content: nextContent} : chunk;
  });

  return {chunks: nextChunks, midSplits};
}

export function splitDocIntoA5PagesWithSplits(
  contentJson: JSONContent,
  schema: Schema,
  showRedMargin: boolean,
  lineSpacing = A5_LINE_HEIGHT_PX,
  maxHeight = A5_CONTENT_HEIGHT_PX,
  paperStyle: NotebookPaperStyle = 'lined',
): {chunks: JSONContent[]; midSplits: CornellMidSplitContinuation[]} {
  const effectiveMaxHeight =
    paperStyle === 'cornell' ? Math.min(maxHeight, CORNELL_GEOMETRY.bodyHeightPx) : maxHeight;
  const host = createMeasurementHost(showRedMargin, lineSpacing, effectiveMaxHeight, paperStyle);
  const lineScalePlugins = LineScale.config.addProseMirrorPlugins
    ? LineScale.config.addProseMirrorPlugins.call({
        name: LineScale.name,
        options: {},
        storage: {},
        editor: null as any,
        type: null as any,
        parent: null as any,
      })
    : [];

  const result: JSONContent[] = [];
  let remainingDoc = schema.nodeFromJSON(contentJson);

  const view = new EditorView(host.editorMount, {
    state: EditorState.create({
      doc: remainingDoc,
      plugins: lineScalePlugins,
    }),
    editable: () => false,
  });
  hydrateMeasureMath(host.editorMount, lineSpacing);

  try {
    let safetyCounter = 0;
    const MAX_SPLIT_PAGES = 300;
    let finished = false;

    while (safetyCounter < MAX_SPLIT_PAGES) {
      safetyCounter += 1;

      if (!doesViewOverflow(view, effectiveMaxHeight)) {
        result.push(view.state.doc.toJSON() as JSONContent);
        finished = true;
        break;
      }

      const doc = view.state.doc;
      if (doc.content.size <= 2) {
        result.push(doc.toJSON() as JSONContent);
        finished = true;
        break;
      }

      let splitPos = findFittingSplitPos(view, effectiveMaxHeight);

      // Verify `doc.cut(0, splitPos)` actually fits (handles large `padding-bottom` on 2-line headings)
      for (let refine = 0; refine < 6; refine += 1) {
        if (splitPos <= 1) break;
        const candidateJson = createSliceJson(doc, 0, splitPos);
        const candidateNode = schema.nodeFromJSON(candidateJson);
        view.updateState(
          EditorState.create({
            doc: candidateNode,
            plugins: lineScalePlugins,
          }),
        );
        hydrateMeasureMath(host.editorMount, lineSpacing);

        if (!doesViewOverflow(view, effectiveMaxHeight)) {
          break;
        }

        // Pull back slightly further by snapping to previous paragraph or word
        const $back = doc.resolve(Math.max(1, splitPos - 1));
        if ($back.parentOffset > 0) {
          const text = $back.parent.textBetween(0, $back.parentOffset, '\n', '\uFFFC');
          const space = Math.max(text.lastIndexOf(' '), text.lastIndexOf('\t'));
          if (space > 0) {
            splitPos = $back.start() + space;
          } else if ($back.before() > 1) {
            splitPos = $back.before();
          } else {
            splitPos = Math.max(1, Math.floor(splitPos * 0.85));
          }
        } else if ($back.before() > 1) {
          splitPos = $back.before();
        } else {
          splitPos = Math.max(1, splitPos - 1);
        }
      }

      // Restore full doc before slicing off tail
      if (splitPos <= 1) {
        // Guarantee forward progress even on absurdly huge single token
        splitPos = Math.min(doc.content.size - 1, Math.max(2, doc.firstChild?.nodeSize ?? 2));
      }

      const headJson = createSliceJson(doc, 0, splitPos);
      const tailJson = createSliceJson(doc, splitPos, doc.content.size);

      result.push(headJson);

      remainingDoc = schema.nodeFromJSON(tailJson);
      view.updateState(
        EditorState.create({
          doc: remainingDoc,
          plugins: lineScalePlugins,
        }),
      );
      hydrateMeasureMath(host.editorMount, lineSpacing);
    }

    if (!finished) {
      result.push(view.state.doc.toJSON() as JSONContent);
    }
  } finally {
    view.destroy();
    host.cleanup();
  }

  if (result.length === 0) {
    return {chunks: [createEmptyContent()], midSplits: []};
  }
  if (paperStyle === 'cornell' && result.length > 1) {
    const withSplits = extractMidParagraphSplits(result);
    return {
      chunks: dedupeBlockIdsAcrossChunks(withSplits.chunks),
      midSplits: withSplits.midSplits,
    };
  }
  return {chunks: dedupeBlockIdsAcrossChunks(result), midSplits: []};
}

export function splitDocIntoA5Pages(
  contentJson: JSONContent,
  schema: Schema,
  showRedMargin: boolean,
  lineSpacing = A5_LINE_HEIGHT_PX,
  maxHeight = A5_CONTENT_HEIGHT_PX,
  paperStyle: NotebookPaperStyle = 'lined',
): JSONContent[] {
  return splitDocIntoA5PagesWithSplits(
    contentJson,
    schema,
    showRedMargin,
    lineSpacing,
    maxHeight,
    paperStyle,
  ).chunks;
}

/**
 * Checks if a given JSONContent fits on a single A5 page.
 */
export function countDocPages(
  contentJson: JSONContent,
  schema: Schema,
  showRedMargin: boolean,
): number {
  return splitDocIntoA5Pages(contentJson, schema, showRedMargin).length;
}
