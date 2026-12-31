import React, {useMemo} from 'react';
import type {
  GraphEdge,
  GraphFunctionData,
  GraphNetworkData,
  GraphNode,
  NotebookPageGraph,
} from '../../types/notebook';
import {
  BASE_CANVAS_H,
  BASE_CANVAS_W,
  computeNetworkFit,
  formatEdgeDisplayLabel,
  formatVisibleWeights,
  formatWeightTooltip,
  getGraphNodeRadius,
  getNetworkWeightDefs,
  worldToScreenRatio,
} from '../../utils/graphNetwork';
import {latexToMathExpression} from '../../utils/latexToMath';
import {compileMathExpression} from '../../utils/safeMathParser';

const BASE_W = BASE_CANVAS_W;
const BASE_H = BASE_CANVAS_H;

export interface GraphHoverPoint {
  x: number;
  y: number;
  samples: Array<{id: string; expr: string; color: string; y: number}>;
}

export interface NetworkLabelDragContext {
  kind: 'node' | 'edge';
  id: string;
  event: React.PointerEvent<SVGGElement>;
}

interface GraphSvgProps {
  graph: Pick<NotebookPageGraph, 'mode' | 'title' | 'network' | 'plot'>;
  width: number;
  height: number;
  printMode?: boolean;
  interactiveNetwork?: {
    selectedNodeId: string | null;
    selectedEdgeId: string | null;
    pendingEdgeFromId: string | null;
    onNodePointerDown?: (node: GraphNode, e: React.PointerEvent<SVGGElement>) => void;
    onNodeDoubleClick?: (node: GraphNode, anchor: {xRatio: number; yRatio: number}) => void;
    onEdgeClick?: (edge: GraphEdge, e: React.MouseEvent<SVGGElement>) => void;
    onEdgeDoubleClick?: (edge: GraphEdge, anchor: {xRatio: number; yRatio: number}) => void;
    onLabelPointerDown?: (ctx: NetworkLabelDragContext) => void;
  };
  hoverPoint?: GraphHoverPoint | null;
  clipIdSuffix?: string;
}

function niceStep(range: number, targetTicks: number): number {
  const safeRange = Math.max(1e-6, Math.abs(range));
  const rough = safeRange / Math.max(2, targetTicks);
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / pow;
  if (norm < 1.5) return 1 * pow;
  if (norm < 3.5) return 2 * pow;
  if (norm < 7.5) return 5 * pow;
  return 10 * pow;
}

function formatTick(val: number): string {
  if (Math.abs(val) < 1e-9) return '0';
  const abs = Math.abs(val);
  if (abs >= 1000 || abs < 0.01) return val.toExponential(1);
  return Number(val.toFixed(3)).toString();
}

