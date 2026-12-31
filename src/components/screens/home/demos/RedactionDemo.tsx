import {EditorContent, useEditor, type JSONContent} from '@tiptap/react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createNotebookExtensions} from '../../../../editor/extensions';
import {buildRedactionRevealCss} from '../../../editor/NotebookEditor';
import {DemoSheetFrame, ScriptedPointer} from './DemoSheetFrame';

const REDACTION_IDS = ['demo-red-1', 'demo-red-2', 'demo-red-3'] as const;

const SAMPLE_REDACTION_DOC: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Ôn tập mốc lịch sử trọng tâm',
          marks: [
            {type: 'bold'},
            {type: 'textStyle', attrs: {fontFamily: 'Be Vietnam Pro', fontSize: '18px'}},
          ],
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {type: 'text', text: '• Cách mạng tháng Tám: '},
        {
          type: 'text',
          text: '19/8/1945',
          marks: [{type: 'bold'}, {type: 'redaction', attrs: {id: 'demo-red-1'}}],
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {type: 'text', text: '• Chiến thắng Điện Biên Phủ: năm '},
        {
          type: 'text',
          text: '1954',
          marks: [{type: 'bold'}, {type: 'redaction', attrs: {id: 'demo-red-2'}}],
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {type: 'text', text: '• Giải phóng miền Nam: '},
        {
          type: 'text',
          text: '30/4/1975',
          marks: [{type: 'bold'}, {type: 'redaction', attrs: {id: 'demo-red-3'}}],
        },
      ],
    },
  ],
};

interface RedactionDemoProps {
  running: boolean;
  reducedMotion: boolean;
}

/**
 * Demo 2: Real TipTap Redaction mark (.ntb-redaction) + real buildRedactionRevealCss().
 * Scripted cursor glides to each tape and toggles reveal; users can also click tapes directly.
 */
export const RedactionDemo: React.FC<RedactionDemoProps> = ({running, reducedMotion}) => {
  const sheetRef = useRef<HTMLElement | null>(null);
  const pauseAutoUntilRef = useRef(0);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() =>
    reducedMotion ? new Set(['demo-red-1', 'demo-red-2']) : new Set(),
  );
  const [pointer, setPointer] = useState<{
    x: number;
    y: number;
    visible: boolean;
    pressing: boolean;
  }>({x: 240, y: 120, visible: false, pressing: false});

  const extensions = useMemo(
    () => createNotebookExtensions({getExistingBlockIds: () => new Set()}),
    [],
  );

  const editor = useEditor({
    extensions,
    content: SAMPLE_REDACTION_DOC,
    editable: false,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        spellcheck: 'false',
      },
    },
  });

  const toggleId = useCallback((id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleLinedAreaClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const redEl = target?.closest('.ntb-redaction') as HTMLElement | null;
      if (!redEl) return;
      const id = redEl.getAttribute('data-redaction-id');
      if (!id) return;
      pauseAutoUntilRef.current = Date.now() + 6000;
      setPointer((p) => ({...p, visible: false}));
      toggleId(id);
    },
    [toggleId],
  );

  useEffect(() => {
    if (reducedMotion) {
      setRevealedIds(new Set(['demo-red-1', 'demo-red-2']));
      setPointer((p) => ({...p, visible: false}));
    }
  }, [reducedMotion]);

  // Scripted click sequence onto real `.ntb-redaction` DOM nodes
  useEffect(() => {
    if (!running || reducedMotion) return;

    let cancelled = false;
    let timerId: number | null = null;
    let phase = 0;

    const getTapeCenter = (id: string) => {
      const sheet = sheetRef.current;
      if (!sheet) return null;
      const el = sheet.querySelector(
        `.ntb-redaction[data-redaction-id="${id}"]`,
      ) as HTMLElement | null;
      if (!el) return null;
      const sr = sheet.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const scale = sr.width / sheet.offsetWidth || 1;
      return {
        x: (er.left - sr.left + er.width * 0.5) / scale,
        y: (er.top - sr.top + er.height * 0.55) / scale,
      };
    };

    const schedule = (fn: () => void, ms: number) => {
      timerId = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
    };

    const stepLoop = () => {
      if (Date.now() < pauseAutoUntilRef.current) {
        schedule(stepLoop, 800);
        return;
      }

      if (phase < REDACTION_IDS.length) {
        const targetId = REDACTION_IDS[phase];
        const pos = getTapeCenter(targetId);
        if (pos) {
          setPointer({x: pos.x, y: pos.y, visible: true, pressing: false});
          schedule(() => {
            if (Date.now() < pauseAutoUntilRef.current) {
              schedule(stepLoop, 800);
              return;
            }
            setPointer({x: pos.x, y: pos.y, visible: true, pressing: true});
            toggleId(targetId);
            schedule(() => {
              setPointer({x: pos.x, y: pos.y, visible: true, pressing: false});
              phase += 1;
              schedule(stepLoop, 900);
            }, 190);
          }, 520);
          return;
        }
      }

      // Hold revealed briefly, then re-cover all tapes cleanly and restart
      schedule(() => {
        if (Date.now() >= pauseAutoUntilRef.current) {
          setRevealedIds(new Set());
          setPointer((p) => ({...p, visible: false, pressing: false}));
        }
        phase = 0;
        schedule(stepLoop, 1200);
      }, 1700);
    };

    schedule(stepLoop, 600);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [running, reducedMotion, toggleId]);

  const revealCss = useMemo(
    () => buildRedactionRevealCss(revealedIds, '.ntb-demo-redaction-scope'),
    [revealedIds],
  );

  return (
    <DemoSheetFrame
      notebookName="Lịch sử · Ôn tập nhanh"
      coverColor="#8B3A3A"
      pageLabel="Trang 8 / 20"
      dateLabel="Bấm băng để thử"
      cropHeightPx={252}
      injectedCss={revealCss}
      sheetClassName="ntb-demo-redaction-scope"
      sheetRef={sheetRef}
      onLinedAreaClick={handleLinedAreaClick}
      sheetOverlays={
        <ScriptedPointer
          x={pointer.x}
          y={pointer.y}
          visible={pointer.visible && !reducedMotion}
          pressing={pointer.pressing}
        />
      }
    >
      <EditorContent editor={editor} />
    </DemoSheetFrame>
  );
};
