import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {GraphNetworkData, NotebookPageGraph} from '../../../../types/notebook';
import {
  layoutNodesInCircle,
  parseNetworkFromTextWithMeta,
} from '../../../../utils/graphNetwork';
import {CodeMirrorCodeEditor} from '../../../common/CodeMirrorCodeEditor';
import {GraphSvg} from '../../../editor/GraphSvg';

const SAMPLE_CPP_CODE = `// Duyệt BFS cơ bản
int main() {
    queue<int> q;
    q.push(1);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
    }
    return 0;
}`;

const SAMPLE_EDGE_LINES = [
  '1 2 5',
  '1 3 3',
  '2 3 2',
  '3 4 4',
  '2 4 6',
];

const FULL_EDGE_TEXT = SAMPLE_EDGE_LINES.join('\n');

const EMPTY_NETWORK: GraphNetworkData = {
  directed: true,
  weightDefs: [{id: 'w-1', name: 'w', visible: true}],
  nodes: [],
  edges: [],
};

function parseEdgeListCleanly(text: string): GraphNetworkData {
  const trimmed = text.trim();
  if (!trimmed) return EMPTY_NETWORK;
  const {network} = parseNetworkFromTextWithMeta(trimmed, EMPTY_NETWORK);
  if (network.nodes.length === 0) return EMPTY_NETWORK;
  // Arrange using the app's real circle layout for crisp, deterministic readability
  return {
    ...network,
    directed: true,
    nodes: layoutNodesInCircle(network.nodes),
  };
}

interface CodeAndGraphDemoProps {
  running: boolean;
  reducedMotion: boolean;
}

/**
 * Demo 5: Real CodeMirrorCodeEditor (exact CM6 setup, syntax highlighting, 4-space indent,
 * light/dark sync) + real GraphSvg (mode: 'network') driven live by parseNetworkFromTextWithMeta.
 */
export const CodeAndGraphDemo: React.FC<CodeAndGraphDemoProps> = ({
  running,
  reducedMotion,
}) => {
  const pauseAutoUntilRef = useRef(0);
  const [code, setCode] = useState(() => (reducedMotion ? SAMPLE_CPP_CODE : ''));
  const [language, setLanguage] = useState('cpp');
  const [edgeText, setEdgeText] = useState(() => (reducedMotion ? FULL_EDGE_TEXT : ''));

  useEffect(() => {
    if (reducedMotion) {
      setCode(SAMPLE_CPP_CODE);
      setEdgeText(FULL_EDGE_TEXT);
    }
  }, [reducedMotion]);

  // Scripted typing into real CodeMirrorCodeEditor (via value prop, zero focus steal)
  // and into the real edge-list parser powering GraphSvg.
  useEffect(() => {
    if (!running || reducedMotion) return;

    let cancelled = false;
    let timerId: number | null = null;
    let phase: 'type' | 'hold' = 'type';
    let codeIdx = 0;
    let edgeLineIdx = 0;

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

      if (phase === 'hold') {
        codeIdx = 0;
        edgeLineIdx = 0;
        setCode('');
        setEdgeText('');
        phase = 'type';
        schedule(tick, 500);
        return;
      }

      let didAdvance = false;
      if (codeIdx < SAMPLE_CPP_CODE.length) {
        // Advance 2 chars per tick for brisk, natural typing feel
        codeIdx = Math.min(SAMPLE_CPP_CODE.length, codeIdx + 2);
        setCode(SAMPLE_CPP_CODE.slice(0, codeIdx));
        didAdvance = true;
      }

      // Reveal one complete graph edge every ~14 code ticks so the network builds smoothly alongside
      const targetLines = Math.min(
        SAMPLE_EDGE_LINES.length,
        Math.floor(codeIdx / 26) + (codeIdx >= SAMPLE_CPP_CODE.length ? 1 : 0),
      );
      if (targetLines > edgeLineIdx) {
        edgeLineIdx = targetLines;
        setEdgeText(SAMPLE_EDGE_LINES.slice(0, edgeLineIdx).join('\n'));
        didAdvance = true;
      }

      if (
        codeIdx >= SAMPLE_CPP_CODE.length &&
        edgeLineIdx >= SAMPLE_EDGE_LINES.length
      ) {
        phase = 'hold';
        schedule(tick, 3200);
        return;
      }

      if (didAdvance) {
        schedule(tick, 68);
      } else {
        phase = 'hold';
        schedule(tick, 2600);
      }
    };

    schedule(tick, 380);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [running, reducedMotion]);

  const network = useMemo(() => parseEdgeListCleanly(edgeText), [edgeText]);

  const graphData = useMemo<Pick<NotebookPageGraph, 'mode' | 'title' | 'network' | 'plot'>>(
    () => ({
      mode: 'network',
      title: 'Đồ thị có hướng · w',
      network,
      plot: {functions: [], xMin: -5, xMax: 5, yMin: -5, yMax: 5},
    }),
    [network],
  );

  return (
    <div className="mx-auto flex w-full max-w-[490px] flex-col gap-3">
      {/* Real CodeMirror 6 editor exactly as inside the notebook */}
      <div
        className="min-h-[218px] w-full overflow-hidden rounded-md bg-[var(--code-bg,var(--surface-card))] shadow-sm"
        onFocusCapture={() => {
          pauseAutoUntilRef.current = Date.now() + 15000;
        }}
        onPointerDownCapture={() => {
          pauseAutoUntilRef.current = Date.now() + 15000;
        }}
      >
        <CodeMirrorCodeEditor
          value={code}
          language={language}
          onChange={(next) => {
            pauseAutoUntilRef.current = Date.now() + 15000;
            setCode(next);
          }}
          onLanguageChange={(nextLang) => {
            pauseAutoUntilRef.current = Date.now() + 15000;
            setLanguage(nextLang);
          }}
          isFloat
          placeholder="// Gõ mã nguồn tại đây…"
        />
      </div>

      {/* Real edge-list textarea + real GraphSvg network preview */}
      <div className="grid gap-3 sm:grid-cols-[0.44fr_0.56fr]">
        <div className="flex flex-col gap-1.5 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">
            Mỗi dòng một cạnh <span className="font-mono opacity-80">u v w</span>
          </div>
          <textarea
            value={edgeText}
            onFocus={() => {
              pauseAutoUntilRef.current = Date.now() + 15000;
            }}
            onChange={(e) => {
              pauseAutoUntilRef.current = Date.now() + 15000;
              setEdgeText(e.target.value);
            }}
            rows={5}
            spellCheck={false}
            placeholder={'1 2 5\n1 3 3\n2 3 2'}
            aria-label="Danh sách cạnh đồ thị"
            className="min-h-[118px] flex-1 resize-none rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 py-1.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="h-[160px] w-full overflow-hidden rounded-md sm:h-auto sm:min-h-[160px]">
          <GraphSvg
            graph={graphData}
            width={280}
            height={170}
            clipIdSuffix="demo-net"
          />
        </div>
      </div>
    </div>
  );
};
