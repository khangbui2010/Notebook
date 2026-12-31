import {
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  Keyboard,
  LineChart,
  MousePointer2,
  Plus,
  RotateCcw,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {MathfieldElement} from 'mathlive';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  createDefaultGraphData,
  type GraphEdge,
  type GraphFunctionData,
  type GraphFunctionSeries,
  type GraphMode,
  type GraphNetworkData,
  type GraphNode,
  type GraphWeightDef,
  type NotebookPageGraph,
} from '../../types/notebook';
import {
  BASE_CANVAS_H,
  BASE_CANVAS_W,
  analyzeNumericShift,
  cloneNetworkData,
  computeNetworkFit,
  createUniqueGraphEdgeId,
  createUniqueGraphNodeId,
  createWeightDefId,
  findBestNewNodePosition,
  findNearestFreeNodePosition,
  getItemWeight,
  getNetworkIndexBase,
  getNetworkWeightDefs,
  layoutNodesForce,
  layoutNodesInCircle,
  nextNodeLabel,
  parseNetworkFromTextWithMeta,
  screenRatioToWorld,
  serializeNetworkToText,
  setItemWeightValue,
  shiftNumericNodeLabels,
  syncLegacyEdgeWeight,
  type NetworkViewportFit,
} from '../../utils/graphNetwork';
import {latexToMathExpression, plainExprToLatex} from '../../utils/latexToMath';
import {compileMathExpression} from '../../utils/safeMathParser';
import {
  GraphSvg,
  type GraphHoverPoint,
  type NetworkLabelDragContext,
} from '../editor/GraphSvg';
import {
  MathFormulaField,
  MathSnippetBar,
  useMathVirtualKeyboard,
} from '../common/MathFormulaField';
import {NetworkInspectorPanel, NetworkTablePanel} from './GraphNetworkPanels';

export type GraphEditorDraft = Pick<
  NotebookPageGraph,
  'mode' | 'title' | 'network' | 'plot'
>;

interface GraphEditorModalProps {
  open: boolean;
  isEditing: boolean;
  initialData: GraphEditorDraft | null;
  onSave: (data: GraphEditorDraft) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const SERIES_COLORS = [
  '#1d4ed8',
  '#dc2626',
  '#15803d',
  '#9333ea',
  '#ea580c',
  '#0f766e',
  '#be185d',
  '#475569',
];

const DEFAULT_BOUNDS = {xMin: -8, xMax: 8, yMin: -5, yMax: 5};
const CANVAS_W = BASE_CANVAS_W;
const CANVAS_H = BASE_CANVAS_H;

const FUNCTION_PRESETS: Array<{label: string; expr: string; latex: string}> = [
  {label: 'x²', expr: 'x^2', latex: 'x^{2}'},
  {label: 'sin(x)', expr: 'sin(x)', latex: '\\sin\\left(x\\right)'},
  {label: 'cos(x)', expr: 'cos(x)', latex: '\\cos\\left(x\\right)'},
  {label: '1/x', expr: '1/x', latex: '\\frac{1}{x}'},
  {label: '√x', expr: 'sqrt(x)', latex: '\\sqrt{x}'},
  {label: '|x|', expr: 'abs(x)', latex: '\\left|x\\right|'},
  {label: 'ln(x)', expr: 'ln(x)', latex: '\\ln\\left(x\\right)'},
];

type NetworkTool = 'select' | 'addNode' | 'addEdge' | 'delete';
type NetworkTab = 'visual' | 'text' | 'table';

interface InlineNetworkEdit {
  kind: 'node' | 'edge';
  id: string;
  value: string;
  labelValue?: string;
  xRatio: number;
  yRatio: number;
}

export const GraphEditorModal: React.FC<GraphEditorModalProps> = ({
  open,
  isEditing,
  initialData,
  onSave,
  onDelete,
  onClose,
}) => {
  const [mode, setMode] = useState<GraphMode>('function');
  const [title, setTitle] = useState('');
  const [network, setNetwork] = useState<GraphNetworkData>(() => createDefaultGraphData().network);
  const [plot, setPlot] = useState<GraphFunctionData>(() => createDefaultGraphData().plot);

  // Network editor state
  const [netTool, setNetTool] = useState<NetworkTool>('select');
  const [netTab, setNetTab] = useState<NetworkTab>('visual');
  const [edgeListText, setEdgeListText] = useState('');
  const [edgeWeightDrafts, setEdgeWeightDrafts] = useState<Record<string, string>>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pendingEdgeFromId, setPendingEdgeFromId] = useState<string | null>(null);
  const [inlineEdit, setInlineEdit] = useState<InlineNetworkEdit | null>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const inlineSkipBlurRef = useRef(false);
  const isEditingTextRef = useRef(false);
  const textEditBaseRef = useRef<GraphNetworkData | null>(null);
  const textEditValueRef = useRef<string>('');
  const textParseTimerRef = useRef<number | null>(null);
  const networkHistoryRef = useRef<GraphNetworkData[]>([]);
  const [indexNotice, setIndexNotice] = useState<string | null>(null);
  const [pendingIndexSwitch, setPendingIndexSwitch] = useState<{
    target: 0 | 1;
    delta: 1 | -1;
    canShift: boolean;
    reason?: 'hasZero' | 'collision';
  } | null>(null);

