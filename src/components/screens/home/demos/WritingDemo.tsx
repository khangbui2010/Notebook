import {EditorContent, useEditor, type JSONContent} from '@tiptap/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createNotebookExtensions} from '../../../../editor/extensions';
import {DemoSheetFrame} from './DemoSheetFrame';

interface DemoRun {
  text: string;
  marks?: JSONContent['marks'];
}

interface DemoParagraphSpec {
  runs: DemoRun[];
}

const SCRIPT_PARAGRAPHS: DemoParagraphSpec[] = [
  {
    runs: [
      {
        text: 'Bút pháp lãng mạn và bi tráng',
        marks: [
          {
            type: 'textStyle',
            attrs: {fontFamily: 'Dancing Script', fontSize: '24px'},
          },
        ],
      },
    ],
  },
  {
    runs: [
      {
        text: 'Đoàn quân vượt dốc ',
        marks: [
          {type: 'textStyle', attrs: {fontFamily: 'Patrick Hand', fontSize: '20px'}},
        ],
      },
      {
        text: 'khúc khuỷu thăm thẳm',
        marks: [
          {type: 'textStyle', attrs: {fontFamily: 'Patrick Hand', fontSize: '20px'}},
        ],
      },
    ],
  },
  {
    runs: [
      {
        text: '“Heo hút cồn mây súng ngửi trời”',
        marks: [{type: 'textStyle', attrs: {fontFamily: 'Mali', fontSize: '18px'}}],
      },
    ],
  },
  {
    runs: [
      {
        text: '→ Vừa dữ dội, vừa hào hoa nét lính.',
        marks: [
          {type: 'bold'},
          {
            type: 'textStyle',
            attrs: {fontFamily: 'Patrick Hand', fontSize: '20px', color: '#1e3a5f'},
          },
        ],
      },
    ],
  },
];

const TOTAL_CHARS = SCRIPT_PARAGRAPHS.reduce(
  (sum, p) => sum + p.runs.reduce((s, r) => s + r.text.length, 0),
  0,
);
const HL_START = 'Đoàn quân vượt dốc '.length;
const HL_END = HL_START + 'khúc khuỷu thăm thẳm'.length;

const HIGHLIGHT_MARK = {type: 'highlight', attrs: {color: '#fde68a'}};

// Compute ProseMirror character offset range for highlight inside paragraph index 1
const P0_LEN = SCRIPT_PARAGRAPHS[0].runs.reduce((s, r) => s + r.text.length, 0);
const FINAL_STEP = TOTAL_CHARS + 2; // +1 selecting phrase, +1 highlight applied

function buildDocAtStep(
  typedChars: number,
  highlightApplied: boolean,
): JSONContent {
  let remaining = Math.max(0, typedChars);
  const content: JSONContent[] = [];

  for (let pIdx = 0; pIdx < SCRIPT_PARAGRAPHS.length; pIdx += 1) {
    const pSpec = SCRIPT_PARAGRAPHS[pIdx];
    const pTotal = pSpec.runs.reduce((s, r) => s + r.text.length, 0);
    if (remaining <= 0 && pIdx > 0) break;

    const runs: JSONContent[] = [];
    let localConsumed = 0;
    for (let rIdx = 0; rIdx < pSpec.runs.length; rIdx += 1) {
      if (remaining <= 0) break;
      const run = pSpec.runs[rIdx];
      const take = Math.min(remaining, run.text.length);
      const slice = run.text.slice(0, take);
      remaining -= take;

      const isHlRun = pIdx === 1 && rIdx === 1 && highlightApplied;
      const marks = run.marks ? [...run.marks] : [];
      if (isHlRun) marks.push(HIGHLIGHT_MARK);

      runs.push({
        type: 'text',
        text: slice,
        ...(marks.length > 0 ? {marks} : {}),
      });
      localConsumed += take;
    }

    content.push({
      type: 'paragraph',
      ...(runs.length > 0 ? {content: runs} : {}),
    });

    if (localConsumed < pTotal) break;
  }

  return {type: 'doc', content};
}

interface CaretRect {
  x: number;
  y: number;
  h: number;
}

interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface WritingDemoProps {
  running: boolean;
  reducedMotion: boolean;
}

/**
 * Demo 1: Real TipTap EditorContent inside a real .notebook-sheet.
 * Scripted typing & highlight run completely in-memory with editable=false (zero focus steal).
 */
