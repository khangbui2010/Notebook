import type {Schema} from '@tiptap/pm/model';
import type {NotebookPage, TocItem} from '../../types/notebook';
import {buildBlockLocationMap, buildPageIndexMap, resolveTocLocation} from '../../utils/tocTree';

export type SearchMetaKind =
  | 'title'
  | 'bookmarkName'
  | 'bookmarkDescription'
  | 'tocItem'
  | 'floatCode'
  | 'floatMath'
  | 'graphTitle'
  | 'cornellCue'
  | 'cornellSummary';

export interface SearchMatch {
  pageIndex: number;
  pageId: string;
  from: number;
  to: number;
  isMathAtom: boolean;
  tableId?: string;
  rowIndex?: number;
  colIndex?: number;
  metaKind?: SearchMetaKind;
  tocItemId?: string;
  floatId?: string;
  graphId?: string;
  snippet?: string;
}

/**
 * Normalizes a string for Vietnamese-accurate case-insensitive matching.
 * Uses Unicode NFC so composed/decomposed diacritics match reliably while
 * preserving tone marks and letter shapes (e.g. "Việt" matches "việt", NOT "viet").
 */
export function normalizeViSearch(input: string): string {
  return input.normalize('NFC').toLocaleLowerCase('vi-VN');
}

/**
 * Maps match ranges found in an NFC-normalized lowercase string back to
 * character offsets in the original JS string (handles decomposed combining marks).
 */
export function findNormalizedRanges(
  original: string,
  normalizedNeedle: string,
): Array<{start: number; end: number}> {
  if (!original || !normalizedNeedle) return [];

  // Fast path: if original already has identical length after NFC + lowercase
  const normOriginal = normalizeViSearch(original);
  if (normOriginal.length === original.length) {
    const ranges: Array<{start: number; end: number}> = [];
    let idx = 0;
    while (idx <= normOriginal.length - normalizedNeedle.length) {
      const found = normOriginal.indexOf(normalizedNeedle, idx);
      if (found === -1) break;
      ranges.push({start: found, end: found + normalizedNeedle.length});
      idx = found + Math.max(1, normalizedNeedle.length);
    }
    return ranges;
  }

  // Exact mapping path for NFD / combining sequences (maps normalized char index -> original UTF-16 index)
  let built = '';
  const mapToOrigStart: number[] = [];
  const mapToOrigEnd: number[] = [];

  // Iterate by grapheme clusters (or base + combining marks)
  let i = 0;
  while (i < original.length) {
    let j = i + 1;
    // Consume any following combining marks
    while (j < original.length && /\p{M}/u.test(original[j])) {
      j += 1;
    }
    const cluster = original.slice(i, j);
    const normCluster = normalizeViSearch(cluster);
    for (let k = 0; k < normCluster.length; k += 1) {
      mapToOrigStart.push(i);
      mapToOrigEnd.push(j);
    }
    built += normCluster;
    i = j;
  }

  const ranges: Array<{start: number; end: number}> = [];
  let idx = 0;
  while (idx <= built.length - normalizedNeedle.length) {
    const found = built.indexOf(normalizedNeedle, idx);
    if (found === -1) break;
    const origStart = mapToOrigStart[found] ?? 0;
    const origEnd = mapToOrigEnd[found + normalizedNeedle.length - 1] ?? original.length;
    ranges.push({start: origStart, end: origEnd});
    idx = found + Math.max(1, normalizedNeedle.length);
  }
  return ranges;
}

/**
 * Searches all pages of the notebook (body text, math formulas, and floating tables)
 * using exact ProseMirror document positions without mounting editors for closed pages.
 */
