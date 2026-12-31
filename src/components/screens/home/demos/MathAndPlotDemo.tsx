import {EditorContent, useEditor, type JSONContent} from '@tiptap/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createNotebookExtensions} from '../../../../editor/extensions';
import type {GraphFunctionSeries, NotebookPageGraph} from '../../../../types/notebook';
import {plainExprToLatex} from '../../../../utils/latexToMath';
import {compileMathExpression} from '../../../../utils/safeMathParser';
import {GraphSvg} from '../../../editor/GraphSvg';
import {DemoSheetFrame} from './DemoSheetFrame';

const FINAL_EXPR_1 = 'x^2 - 2';
const FINAL_EXPR_2 = 'sin(x)';

const SAMPLE_MATH_DOC: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Công thức nghiệm phương trình bậc hai:',
          marks: [{type: 'textStyle', attrs: {fontFamily: 'Be Vietnam Pro', fontSize: '15px'}}],
        },
      ],
    },
    {
      type: 'mathBlock',
      attrs: {
        latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      },
    },
    {
      type: 'paragraph',
      content: [
        {type: 'text', text: 'Khảo sát '},
        {type: 'mathInline', attrs: {latex: 'f(x) = x^2 - 2'}},
        {type: 'text', text: ' và '},
        {type: 'mathInline', attrs: {latex: 'g(x) = \\sin(x)'}},
      ],
    },
  ],
};

function buildSeries(id: string, expr: string, color: string): GraphFunctionSeries {
  const trimmed = expr.trim();
  const compiled = trimmed ? compileMathExpression(trimmed) : {evaluate: null, error: null};
  return {
    id,
    expr: compiled.evaluate ? trimmed : '',
    latex: compiled.evaluate ? plainExprToLatex(trimmed) : '',
    color,
    visible: true,
  };
}

interface MathAndPlotDemoProps {
  running: boolean;
  reducedMotion: boolean;
}

/**
 * Demo 4: Real TipTap MathInline / MathBlock (KaTeX) + real GraphSvg (mode: 'function')
 * driven live by safeMathParser + plainExprToLatex inside a real .notebook-sheet.
 */
export const MathAndPlotDemo: React.FC<MathAndPlotDemoProps> = ({
  running,
  reducedMotion,
}) => {
  const pauseAutoUntilRef = useRef(0);
  const [expr1, setExpr1] = useState(() => (reducedMotion ? FINAL_EXPR_1 : ''));
  const [expr2, setExpr2] = useState(() => (reducedMotion ? FINAL_EXPR_2 : ''));

  const extensions = useMemo(
    () => createNotebookExtensions({getExistingBlockIds: () => new Set()}),
    [],
  );

  const editor = useEditor({
    extensions,
    content: SAMPLE_MATH_DOC,
    editable: false,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        spellcheck: 'false',
        'aria-hidden': 'true',
      },
    },
  });

  useEffect(() => {
    if (reducedMotion) {
      setExpr1(FINAL_EXPR_1);
      setExpr2(FINAL_EXPR_2);
    }
  }, [reducedMotion]);

  // Scripted live typing of both functions — GraphSvg updates via real compileMathExpression
  useEffect(() => {
    if (!running || reducedMotion) return;

    let cancelled = false;
    let timerId: number | null = null;
    let step = 0;
    const len1 = FINAL_EXPR_1.length;
    const len2 = FINAL_EXPR_2.length;

    const schedule = (fn: () => void, ms: number) => {
      timerId = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
    };

    const tick = () => {
      if (Date.now() < pauseAutoUntilRef.current) {
        schedule(tick, 900);
        return;
      }

      if (step === 0) {
        setExpr1('');
        setExpr2('');
        step = 1;
        schedule(tick, 500);
        return;
      }

      if (step <= len1) {
        setExpr1(FINAL_EXPR_1.slice(0, step));
        step += 1;
        schedule(tick, step - 1 === len1 ? 650 : 120);
        return;
      }

      const s2 = step - len1;
      if (s2 <= len2) {
        setExpr2(FINAL_EXPR_2.slice(0, s2));
        step += 1;
        schedule(tick, s2 === len2 ? 2600 : 120);
        return;
      }

      step = 0;
      schedule(tick, 450);
    };

    schedule(tick, 450);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [running, reducedMotion]);

  const graphData = useMemo<Pick<NotebookPageGraph, 'mode' | 'title' | 'network' | 'plot'>>(
    () => ({
      mode: 'function',
      title: 'Đồ thị hàm số y = f(x)',
      network: {directed: false, nodes: [], edges: []},
      plot: {
        functions: [
          buildSeries('df-1', expr1, '#1d4ed8'),
          buildSeries('df-2', expr2, '#dc2626'),
        ],
        xMin: -5,
        xMax: 5,
        yMin: -4,
        yMax: 4,
      },
    }),
    [expr1, expr2],
  );

  const err1 = expr1.trim() && !compileMathExpression(expr1).evaluate;
  const err2 = expr2.trim() && !compileMathExpression(expr2).evaluate;

  const belowSheet = (
    <div className="grid gap-2 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2.5 sm:grid-cols-2">
      <label className="flex items-center gap-1.5 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 py-1 focus-within:border-[var(--accent)]">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1d4ed8]" aria-hidden="true" />
        <span className="shrink-0 text-xs font-semibold italic text-[var(--text-primary)]">
          y =
        </span>
        <input
          type="text"
          value={expr1}
          onFocus={() => {
            pauseAutoUntilRef.current = Date.now() + 12000;
          }}
          onChange={(e) => {
            pauseAutoUntilRef.current = Date.now() + 12000;
            setExpr1(e.target.value);
          }}
          placeholder="x^2 - 2"
          aria-label="Hàm số thứ nhất"
          className={`w-full min-w-0 bg-transparent font-mono text-xs outline-none ${
            err1 ? 'text-[#b91c1c]' : 'text-[var(--text-primary)]'
          }`}
        />
      </label>

      <label className="flex items-center gap-1.5 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 py-1 focus-within:border-[var(--accent)]">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#dc2626]" aria-hidden="true" />
        <span className="shrink-0 text-xs font-semibold italic text-[var(--text-primary)]">
          y =
        </span>
        <input
          type="text"
          value={expr2}
          onFocus={() => {
            pauseAutoUntilRef.current = Date.now() + 12000;
          }}
          onChange={(e) => {
            pauseAutoUntilRef.current = Date.now() + 12000;
            setExpr2(e.target.value);
          }}
          placeholder="sin(x)"
          aria-label="Hàm số thứ hai"
          className={`w-full min-w-0 bg-transparent font-mono text-xs outline-none ${
            err2 ? 'text-[#b91c1c]' : 'text-[var(--text-primary)]'
          }`}
        />
      </label>
    </div>
  );

  return (
    <DemoSheetFrame
      notebookName="Toán học · Khảo sát hàm số"
      coverColor="#1E3A5F"
      pageLabel="Trang 21 / 40"
      dateLabel="Gõ thử hàm bên dưới"
      cropHeightPx={418}
      belowSheet={belowSheet}
      sheetOverlays={
        <div
          className="absolute z-[5]"
          style={{
            left: '78px',
            top: '192px',
            width: '502px',
            height: '206px',
          }}
        >
          <GraphSvg
            graph={graphData}
            width={502}
            height={206}
            clipIdSuffix="demo-plot"
          />
        </div>
      }
    >
      <EditorContent editor={editor} />
    </DemoSheetFrame>
  );
};