export const WritingDemo: React.FC<WritingDemoProps> = ({running, reducedMotion}) => {
  const sheetRef = useRef<HTMLElement | null>(null);
  const [step, setStep] = useState<number>(() => (reducedMotion ? FINAL_STEP : 0));
  const [caret, setCaret] = useState<CaretRect | null>(null);
  const [selRect, setSelRect] = useState<SelectionRect | null>(null);

  const extensions = useMemo(
    () => createNotebookExtensions({getExistingBlockIds: () => new Set()}),
    [],
  );

  const initialContent = useMemo(
    () => buildDocAtStep(reducedMotion ? TOTAL_CHARS : 0, reducedMotion),
    // Mount once with initial content; updates flow via effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const editor = useEditor({
    extensions,
    content: initialContent,
    editable: false,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        spellcheck: 'false',
        'aria-hidden': 'true',
      },
    },
  });

  // Reset to static final state immediately when user prefers reduced motion
  useEffect(() => {
    if (reducedMotion) {
      setStep(FINAL_STEP);
    }
  }, [reducedMotion]);

  // Scripted typing timeline (paused automatically when scrolled offscreen)
  useEffect(() => {
    if (!running || reducedMotion) return;

    let delayMs = 46;
    if (step === 0) delayMs = 420;
    else if (step === P0_LEN) delayMs = 360;
    else if (step === TOTAL_CHARS) delayMs = 450; // pause before sweep-selecting
    else if (step === TOTAL_CHARS + 1) delayMs = 680; // show real blue selection before highlight
    else if (step >= FINAL_STEP) delayMs = 2600; // hold final page before restart

    const timer = window.setTimeout(() => {
      setStep((prev) => (prev >= FINAL_STEP ? 0 : prev + 1));
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [running, reducedMotion, step]);

  // Push scripted state into real TipTap editor (never calls focus!)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const typedChars = Math.min(TOTAL_CHARS, step);
    const highlightApplied = step >= FINAL_STEP;
    const doc = buildDocAtStep(typedChars, highlightApplied);
    editor.commands.setContent(doc, {emitUpdate: false});

    // Compute pixel-exact visual caret & selection rect from ProseMirror layout
    const raf = window.requestAnimationFrame(() => {
      if (editor.isDestroyed || !sheetRef.current) return;
      const sheetEl = sheetRef.current;
      const sheetRect = sheetEl.getBoundingClientRect();
      if (sheetRect.width <= 0) return;
      const scale = sheetRect.width / sheetEl.offsetWidth || 1;

      if (step === TOTAL_CHARS + 1) {
        // Show selection spanning "khúc khuỷu thăm thẳm" on paragraph index 1
        try {
          // PM pos: p0 open(1) + p0 text + p0 close(1) + p1 open(1)
          const p1Start = 1 + P0_LEN + 2;
          const fromCoords = editor.view.coordsAtPos(p1Start + HL_START);
          const toCoords = editor.view.coordsAtPos(p1Start + HL_END);
          setSelRect({
            x: (fromCoords.left - sheetRect.left) / scale,
            y: (fromCoords.top - sheetRect.top) / scale,
            w: Math.max(8, (toCoords.right - fromCoords.left) / scale),
            h: Math.max(18, (fromCoords.bottom - fromCoords.top) / scale),
          });
          setCaret(null);
        } catch {
          setSelRect(null);
        }
        return;
      }

      setSelRect(null);
      if (reducedMotion || step >= FINAL_STEP) {
        setCaret(null);
        return;
      }

      try {
        const endPos = Math.max(1, editor.state.doc.content.size - 1);
        const coords = editor.view.coordsAtPos(endPos);
        setCaret({
          x: (coords.left - sheetRect.left) / scale,
          y: (coords.top - sheetRect.top) / scale,
          h: Math.max(18, (coords.bottom - coords.top) / scale),
        });
      } catch {
        setCaret(null);
      }
    });

    return () => window.cancelAnimationFrame(raf);
  }, [editor, step, reducedMotion]);

  return (
    <DemoSheetFrame
      notebookName="Ngữ văn 12 · Tây Tiến"
      coverColor="#2A5182"
      pageLabel="Trang 14 / 32"
      dateLabel="20/10"
      bookmarked
      cropHeightPx={268}
      showStackBack
      sheetRef={sheetRef}
      sheetOverlays={
        <>
          {selRect && (
            <div
              className="pointer-events-none absolute z-[8] rounded-[2px] bg-[#2563eb]/20 ring-1 ring-[#2563eb]/35"
              style={{
                left: `${selRect.x}px`,
                top: `${selRect.y}px`,
                width: `${selRect.w}px`,
                height: `${selRect.h}px`,
              }}
              aria-hidden="true"
            />
          )}
          {caret && !reducedMotion && (
            <div
              className="pointer-events-none absolute z-[9] w-[2px] bg-[var(--accent)]"
              style={{
                left: `${caret.x}px`,
                top: `${caret.y}px`,
                height: `${caret.h}px`,
              }}
              aria-hidden="true"
            />
          )}
        </>
      }
    >
      <EditorContent editor={editor} />
    </DemoSheetFrame>
  );
};