  // Function plot state
  const [hoverPoint, setHoverPoint] = useState<GraphHoverPoint | null>(null);
  const {vkVisible, toggleVirtualKeyboard} = useMathVirtualKeyboard(
    open && mode === 'function',
  );
  const [boundsText, setBoundsText] = useState({
    xMin: '-8',
    xMax: '8',
    yMin: '-5',
    yMax: '5',
  });
  const mathfieldRefs = useRef<Map<string, MathfieldElement>>(new Map());
  const activeFieldIdRef = useRef<string | null>(null);

  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{
    startClientX: number;
    startClientY: number;
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
    width: number;
    height: number;
  } | null>(null);
  const dragNodeRef = useRef<{
    nodeId: string;
    grabOffsetX: number;
    grabOffsetY: number;
    startFit: NetworkViewportFit;
    innerBaseH: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const base = initialData ?? createDefaultGraphData();
    const weightDefs = getNetworkWeightDefs(base.network).map((d) => ({...d}));
    const clonedNet: GraphNetworkData = {
      directed: base.network.directed,
      weightDefs,
      nodes: base.network.nodes.map((n) => ({
        ...n,
        ...(n.weights ? {weights: {...n.weights}} : {}),
      })),
      edges: base.network.edges.map((e) => {
        const weights = e.weights
          ? {...e.weights}
          : e.weight && weightDefs[0]
            ? {[weightDefs[0].id]: e.weight}
            : undefined;
        return {
          ...e,
          ...(weights ? {weights} : {}),
        };
      }),
    };
    const clonedPlot: GraphFunctionData = {
      xMin: base.plot.xMin,
      xMax: base.plot.xMax,
      yMin: base.plot.yMin,
      yMax: base.plot.yMax,
      functions: base.plot.functions.map((f) => ({
        ...f,
        latex: f.latex !== undefined ? f.latex : plainExprToLatex(f.expr),
      })),
    };
    if (textParseTimerRef.current !== null) {
      window.clearTimeout(textParseTimerRef.current);
      textParseTimerRef.current = null;
    }
    textEditBaseRef.current = null;
    textEditValueRef.current = serializeNetworkToText(clonedNet);
    networkHistoryRef.current = [];
    setIndexNotice(null);
    setPendingIndexSwitch(null);
    isEditingTextRef.current = false;
    setMode(base.mode);
    setTitle(base.title ?? '');
    setNetwork(clonedNet);
    setPlot(clonedPlot);
    setEdgeListText(textEditValueRef.current);
    setEdgeWeightDrafts({});
    setBoundsText({
      xMin: String(Number(clonedPlot.xMin.toFixed(3))),
      xMax: String(Number(clonedPlot.xMax.toFixed(3))),
      yMin: String(Number(clonedPlot.yMin.toFixed(3))),
      yMax: String(Number(clonedPlot.yMax.toFixed(3))),
    });
    setNetTool('select');
    setNetTab('visual');
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setPendingEdgeFromId(null);
    setInlineEdit(null);
    setHoverPoint(null);
    activeFieldIdRef.current = clonedPlot.functions[0]?.id ?? null;
  }, [open, initialData]);

  // Keep Text tab synchronized whenever network changes from canvas/inspector/table
  useEffect(() => {
    if (!open || mode !== 'network' || isEditingTextRef.current) return;
    setEdgeListText(serializeNetworkToText(network));
  }, [open, mode, network]);

  // Clean up any pending debounced text parse timer on unmount or close
  useEffect(() => {
    if (open) return;
    if (textParseTimerRef.current !== null) {
      window.clearTimeout(textParseTimerRef.current);
      textParseTimerRef.current = null;
    }
    textEditBaseRef.current = null;
  }, [open]);

  const pushNetworkUndo = useCallback((snapshot: GraphNetworkData) => {
    const stack = networkHistoryRef.current;
    stack.push(cloneNetworkData(snapshot));
    if (stack.length > 60) stack.shift();
  }, []);

  const handleUndoNetwork = useCallback(() => {
    const stack = networkHistoryRef.current;
    const prevSnap = stack.pop();
    if (!prevSnap) return;
    if (textParseTimerRef.current !== null) {
      window.clearTimeout(textParseTimerRef.current);
      textParseTimerRef.current = null;
    }
    textEditBaseRef.current = null;
    isEditingTextRef.current = false;
    setPendingIndexSwitch(null);
    setInlineEdit(null);
    setPendingEdgeFromId(null);
    setNetwork(prevSnap);
    setEdgeListText(serializeNetworkToText(prevSnap));
    setSelectedNodeId((cur) =>
      cur && prevSnap.nodes.some((n) => n.id === cur) ? cur : null,
    );
    setSelectedEdgeId((cur) =>
      cur && prevSnap.edges.some((ed) => ed.id === cur) ? cur : null,
    );
  }, []);

  const flushPendingTextEdit = useCallback(
    (directedOverride?: boolean): GraphNetworkData | null => {
      if (textParseTimerRef.current !== null) {
        window.clearTimeout(textParseTimerRef.current);
        textParseTimerRef.current = null;
      }
      const base = textEditBaseRef.current;
      if (!base) return null;
      const effectiveBase =
        directedOverride !== undefined ? {...base, directed: directedOverride} : base;
      const result = parseNetworkFromTextWithMeta(textEditValueRef.current, effectiveBase);
      textEditBaseRef.current = null;
      isEditingTextRef.current = false;
      if (result.autoSwitchedToZero) {
        setIndexNotice('Phát hiện đỉnh 0 — đã tự chuyển sang đánh số từ 0.');
      }
      setNetwork(result.network);
      setEdgeListText(serializeNetworkToText(result.network));
      return result.network;
    },
    [],
  );

  // Focus inline edit input when opened
  useEffect(() => {
    if (!inlineEdit) return;
    inlineSkipBlurRef.current = false;
    window.setTimeout(() => {
      inlineInputRef.current?.focus();
      inlineInputRef.current?.select();
    }, 0);
  }, [inlineEdit?.kind, inlineEdit?.id]);

  const weightDefs = useMemo(() => getNetworkWeightDefs(network), [network]);
  const selectedNode = useMemo(
    () => (selectedNodeId ? (network.nodes.find((n) => n.id === selectedNodeId) ?? null) : null),
    [network.nodes, selectedNodeId],
  );
  const selectedEdge = useMemo(
    () => (selectedEdgeId ? (network.edges.find((e) => e.id === selectedEdgeId) ?? null) : null),
    [network.edges, selectedEdgeId],
  );

  const deleteNodeById = useCallback(
    (nodeId: string) => {
      isEditingTextRef.current = false;
      setNetwork((prev) => {
        pushNetworkUndo(prev);
        return {
          ...prev,
          nodes: prev.nodes.filter((n) => n.id !== nodeId),
          edges: prev.edges.filter((ed) => ed.from !== nodeId && ed.to !== nodeId),
        };
      });
      setSelectedNodeId((cur) => (cur === nodeId ? null : cur));
      setSelectedEdgeId(null);
      setPendingEdgeFromId((cur) => (cur === nodeId ? null : cur));
      setInlineEdit((cur) => (cur?.kind === 'node' && cur.id === nodeId ? null : cur));
    },
    [pushNetworkUndo],
  );

  const deleteEdgeById = useCallback(
    (edgeId: string) => {
      isEditingTextRef.current = false;
      setNetwork((prev) => {
        pushNetworkUndo(prev);
        return {
          ...prev,
          edges: prev.edges.filter((ed) => ed.id !== edgeId),
        };
      });
      setSelectedEdgeId((cur) => (cur === edgeId ? null : cur));
      setInlineEdit((cur) => (cur?.kind === 'edge' && cur.id === edgeId ? null : cur));
    },
    [pushNetworkUndo],
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (inlineEdit) {
          inlineSkipBlurRef.current = true;
          setInlineEdit(null);
          return;
        }
        if (window.mathVirtualKeyboard?.visible) {
          window.mathVirtualKeyboard.hide();
          return;
        }
        onClose();
        return;
      }

      if (
        mode === 'network' &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'z' &&
        !inlineEdit
      ) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'MATH-FIELD' ||
          target?.isContentEditable
        ) {
          return;
        }
        if (networkHistoryRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          handleUndoNetwork();
        }
        return;
      }

      if (
        mode === 'network' &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !inlineEdit
      ) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'MATH-FIELD' ||
          target?.isContentEditable
        ) {
          return;
        }
        if (selectedNodeId) {
          e.preventDefault();
          deleteNodeById(selectedNodeId);
        } else if (selectedEdgeId) {
          e.preventDefault();
          deleteEdgeById(selectedEdgeId);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    open,
    mode,
    inlineEdit,
    selectedNodeId,
    selectedEdgeId,
    deleteNodeById,
    deleteEdgeById,
    handleUndoNetwork,
    onClose,
  ]);

  const compiledSeries = useMemo(
    () =>
      plot.functions.map((f) => {
        const rawLatex = f.latex !== undefined ? f.latex : plainExprToLatex(f.expr);
        const trimmedLatex = rawLatex.trim();
        if (!trimmedLatex) {
          return {
            ...f,
            latex: rawLatex,
            convertedExpr: '',
            compiled: {evaluate: null, error: null},
            unplottableMessage: null as string | null,
          };
        }
        const conv = latexToMathExpression(trimmedLatex);
        if (conv.error) {
          return {
            ...f,
            latex: rawLatex,
            convertedExpr: '',
            compiled: {evaluate: null, error: conv.error},
            unplottableMessage: null as string | null,
          };
        }
        if (!conv.expr) {
          return {
            ...f,
            latex: rawLatex,
            convertedExpr: '',
            compiled: {evaluate: null, error: null},
            unplottableMessage: null as string | null,
          };
        }
        const compiled = compileMathExpression(conv.expr);
        let unplottableMessage: string | null = null;
        if (compiled.evaluate && !compiled.error) {
          const sampleCount = 120;
          const span = Math.max(1e-6, plot.xMax - plot.xMin);
          let hasFinite = false;
          for (let i = 0; i <= sampleCount; i += 1) {
            const x = plot.xMin + (i / sampleCount) * span;
            try {
              const y = compiled.evaluate(x);
              if (Number.isFinite(y)) {
                hasFinite = true;
                break;
              }
            } catch {
              // ignore sample errors
            }
          }
          if (!hasFinite) {
            unplottableMessage =
              'Không vẽ được trong khoảng x hiện tại (không có giá trị thực).';
          }
        }
        return {
          ...f,
          latex: rawLatex,
          convertedExpr: conv.expr,
          compiled,
          unplottableMessage,
        };
      }),
    [plot.functions, plot.xMin, plot.xMax],
  );

  // Sync plot bounds helper
  const updatePlotBounds = (next: {xMin: number; xMax: number; yMin: number; yMax: number}) => {
    if (!(next.xMax > next.xMin) || !(next.yMax > next.yMin)) return;
    const clamped = {
      xMin: Math.max(-1e5, Math.min(1e5, next.xMin)),
      xMax: Math.max(-1e5, Math.min(1e5, next.xMax)),
      yMin: Math.max(-1e5, Math.min(1e5, next.yMin)),
      yMax: Math.max(-1e5, Math.min(1e5, next.yMax)),
    };
    setPlot((prev) => ({...prev, ...clamped}));
    setBoundsText({
      xMin: String(Number(clamped.xMin.toFixed(3))),
      xMax: String(Number(clamped.xMax.toFixed(3))),
      yMin: String(Number(clamped.yMin.toFixed(3))),
      yMax: String(Number(clamped.yMax.toFixed(3))),
    });
  };

  // Interactive function zoom via wheel
  useEffect(() => {
    if (!open || mode !== 'function') return;
    const el = canvasWrapRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const fx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const fy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const scale = e.deltaY < 0 ? 0.85 : 1.18;

      setPlot((prev) => {
        const xSpan = prev.xMax - prev.xMin;
        const ySpan = prev.yMax - prev.yMin;
        const nextXSpan = Math.max(0.2, Math.min(5000, xSpan * scale));
        const nextYSpan = Math.max(0.2, Math.min(5000, ySpan * scale));
        const anchorX = prev.xMin + fx * xSpan;
        const anchorY = prev.yMax - fy * ySpan;
        const next = {
          xMin: anchorX - fx * nextXSpan,
          xMax: anchorX + (1 - fx) * nextXSpan,
          yMin: anchorY - (1 - fy) * nextYSpan,
          yMax: anchorY + fy * nextYSpan,
        };
        setBoundsText({
          xMin: String(Number(next.xMin.toFixed(3))),
          xMax: String(Number(next.xMax.toFixed(3))),
          yMin: String(Number(next.yMin.toFixed(3))),
          yMax: String(Number(next.yMax.toFixed(3))),
        });
        return {...prev, ...next};
      });
    };

    el.addEventListener('wheel', handleWheel, {passive: false});
    return () => el.removeEventListener('wheel', handleWheel);
  }, [open, mode]);

  if (!open) return null;

  const getRelativePointer = (clientX: number, clientY: number) => {
    const el = canvasWrapRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const titleH = title.trim() ? 20 : 0;
    const scaledTitleH = (titleH / CANVAS_H) * rect.height;
    const innerH = Math.max(1, rect.height - scaledTitleH);
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top - scaledTitleH) / innerH;
    return {rx, ry, width: rect.width, height: innerH};
  };

  // --- Network mutation helpers ---
  const handleUpdateNode = (nodeId: string, updater: (node: GraphNode) => GraphNode) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    }));
  };

  const handleUpdateEdge = (edgeId: string, updater: (edge: GraphEdge) => GraphEdge) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => ({
      ...prev,
      edges: prev.edges.map((ed) => (ed.id === edgeId ? updater(ed) : ed)),
    }));
  };

  const handleSetNodeWeight = (nodeId: string, defId: string, value: string) => {
    handleUpdateNode(nodeId, (n) => {
      const nextWeights = setItemWeightValue(n.weights, defId, value);
      if (nextWeights) return {...n, weights: nextWeights};
      const copy = {...n};
      delete copy.weights;
      return copy;
    });
  };

  const handleSetEdgeWeight = (edgeId: string, defId: string, value: string) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => {
      const defs = getNetworkWeightDefs(prev);
      return {
        ...prev,
        edges: prev.edges.map((ed) => {
          if (ed.id !== edgeId) return ed;
          const nextWeights = setItemWeightValue(ed.weights, defId, value);
          const updated: GraphEdge = {...ed};
          if (nextWeights) updated.weights = nextWeights;
          else delete updated.weights;
          return syncLegacyEdgeWeight(updated, defs);
        }),
      };
    });
  };

  const handleSetEdgeLabel = (edgeId: string, label: string) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => ({
      ...prev,
      edges: prev.edges.map((ed) => {
        if (ed.id !== edgeId) return ed;
        if (label) return {...ed, label: label.slice(0, 32)};
        const copy = {...ed};
        delete copy.label;
        return copy;
      }),
    }));
  };

  const handleAddWeightDef = () => {
    isEditingTextRef.current = false;
    setNetwork((prev) => {
      const currentDefs = getNetworkWeightDefs(prev);
      if (currentDefs.length >= 12) return prev;
      const usedNames = new Set(currentDefs.map((d) => d.name));
      const candidateNames = ['w', 'cost', 'cap', 'dist', 'flow', 'val'];
      let name = candidateNames.find((c) => !usedNames.has(c)) ?? '';
      if (!name) {
        let i = currentDefs.length + 1;
        while (usedNames.has(`w${i}`)) i += 1;
        name = `w${i}`;
      }
      const nextDef: GraphWeightDef = {
        id: createWeightDefId(currentDefs),
        name,
        visible: true,
      };
      return {...prev, weightDefs: [...currentDefs, nextDef]};
    });
  };

  const handleRenameWeightDef = (defId: string, name: string) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => ({
      ...prev,
      weightDefs: getNetworkWeightDefs(prev).map((d) =>
        d.id === defId ? {...d, name: name.slice(0, 16)} : d,
      ),
    }));
  };

  const handleToggleWeightDef = (defId: string) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => ({
      ...prev,
      weightDefs: getNetworkWeightDefs(prev).map((d) =>
        d.id === defId ? {...d, visible: !d.visible} : d,
      ),
    }));
  };

  const handleDeleteWeightDef = (defId: string) => {
    isEditingTextRef.current = false;
    setNetwork((prev) => {
      const nextDefs = getNetworkWeightDefs(prev).filter((d) => d.id !== defId);
      const stripWeight = <T extends {weights?: Record<string, string>}>(item: T): T => {
        if (!item.weights || !Object.prototype.hasOwnProperty.call(item.weights, defId)) {
          return item;
        }
        const nextW = {...item.weights};
        delete nextW[defId];
        const copy = {...item};
        if (Object.keys(nextW).length > 0) copy.weights = nextW;
        else delete copy.weights;
        return copy;
      };
      return {
        ...prev,
        weightDefs: nextDefs,
        nodes: prev.nodes.map(stripWeight),
        edges: prev.edges.map((e) => syncLegacyEdgeWeight(stripWeight(e), nextDefs)),
      };
    });
    setEdgeWeightDrafts((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, defId)) return prev;
      const copy = {...prev};
      delete copy[defId];
      return copy;
    });
  };

  const handleReverseEdge = (edgeId: string) => {
    handleUpdateEdge(edgeId, (ed) => ({...ed, from: ed.to, to: ed.from}));
  };

  const commitInlineEdit = () => {
    if (!inlineEdit) return;
    const raw = inlineEdit.value.trim();
    if (inlineEdit.kind === 'node') {
      if (raw) {
        pushNetworkUndo(network);
        handleUpdateNode(inlineEdit.id, (n) => ({...n, label: raw.slice(0, 24)}));
      }
      setInlineEdit(null);
      return;
    }

    // Edge inline edit: optional label + space or "/" separated values mapping to weightDefs
    isEditingTextRef.current = false;
    pushNetworkUndo(network);
    const cleanLabel = (inlineEdit.labelValue ?? '').trim().slice(0, 32);
    const tokens = raw ? raw.split(/[\s/]+/).filter(Boolean).slice(0, 12) : [];
    setNetwork((prev) => {
      const nextDefs = getNetworkWeightDefs(prev).map((d) => ({...d}));
      const nextWeights: Record<string, string> = {};
      tokens.forEach((tok, idx) => {
        if (tok === '-') return;
        while (nextDefs.length <= idx && nextDefs.length < 12) {
          nextDefs.push({
            id: createWeightDefId(nextDefs),
            name: nextDefs.length === 0 ? 'w' : `w${nextDefs.length + 1}`,
            visible: true,
          });
        }
        const def = nextDefs[idx];
        if (def) nextWeights[def.id] = tok.slice(0, 32);
      });
      return {
        ...prev,
        weightDefs: nextDefs,
        edges: prev.edges.map((ed) => {
          if (ed.id !== inlineEdit.id) return ed;
          const updated: GraphEdge = {...ed};
          if (cleanLabel) updated.label = cleanLabel;
          else delete updated.label;
          if (Object.keys(nextWeights).length > 0) updated.weights = nextWeights;
          else delete updated.weights;
          return syncLegacyEdgeWeight(updated, nextDefs);
        }),
      };
    });
    setInlineEdit(null);
  };

  // --- Index base (0 / 1) handlers ---
  const activeIndexBase = getNetworkIndexBase(network);

  const handleRequestIndexBaseChange = (target: 0 | 1) => {
    const flushed = flushPendingTextEdit();
    const baseNet = flushed ?? network;
    const current = getNetworkIndexBase(baseNet);
    if (current === target) return;

    setIndexNotice(null);
    const delta: 1 | -1 = target === 1 ? 1 : -1;
    const analysis = analyzeNumericShift(baseNet.nodes, delta);
    if (!analysis.hasNumericNodes) {
      pushNetworkUndo(baseNet);
      isEditingTextRef.current = false;
      setNetwork({...baseNet, indexBase: target});
      setPendingIndexSwitch(null);
      return;
    }
    setPendingIndexSwitch({
      target,
      delta,
      canShift: analysis.canShift,
      reason: analysis.reason,
    });
  };

  const handleConfirmIndexSwitch = (shouldShift: boolean) => {
    if (!pendingIndexSwitch) return;
    const {target, delta, canShift} = pendingIndexSwitch;
    isEditingTextRef.current = false;
    pushNetworkUndo(network);
    const nextNet =
      shouldShift && canShift
        ? {...shiftNumericNodeLabels(network, delta), indexBase: target}
        : {...network, indexBase: target};
    setNetwork(nextNet);
    setEdgeListText(serializeNetworkToText(nextNet));
    setPendingIndexSwitch(null);
  };

  // --- Network canvas handlers ---
  const handleAddNodeFromTable = () => {
    if (network.nodes.length >= 80) return;
    isEditingTextRef.current = false;
    const innerBaseH = Math.max(36, CANVAS_H - (title.trim() ? 20 : 0));
    const defs = getNetworkWeightDefs(network);
    const pos = findBestNewNodePosition(
      network.nodes,
      network.edges,
      defs,
      network.directed,
      [],
      innerBaseH,
    );
    const newNode: GraphNode = {
      id: createUniqueGraphNodeId(network.nodes),
      label: nextNodeLabel(network.nodes, getNetworkIndexBase(network)),
      x: pos.x,
      y: pos.y,
    };
    pushNetworkUndo(network);
    setNetwork((prev) => ({...prev, nodes: [...prev.nodes, newNode]}));
    setSelectedNodeId(newNode.id);
    setSelectedEdgeId(null);
  };

  const handleNetworkCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || mode !== 'network') return;
    if (inlineEdit) setInlineEdit(null);
    if (netTool === 'addNode') {
      if (network.nodes.length >= 80) return;
      const rel = getRelativePointer(e.clientX, e.clientY);
      if (!rel) return;
      isEditingTextRef.current = false;
      const innerBaseH = Math.max(36, CANVAS_H - (title.trim() ? 20 : 0));
      const fit = computeNetworkFit(network.nodes, CANVAS_W, innerBaseH);
      const targetWorld = screenRatioToWorld(rel.rx, rel.ry, fit, CANVAS_W, innerBaseH);
      const defs = getNetworkWeightDefs(network);
      const pos = findNearestFreeNodePosition(
        targetWorld.x,
        targetWorld.y,
        network.nodes,
        network.edges,
        defs,
        network.directed,
        innerBaseH,
      );
      const newNode: GraphNode = {
        id: createUniqueGraphNodeId(network.nodes),
        label: nextNodeLabel(network.nodes, getNetworkIndexBase(network)),
        x: pos.x,
        y: pos.y,
      };
      pushNetworkUndo(network);
      setNetwork((prev) => ({...prev, nodes: [...prev.nodes, newNode]}));
      setSelectedNodeId(newNode.id);
      setSelectedEdgeId(null);
      return;
    }
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setPendingEdgeFromId(null);
  };

  const handleNodePointerDown = (node: GraphNode, e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    if (inlineEdit) setInlineEdit(null);
    if (netTool === 'delete') {
      deleteNodeById(node.id);
      return;
    }

    if (netTool === 'addEdge') {
      if (!pendingEdgeFromId) {
        setPendingEdgeFromId(node.id);
        setSelectedNodeId(node.id);
        setSelectedEdgeId(null);
      } else {
        isEditingTextRef.current = false;
        const defs = getNetworkWeightDefs(network);
        const weights: Record<string, string> = {};
        for (const def of defs) {
          const draft = (edgeWeightDrafts[def.id] ?? '').trim().slice(0, 32);
          if (draft) weights[def.id] = draft;
        }
        const rawEdge: GraphEdge = {
          id: createUniqueGraphEdgeId(network.edges),
          from: pendingEdgeFromId,
          to: node.id,
          ...(Object.keys(weights).length > 0 ? {weights} : {}),
        };
        const synced = syncLegacyEdgeWeight(rawEdge, defs);
        pushNetworkUndo(network);
        setNetwork((prev) => ({...prev, edges: [...prev.edges, synced]}));
        setSelectedEdgeId(synced.id);
        setPendingEdgeFromId(null);
        setSelectedNodeId(null);
      }
      return;
    }

    // Select & drag vertex (capture current fit transform for jitter-free 1:1 dragging)
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    const rel = getRelativePointer(e.clientX, e.clientY);
    if (!rel) return;
    pushNetworkUndo(network);
    const innerBaseH = Math.max(36, CANVAS_H - (title.trim() ? 20 : 0));
    const startFit = computeNetworkFit(network.nodes, CANVAS_W, innerBaseH);
    const startWorld = screenRatioToWorld(rel.rx, rel.ry, startFit, CANVAS_W, innerBaseH);
    dragNodeRef.current = {
      nodeId: node.id,
      grabOffsetX: startWorld.x - node.x,
      grabOffsetY: startWorld.y - node.y,
      startFit,
      innerBaseH,
    };

    const onMove = (ev: PointerEvent) => {
      const drag = dragNodeRef.current;
      if (!drag) return;
      const r = getRelativePointer(ev.clientX, ev.clientY);
      if (!r) return;
      const clampedRx = Math.max(0.03, Math.min(0.97, r.rx));
      const clampedRy = Math.max(0.05, Math.min(0.95, r.ry));
      const world = screenRatioToWorld(
        clampedRx,
        clampedRy,
        drag.startFit,
        CANVAS_W,
        drag.innerBaseH,
      );
      const nx = Math.max(-10, Math.min(10, world.x - drag.grabOffsetX));
      const ny = Math.max(-10, Math.min(10, world.y - drag.grabOffsetY));
      setNetwork((prev) => ({
        ...prev,
        nodes: prev.nodes.map((item) =>
          item.id === drag.nodeId
            ? {...item, x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4))}
            : item,
        ),
      }));
    };

    const onUp = () => {
      dragNodeRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleNodeDoubleClick = (node: GraphNode, anchor: {xRatio: number; yRatio: number}) => {
    if (netTool === 'delete') return;
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setInlineEdit({
      kind: 'node',
      id: node.id,
      value: node.label,
      xRatio: anchor.xRatio,
      yRatio: anchor.yRatio,
    });
  };

  const handleEdgeClick = (edge: GraphEdge) => {
    if (inlineEdit) setInlineEdit(null);
    if (netTool === 'delete') {
      deleteEdgeById(edge.id);
      return;
    }
    setSelectedEdgeId(edge.id);
    setSelectedNodeId(null);
  };

  const handleEdgeDoubleClick = (edge: GraphEdge, anchor: {xRatio: number; yRatio: number}) => {
    if (netTool === 'delete') return;
    setSelectedEdgeId(edge.id);
    setSelectedNodeId(null);
    const vals = weightDefs.map((d) => getItemWeight(edge, d.id, weightDefs).trim());
    while (vals.length > 0 && !vals[vals.length - 1]) vals.pop();
    const initialText = vals.map((v) => v || '-').join(' ');
    setInlineEdit({
      kind: 'edge',
      id: edge.id,
      value: initialText,
      labelValue: edge.label ?? '',
      xRatio: anchor.xRatio,
      yRatio: anchor.yRatio,
    });
  };

  const handleLabelPointerDown = (ctx: NetworkLabelDragContext) => {
    const {kind, id, event} = ctx;
    if (event.button !== 0 || netTool === 'delete') return;
    const el = canvasWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const titleH = title.trim() ? 20 : 0;
    const innerSvgH = Math.max(36, CANVAS_H - titleH);
    const startFit = computeNetworkFit(network.nodes, CANVAS_W, innerSvgH);
    const pxPerBaseX = (rect.width / CANVAS_W) * startFit.scale;
    const pxPerBaseY = (rect.height / CANVAS_H) * (innerSvgH / CANVAS_H) * startFit.scale;

    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const item =
      kind === 'node'
        ? network.nodes.find((n) => n.id === id)
        : network.edges.find((ed) => ed.id === id);
    const startOffX = item?.labelOffsetX ?? 0;
    const startOffY = item?.labelOffsetY ?? 0;

    if (kind === 'node') {
      setSelectedNodeId(id);
      setSelectedEdgeId(null);
    } else {
      setSelectedEdgeId(id);
      setSelectedNodeId(null);
    }

    const onMove = (ev: PointerEvent) => {
      const nextX = Math.max(
        -240,
        Math.min(240, Math.round(startOffX + (ev.clientX - startClientX) / pxPerBaseX)),
      );
      const nextY = Math.max(
        -180,
        Math.min(180, Math.round(startOffY + (ev.clientY - startClientY) / pxPerBaseY)),
      );
      if (kind === 'node') {
        setNetwork((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === id ? {...n, labelOffsetX: nextX, labelOffsetY: nextY} : n,
          ),
        }));
      } else {
        setNetwork((prev) => ({
          ...prev,
          edges: prev.edges.map((ed) =>
            ed.id === id ? {...ed, labelOffsetX: nextX, labelOffsetY: nextY} : ed,
          ),
        }));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // --- Function plot pan & hover handlers ---
  const handlePlotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || mode !== 'function') return;
    const rel = getRelativePointer(e.clientX, e.clientY);
    if (!rel) return;
    panRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      xMin: plot.xMin,
      xMax: plot.xMax,
      yMin: plot.yMin,
      yMax: plot.yMax,
      width: rel.width,
      height: rel.height,
    };

    const onMove = (ev: PointerEvent) => {
      const p = panRef.current;
      if (!p) return;
      const dxPx = ev.clientX - p.startClientX;
      const dyPx = ev.clientY - p.startClientY;
      const xSpan = p.xMax - p.xMin;
      const ySpan = p.yMax - p.yMin;
      const dxMath = (dxPx / p.width) * xSpan;
      const dyMath = (dyPx / p.height) * ySpan;
      updatePlotBounds({
        xMin: p.xMin - dxMath,
        xMax: p.xMax - dxMath,
        yMin: p.yMin + dyMath,
        yMax: p.yMax + dyMath,
      });
    };

    const onUp = () => {
      panRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handlePlotPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'function' || panRef.current) return;
    const rel = getRelativePointer(e.clientX, e.clientY);
    if (!rel || rel.rx < 0 || rel.rx > 1 || rel.ry < 0 || rel.ry > 1) {
      setHoverPoint(null);
      return;
    }
    const xVal = plot.xMin + rel.rx * (plot.xMax - plot.xMin);
    const yVal = plot.yMax - rel.ry * (plot.yMax - plot.yMin);
    const samples: GraphHoverPoint['samples'] = [];
    for (const s of compiledSeries) {
      if (!s.visible || !s.compiled.evaluate) continue;
      let y = Number.NaN;
      try {
        y = s.compiled.evaluate(xVal);
      } catch {
        y = Number.NaN;
      }
      if (Number.isFinite(y)) {
        samples.push({
          id: s.id,
          expr: s.convertedExpr || s.expr || s.latex,
          color: s.color,
          y,
        });
      }
    }
    setHoverPoint({x: xVal, y: yVal, samples});
  };

  const handleAddFunction = () => {
    const color = SERIES_COLORS[plot.functions.length % SERIES_COLORS.length];
    const next: GraphFunctionSeries = {
      id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      expr: '',
      latex: '',
      color,
      visible: true,
    };
    activeFieldIdRef.current = next.id;
    setPlot((prev) => ({...prev, functions: [...prev.functions, next]}));
    window.setTimeout(() => {
      mathfieldRefs.current.get(next.id)?.focus();
    }, 30);
  };

  const getActiveMathfield = () => {
    const preferredId = activeFieldIdRef.current ?? plot.functions[0]?.id;
    return (
      (preferredId ? mathfieldRefs.current.get(preferredId) : null) ??
      Array.from(mathfieldRefs.current.values())[0] ??
      null
    );
  };

  const handleToggleVirtualKeyboard = () => {
    toggleVirtualKeyboard(getActiveMathfield());
  };

  const handleInsertPlotSnippet = (snippet: string) => {
    const targetId =
      activeFieldIdRef.current ??
      plot.functions[0]?.id ??
      null;
    const targetMf = targetId ? (mathfieldRefs.current.get(targetId) ?? null) : getActiveMathfield();
    if (!targetMf || !targetId) return;
    targetMf.executeCommand(['insert', snippet]);
    targetMf.focus();
    const nextLatex = targetMf.value;
    const conv = nextLatex.trim()
      ? latexToMathExpression(nextLatex)
      : {expr: '', error: null};
    setPlot((prev) => ({
      ...prev,
      functions: prev.functions.map((f) =>
        f.id === targetId
          ? {
              ...f,
              latex: nextLatex,
              expr: conv.error ? '' : (conv.expr ?? ''),
            }
          : f,
      ),
    }));
  };

  const handleApplyBound = (key: 'xMin' | 'xMax' | 'yMin' | 'yMax', raw: string) => {
    setBoundsText((prev) => ({...prev, [key]: raw}));
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const next = {xMin: plot.xMin, xMax: plot.xMax, yMin: plot.yMin, yMax: plot.yMax, [key]: parsed};
    if (next.xMax > next.xMin && next.yMax > next.yMin) {
      setPlot((prev) => ({...prev, ...next}));
    }
  };

  const handleSave = () => {
    if (window.mathVirtualKeyboard?.visible) {
      window.mathVirtualKeyboard.hide();
    }
    const normalizedFunctions: GraphFunctionSeries[] = plot.functions.map((f) => {
      const rawLatex = f.latex !== undefined ? f.latex : plainExprToLatex(f.expr);
      const conv = rawLatex.trim() ? latexToMathExpression(rawLatex) : {expr: '', error: null};
      return {
        id: f.id,
        expr: conv.error ? '' : (conv.expr ?? ''),
        latex: rawLatex,
        color: f.color,
        visible: f.visible,
      };
    });
    const flushed = flushPendingTextEdit();
    const activeNetwork = flushed ?? network;
    const normalizedDefs = getNetworkWeightDefs(activeNetwork);
    const normalizedNetwork: GraphNetworkData = {
      ...activeNetwork,
      weightDefs: normalizedDefs,
      edges: activeNetwork.edges.map((ed) => syncLegacyEdgeWeight(ed, normalizedDefs)),
    };
    onSave({
      mode,
      title: title.trim(),
      network: normalizedNetwork,
      plot: {...plot, functions: normalizedFunctions},
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="graph-editor-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-[var(--chrome-border)] bg-[var(--chrome-bg)] shadow-2xl ${
          mode === 'network' ? 'max-w-[1180px]' : 'max-w-[980px]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-border)] px-5 py-3">
          <div className="flex items-center gap-3">
            <h2
              id="graph-editor-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              {isEditing ? 'Chỉnh sửa đồ thị' : 'Chèn đồ thị'}
            </h2>
            <div className="flex items-center gap-0.5 rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setMode('network')}
                className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                  mode === 'network'
                    ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Đỉnh - cạnh</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('function')}
                className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                  mode === 'function'
                    ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LineChart className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Hàm số</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {/* Body */}
        <div
          className={`grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 ${
            mode === 'network'
              ? 'lg:grid-cols-[340px_1fr_240px]'
              : 'lg:grid-cols-[370px_1fr]'
          }`}
        >
          {/* Left control column */}
          <div className="flex min-h-0 flex-col gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                Tiêu đề (tùy chọn)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder={mode === 'network' ? 'Ví dụ: Đồ thị có hướng G' : 'Ví dụ: Đồ thị hàm y = sin(x)'}
                className="h-8 w-full rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            {mode === 'network' ? (
              <>
                {/* Sub-tabs: Trực quan / Văn bản / Bảng */}
                <div className="grid grid-cols-3 gap-0.5 rounded-md border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5">
                  {(
                    [
                      {id: 'visual', label: 'Trực quan', icon: GitBranch},
                      {id: 'text', label: 'Văn bản', icon: FileText},
                      {id: 'table', label: 'Bảng', icon: Table2},
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = netTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          const flushed = flushPendingTextEdit();
                          const active = flushed ?? network;
                          if (tab.id === 'text') {
                            isEditingTextRef.current = false;
                            setEdgeListText(serializeNetworkToText(active));
                          } else {
                            isEditingTextRef.current = false;
                          }
                          setNetTab(tab.id);
                        }}
                        className={`inline-flex h-7 items-center justify-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Icon className="h-3 w-3" strokeWidth={1.8} />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {netTab === 'visual' && (
                  <>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3 py-2">
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        Loại đồ thị
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={network.directed}
                          onChange={(e) => {
                            isEditingTextRef.current = false;
                            setNetwork((prev) => ({...prev, directed: e.target.checked}));
                          }}
                          className="h-3.5 w-3.5 accent-[var(--accent)]"
                        />
                        <span>Có hướng</span>
                      </label>
                    </div>

                    {/* Weight types manager */}
                    <div className="flex flex-col gap-2 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                          Các loại trọng số ({weightDefs.length})
                        </span>
                        <button
                          type="button"
                          disabled={weightDefs.length >= 12}
                          onClick={handleAddWeightDef}
                          className="inline-flex h-6 items-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-[10.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Thêm loại</span>
                        </button>
                      </div>

                      {weightDefs.length === 0 ? (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Chưa có loại trọng số nào. Thêm loại như <code>w</code>, <code>cost</code>, <code>cap</code>.
                        </p>
                      ) : (
                        <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                          {weightDefs.map((def) => (
                            <div key={def.id} className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleWeightDef(def.id)}
                                className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
                                title={def.visible ? 'Ẩn trọng số trên đồ thị' : 'Hiện trọng số trên đồ thị'}
                                aria-pressed={def.visible}
                              >
                                {def.visible ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5 opacity-55" />
                                )}
                              </button>
                              <input
                                type="text"
                                value={def.name}
                                maxLength={16}
                                placeholder="tên"
                                onChange={(e) => handleRenameWeightDef(def.id, e.target.value)}
                                className="h-6 min-w-0 flex-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                                title="Tên loại trọng số"
                              />
                              <input
                                type="text"
                                value={edgeWeightDrafts[def.id] ?? ''}
                                maxLength={32}
                                placeholder="mặc định"
                                onChange={(e) =>
                                  setEdgeWeightDrafts((prev) => ({
                                    ...prev,
                                    [def.id]: e.target.value,
                                  }))
                                }
                                className="h-6 w-16 shrink-0 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                                title="Giá trị mặc định khi nối cạnh mới"
                              />
                              <button
                                type="button"
                                onClick={() => handleDeleteWeightDef(def.id)}
                                className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-[#b91c1c]"
                                title="Xóa loại trọng số này"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {weightDefs.length > 0 && (
                        <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                          Trọng số đang bật hiển thị dạng <code>a / b</code>. Kéo trực tiếp nhãn trên đồ thị để tránh chồng lấn.
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          isEditingTextRef.current = false;
                          pushNetworkUndo(network);
                          setNetwork((prev) => ({
                            ...prev,
                            nodes: layoutNodesForce(prev.nodes, prev.edges),
                          }));
                        }}
                        className="inline-flex h-7 flex-1 items-center justify-center rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                      >
                        Tự xếp
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          isEditingTextRef.current = false;
                          pushNetworkUndo(network);
                          setNetwork((prev) => ({
                            ...prev,
                            nodes: layoutNodesInCircle(prev.nodes),
                          }));
                        }}
                        className="inline-flex h-7 flex-1 items-center justify-center rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                      >
                        Xếp vòng tròn
                      </button>
                    </div>

                    <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                      Công cụ <strong>Nối cạnh</strong>: bấm 2 đỉnh để tạo cạnh (hỗ trợ cạnh bội), bấm 2 lần cùng 1 đỉnh để tạo khuyên. Nhấn <strong>Delete</strong> để xóa đối tượng đang chọn.
                    </p>
                  </>
                )}

                {netTab === 'text' && (
                  <div className="flex min-h-0 flex-1 flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                        Mỗi dòng một cạnh hoặc đỉnh
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={network.directed}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const flushed = flushPendingTextEdit(checked);
                            isEditingTextRef.current = false;
                            if (!flushed) {
                              setNetwork((prev) => ({...prev, directed: checked}));
                            }
                          }}
                          className="h-3 w-3 accent-[var(--accent)]"
                        />
                        <span>Có hướng</span>
                      </label>
                    </div>
                    <textarea
                      value={edgeListText}
                      onFocus={() => {
                        isEditingTextRef.current = true;
                        textEditBaseRef.current = network;
                        textEditValueRef.current = edgeListText;
                      }}
                      onBlur={() => {
                        const flushed = flushPendingTextEdit();
                        if (!flushed) {
                          isEditingTextRef.current = false;
                          setEdgeListText(serializeNetworkToText(network));
                        }
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        isEditingTextRef.current = true;
                        if (!textEditBaseRef.current) {
                          textEditBaseRef.current = network;
                        }
                        textEditValueRef.current = raw;
                        setEdgeListText(raw);
                        if (textParseTimerRef.current !== null) {
                          window.clearTimeout(textParseTimerRef.current);
                        }
                        const snapshot = textEditBaseRef.current;
                        textParseTimerRef.current = window.setTimeout(() => {
                          textParseTimerRef.current = null;
                          if (!snapshot) return;
                          const result = parseNetworkFromTextWithMeta(
                            textEditValueRef.current,
                            snapshot,
                          );
                          if (result.autoSwitchedToZero) {
                            setIndexNotice(
                              'Phát hiện đỉnh 0 — đã tự chuyển sang đánh số từ 0.',
                            );
                          }
                          setNetwork(result.network);
                        }, 300);
                      }}
                      rows={11}
                      spellCheck={false}
                      placeholder={'1 2 4\n2 3 7\n1 1 2\n4:\n1: 5'}
                      className="min-h-[210px] flex-1 resize-y rounded-md border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2.5 py-2 font-mono text-xs leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                    <div className="space-y-1 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2.5 py-2 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                      <div>
                        Cạnh: <code className="text-[var(--text-secondary)]">u v [w1 w2 ...]</code> (dùng <code>-</code> để bỏ trống ô giữa)
                      </div>
                      <div>
                        Đỉnh cô lập: một nhãn/số trên dòng (hoặc <code className="text-[var(--text-secondary)]">u:</code>)
                      </div>
                      <div>
                        Trọng số đỉnh: <code className="text-[var(--text-secondary)]">u: w1 w2 ...</code>
                      </div>
                      <div>
                        Tự đồng bộ hai chiều, giữ vị trí, màu sắc, nhãn cạnh và ID kể cả cạnh bội.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const flushed = flushPendingTextEdit();
                          isEditingTextRef.current = false;
                          const base = flushed ?? network;
                          pushNetworkUndo(base);
                          setNetwork({
                            ...base,
                            nodes: layoutNodesForce(base.nodes, base.edges),
                          });
                        }}
                        className="inline-flex h-7 flex-1 items-center justify-center rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                      >
                        Tự xếp
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const flushed = flushPendingTextEdit();
                          isEditingTextRef.current = false;
                          const base = flushed ?? network;
                          pushNetworkUndo(base);
                          setNetwork({
                            ...base,
                            nodes: layoutNodesInCircle(base.nodes),
                          });
                        }}
                        className="inline-flex h-7 flex-1 items-center justify-center rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                      >
                        Xếp vòng tròn
                      </button>
                    </div>
                  </div>
                )}

                {netTab === 'table' && (
                  <NetworkTablePanel
                    network={network}
                    weightDefs={weightDefs}
                    selectedNodeId={selectedNodeId}
                    selectedEdgeId={selectedEdgeId}
                    onSelectNode={(id) => {
                      setSelectedNodeId(id);
                      setSelectedEdgeId(null);
                    }}
                    onSelectEdge={(id) => {
                      setSelectedEdgeId(id);
                      setSelectedNodeId(null);
                    }}
                    onSetNodeWeight={handleSetNodeWeight}
                    onSetEdgeWeight={handleSetEdgeWeight}
                    onSetEdgeLabel={handleSetEdgeLabel}
                    onToggleWeightDef={handleToggleWeightDef}
                    onAddWeightDef={handleAddWeightDef}
                    onAddNode={handleAddNodeFromTable}
                  />
                )}
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Các hàm số
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleVirtualKeyboard}
                        className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors ${
                          vkVisible
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-[var(--chrome-border)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]'
                        }`}
                        title="Hiện / ẩn bàn phím toán ảo"
                        aria-pressed={vkVisible}
                      >
                        <Keyboard className="h-3 w-3" />
                        <span>Bàn phím</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddFunction}
                        className="inline-flex h-6 items-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Thêm hàm</span>
                      </button>
                    </div>
                  </div>

                  <MathSnippetBar onInsert={handleInsertPlotSnippet} scope="common" compact />

                  <div className="max-h-56 space-y-2 overflow-y-auto pr-0.5">
                    {compiledSeries.map((series) => {
                      const hasInput = Boolean(series.latex.trim());
                      const errorMessage = hasInput
                        ? (series.compiled.error ?? series.unplottableMessage)
                        : null;
                      const hasError = Boolean(errorMessage);
                      return (
                        <div
                          key={series.id}
                          className="rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2"
                        >
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={series.color}
                              onChange={(e) =>
                                setPlot((prev) => ({
                                  ...prev,
                                  functions: prev.functions.map((f) =>
                                    f.id === series.id ? {...f, color: e.target.value} : f,
                                  ),
                                }))
                              }
                              className="h-6 w-6 shrink-0 cursor-pointer rounded border border-[var(--chrome-border)] bg-transparent p-0"
                              aria-label="Màu đường đồ thị"
                            />
                            <span
                              className="shrink-0 select-none whitespace-nowrap text-[13px] font-semibold italic text-[var(--text-primary)]"
                              aria-hidden="true"
                            >
                              y =
                            </span>
                            <MathFormulaField
                              value={series.latex}
                              compact
                              hasError={hasError}
                              placeholder="x^2, \sin(x)..."
                              ariaLabel="Vế phải hàm số sau y ="
                              onFocus={() => {
                                activeFieldIdRef.current = series.id;
                              }}
                              onRegisterRef={(mf) => {
                                if (mf) mathfieldRefs.current.set(series.id, mf);
                                else mathfieldRefs.current.delete(series.id);
                              }}
                              onChange={(nextLatex) => {
                                const conv = nextLatex.trim()
                                  ? latexToMathExpression(nextLatex)
                                  : {expr: '', error: null};
                                setPlot((prev) => ({
                                  ...prev,
                                  functions: prev.functions.map((f) =>
                                    f.id === series.id
                                      ? {
                                          ...f,
                                          latex: nextLatex,
                                          expr: conv.error ? '' : (conv.expr ?? ''),
                                        }
                                      : f,
                                  ),
                                }));
                              }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPlot((prev) => ({
                                  ...prev,
                                  functions: prev.functions.map((f) =>
                                    f.id === series.id ? {...f, visible: !f.visible} : f,
                                  ),
                                }))
                              }
                              className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
                              title={series.visible ? 'Ẩn hàm' : 'Hiện hàm'}
                            >
                              {series.visible ? (
                                <Eye className="h-3.5 w-3.5" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5 opacity-60" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={plot.functions.length <= 1}
                              onClick={() =>
                                setPlot((prev) => ({
                                  ...prev,
                                  functions: prev.functions.filter((f) => f.id !== series.id),
                                }))
                              }
                              className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-[#b91c1c] disabled:opacity-35"
                              title="Xóa hàm"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {hasError && (
                            <p
                              className="mt-1.5 text-[11px] leading-snug text-[#b91c1c] dark:text-red-300"
                              role="alert"
                            >
                              {errorMessage}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {FUNCTION_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          const empty = plot.functions.find(
                            (f) => !(f.latex ?? f.expr).trim(),
                          );
                          if (empty) {
                            setPlot((prev) => ({
                              ...prev,
                              functions: prev.functions.map((f) =>
                                f.id === empty.id
                                  ? {...f, expr: preset.expr, latex: preset.latex, visible: true}
                                  : f,
                              ),
                            }));
                            activeFieldIdRef.current = empty.id;
                          } else {
                            const color = SERIES_COLORS[plot.functions.length % SERIES_COLORS.length];
                            const id = `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
                            setPlot((prev) => ({
                              ...prev,
                              functions: [
                                ...prev.functions,
                                {
                                  id,
                                  expr: preset.expr,
                                  latex: preset.latex,
                                  color,
                                  visible: true,
                                },
                              ],
                            }));
                            activeFieldIdRef.current = id;
                          }
                        }}
                        className="rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] p-2.5 text-[11px]">
                  {(
                    [
                      ['xMin', 'x nhỏ nhất'],
                      ['xMax', 'x lớn nhất'],
                      ['yMin', 'y nhỏ nhất'],
                      ['yMax', 'y lớn nhất'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-0.5 text-[var(--text-secondary)]">
                      <span>{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={boundsText[key]}
                        onChange={(e) => handleApplyBound(key, e.target.value)}
                        className="h-7 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={() => updatePlotBounds(DEFAULT_BOUNDS)}
                    className="col-span-2 inline-flex h-7 items-center justify-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] text-xs text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Đặt lại góc nhìn</span>
                  </button>
                </div>

                <p className="text-[11px] text-[var(--text-muted)]">
                  Gõ <code>/</code> tạo phân số, <code>^</code> tạo mũ, <code>sqrt</code> tạo căn, <code>|x|</code> trị tuyệt đối. Hỗ trợ: <code>sin, cos, tan, cot, log, ln, π, e</code> và nhân ngầm (<code>2x</code>).
                </p>
              </>
            )}
          </div>

          {/* Right interactive canvas column */}
          <div className="flex min-w-0 flex-col gap-2">
            {mode === 'network' && (
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] p-1">
                {(
                  [
                    {id: 'select', label: 'Kéo đỉnh', icon: MousePointer2},
                    {id: 'addNode', label: 'Thêm đỉnh', icon: Plus},
                    {id: 'addEdge', label: 'Nối cạnh', icon: GitBranch},
                    {id: 'delete', label: 'Xóa', icon: Trash2},
                  ] as const
                ).map((tool) => {
                  const Icon = tool.icon;
                  const active = netTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        setNetTool(tool.id);
                        setPendingEdgeFromId(null);
                      }}
                      className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>{tool.label}</span>
                    </button>
                  );
                })}
                <div
                  className="ml-auto flex items-center gap-1.5"
                  role="group"
                  aria-label="Mốc đánh số đỉnh"
                >
                  <span className="text-[11px] text-[var(--text-secondary)]">Đánh số:</span>
                  <div className="inline-flex rounded border border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] p-0.5">
                    {([0, 1] as const).map((val) => {
                      const active = activeIndexBase === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleRequestIndexBaseChange(val)}
                          aria-pressed={active}
                          className={`h-5 min-w-[24px] rounded-[3px] px-1.5 font-mono text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[var(--surface-card)] text-[var(--chrome-active-ink)] shadow-sm'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {pendingEdgeFromId && (
                  <span className="px-2 text-[11px] text-amber-700 dark:text-amber-300">
                    Chọn đỉnh đích…
                  </span>
                )}
              </div>
            )}

            {mode === 'network' && pendingIndexSwitch && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-[var(--text-primary)]"
                role="alert"
              >
                <span>
                  {pendingIndexSwitch.canShift
                    ? `Đổi sang đánh số từ ${pendingIndexSwitch.target}: bạn có muốn dịch toàn bộ nhãn số ${pendingIndexSwitch.delta > 0 ? '+1' : '-1'} không? (Giữ nguyên cạnh, vị trí, trọng số.)`
                    : pendingIndexSwitch.reason === 'hasZero'
                      ? 'Đồ thị đang có đỉnh 0 nên không thể dịch nhãn -1. Chỉ đổi mốc cho đỉnh mới?'
                      : `Không thể dịch nhãn ${pendingIndexSwitch.delta > 0 ? '+1' : '-1'} vì bị trùng với nhãn khác. Chỉ đổi mốc?`}
                </span>
                <div className="flex items-center gap-1.5">
                  {pendingIndexSwitch.canShift && (
                    <button
                      type="button"
                      onClick={() => handleConfirmIndexSwitch(true)}
                      className="h-6 rounded bg-[var(--accent)] px-2 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      Dịch {pendingIndexSwitch.delta > 0 ? '+1' : '-1'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleConfirmIndexSwitch(false)}
                    className="h-6 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
                  >
                    Chỉ đổi mốc
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingIndexSwitch(null)}
                    className="h-6 rounded px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}

            {mode === 'network' && indexNotice && !pendingIndexSwitch && (
              <div
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-3 py-1.5 text-[11px] text-[var(--text-primary)]"
                role="status"
              >
                <span>{indexNotice}</span>
                <button
                  type="button"
                  onClick={() => setIndexNotice(null)}
                  className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)]"
                  aria-label="Ẩn thông báo"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div
              ref={canvasWrapRef}
              onPointerDown={
                mode === 'network' ? handleNetworkCanvasPointerDown : handlePlotPointerDown
              }
              onPointerMove={mode === 'function' ? handlePlotPointerMove : undefined}
              onPointerLeave={() => setHoverPoint(null)}
              className={`relative aspect-[540/340] w-full overflow-hidden rounded-lg ${
                mode === 'network'
                  ? netTool === 'addNode'
                    ? 'cursor-crosshair'
                    : netTool === 'delete'
                      ? 'cursor-not-allowed'
                      : 'cursor-default'
                  : 'cursor-grab active:cursor-grabbing'
              }`}
            >
              <GraphSvg
                graph={{mode, title: title.trim(), network, plot}}
                width={CANVAS_W}
                height={CANVAS_H}
                clipIdSuffix="modal-preview"
                interactiveNetwork={
                  mode === 'network'
                    ? {
                        selectedNodeId,
                        selectedEdgeId,
                        pendingEdgeFromId,
                        onNodePointerDown: handleNodePointerDown,
                        onNodeDoubleClick: handleNodeDoubleClick,
                        onEdgeClick: handleEdgeClick,
                        onEdgeDoubleClick: handleEdgeDoubleClick,
                        onLabelPointerDown: handleLabelPointerDown,
                      }
                    : undefined
                }
                hoverPoint={mode === 'function' ? hoverPoint : null}
              />

              {/* Double-click inline quick edit box */}
              {mode === 'network' && inlineEdit && (() => {
                const titleH = title.trim() ? 20 : 0;
                const leftPct = Math.max(12, Math.min(88, inlineEdit.xRatio * 100));
                const topPct = Math.max(
                  10,
                  Math.min(
                    90,
                    ((titleH + inlineEdit.yRatio * (CANVAS_H - titleH)) / CANVAS_H) * 100,
                  ),
                );
                return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitInlineEdit();
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      if (inlineSkipBlurRef.current) {
                        inlineSkipBlurRef.current = false;
                        return;
                      }
                      const nextTarget = e.relatedTarget as Node | null;
                      if (nextTarget && e.currentTarget.contains(nextTarget)) {
                        return;
                      }
                      commitInlineEdit();
                    }}
                    className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--chrome-bg)] p-1 shadow-lg"
                    style={{left: `${leftPct}%`, top: `${topPct}%`}}
                  >
                    {inlineEdit.kind === 'edge' && (
                      <input
                        type="text"
                        value={inlineEdit.labelValue ?? ''}
                        maxLength={32}
                        placeholder="nhãn"
                        aria-label="Nhãn cạnh"
                        onChange={(e) =>
                          setInlineEdit((prev) =>
                            prev ? {...prev, labelValue: e.target.value} : null,
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            inlineSkipBlurRef.current = true;
                            setInlineEdit(null);
                          }
                        }}
                        className="h-6 w-20 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 text-center text-xs text-[var(--text-primary)] outline-none"
                      />
                    )}
                    <input
                      ref={inlineInputRef}
                      type="text"
                      value={inlineEdit.value}
                      maxLength={inlineEdit.kind === 'node' ? 24 : 80}
                      placeholder={
                        inlineEdit.kind === 'node' ? 'Nhãn đỉnh' : 'w1 w2 ...'
                      }
                      aria-label={inlineEdit.kind === 'node' ? 'Nhãn đỉnh' : 'Trọng số cạnh'}
                      onChange={(e) =>
                        setInlineEdit((prev) =>
                          prev ? {...prev, value: e.target.value} : null,
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          inlineSkipBlurRef.current = true;
                          setInlineEdit(null);
                        }
                      }}
                      className="h-6 w-28 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1.5 text-center font-mono text-xs text-[var(--text-primary)] outline-none"
                    />
                    <button type="submit" className="hidden" aria-hidden="true" />
                  </form>
                );
              })()}

              {mode === 'function' && hoverPoint && (
                <div className="pointer-events-none absolute left-2 top-2 rounded-md border border-[var(--chrome-border)] bg-[var(--chrome-bg)]/95 px-2 py-1 text-[10.5px] text-[var(--text-primary)] shadow-sm tabular-nums backdrop-blur-sm">
                  <div>
                    x = <strong>{hoverPoint.x.toFixed(2)}</strong>, y ={' '}
                    <strong>{hoverPoint.y.toFixed(2)}</strong>
                  </div>
                  {hoverPoint.samples.map((s) => (
                    <div key={s.id} className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{backgroundColor: s.color}}
                      />
                      <span className="truncate font-mono max-w-[160px]">
                        {s.expr}: {s.y.toFixed(3)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right inspector column (network mode only) */}
          {mode === 'network' && (
            <div className="flex min-h-0 flex-col gap-2">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Bảng chỉnh sửa
              </span>
              <NetworkInspectorPanel
                network={network}
                weightDefs={weightDefs}
                selectedNode={selectedNode}
                selectedEdge={selectedEdge}
                onUpdateNode={handleUpdateNode}
                onUpdateEdge={handleUpdateEdge}
                onSetNodeWeight={handleSetNodeWeight}
                onSetEdgeWeight={handleSetEdgeWeight}
                onReverseEdge={handleReverseEdge}
                onDeleteNode={deleteNodeById}
                onDeleteEdge={deleteEdgeById}
                onAddWeightDef={handleAddWeightDef}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--chrome-border)] px-5 py-3">
          <div>
            {isEditing && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[#b91c1c] hover:bg-red-500/10 dark:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa đồ thị</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-md border border-[var(--chrome-border)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-8 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              {isEditing ? 'Cập nhật' : 'Chèn đồ thị'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