export function findAllMatchesInNotebook(
  pages: NotebookPage[],
  rawQuery: string,
  schema: Schema,
  toc?: TocItem[],
): SearchMatch[] {
  const needle = normalizeViSearch(rawQuery);
  if (!needle) return [];

  const matches: SearchMatch[] = [];

  // Match custom tree TOC item titles first (lightweight metadata scan)
  if (Array.isArray(toc) && toc.length > 0) {
    const blockMap = buildBlockLocationMap(pages);
    const pageIndexMap = buildPageIndexMap(pages);
    for (const item of toc) {
      if (item.title && findNormalizedRanges(item.title, needle).length > 0) {
        const loc = resolveTocLocation(item, blockMap, pageIndexMap);
        const targetPageIndex = loc.pageIndex ?? 0;
        const targetPageId = pages[targetPageIndex]?.id ?? pages[0]?.id ?? '';
        matches.push({
          pageIndex: targetPageIndex,
          pageId: targetPageId,
          from: 0,
          to: 0,
          isMathAtom: false,
          metaKind: 'tocItem',
          tocItemId: item.id,
          snippet: item.title,
        });
      }
    }
  }

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex];

    // Match bookmark metadata (lightweight, no ProseMirror parse needed)
    if (page.bookmarked) {
      if (
        page.bookmarkName &&
        findNormalizedRanges(page.bookmarkName, needle).length > 0
      ) {
        matches.push({
          pageIndex,
          pageId: page.id,
          from: 0,
          to: 0,
          isMathAtom: false,
          metaKind: 'bookmarkName',
          snippet: page.bookmarkName,
        });
      }
      if (
        page.bookmarkDescription &&
        findNormalizedRanges(page.bookmarkDescription, needle).length > 0
      ) {
        matches.push({
          pageIndex,
          pageId: page.id,
          from: 0,
          to: 0,
          isMathAtom: false,
          metaKind: 'bookmarkDescription',
          snippet: page.bookmarkDescription,
        });
      }
    }

    try {
      const pmDoc = schema.nodeFromJSON(page.content);
      pmDoc.descendants((node, pos) => {
        if (node.isText && typeof node.text === 'string') {
          const ranges = findNormalizedRanges(node.text, needle);
          for (const r of ranges) {
            matches.push({
              pageIndex,
              pageId: page.id,
              from: pos + r.start,
              to: pos + r.end,
              isMathAtom: false,
            });
          }
          return false;
        }

        if (node.type.name === 'mathInline' || node.type.name === 'mathBlock') {
          const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : '';
          if (latex && findNormalizedRanges(latex, needle).length > 0) {
            matches.push({
              pageIndex,
              pageId: page.id,
              from: pos,
              to: pos + node.nodeSize,
              isMathAtom: true,
            });
          }
          return false;
        }

        return true;
      });
    } catch {
      // Skip malformed page content safely
    }

    const tables = Array.isArray(page.tables) ? page.tables : [];
    for (const table of tables) {
      for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
        const row = table.rows[rowIndex];
        for (let colIndex = 0; colIndex < row.length; colIndex += 1) {
          const cell = row[colIndex];
          try {
            const cellDoc = schema.nodeFromJSON(cell.content);
            cellDoc.descendants((node, pos) => {
              if (node.isText && typeof node.text === 'string') {
                const ranges = findNormalizedRanges(node.text, needle);
                for (const r of ranges) {
                  matches.push({
                    pageIndex,
                    pageId: page.id,
                    from: pos + r.start,
                    to: pos + r.end,
                    isMathAtom: false,
                    tableId: table.id,
                    rowIndex,
                    colIndex,
                  });
                }
                return false;
              }
              return true;
            });
          } catch {
            // Skip malformed cell content safely
          }
        }
      }
    }

    const floats = Array.isArray(page.floats) ? page.floats : [];
    for (const fl of floats) {
      if (fl.kind === 'code') {
        const ranges = findNormalizedRanges(fl.code, needle);
        for (const r of ranges) {
          matches.push({
            pageIndex,
            pageId: page.id,
            from: r.start,
            to: r.end,
            isMathAtom: false,
            metaKind: 'floatCode',
            floatId: fl.id,
            snippet: fl.code.slice(Math.max(0, r.start - 16), r.end + 24),
          });
        }
      } else if (fl.kind === 'math') {
        if (fl.latex && findNormalizedRanges(fl.latex, needle).length > 0) {
          matches.push({
            pageIndex,
            pageId: page.id,
            from: 0,
            to: fl.latex.length,
            isMathAtom: true,
            metaKind: 'floatMath',
            floatId: fl.id,
            snippet: fl.latex,
          });
        }
      }
    }

    const graphs = Array.isArray(page.graphs) ? page.graphs : [];
    for (const gr of graphs) {
      if (gr.title && findNormalizedRanges(gr.title, needle).length > 0) {
        matches.push({
          pageIndex,
          pageId: page.id,
          from: 0,
          to: 0,
          isMathAtom: false,
          metaKind: 'graphTitle',
          graphId: gr.id,
          snippet: gr.title,
        });
      }
    }

    if (page.cornell) {
      const cues = Array.isArray(page.cornell.cues) ? page.cornell.cues : [];
      for (const cue of cues) {
        if (cue.text && findNormalizedRanges(cue.text, needle).length > 0) {
          matches.push({
            pageIndex,
            pageId: page.id,
            from: 0,
            to: 0,
            isMathAtom: false,
            metaKind: 'cornellCue',
            snippet: cue.text,
          });
        }
      }
      if (page.cornell.cueText && findNormalizedRanges(page.cornell.cueText, needle).length > 0) {
        matches.push({
          pageIndex,
          pageId: page.id,
          from: 0,
          to: 0,
          isMathAtom: false,
          metaKind: 'cornellCue',
          snippet: page.cornell.cueText,
        });
      }
      if (
        page.cornell.summaryText &&
        findNormalizedRanges(page.cornell.summaryText, needle).length > 0
      ) {
        matches.push({
          pageIndex,
          pageId: page.id,
          from: 0,
          to: 0,
          isMathAtom: false,
          metaKind: 'cornellSummary',
          snippet: page.cornell.summaryText,
        });
      }
    }
  }

  return matches;
}
