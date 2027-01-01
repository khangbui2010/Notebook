import type {JSONContent} from '@tiptap/react';
import {Bookmark} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {getCoverOption} from '../../constants/covers';
import {ALLOWED_CODE_LANGUAGES, CODE_LANGUAGES, lowlight} from '../../editor/extensions/codeBlock';
import {isTallInlineLatex, renderLatexIntoElement} from '../../editor/extensions/math';
import {
  buildMathDomAttributes,
  computeParagraphLineSpan,
  extractFontSizePx,
  sanitizeMathFormatAttrs,
} from '../../editor/extensions/mathFormat';
import {
  A5_CONTENT_HEIGHT_PX,
  A5_LINE_HEIGHT_PX,
  A5_LINES_PER_PAGE,
  A5_PAGE_HEIGHT_PX,
  A5_PAGE_WIDTH_PX,
  getTableRowHeightsPx,
  TABLE_AREA_TOP_PX,
  type CornellCueItem,
  type NotebookDocument,
  type NotebookPage,
  type NotebookPageFloat,
  type NotebookPageGraph,
  type NotebookPageImage,
  type NotebookPageTable,
} from '../../types/notebook';
import {
  CORNELL_GEOMETRY,
  resolvePagePaperStyle,
} from '../../utils/paperStyles';
import {
  collectPageCornellBlockRects,
  getCornellPairAdjacencyFlags,
  isCueAnswerHidden,
  layoutCornellPairs,
  resolveCornellBlocksAndPairs,
  resolveCornellCueRanges,
  type CornellPairBlockBounds,
  type PlacedCornellPair,
} from '../../utils/cornellPairs';
import {
  getCellSpan,
  getReadableCellInkColor,
} from '../../utils/tableOps';
import {GraphSvg} from './../editor/GraphSvg';
import {HighlightedCodeStatic} from './../editor/PageFloatLayer';
import {
  computeTableGeometryLayout,
  renderStaticTableCellNodes,
} from '../editor/PageTableLayer';

export interface PrintJobOptions {
  fromPage: number; // 1-based inclusive
  toPage: number; // 1-based inclusive
  revealRedactions: boolean;
}

interface PrintDocumentProps {
  notebook: NotebookDocument;
  job: PrintJobOptions;
  getAssetUrl: (assetId: string) => string | null;
  onDone: () => void;
}

export interface BaselineMetrics {
  baselineY: number;
  largeShiftY: number;
}

export function measurePrintBaselineMetrics(lineHeight: number): BaselineMetrics {
  if (typeof document === 'undefined') {
    return {
      baselineY: Math.round(lineHeight * 0.74),
      largeShiftY: Math.round((lineHeight / 2) * 100) / 100,
    };
  }

  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-9999px';
  probe.style.top = '0';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  probe.style.width = '400px';
  probe.style.fontFamily = '"Patrick Hand", "Be Vietnam Pro", sans-serif';

  const makeRow = (fontSize: number, lh: number) => {
    const row = document.createElement('div');
    row.style.position = 'relative';
    row.style.fontSize = `${fontSize}px`;
    row.style.lineHeight = `${lh}px`;
    row.style.margin = '0';
    row.style.padding = '0';
    row.appendChild(document.createTextNode('Hg'));

    const marker = document.createElement('span');
    marker.style.display = 'inline-block';
    marker.style.width = '0';
    marker.style.height = '0';
    marker.style.verticalAlign = 'baseline';
    row.appendChild(marker);
    return {row, marker};
  };

  const single = makeRow(20, lineHeight);
  const large = makeRow(20, lineHeight * 2);
  probe.appendChild(single.row);
  probe.appendChild(large.row);
  document.body.appendChild(probe);

  const singleTop = single.row.getBoundingClientRect().top;
  const b1 = single.marker.getBoundingClientRect().bottom - singleTop;
  const largeTop = large.row.getBoundingClientRect().top;
  const b2 = large.marker.getBoundingClientRect().bottom - largeTop;
  document.body.removeChild(probe);

  const largeShiftY = b1 + lineHeight - b2;

  return {
    baselineY: Math.round(b1 * 100) / 100,
    largeShiftY: Math.round(largeShiftY * 100) / 100,
  };
}

function getParagraphLineSpan(node: JSONContent): 1 | 2 | 3 {
  if (!Array.isArray(node.content)) return 1;
  let maxFontSize = 0;
  let hasTallMath = false;
  for (const child of node.content) {
    if (child.type === 'mathInline') {
      const latex = typeof child.attrs?.latex === 'string' ? child.attrs.latex : '';
      if (isTallInlineLatex(latex)) hasTallMath = true;
      const mathSize = extractFontSizePx(child.attrs?.fontSize);
      if (mathSize !== null && mathSize > maxFontSize) maxFontSize = mathSize;
      continue;
    }
    if (Array.isArray(child.marks)) {
      for (const mark of child.marks) {
        if (mark.type === 'textStyle') {
          const size = extractFontSizePx(mark.attrs?.fontSize);
          if (size !== null && size > maxFontSize) maxFontSize = size;
        }
      }
    }
  }
  return computeParagraphLineSpan(maxFontSize, hasTallMath);
}