const GraphNetworkSvg: React.FC<{
  data: GraphNetworkData;
  width: number;
  height: number;
  printMode: boolean;
  interactive?: GraphSvgProps['interactiveNetwork'];
  markerId: string;
}> = ({data, width, height, printMode, interactive, markerId}) => {
  const nodeMap = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes]);
  const weightDefs = useMemo(() => getNetworkWeightDefs(data), [data]);

  const scaleX = width / BASE_W;
  const scaleY = height / BASE_H;

  const colors = printMode
    ? {
        edge: '#334155',
        edgeSel: '#b91c1c',
        nodeFill: '#ffffff',
        nodeStroke: '#1e3a5f',
        nodeSelFill: '#dbeafe',
        nodePendingFill: '#fef3c7',
        nodePendingStroke: '#b45309',
        text: '#0f172a',
        weightBg: '#ffffff',
        weightBorder: '#cbd5e1',
        weightText: '#1e3a5f',
      }
    : {
        edge: 'var(--graph-edge, #475569)',
        edgeSel: '#dc2626',
        nodeFill: 'var(--graph-node-fill, #ffffff)',
        nodeStroke: 'var(--graph-node-stroke, #1e3a5f)',
        nodeSelFill: 'var(--chrome-active, #dbeafe)',
        nodePendingFill: 'rgba(245, 158, 11, 0.25)',
        nodePendingStroke: '#d97706',
        text: 'var(--paper-ink, #1f242b)',
        weightBg: 'var(--graph-bg, #ffffff)',
        weightBorder: 'var(--graph-grid, #cbd5e1)',
        weightText: 'var(--graph-accent, #1e3a5f)',
      };

  const nodeRadius = getGraphNodeRadius(width, height);
  const fit = useMemo(
    () => computeNetworkFit(data.nodes, width, height, nodeRadius),
    [data.nodes, width, height, nodeRadius],
  );
  const fitTransform =
    fit.scale < 0.9999 || Math.abs(fit.tx) > 0.01 || Math.abs(fit.ty) > 0.01
      ? `translate(${fit.tx.toFixed(2)}, ${fit.ty.toFixed(2)}) scale(${fit.scale.toFixed(5)})`
      : undefined;

  // Precompute custom marker color IDs so colored directed edges have matching arrowheads
  const customColorMarkerIds = useMemo(() => {
    const map = new Map<string, string>();
    let idx = 0;
    for (const e of data.edges) {
      if (e.color && /^#[0-9a-fA-F]{6}$/.test(e.color) && !map.has(e.color)) {
        map.set(e.color, `${markerId}-c${idx}`);
        idx += 1;
      }
    }
    return map;
  }, [data.edges, markerId]);

  // Precompute curve offsets for parallel / opposing edges & angles for self-loops
  const edgeGeometryMeta = useMemo(() => {
    const selfLoopGroups = new Map<string, string[]>();
    const pairGroups = new Map<
      string,
      {minId: string; maxId: string; fwd: string[]; bwd: string[]; all: string[]}
    >();

    for (const e of data.edges) {
      if (e.from === e.to) {
        const list = selfLoopGroups.get(e.from);
        if (list) list.push(e.id);
        else selfLoopGroups.set(e.from, [e.id]);
        continue;
      }
      const minId = e.from < e.to ? e.from : e.to;
      const maxId = e.from < e.to ? e.to : e.from;
      const key = `${minId}||${maxId}`;
      let grp = pairGroups.get(key);
      if (!grp) {
        grp = {minId, maxId, fwd: [], bwd: [], all: []};
        pairGroups.set(key, grp);
      }
      grp.all.push(e.id);
      if (e.from === minId) grp.fwd.push(e.id);
      else grp.bwd.push(e.id);
    }

    const loopInfo = new Map<string, {index: number; total: number}>();
    for (const ids of selfLoopGroups.values()) {
      ids.forEach((id, index) => loopInfo.set(id, {index, total: ids.length}));
    }

    // Signed curve offset factor in canonical (minId -> maxId) frame
    const edgeCurve = new Map<string, number>();
    for (const grp of pairGroups.values()) {
      const hasBoth = data.directed && grp.fwd.length > 0 && grp.bwd.length > 0;
      if (hasBoth) {
        grp.fwd.forEach((id, i) => {
          edgeCurve.set(id, 1 + i * 0.92);
        });
        grp.bwd.forEach((id, i) => {
          edgeCurve.set(id, -(1 + i * 0.92));
        });
      } else {
        const n = grp.all.length;
        if (n === 1) {
          edgeCurve.set(grp.all[0], 0);
        } else {
          grp.all.forEach((id, i) => {
            const centered = i - (n - 1) / 2;
            edgeCurve.set(id, centered * 0.95);
          });
        }
      }
    }

    return {loopInfo, edgeCurve};
  }, [data.edges, data.directed]);

  const measurePillWidth = (text: string, fontSize: number) =>
    Math.max(18, text.length * (fontSize * 0.62) + 10);

  return (
    <g>
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={colors.edge} />
        </marker>
        <marker
          id={`${markerId}-sel`}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={colors.edgeSel} />
        </marker>
        {Array.from(customColorMarkerIds.entries()).map(([hex, id]) => (
          <marker
            key={id}
            id={id}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={hex} />
          </marker>
        ))}
      </defs>

      <g transform={fitTransform}>
      {/* Edges */}
      {data.edges.map((edge) => {
        const a = nodeMap.get(edge.from);
        const b = nodeMap.get(edge.to);
        if (!a || !b) return null;

        const isSel = interactive?.selectedEdgeId === edge.id;
        const edgeColor =
          edge.color && /^#[0-9a-fA-F]{6}$/.test(edge.color) ? edge.color : null;
        const stroke = isSel ? colors.edgeSel : (edgeColor ?? colors.edge);
        const markerEnd = data.directed
          ? isSel
            ? `url(#${markerId}-sel)`
            : edgeColor && customColorMarkerIds.has(edgeColor)
              ? `url(#${customColorMarkerIds.get(edgeColor)})`
              : `url(#${markerId})`
          : undefined;
        const labelText = formatEdgeDisplayLabel(edge, weightDefs);
        const labelTooltip = formatWeightTooltip(edge, weightDefs, edge.label);
        const fontSize = Math.max(9.5, Math.min(11, Math.min(width, height) * 0.036));
        const pillH = Math.max(14, fontSize + 5);
        const offX = (edge.labelOffsetX ?? 0) * scaleX;
        const offY = (edge.labelOffsetY ?? 0) * scaleY;

        const ax = a.x * width;
        const ay = a.y * height;
        const bx = b.x * width;
        const by = b.y * height;

        // Self-loop(s) fanned around the vertex so multiple loops never collide
        if (edge.from === edge.to) {
          const info = edgeGeometryMeta.loopInfo.get(edge.id) ?? {index: 0, total: 1};
          const ring = Math.floor(info.index / 8);
          const slot = info.index % 8;
          const totalInRing = Math.min(8, info.total - ring * 8);
          const baseStep =
            totalInRing <= 1 ? 0 : Math.min(Math.PI * 0.42, (Math.PI * 2) / totalInRing);
          const angle =
            totalInRing <= 1
              ? -Math.PI / 2 + ring * 0.45
              : -Math.PI / 2 + (slot - (totalInRing - 1) / 2) * baseStep + ring * 0.35;

          const spread = 0.42;
          const rOut = nodeRadius * (2.55 + ring * 0.85);
          const a1 = angle - spread;
          const a2 = angle + spread;
          const sx = ax + Math.cos(a1) * nodeRadius;
          const sy = ay + Math.sin(a1) * nodeRadius;
          const ex = ax + Math.cos(a2) * (nodeRadius + (data.directed ? 2 : 0));
          const ey = ay + Math.sin(a2) * (nodeRadius + (data.directed ? 2 : 0));
          const c1x = ax + Math.cos(angle - spread * 1.45) * rOut;
          const c1y = ay + Math.sin(angle - spread * 1.45) * rOut;
          const c2x = ax + Math.cos(angle + spread * 1.45) * rOut;
          const c2y = ay + Math.sin(angle + spread * 1.45) * rOut;
          const d = `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}`;
          // Cubic Bezier midpoint at t = 0.5
          const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * ex;
          const midY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ey;
          const wx = midX + offX;
          const wy = midY + offY;

          return (
            <g
              key={edge.id}
              onClick={
                interactive?.onEdgeClick
                  ? (e) => {
                      e.stopPropagation();
                      interactive.onEdgeClick?.(edge, e);
                    }
                  : undefined
              }
              onDoubleClick={
                interactive?.onEdgeDoubleClick
                  ? (e) => {
                      e.stopPropagation();
                      interactive.onEdgeDoubleClick?.(
                        edge,
                        worldToScreenRatio(midX / width, midY / height, fit, width, height),
                      );
                    }
                  : undefined
              }
              style={{cursor: interactive?.onEdgeClick ? 'pointer' : undefined}}
            >
              <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={isSel ? 2.5 : 1.75}
                markerEnd={markerEnd}
              />
              {labelText && (
                <g
                  transform={`translate(${wx}, ${wy})`}
                  onPointerDown={
                    interactive?.onLabelPointerDown
                      ? (e) => {
                          e.stopPropagation();
                          interactive.onLabelPointerDown?.({kind: 'edge', id: edge.id, event: e});
                        }
                      : undefined
                  }
                  style={{cursor: interactive?.onLabelPointerDown ? 'move' : undefined}}
                >
                  {(() => {
                    const pw = measurePillWidth(labelText, fontSize);
                    return (
                      <>
                        {labelTooltip && <title>{labelTooltip}</title>}
                        <rect
                          x={-pw / 2}
                          y={-pillH / 2}
                          width={pw}
                          height={pillH}
                          rx={4}
                          fill={colors.weightBg}
                          stroke={isSel ? colors.edgeSel : colors.weightBorder}
                          strokeWidth={isSel ? 1 : 0.7}
                          opacity={0.96}
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={fontSize}
                          fontWeight={600}
                          fill={isSel ? colors.edgeSel : (edgeColor ?? colors.weightText)}
                          style={{userSelect: 'none'}}
                        >
                          {labelText}
                        </text>
                      </>
                    );
                  })()}
                </g>
              )}
            </g>
          );
        }

        const dx = bx - ax;
        const dy = by - ay;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;

        // Canonical normal defined by minId -> maxId so opposing directed edges always curve to opposite sides
        const isCanonical = edge.from < edge.to;
        const cUx = isCanonical ? ux : -ux;
        const cUy = isCanonical ? uy : -uy;
        const cNx = -cUy;
        const cNy = cUx;

        const curveFactor = edgeGeometryMeta.edgeCurve.get(edge.id) ?? 0;
        const baseCurvePx = Math.min(34, Math.max(22, dist * 0.16));
        const curveOffset = curveFactor * baseCurvePx;

        let d = '';
        let midX = (ax + bx) / 2;
        let midY = (ay + by) / 2;

        if (Math.abs(curveOffset) > 0.5) {
          const ctrlX = (ax + bx) / 2 + cNx * curveOffset * 1.45;
          const ctrlY = (ay + by) / 2 + cNy * curveOffset * 1.45;
          const sDirX = ctrlX - ax;
          const sDirY = ctrlY - ay;
          const sLen = Math.hypot(sDirX, sDirY) || 1;
          const eDirX = bx - ctrlX;
          const eDirY = by - ctrlY;
          const eLen = Math.hypot(eDirX, eDirY) || 1;
          const csx = ax + (sDirX / sLen) * nodeRadius;
          const csy = ay + (sDirY / sLen) * nodeRadius;
          const cex = bx - (eDirX / eLen) * (nodeRadius + (data.directed ? 3 : 0));
          const cey = by - (eDirY / eLen) * (nodeRadius + (data.directed ? 3 : 0));
          d = `M ${csx} ${csy} Q ${ctrlX} ${ctrlY} ${cex} ${cey}`;
          midX = 0.25 * csx + 0.5 * ctrlX + 0.25 * cex;
          midY = 0.25 * csy + 0.5 * ctrlY + 0.25 * cey;
        } else {
          const startX = ax + ux * nodeRadius;
          const startY = ay + uy * nodeRadius;
          const endX = bx - ux * (nodeRadius + (data.directed ? 3 : 0));
          const endY = by - uy * (nodeRadius + (data.directed ? 3 : 0));
          d = `M ${startX} ${startY} L ${endX} ${endY}`;
          // Slightly lift label off straight line
          midX = (ax + bx) / 2 + cNx * 10;
          midY = (ay + by) / 2 + cNy * 10;
        }

        const wx = midX + offX;
        const wy = midY + offY;

        return (
          <g
            key={edge.id}
            onClick={
              interactive?.onEdgeClick
                ? (e) => {
                    e.stopPropagation();
                    interactive.onEdgeClick?.(edge, e);
                  }
                : undefined
            }
            onDoubleClick={
              interactive?.onEdgeDoubleClick
                ? (e) => {
                    e.stopPropagation();
                    interactive.onEdgeDoubleClick?.(
                      edge,
                      worldToScreenRatio(midX / width, midY / height, fit, width, height),
                    );
                  }
                : undefined
            }
            style={{cursor: interactive?.onEdgeClick ? 'pointer' : undefined}}
          >
            <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={isSel ? 2.5 : 1.75}
              markerEnd={markerEnd}
            />
            {labelText && (
              <g
                transform={`translate(${wx}, ${wy})`}
                onPointerDown={
                  interactive?.onLabelPointerDown
                    ? (e) => {
                        e.stopPropagation();
                        interactive.onLabelPointerDown?.({kind: 'edge', id: edge.id, event: e});
                      }
                    : undefined
                }
                style={{cursor: interactive?.onLabelPointerDown ? 'move' : undefined}}
              >
                {(() => {
                  const pw = measurePillWidth(labelText, fontSize);
                  return (
                    <>
                      {labelTooltip && <title>{labelTooltip}</title>}
                      <rect
                        x={-pw / 2}
                        y={-pillH / 2}
                        width={pw}
                        height={pillH}
                        rx={4}
                        fill={colors.weightBg}
                        stroke={isSel ? colors.edgeSel : colors.weightBorder}
                        strokeWidth={isSel ? 1 : 0.7}
                        opacity={0.96}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={fontSize}
                        fontWeight={600}
                        fill={isSel ? colors.edgeSel : (edgeColor ?? colors.weightText)}
                        style={{userSelect: 'none'}}
                      >
                        {labelText}
                      </text>
                    </>
                  );
                })()}
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {data.nodes.map((node) => {
        const cx = node.x * width;
        const cy = node.y * height;
        const isSel = interactive?.selectedNodeId === node.id;
        const isPending = interactive?.pendingEdgeFromId === node.id;
        const nodeColor =
          node.color && /^#[0-9a-fA-F]{6}$/.test(node.color) ? node.color : null;
        const fill = isPending
          ? colors.nodePendingFill
          : isSel
            ? colors.nodeSelFill
            : nodeColor
              ? printMode
                ? `${nodeColor}1a`
                : `${nodeColor}26`
              : colors.nodeFill;
        const stroke = isPending
          ? colors.nodePendingStroke
          : (nodeColor ?? colors.nodeStroke);

        const nodeWeightText = formatVisibleWeights(node, weightDefs);
        const nodeTooltip = formatWeightTooltip(node, weightDefs);
        const fontSize = Math.max(9.5, Math.min(11, Math.min(width, height) * 0.036));
        const pillH = Math.max(14, fontSize + 5);
        const nOffX = (node.labelOffsetX ?? 0) * scaleX;
        const nOffY = (node.labelOffsetY ?? 0) * scaleY;
        const labelX = nOffX;
        const labelY = nodeRadius + pillH / 2 + 3 + nOffY;

        return (
          <g
            key={node.id}
            transform={`translate(${cx}, ${cy})`}
            onPointerDown={
              interactive?.onNodePointerDown
                ? (e) => {
                    e.stopPropagation();
                    interactive.onNodePointerDown?.(node, e);
                  }
                : undefined
            }
            onDoubleClick={
              interactive?.onNodeDoubleClick
                ? (e) => {
                    e.stopPropagation();
                    interactive.onNodeDoubleClick?.(
                      node,
                      worldToScreenRatio(node.x, node.y, fit, width, height),
                    );
                  }
                : undefined
            }
            style={{cursor: interactive?.onNodePointerDown ? 'grab' : undefined}}
          >
            <circle
              r={nodeRadius}
              fill={fill}
              stroke={stroke}
              strokeWidth={isSel || isPending ? 2.6 : 1.9}
            />
            {isSel && (
              <circle
                r={nodeRadius + 4}
                fill="none"
                stroke={stroke}
                strokeWidth={1.2}
                strokeDasharray="3 2"
                opacity={0.75}
                style={{pointerEvents: 'none'}}
              />
            )}
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={Math.max(11, Math.min(14, nodeRadius * 0.82))}
              fontWeight={600}
              fill={colors.text}
              style={{userSelect: 'none', pointerEvents: 'none'}}
            >
              {node.label}
            </text>
            {nodeWeightText && (
              <g
                transform={`translate(${labelX}, ${labelY})`}
                onPointerDown={
                  interactive?.onLabelPointerDown
                    ? (e) => {
                        e.stopPropagation();
                        interactive.onLabelPointerDown?.({kind: 'node', id: node.id, event: e});
                      }
                    : undefined
                }
                style={{cursor: interactive?.onLabelPointerDown ? 'move' : undefined}}
              >
                {(() => {
                  const pw = measurePillWidth(nodeWeightText, fontSize);
                  return (
                    <>
                      {nodeTooltip && <title>{nodeTooltip}</title>}
                      <rect
                        x={-pw / 2}
                        y={-pillH / 2}
                        width={pw}
                        height={pillH}
                        rx={4}
                        fill={colors.weightBg}
                        stroke={isSel ? stroke : colors.weightBorder}
                        strokeWidth={isSel ? 1 : 0.7}
                        opacity={0.96}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={fontSize}
                        fontWeight={600}
                        fill={nodeColor ?? colors.weightText}
                        style={{userSelect: 'none'}}
                      >
                        {nodeWeightText}
                      </text>
                    </>
                  );
                })()}
              </g>
            )}
          </g>
        );
      })}
      </g>
    </g>
  );
};

const GraphPlotSvg: React.FC<{
  data: GraphFunctionData;
  width: number;
  height: number;
  printMode: boolean;
  clipId: string;
  hoverPoint?: GraphHoverPoint | null;
}> = ({data, width, height, printMode, clipId, hoverPoint}) => {
  const {xMin, xMax, yMin, yMax} = data;
  const xRange = Math.max(1e-6, xMax - xMin);
  const yRange = Math.max(1e-6, yMax - yMin);

  const toSx = (x: number) => ((x - xMin) / xRange) * width;
  const toSy = (y: number) => height - ((y - yMin) / yRange) * height;

  const colors = printMode
    ? {
        grid: '#e2e8f0',
        axis: '#334155',
        tick: '#475569',
        hover: '#64748b',
        bg: '#ffffff',
      }
    : {
        grid: 'var(--graph-grid, rgba(100,116,139,0.22))',
        axis: 'var(--graph-axis, #334155)',
        tick: 'var(--text-secondary, #5f6773)',
        hover: 'var(--text-muted, #64748b)',
        bg: 'var(--graph-bg, #ffffff)',
      };

  const xStep = useMemo(() => niceStep(xRange, Math.floor(width / 64)), [xRange, width]);
  const yStep = useMemo(() => niceStep(yRange, Math.floor(height / 48)), [yRange, height]);

  const xTicks = useMemo(() => {
    const start = Math.ceil(xMin / xStep) * xStep;
    const list: number[] = [];
    for (let v = start; v <= xMax + xStep * 1e-6 && list.length < 60; v += xStep) {
      list.push(Number(v.toFixed(10)));
    }
    return list;
  }, [xMin, xMax, xStep]);

  const yTicks = useMemo(() => {
    const start = Math.ceil(yMin / yStep) * yStep;
    const list: number[] = [];
    for (let v = start; v <= yMax + yStep * 1e-6 && list.length < 60; v += yStep) {
      list.push(Number(v.toFixed(10)));
    }
    return list;
  }, [yMin, yMax, yStep]);

  const compiledPaths = useMemo(() => {
    const sampleCount = Math.max(320, Math.min(900, Math.round(width * 1.6)));
    const dx = xRange / sampleCount;
    const hardJumpPx = height * 0.9;
    const probeJumpPx = height * 0.25;
    const minSyBound = -height * 0.9;
    const maxSyBound = height * 1.9;

    const evalSafe = (fn: (x: number) => number, x: number): number => {
      try {
        const v = fn(x);
        return Number.isFinite(v) ? v : Number.NaN;
      } catch {
        return Number.NaN;
      }
    };

    const hasDiscontinuityBetween = (
      fn: (x: number) => number,
      x0: number,
      y0: number,
      sy0: number,
      x1: number,
      y1: number,
      sy1: number,
    ): boolean => {
      const jumpPx = Math.abs(sy1 - sy0);
      if (jumpPx > hardJumpPx) return true;

      // Crossed completely from above top edge to below bottom edge or vice versa
      if ((sy0 < 0 && sy1 > height) || (sy0 > height && sy1 < 0)) {
        return true;
      }

      const oppositeSigns = y0 * y1 < 0;
      const shouldProbe = jumpPx > probeJumpPx || (oppositeSigns && jumpPx > 4);
      if (!shouldProbe) return false;

      const endpointMaxAbs = Math.max(Math.abs(y0), Math.abs(y1), 1e-9);
      const ts = [0.25, 0.5, 0.75];
      let prevSampleY = y0;
      let maxAbsMid = endpointMaxAbs;
      let prevAbsSlope = 0;

      for (const t of ts) {
        const mx = x0 + t * (x1 - x0);
        const my = evalSafe(fn, mx);
        if (!Number.isFinite(my)) return true;

        const absMy = Math.abs(my);
        if (absMy > maxAbsMid) maxAbsMid = absMy;

        // Pole blow-up inside the interval (e.g. 1/x, tan(x), cot(x), 1/(x-a)^2)
        if (absMy > endpointMaxAbs * 1.25 && (oppositeSigns || jumpPx > height * 0.35)) {
          return true;
        }
        if (absMy > endpointMaxAbs * 3.0) {
          return true;
        }

        const absSlope = Math.abs(my - prevSampleY) / Math.max(1e-12, (x1 - x0) * 0.25);
        if (prevAbsSlope > 0 && absSlope > prevAbsSlope * 10 && jumpPx > probeJumpPx) {
          return true;
        }
        prevSampleY = my;
        prevAbsSlope = absSlope;
      }

      // Steep sign reversal where midpoint stays far larger than endpoints
      if (oppositeSigns && maxAbsMid > endpointMaxAbs * 1.5) {
        return true;
      }

      return false;
    };

    return data.functions
      .filter((f) => f.visible && (f.latex?.trim() || f.expr.trim()))
      .map((series) => {
        const source = series.latex?.trim()
          ? latexToMathExpression(series.latex).expr ?? ''
          : series.expr;
        const compiled = source ? compileMathExpression(source) : {evaluate: null, error: null};
        if (!compiled.evaluate) return {id: series.id, color: series.color, d: ''};

        const fn = compiled.evaluate;
        const segments: string[] = [];
        let prevX: number | null = null;
        let prevY: number | null = null;
        let prevSy: number | null = null;
        let open = false;

        for (let i = 0; i <= sampleCount; i += 1) {
          const x = xMin + i * dx;
          const y = evalSafe(fn, x);
          if (!Number.isFinite(y)) {
            open = false;
            prevX = null;
            prevY = null;
            prevSy = null;
            continue;
          }
          const sx = toSx(x);
          const sy = toSy(y);

          if (sy < minSyBound || sy > maxSyBound) {
            open = false;
            prevX = null;
            prevY = null;
            prevSy = null;
            continue;
          }

          if (
            !open ||
            prevX === null ||
            prevY === null ||
            prevSy === null ||
            hasDiscontinuityBetween(fn, prevX, prevY, prevSy, x, y, sy)
          ) {
            segments.push(`M ${sx.toFixed(1)} ${sy.toFixed(1)}`);
            open = true;
          } else {
            segments.push(`L ${sx.toFixed(1)} ${sy.toFixed(1)}`);
          }
          prevX = x;
          prevY = y;
          prevSy = sy;
        }
        return {id: series.id, color: series.color, d: segments.join(' ')};
      });
  }, [data.functions, xMin, xMax, yMin, yMax, width, height]);

  const axisY = Math.max(0, Math.min(height, toSy(0)));
  const axisX = Math.max(0, Math.min(width, toSx(0)));
  const showXAxis = yMin <= 0 && yMax >= 0;
  const showYAxis = xMin <= 0 && xMax >= 0;

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={width} height={height} />
        </clipPath>
      </defs>

      {/* Grid */}
      {xTicks.map((t) => {
        const sx = toSx(t);
        return (
          <line
            key={`gx-${t}`}
            x1={sx}
            y1={0}
            x2={sx}
            y2={height}
            stroke={colors.grid}
            strokeWidth={1}
          />
        );
      })}
      {yTicks.map((t) => {
        const sy = toSy(t);
        return (
          <line
            key={`gy-${t}`}
            x1={0}
            y1={sy}
            x2={width}
            y2={sy}
            stroke={colors.grid}
            strokeWidth={1}
          />
        );
      })}

      {/* Axes */}
      {showXAxis && (
        <line x1={0} y1={axisY} x2={width} y2={axisY} stroke={colors.axis} strokeWidth={1.35} />
      )}
      {showYAxis && (
        <line x1={axisX} y1={0} x2={axisX} y2={height} stroke={colors.axis} strokeWidth={1.35} />
      )}

      {/* Axis arrows */}
      {showXAxis && (
        <path
          d={`M ${width - 7} ${axisY - 3.5} L ${width - 1} ${axisY} L ${width - 7} ${axisY + 3.5}`}
          fill="none"
          stroke={colors.axis}
          strokeWidth={1.35}
        />
      )}
      {showYAxis && (
        <path
          d={`M ${axisX - 3.5} 7 L ${axisX} 1 L ${axisX + 3.5} 7`}
          fill="none"
          stroke={colors.axis}
          strokeWidth={1.35}
        />
      )}

      {/* Tick labels */}
      {xTicks.map((t) => {
        if (Math.abs(t) < 1e-9) return null;
        const sx = toSx(t);
        if (sx < 14 || sx > width - 16) return null;
        const ly = showXAxis ? Math.min(height - 5, axisY + 12) : height - 5;
        return (
          <text
            key={`lx-${t}`}
            x={sx}
            y={ly}
            textAnchor="middle"
            fontSize={9.5}
            fill={colors.tick}
            style={{userSelect: 'none'}}
          >
            {formatTick(t)}
          </text>
        );
      })}
      {yTicks.map((t) => {
        if (Math.abs(t) < 1e-9) return null;
        const sy = toSy(t);
        if (sy < 12 || sy > height - 10) return null;
        const lx = showYAxis ? Math.max(20, axisX - 6) : 24;
        return (
          <text
            key={`ly-${t}`}
            x={lx}
            y={sy + 3}
            textAnchor="end"
            fontSize={9.5}
            fill={colors.tick}
            style={{userSelect: 'none'}}
          >
            {formatTick(t)}
          </text>
        );
      })}

      {/* Curves */}
      <g clipPath={`url(#${clipId})`}>
        {compiledPaths.map((p) =>
          p.d ? (
            <path
              key={p.id}
              d={p.d}
              fill="none"
              stroke={p.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null,
        )}
      </g>

      {/* Hover crosshair & dots */}
      {hoverPoint && (
        <g pointerEvents="none">
          <line
            x1={toSx(hoverPoint.x)}
            y1={0}
            x2={toSx(hoverPoint.x)}
            y2={height}
            stroke={colors.hover}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          {hoverPoint.samples.map((s) => {
            const sy = toSy(s.y);
            if (sy < 0 || sy > height) return null;
            return (
              <circle
                key={s.id}
                cx={toSx(hoverPoint.x)}
                cy={sy}
                r={4}
                fill={s.color}
                stroke={colors.bg}
                strokeWidth={1.5}
              />
            );
          })}
        </g>
      )}
    </g>
  );
};

export const GraphSvg: React.FC<GraphSvgProps> = ({
  graph,
  width,
  height,
  printMode = false,
  interactiveNetwork,
  hoverPoint,
  clipIdSuffix = 'g',
}) => {
  const safeW = Math.max(60, Math.round(width));
  const safeH = Math.max(48, Math.round(height));
  const titleH = graph.title ? 20 : 0;
  const innerH = Math.max(36, safeH - titleH);
  const clipId = `ntb-graph-clip-${clipIdSuffix}`;
  const markerId = `ntb-graph-arrow-${clipIdSuffix}`;

  const bg = printMode ? '#ffffff' : 'var(--graph-bg, rgba(255,255,255,0.92))';
  const border = printMode ? '#cbd5e1' : 'var(--graph-border, #cbd5e1)';
  const titleColor = printMode ? '#0f172a' : 'var(--paper-ink, #1f242b)';

  return (
    <svg
      viewBox={`0 0 ${safeW} ${safeH}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      className="block select-none"
      style={{
        backgroundColor: bg,
        border: `1px solid ${border}`,
        borderRadius: '6px',
        fontFamily: 'var(--ui-font, system-ui, sans-serif)',
      }}
    >
      {graph.title && (
        <text
          x={safeW / 2}
          y={14}
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={600}
          fill={titleColor}
        >
          {graph.title}
        </text>
      )}
      <g transform={`translate(0, ${titleH})`}>
        {graph.mode === 'network' ? (
          <GraphNetworkSvg
            data={graph.network}
            width={safeW}
            height={innerH}
            printMode={printMode}
            interactive={interactiveNetwork}
            markerId={markerId}
          />
        ) : (
          <GraphPlotSvg
            data={graph.plot}
            width={safeW}
            height={innerH}
            printMode={printMode}
            clipId={clipId}
            hoverPoint={hoverPoint}
          />
        )}
      </g>
    </svg>
  );
};