const PrintMathInline: React.FC<{latex: string; attrs?: Record<string, unknown>}> = ({
  latex,
  attrs,
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const format = sanitizeMathFormatAttrs(attrs);
  const {style, classNames, dataMathTextFont} = buildMathDomAttributes(format, {
    forDarkLift: false,
    latex,
  });

  useEffect(() => {
    if (!ref.current) return;
    renderLatexIntoElement(ref.current, latex, false);
  }, [latex, format.fontFamily, format.fontSize, format.bold, format.italic, format.underline]);

  return (
    <span
      className={['ntb-math-inline', ...classNames].filter(Boolean).join(' ')}
      style={style}
      data-math-mode="inline"
      data-math-text-font={dataMathTextFont}
      data-underline={format.underline ? 'true' : undefined}
    >
      <span ref={ref} className="ntb-math-inline-inner" />
    </span>
  );
};

const PrintMathBlock: React.FC<{latex: string; attrs?: Record<string, unknown>}> = ({
  latex,
  attrs,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const format = sanitizeMathFormatAttrs(attrs);
  const {style, classNames, dataMathTextFont} = buildMathDomAttributes(format, {
    forDarkLift: false,
    latex,
  });

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    renderLatexIntoElement(inner, latex, true);
    const naturalH = inner.offsetHeight;
    const lines = Math.max(2, Math.ceil((naturalH + 8) / A5_LINE_HEIGHT_PX));
    outer.style.height = `${lines * A5_LINE_HEIGHT_PX}px`;
  }, [
    latex,
    format.fontFamily,
    format.fontSize,
    format.bold,
    format.italic,
    format.underline,
    format.highlight,
  ]);

  return (
    <div
      ref={outerRef}
      className={['ntb-math-block', ...classNames].filter(Boolean).join(' ')}
      style={style}
      data-math-mode="block"
      data-math-text-font={dataMathTextFont}
      data-underline={format.underline ? 'true' : undefined}
    >
      <div ref={innerRef} className="ntb-math-block-inner" />
    </div>
  );
};

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: {className?: string[] | string};
  children?: HastNode[];
}

function renderHastNodes(nodes: HastNode[], keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.type === 'text') {
      return node.value ?? '';
    }
    if (node.type === 'element' && node.tagName === 'span') {
      const cls = Array.isArray(node.properties?.className)
        ? node.properties?.className.join(' ')
        : typeof node.properties?.className === 'string'
          ? node.properties.className
          : undefined;
      return (
        <span key={key} className={cls}>
          {Array.isArray(node.children) ? renderHastNodes(node.children, key) : null}
        </span>
      );
    }
    if (Array.isArray(node.children)) {
      return <React.Fragment key={key}>{renderHastNodes(node.children, key)}</React.Fragment>;
    }
    return null;
  });
}

const CODE_LABEL_MAP = new Map(CODE_LANGUAGES.map((l) => [l.value, l.label]));

const PrintCodeBlock: React.FC<{language: string; code: string}> = ({language, code}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const safeLang = ALLOWED_CODE_LANGUAGES.has(language) ? language : 'plaintext';
  const langLabel = CODE_LABEL_MAP.get(safeLang) ?? safeLang;

  const highlighted = useMemo<React.ReactNode>(() => {
    if (!code) return '\n';
    if (safeLang === 'plaintext') return code;
    try {
      const result = lowlight.highlight(safeLang, code);
      return renderHastNodes(result.children as HastNode[], 'tok');
    } catch {
      return code;
    }
  }, [safeLang, code]);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const naturalH = inner.offsetHeight;
    const lines = Math.max(2, Math.ceil(naturalH / A5_LINE_HEIGHT_PX));
    outer.style.height = `${lines * A5_LINE_HEIGHT_PX}px`;
  }, [code, safeLang]);

  return (
    <div ref={outerRef} className="ntb-code-block-outer">
      <div ref={innerRef} className="ntb-code-block">
        <div className="ntb-code-header">
          <span className="ntb-print-code-lang">{langLabel}</span>
        </div>
        <pre className="ntb-code-pre">
          <code className={`hljs language-${safeLang}`}>{highlighted}</code>
        </pre>
      </div>
    </div>
  );
};

function renderInlineNode(
  node: JSONContent,
  key: string,
  revealRedactions: boolean,
): React.ReactNode {
  if (node.type === 'hardBreak') {
    return <br key={key} />;
  }

  if (node.type === 'mathInline') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : '';
    return <PrintMathInline key={key} latex={latex} attrs={node.attrs} />;
  }

  if (node.type !== 'text' || typeof node.text !== 'string') {
    return null;
  }

  let el: React.ReactNode = node.text;
  const marks = Array.isArray(node.marks) ? node.marks : [];

  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    const markKey = `${key}-m${i}`;
    switch (mark.type) {
      case 'bold':
        el = <strong key={markKey}>{el}</strong>;
        break;
      case 'italic':
        el = <em key={markKey}>{el}</em>;
        break;
      case 'underline':
        el = <u key={markKey}>{el}</u>;
        break;
      case 'textStyle': {
        const style: React.CSSProperties = {};
        if (typeof mark.attrs?.fontFamily === 'string' && mark.attrs.fontFamily) {
          style.fontFamily = mark.attrs.fontFamily;
        }
        if (typeof mark.attrs?.fontSize === 'string' && mark.attrs.fontSize) {
          style.fontSize = mark.attrs.fontSize;
        }
        if (typeof mark.attrs?.color === 'string' && mark.attrs.color) {
          style.color = mark.attrs.color;
        }
        el = (
          <span key={markKey} style={style}>
            {el}
          </span>
        );
        break;
      }
      case 'highlight': {
        const color =
          typeof mark.attrs?.color === 'string' && mark.attrs.color
            ? mark.attrs.color
            : '#fef08a';
        el = (
          <mark key={markKey} style={{backgroundColor: color}}>
            {el}
          </mark>
        );
        break;
      }
      case 'redaction': {
        el = (
          <span
            key={markKey}
            className={revealRedactions ? 'ntb-redaction ntb-redaction-revealed' : 'ntb-redaction'}
          >
            {el}
          </span>
        );
        break;
      }
      default:
        break;
    }
  }

  return <React.Fragment key={key}>{el}</React.Fragment>;
}

function renderPageBlocks(
  content: JSONContent | null | undefined,
  revealRedactions: boolean,
): React.ReactNode {
  const blocks = Array.isArray(content?.content) ? content.content : [];
  if (blocks.length === 0) {
    return <p />;
  }

  return blocks.map((block, idx) => {
    const key = `b-${idx}`;

    if (block.type === 'mathBlock') {
      const latex = typeof block.attrs?.latex === 'string' ? block.attrs.latex : '';
      return <PrintMathBlock key={key} latex={latex} attrs={block.attrs} />;
    }

    if (block.type === 'codeBlock') {
      const lang = typeof block.attrs?.language === 'string' ? block.attrs.language : 'plaintext';
      const code = Array.isArray(block.content)
        ? block.content
            .map((child) => (child.type === 'text' && typeof child.text === 'string' ? child.text : ''))
            .join('')
        : '';
      return <PrintCodeBlock key={key} language={lang} code={code} />;
    }

    if (block.type === 'paragraph') {
      const rawIndent = Number(block.attrs?.indent ?? 0);
      const indent =
        Number.isFinite(rawIndent) && rawIndent >= 1 && rawIndent <= 8
          ? Math.floor(rawIndent)
          : undefined;
      const lineSpan = getParagraphLineSpan(block);
      const children = Array.isArray(block.content)
        ? block.content.map((child, cIdx) =>
            renderInlineNode(child, `${key}-c${cIdx}`, revealRedactions),
          )
        : null;

      const blockId =
        typeof block.attrs?.blockId === 'string' && block.attrs.blockId
          ? block.attrs.blockId
          : undefined;
      return (
        <p
          key={key}
          data-block-id={blockId}
          data-indent={indent ? String(indent) : undefined}
          data-line-span={lineSpan >= 2 ? String(lineSpan) : undefined}
        >
          {children && children.length > 0 ? children : null}
        </p>
      );
    }

    return null;
  });
}

const PrintImageLayer: React.FC<{
  images: NotebookPageImage[];
  layer: 'above' | 'below';
  getAssetUrl: (assetId: string) => string | null;
  maskedIds?: ReadonlySet<string>;
  offsetYById?: ReadonlyMap<string, number>;
}> = ({images, layer, getAssetUrl, maskedIds, offsetYById}) => {
  const filtered = images.filter((img) => img.layer === layer && !maskedIds?.has(img.id));
  if (filtered.length === 0) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{zIndex: layer === 'below' ? 1 : 4}}
    >
      {filtered.map((img) => {
        const url = getAssetUrl(img.assetId);
        if (!url) return null;
        const offsetYPx = offsetYById?.get(img.id) ?? 0;
        return (
          <img
            key={img.id}
            src={url}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              left: `${img.x * 100}%`,
              top: `calc(${img.y * 100}% + ${offsetYPx}px)`,
              width: `${img.width * 100}%`,
              height: `${img.height * 100}%`,
              objectFit: 'contain',
              filter: 'none',
            }}
          />
        );
      })}
    </div>
  );
};

const PrintTableItem: React.FC<{
  table: NotebookPageTable;
  revealRedactions: boolean;
}> = ({table, revealRedactions}) => {
  const [rowHeights, setRowHeights] = useState<number[]>(() =>
    getTableRowHeightsPx(table, A5_LINE_HEIGHT_PX),
  );
  const measureRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useLayoutEffect(() => {
    const savedHeights = getTableRowHeightsPx(table, A5_LINE_HEIGHT_PX);
    const nextHeights = table.rows.map((row, rIdx) => {
      let maxH = savedHeights[rIdx] ?? A5_LINE_HEIGHT_PX;
      for (const cell of row) {
        if (!cell || cell.mergedInto) continue;
        const {rowSpan} = getCellSpan(cell);
        if (rowSpan > 1) continue;
        const el = measureRefs.current.get(cell.id);
        if (el) {
          const h = el.offsetHeight;
          if (h > maxH) maxH = h;
        }
      }
      return Math.max(1, Math.ceil((maxH - 0.5) / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
    });
    for (let r = 0; r < table.rows.length; r += 1) {
      for (const cell of table.rows[r]) {
        if (!cell || cell.mergedInto) continue;
        const {rowSpan} = getCellSpan(cell);
        if (rowSpan <= 1) continue;
        const el = measureRefs.current.get(cell.id);
        if (!el) continue;
        const endR = Math.min(table.rows.length - 1, r + rowSpan - 1);
        let spanSum = 0;
        for (let rr = r; rr <= endR; rr += 1) spanSum += nextHeights[rr];
        const needed =
          Math.max(1, Math.ceil((el.offsetHeight - 0.5) / A5_LINE_HEIGHT_PX)) * A5_LINE_HEIGHT_PX;
        if (needed > spanSum) nextHeights[endR] += needed - spanSum;
      }
    }
    setRowHeights((prev) =>
      prev.length === nextHeights.length && prev.every((v, i) => v === nextHeights[i])
        ? prev
        : nextHeights,
    );
  }, [table]);

  const layout = computeTableGeometryLayout(table.colWidths, rowHeights);
  const borderStyle = table.borderStyle ?? 'all';
  const borderColor = table.borderColor ?? undefined;
  const borderWidth = table.borderWidth ?? 1;
  const maxY = Math.max(
    0,
    Math.floor((A5_CONTENT_HEIGHT_PX - layout.totalHeight) / A5_LINE_HEIGHT_PX) * A5_LINE_HEIGHT_PX,
  );
  const safeY = Math.max(0, Math.min(maxY, table.y));

  return (
    <div
      className="ntb-table-wrap absolute"
      style={{left: `${table.x}px`, top: `${safeY}px`, width: `${layout.totalWidth}px`}}
    >
      <div
        className={`ntb-table-grid border-${borderStyle}`}
        style={{
          position: 'relative',
          width: `${layout.totalWidth}px`,
          height: `${layout.totalHeight}px`,
          ...(borderColor ? ({'--ntb-table-border-color': borderColor} as React.CSSProperties) : {}),
          ...(borderWidth !== 1
            ? ({'--ntb-table-border-width': `${borderWidth}px`} as React.CSSProperties)
            : {}),
        }}
      >
        {table.rows.map((row, rIdx) =>
          row.map((cell, cIdx) => {
            if (!cell || cell.mergedInto) return null;
            const {colSpan, rowSpan} = getCellSpan(cell);
            const cEnd = Math.min(table.colWidths.length - 1, cIdx + colSpan - 1);
            const rEnd = Math.min(table.rows.length - 1, rIdx + rowSpan - 1);
            let cellW = 0;
            for (let cc = cIdx; cc <= cEnd; cc += 1) cellW += table.colWidths[cc] ?? 44;
            let cellH = 0;
            for (let rr = rIdx; rr <= rEnd; rr += 1) cellH += rowHeights[rr] ?? A5_LINE_HEIGHT_PX;
            const isHeaderCell = Boolean(table.headerRow && rIdx === 0);
            const isRightEdge = cEnd === table.colWidths.length - 1;
            const isBottomEdge = rEnd === table.rows.length - 1;
            const readableInk = getReadableCellInkColor(cell.bgColor);
            const justifyContent =
              cell.verticalAlign === 'middle'
                ? 'center'
                : cell.verticalAlign === 'bottom'
                  ? 'flex-end'
                  : 'flex-start';
            return (
              <div
                key={cell.id}
                data-cell-bg={cell.bgColor ? 'true' : undefined}
                className={`ntb-table-cell ${isHeaderCell ? 'ntb-table-header-cell' : ''}`}
                style={{
                  position: 'absolute',
                  left: `${layout.colLefts[cIdx]}px`,
                  top: `${layout.rowTops[rIdx]}px`,
                  width: `${cellW}px`,
                  height: `${cellH}px`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent,
                  textAlign: cell.textAlign ?? 'left',
                  backgroundColor: cell.bgColor ?? undefined,
                  color: readableInk,
                  ...(borderStyle === 'all' && !isRightEdge
                    ? ({
                        '--ntb-cell-border-r': `${borderWidth}px solid ${borderColor ?? 'var(--table-border)'}`,
                      } as React.CSSProperties)
                    : {}),
                  ...(borderStyle === 'all' && !isBottomEdge
                    ? ({
                        '--ntb-cell-border-b': `${borderWidth}px solid ${borderColor ?? 'var(--table-border)'}`,
                      } as React.CSSProperties)
                    : {}),
                }}
              >
                <div
                  ref={(node) => {
                    if (node) measureRefs.current.set(cell.id, node);
                    else measureRefs.current.delete(cell.id);
                  }}
                  className="ntb-table-cell-measure"
                  style={readableInk ? {color: readableInk} : undefined}
                >
                  <div className="ntb-table-cell-static">
                    {renderStaticTableCellNodes(cell.content, {
                      revealAllRedactions: revealRedactions,
                    })}
                  </div>
                </div>
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
};

const PrintTableLayer: React.FC<{
  tables: NotebookPageTable[];
  revealRedactions: boolean;
  maskedIds?: ReadonlySet<string>;
  offsetYById?: ReadonlyMap<string, number>;
}> = ({tables, revealRedactions, maskedIds, offsetYById}) => {
  const visibleTables = tables.filter((t) => !maskedIds?.has(t.id));
  if (visibleTables.length === 0) return null;
  return (
    <div
      className="pointer-events-none absolute left-0 right-0 overflow-hidden"
      style={{
        top: `${TABLE_AREA_TOP_PX}px`,
        height: `${A5_CONTENT_HEIGHT_PX}px`,
        zIndex: 6,
      }}
    >
      {visibleTables.map((table) => {
        const offsetYPx = offsetYById?.get(table.id) ?? 0;
        const shifted = offsetYPx ? {...table, y: table.y + offsetYPx} : table;
        return (
          <PrintTableItem
            key={table.id}
            table={shifted}
            revealRedactions={revealRedactions}
          />
        );
      })}
    </div>
  );
};

const PrintGraphLayer: React.FC<{
  graphs: NotebookPageGraph[];
  layer: 'above' | 'below';
  maskedIds?: ReadonlySet<string>;
  offsetYById?: ReadonlyMap<string, number>;
}> = ({graphs, layer, maskedIds, offsetYById}) => {
  const filtered = graphs.filter((g) => g.layer === layer && !maskedIds?.has(g.id));
  if (filtered.length === 0) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{zIndex: layer === 'below' ? 1 : 5}}
    >
      {filtered.map((graph) => {
        const offsetYPx = offsetYById?.get(graph.id) ?? 0;
        return (
          <div
            key={graph.id}
            style={{
              position: 'absolute',
              left: `${graph.x * 100}%`,
              top: `calc(${graph.y * 100}% + ${offsetYPx}px)`,
              width: `${graph.width * 100}%`,
              height: `${graph.height * 100}%`,
            }}
          >
            <GraphSvg
              graph={graph}
              width={graph.width * A5_PAGE_WIDTH_PX}
              height={graph.height * A5_PAGE_HEIGHT_PX}
              printMode
              clipIdSuffix={`print-${graph.id}`}
            />
          </div>
        );
      })}
    </div>
  );
};

const PrintMathFloatItem: React.FC<{latex: string}> = ({latex}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    renderLatexIntoElement(ref.current, latex, true);
  }, [latex]);
  return (
    <div className="ntb-float-math-block flex w-full items-center justify-center overflow-hidden rounded-md px-2 py-1">
      <div ref={ref} className="ntb-math-block-inner" />
    </div>
  );
};

const PrintFloatLayer: React.FC<{
  floats: NotebookPageFloat[];
  maskedIds?: ReadonlySet<string>;
  offsetYById?: ReadonlyMap<string, number>;
}> = ({floats, maskedIds, offsetYById}) => {
  const visibleFloats = floats.filter((f) => !maskedIds?.has(f.id));
  if (visibleFloats.length === 0) return null;
  return (
    <div
      className="pointer-events-none absolute left-0 right-0 overflow-hidden"
      style={{
        top: `${TABLE_AREA_TOP_PX}px`,
        height: `${A5_CONTENT_HEIGHT_PX}px`,
        zIndex: 7,
      }}
    >
      {visibleFloats.map((fl) => {
        const offsetYPx = offsetYById?.get(fl.id) ?? 0;
        const safeLang = ALLOWED_CODE_LANGUAGES.has(fl.kind === 'code' ? fl.language : 'plaintext')
          ? fl.kind === 'code'
            ? fl.language
            : 'plaintext'
          : 'plaintext';
        const langLabel = CODE_LABEL_MAP.get(safeLang) ?? safeLang;
        return (
          <div
            key={fl.id}
            style={{
              position: 'absolute',
              left: `${fl.x}px`,
              top: `${fl.y + offsetYPx}px`,
              width: `${fl.width}px`,
            }}
          >
            {fl.kind === 'code' ? (
              <div className="ntb-code-block ntb-float-code-block w-full">
                <div className="ntb-code-header" style={{paddingLeft: '8px'}}>
                  <span className="ntb-print-code-lang">{langLabel}</span>
                </div>
                <pre className="ntb-code-pre whitespace-pre-wrap break-words">
                  <HighlightedCodeStatic language={safeLang} code={fl.code} />
                </pre>
              </div>
            ) : (
              <PrintMathFloatItem latex={fl.latex} />
            )}
          </div>
        );
      })}
    </div>
  );
};

export interface PrintSheetProps {
  page: NotebookPage;
  pageIndex: number;
  totalPages: number;
  notebookName: string;
  coverColor: string;
  showRedMargin: boolean;
  defaultPaperStyle?: NotebookDocument['meta']['pageSettings']['paperStyle'];
  revealRedactions: boolean;
  todayFormatted: string;
  metrics: BaselineMetrics;
  getAssetUrl: (assetId: string) => string | null;
}

export const PrintSheet: React.FC<PrintSheetProps> = ({
  page,
  pageIndex,
  totalPages,
  notebookName,
  coverColor,
  showRedMargin,
  defaultPaperStyle,
  revealRedactions,
  todayFormatted,
  metrics,
  getAssetUrl,
}) => {
  const cover = getCoverOption(coverColor);
  const pageImages = page.images ?? [];
  const paperStyle = resolvePagePaperStyle(page, {paperStyle: defaultPaperStyle});
  const isCornell = paperStyle === 'cornell';
  const cornellNotesRef = useRef<HTMLDivElement>(null);
  const cornellLabelRef = useRef<HTMLDivElement>(null);
  const [pairLayout, setPairLayout] = useState<{
    placed: PlacedCornellPair[];
    orphaned: CornellCueItem[];
  }>({placed: [], orphaned: []});

  useLayoutEffect(() => {
    if (!isCornell) return;
    const cues = page.cornell?.cues ?? [];
    if (cues.length === 0) {
      setPairLayout({placed: [], orphaned: []});
      return;
    }
    const container = cornellNotesRef.current;
    if (!container) return;
    const baseRect = container.getBoundingClientRect();
    const labelHeight = cornellLabelRef.current?.getBoundingClientRect().height ?? 27;
    const ranges = resolveCornellCueRanges(page.content, cues);
    const pmEl = container.querySelector<HTMLElement>('.ProseMirror');
    const children = pmEl
      ? Array.from(pmEl.children).filter((el): el is HTMLElement => el instanceof HTMLElement)
      : [];
    const boundsByCueId = new Map<string, CornellPairBlockBounds>();

    for (const range of ranges) {
      let minTop = Number.POSITIVE_INFINITY;
      let maxBottom = Number.NEGATIVE_INFINITY;
      for (let idx = range.startIndex; idx <= range.endIndex; idx += 1) {
        const target = children[idx];
        if (!target) continue;
        const rect = target.getBoundingClientRect();
        const topPx = Math.max(0, Math.round(rect.top - baseRect.top));
        const bottomPx = Math.max(topPx + 1, Math.round(rect.bottom - baseRect.top));
        if (topPx < minTop) minTop = topPx;
        if (bottomPx > maxBottom) maxBottom = bottomPx;
      }
      if (Number.isFinite(minTop) && Number.isFinite(maxBottom)) {
        boundsByCueId.set(range.cue.id, {top: minTop, bottom: maxBottom});
      }
    }

    const orphanCount = cues.filter((c) => c.unlinked || !boundsByCueId.has(c.id)).length;
    const reservedBottom =
      (orphanCount > 0 ? orphanCount * 20 + 18 : 0) + (page.cornell?.cueText ? 44 : 0);

    const laid = layoutCornellPairs(cues, boundsByCueId, {
      lineHeightPx: A5_LINE_HEIGHT_PX,
      minCueTopPx: Math.max(A5_LINE_HEIGHT_PX, Math.ceil(labelHeight)),
      maxBottomPx: CORNELL_GEOMETRY.bodyHeightPx - reservedBottom,
      defaultCueHeightPx: A5_LINE_HEIGHT_PX,
      gapPx: 0,
    });

    setPairLayout({
      placed: laid.placed,
      orphaned: laid.orphaned,
    });
  }, [isCornell, page.cornell?.cues, page.cornell?.cueText, page.content]);

  const cornellBlockResolution = useMemo(() => {
    if (!isCornell || pairLayout.placed.length === 0) {
      return resolveCornellBlocksAndPairs(pairLayout.placed, [], page.cornell?.notesHidden);
    }
    const blocks = collectPageCornellBlockRects(page);
    return resolveCornellBlocksAndPairs(pairLayout.placed, blocks, page.cornell?.notesHidden, {
      lineHeightPx: A5_LINE_HEIGHT_PX,
      maxBottomPx: CORNELL_GEOMETRY.bodyHeightPx,
    });
  }, [isCornell, pairLayout.placed, page]);

  const effectivePairs = isCornell ? cornellBlockResolution.pairs : pairLayout.placed;
  const effectiveFrameAdjacency = useMemo(
    () =>
      isCornell
        ? getCornellPairAdjacencyFlags(
            effectivePairs.map((p) => ({top: p.frameTop, bottom: p.frameBottom})),
          )
        : [],
    [isCornell, effectivePairs],
  );
  const effectiveCueAdjacency = useMemo(
    () =>
      isCornell
        ? getCornellPairAdjacencyFlags(
            effectivePairs.map((p) => ({
              top: p.cueRenderY,
              bottom: p.cueRenderY + Math.max(A5_LINE_HEIGHT_PX, p.frameBottom - p.frameTop),
            })),
          )
        : [],
    [isCornell, effectivePairs],
  );

  const sheetStyle = {
    '--line-h': `${A5_LINE_HEIGHT_PX}px`,
    '--lines-per-page': String(A5_LINES_PER_PAGE),
    '--baseline-y': `${metrics.baselineY}px`,
    '--large-shift-y': `${metrics.largeShiftY}px`,
  } as React.CSSProperties;

  return (
    <article
      className={`notebook-sheet ntb-print-page paper-${paperStyle} ${showRedMargin && !isCornell ? '' : 'no-margin'}`}
      style={sheetStyle}
    >
      <PrintImageLayer
        images={pageImages}
        layer="below"
        getAssetUrl={getAssetUrl}
        maskedIds={isCornell ? cornellBlockResolution.maskedImageIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.imageOffsetYById : undefined}
      />
      <PrintGraphLayer
        graphs={page.graphs ?? []}
        layer="below"
        maskedIds={isCornell ? cornellBlockResolution.maskedGraphIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.graphOffsetYById : undefined}
      />

      <div
        className="relative z-[3] h-1 w-full shrink-0"
        style={{backgroundColor: cover.cover}}
      />

      {showRedMargin && !isCornell && <div className="notebook-margin-line" />}

      {page.bookmarked && (
        <div className="absolute -top-0.5 right-5 z-[10] flex h-7 w-5 items-start justify-center pt-0.5 text-[#b91c1c]">
          <Bookmark className="h-4 w-4" fill="#c83e3b" strokeWidth={1.7} />
        </div>
      )}

      <header
        className="relative z-[2] flex h-[32px] shrink-0 items-end justify-between gap-3 pb-1 pt-1.5"
        style={{
          paddingLeft: showRedMargin && !isCornell ? '78px' : '36px',
          paddingRight: '52px',
          borderBottom: '1px solid var(--paper-rule-header)',
        }}
      >
        <div className="min-w-0 flex-1">
          {pageIndex === 0 ? (
            <h1
              className="truncate text-[17px] leading-tight text-[var(--paper-ink)]"
              style={{fontFamily: 'var(--notebook-default-font)'}}
            >
              {notebookName}
            </h1>
          ) : (
            <span
              className="block truncate text-[14px] leading-tight text-[var(--paper-header-muted)]"
              style={{fontFamily: 'var(--notebook-default-font)'}}
            >
              {notebookName}
            </span>
          )}
        </div>
        <span
          className="shrink-0 text-[12px] leading-tight text-[var(--text-muted)] tabular-nums"
          style={{fontFamily: 'var(--notebook-default-font)'}}
        >
          {todayFormatted}
        </span>
      </header>

      <div className="relative z-[2] h-[5px] shrink-0" />

      {isCornell ? (
        <div
          className="ntb-cornell-shell relative z-[2] flex shrink-0 flex-col"
          style={{height: `${A5_CONTENT_HEIGHT_PX}px`}}
        >
          <div
            className="flex shrink-0"
            style={{height: `${CORNELL_GEOMETRY.bodyHeightPx}px`}}
          >
            <div
              className="ntb-cornell-cue-col relative shrink-0 overflow-hidden"
              style={{width: `${CORNELL_GEOMETRY.cueWidthPx}px`}}
            >
              <div ref={cornellLabelRef} className="ntb-cornell-label">
                Câu hỏi / Từ khóa
              </div>
              {effectivePairs.map(({cue, frameTop, frameBottom, cueRenderY}, idx) => (
                <div
                  key={cue.id}
                  className={`ntb-cornell-cue-card px-1.5 py-1 ${
                    cue.isContinuation ? 'is-continuation' : ''
                  } ${effectiveCueAdjacency[idx]?.touchingPrev ? 'is-touching-prev' : ''} ${
                    effectiveCueAdjacency[idx]?.touchingNext ? 'is-touching-next' : ''
                  }`}
                  style={{
                    top: `${cueRenderY}px`,
                    minHeight: `${Math.max(A5_LINE_HEIGHT_PX, frameBottom - frameTop)}px`,
                    fontFamily: 'var(--notebook-default-font)',
                    fontSize: '12.5px',
                    lineHeight: '18px',
                  }}
                >
                  {cue.isContinuation ? (
                    <span className="ntb-cornell-cue-text ntb-cornell-cue-cont-text">
                      {cue.text || 'Câu hỏi'} <span className="italic opacity-80">(tiếp)</span>
                    </span>
                  ) : (
                    <span className="ntb-cornell-cue-text">{cue.text}</span>
                  )}
                </div>
              ))}
              {pairLayout.orphaned
                .filter((cue) => cue.unlinked && typeof cue.unlinkedTopPx === 'number')
                .map((cue) => (
                  <div
                    key={cue.id}
                    className="ntb-cornell-cue-card is-unlinked px-1.5 py-0.5"
                    style={{
                      top: `${cue.unlinkedTopPx}px`,
                      fontFamily: 'var(--notebook-default-font)',
                      fontSize: '12.5px',
                      lineHeight: '18px',
                    }}
                  >
                    <span className="ntb-cornell-cue-text">{cue.text}</span>
                  </div>
                ))}
              {(pairLayout.orphaned.some((cue) => !(cue.unlinked && typeof cue.unlinkedTopPx === 'number')) ||
                page.cornell?.cueText) ? (
                <div className="ntb-cornell-legacy-cue">
                  {pairLayout.orphaned
                    .filter((cue) => !(cue.unlinked && typeof cue.unlinkedTopPx === 'number'))
                    .map((cue) => (
                      <div key={cue.id} className="ntb-cornell-orphan-print">
                        {cue.text}
                      </div>
                    ))}
                  {page.cornell?.cueText ? <div>{page.cornell.cueText}</div> : null}
                </div>
              ) : null}
            </div>

            <div
              ref={cornellNotesRef}
              className="ntb-cornell-notes-area notebook-lined-area relative flex-1 overflow-hidden"
              style={{height: `${CORNELL_GEOMETRY.bodyHeightPx}px`}}
            >
              {effectivePairs.map(({cue, frameTop, frameBottom}, idx) => (
                <div
                  key={`frame-${cue.id}`}
                  className={`ntb-cornell-pair-frame ${cue.isContinuation ? 'is-continuation' : ''} ${
                    effectiveFrameAdjacency[idx]?.touchingPrev ? 'is-touching-prev' : ''
                  } ${effectiveFrameAdjacency[idx]?.touchingNext ? 'is-touching-next' : ''}`}
                  style={{
                    top: `${frameTop}px`,
                    height: `${Math.max(A5_LINE_HEIGHT_PX, frameBottom - frameTop)}px`,
                  }}
                />
              ))}
              <div className="ProseMirror">{renderPageBlocks(page.content, revealRedactions)}</div>
              {!revealRedactions &&
                effectivePairs.map(({cue, frameTop, frameBottom}, idx) => {
                  if (!isCueAnswerHidden(cue, page.cornell?.notesHidden)) return null;
                  return (
                    <div
                      key={`mask-${cue.id}`}
                      className={`ntb-cornell-answer-mask ${
                        effectiveFrameAdjacency[idx]?.touchingPrev ? 'is-touching-prev' : ''
                      } ${effectiveFrameAdjacency[idx]?.touchingNext ? 'is-touching-next' : ''}`}
                      style={{
                        top: `${frameTop}px`,
                        height: `${Math.max(A5_LINE_HEIGHT_PX, frameBottom - frameTop)}px`,
                      }}
                    >
                      <span>Đáp án đã che</span>
                    </div>
                  );
                })}
              {effectivePairs.length === 0 && page.cornell?.notesHidden && !revealRedactions && (
                <div className="ntb-cornell-notes-mask">
                  <span>Đã che cột ghi chú để ôn tập</span>
                </div>
              )}
            </div>
          </div>

          <div
            className="ntb-cornell-summary-box relative shrink-0 border-t"
            style={{height: `${CORNELL_GEOMETRY.summaryHeightPx}px`}}
          >
            <div className="ntb-cornell-label">Tóm tắt</div>
            <div className="ntb-cornell-summary-print">{page.cornell?.summaryText ?? ''}</div>
          </div>
        </div>
      ) : (
        <div className="notebook-lined-area shrink-0">
          <div className="ProseMirror">{renderPageBlocks(page.content, revealRedactions)}</div>
        </div>
      )}

      <footer
        className="relative z-[2] mt-auto flex h-[24px] shrink-0 items-center justify-between px-9 text-[11px] text-[var(--text-muted)] tabular-nums"
        style={{fontFamily: 'var(--ui-font)'}}
      >
        <span className="truncate opacity-75">620×877</span>
        <span className="font-medium text-[var(--text-secondary)]">
          Trang {pageIndex + 1} / {totalPages}
        </span>
      </footer>

      <PrintImageLayer
        images={pageImages}
        layer="above"
        getAssetUrl={getAssetUrl}
        maskedIds={isCornell ? cornellBlockResolution.maskedImageIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.imageOffsetYById : undefined}
      />
      <PrintGraphLayer
        graphs={page.graphs ?? []}
        layer="above"
        maskedIds={isCornell ? cornellBlockResolution.maskedGraphIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.graphOffsetYById : undefined}
      />
      <PrintTableLayer
        tables={page.tables ?? []}
        revealRedactions={revealRedactions}
        maskedIds={isCornell ? cornellBlockResolution.maskedTableIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.tableOffsetYById : undefined}
      />
      <PrintFloatLayer
        floats={page.floats ?? []}
        maskedIds={isCornell ? cornellBlockResolution.maskedFloatIds : undefined}
        offsetYById={isCornell ? cornellBlockResolution.floatOffsetYById : undefined}
      />
    </article>
  );
};

export const PrintDocument: React.FC<PrintDocumentProps> = ({
  notebook,
  job,
  getAssetUrl,
  onDone,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const printedRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const metrics = useMemo(() => measurePrintBaselineMetrics(A5_LINE_HEIGHT_PX), []);

  const todayFormatted = useMemo(() => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    return `${day}/${month}/${year}`;
  }, []);

  const selectedPages = useMemo(() => {
    const startIdx = Math.max(0, job.fromPage - 1);
    const endIdx = Math.min(notebook.pages.length - 1, job.toPage - 1);
    const items: Array<{page: NotebookPage; index: number}> = [];
    for (let i = startIdx; i <= endIdx; i += 1) {
      items.push({page: notebook.pages[i], index: i});
    }
    return items;
  }, [notebook.pages, job.fromPage, job.toPage]);

  useEffect(() => {
    if (printedRef.current) return;
    printedRef.current = true;

    let cancelled = false;
    const previousTitle = document.title;
    const safeTitle = notebook.meta.name.trim() || 'Vo ghi chep';
    document.title = safeTitle;

    const handleAfterPrint = () => {
      document.title = previousTitle;
      if (!cancelled) onDoneRef.current();
    };
    window.addEventListener('afterprint', handleAfterPrint, {once: true});

    const waitForReadyAndPrint = async () => {
      if (document.fonts && typeof document.fonts.ready?.then === 'function') {
        try {
          await document.fonts.ready;
        } catch {
          // Proceed even if fonts.ready rejects
        }
      }

      const rootEl = rootRef.current;
      if (rootEl) {
        const imgs = Array.from(rootEl.querySelectorAll('img'));
        await Promise.all(
          imgs.map((img) => {
            if (img.complete) return Promise.resolve();
            return new Promise<void>((resolve) => {
              const done = () => resolve();
              img.addEventListener('load', done, {once: true});
              img.addEventListener('error', done, {once: true});
            });
          }),
        );
      }

      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => resolve());
        });
      });

      if (cancelled) return;
      window.print();
    };

    void waitForReadyAndPrint();

    return () => {
      cancelled = true;
      window.removeEventListener('afterprint', handleAfterPrint);
      document.title = previousTitle;
    };
  }, [notebook.meta.name]);

  return createPortal(
    <div ref={rootRef} className="ntb-print-root" aria-hidden="true">
      {selectedPages.map(({page, index}) => (
        <PrintSheet
          key={page.id}
          page={page}
          pageIndex={index}
          totalPages={notebook.pages.length}
          notebookName={notebook.meta.name}
          coverColor={notebook.meta.coverColor}
          showRedMargin={notebook.meta.pageSettings.showRedMargin}
          defaultPaperStyle={notebook.meta.pageSettings.paperStyle}
          revealRedactions={job.revealRedactions}
          todayFormatted={todayFormatted}
          metrics={metrics}
          getAssetUrl={getAssetUrl}
        />
      ))}
    </div>,
    document.body,
  );
};
