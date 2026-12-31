import type {
  GraphEdge,
  GraphNetworkData,
  GraphNode,
  GraphWeightDef,
} from '../types/notebook';

export const GRAPH_NODE_COLOR_PRESETS = [
  '#1e3a5f',
  '#1d4ed8',
  '#0f766e',
  '#15803d',
  '#d97706',
  '#dc2626',
  '#9333ea',
  '#475569',
];

export const GRAPH_EDGE_COLOR_PRESETS = [
  '#475569',
  '#1e3a5f',
  '#1d4ed8',
  '#0f766e',
  '#15803d',
  '#d97706',
  '#dc2626',
  '#9333ea',
];

export function createWeightDefId(existing: GraphWeightDef[]): string {
  const used = new Set(existing.map((d) => d.id));
  for (let i = 1; i <= 50; i += 1) {
    const id = `w-${i}`;
    if (!used.has(id)) return id;
  }
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

export function createUniqueGraphNodeId(existing: GraphNode[]): string {
  const used = new Set(existing.map((n) => n.id));
  let idx = existing.length + 1;
  while (used.has(`n-${idx}`)) idx += 1;
  return `n-${idx}`;
}

export function createUniqueGraphEdgeId(existing: GraphEdge[]): string {
  const used = new Set(existing.map((e) => e.id));
  let idx = existing.length + 1;
  while (used.has(`e-${idx}`)) idx += 1;
  return `e-${idx}`;
}

/**
 * Returns the normalized weight definitions list for a network, transparently
 * synthesizing one `"w"` definition when reading legacy graphs that only had `edge.weight`.
 */
export function getNetworkWeightDefs(network: GraphNetworkData): GraphWeightDef[] {
  if (Array.isArray(network.weightDefs)) {
    return network.weightDefs;
  }
  const hasLegacyWeight = network.edges.some((e) => Boolean(e.weight?.trim()));
  if (hasLegacyWeight) {
    return [{id: 'w-1', name: 'w', visible: true}];
  }
  return [];
}

/**
 * Reads a single weight value from a node/edge, respecting legacy `edge.weight`.
 */
export function getItemWeight(
  item: GraphNode | GraphEdge,
  defId: string,
  defs: GraphWeightDef[],
): string {
  if (item.weights && Object.prototype.hasOwnProperty.call(item.weights, defId)) {
    return item.weights[defId] ?? '';
  }
  if ('from' in item && item.weight && defs[0]?.id === defId) {
    return item.weight;
  }
  return '';
}

/**
 * Returns a new weights map with `value` set or removed for `defId`.
 */
export function setItemWeightValue(
  prevWeights: Record<string, string> | undefined,
  defId: string,
  value: string,
): Record<string, string> | undefined {
  const next: Record<string, string> = prevWeights ? {...prevWeights} : {};
  const cleaned = value.trim().slice(0, 32);
  if (cleaned) {
    next[defId] = cleaned;
  } else {
    delete next[defId];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * Formats visible non-empty weights for an edge or node, e.g. `"3 / 10"`.
 */
export function formatVisibleWeights(
  item: GraphNode | GraphEdge,
  defs: GraphWeightDef[],
): string {
  const effectiveDefs = defs.length > 0 ? defs : [];
  if (effectiveDefs.length === 0) {
    if ('from' in item && item.weight?.trim()) return item.weight.trim();
    return '';
  }
  const parts: string[] = [];
  for (const def of effectiveDefs) {
    if (!def.visible) continue;
    const val = getItemWeight(item, def.id, effectiveDefs).trim();
    if (val) parts.push(val);
  }
  return parts.join(' / ');
}

/**
 * Formats a tooltip listing named weights (e.g. "cost: 4, cap: 10").
 */
export function formatWeightTooltip(
  item: GraphNode | GraphEdge,
  defs: GraphWeightDef[],
  edgeLabel?: string,
): string {
  const parts: string[] = [];
  if (edgeLabel?.trim()) {
    parts.push(`Nhãn: ${edgeLabel.trim()}`);
  }
  for (const def of defs) {
    const val = getItemWeight(item, def.id, defs).trim();
    if (val) {
      parts.push(`${def.name || 'w'}: ${val}${def.visible ? '' : ' (ẩn)'}`);
    }
  }
  return parts.join(' · ');
}

/**
 * Formats combined display text for an edge (optional label + visible weights).
 */
export function formatEdgeDisplayLabel(
  edge: GraphEdge,
  defs: GraphWeightDef[],
): string {
  const lbl = edge.label?.trim() ?? '';
  const wText = formatVisibleWeights(edge, defs);
  if (lbl && wText) return `${lbl}: ${wText}`;
  return lbl || wText;
}

/**
 * Syncs legacy `edge.weight` to match the first defined weight value for older readers.
 */
export function syncLegacyEdgeWeight(
  edge: GraphEdge,
  defs: GraphWeightDef[],
): GraphEdge {
  const firstDef = defs[0];
  const firstVal = firstDef ? (edge.weights?.[firstDef.id]?.trim() ?? '') : '';
  if (firstVal) {
    return {...edge, weight: firstVal};
  }
  if (!edge.weight) return edge;
  const copy = {...edge};
  delete copy.weight;
  return copy;
}

function formatWeightValuesSequence(
  item: GraphNode | GraphEdge,
  defs: GraphWeightDef[],
): string[] {
  const raw = defs.map((d) => getItemWeight(item, d.id, defs).trim());
  while (raw.length > 0 && !raw[raw.length - 1]) {
    raw.pop();
  }
  return raw.map((v) => v || '-');
}

/**
 * Serializes a network into the editable Text tab format:
 * - Edges: `u v w1 w2 ...`
 * - Nodes with weights (or isolated nodes): `u: w1 w2 ...`
 */
export function serializeNetworkToText(network: GraphNetworkData): string {
  const defs = getNetworkWeightDefs(network);
  const byId = new Map(network.nodes.map((n) => [n.id, n.label]));
  const usedNodeIds = new Set<string>();
  const lines: string[] = [];

  for (const e of network.edges) {
    usedNodeIds.add(e.from);
    usedNodeIds.add(e.to);
    const u = byId.get(e.from) ?? e.from;
    const v = byId.get(e.to) ?? e.to;
    const vals = formatWeightValuesSequence(e, defs);
    lines.push(vals.length > 0 ? `${u} ${v} ${vals.join(' ')}` : `${u} ${v}`);
  }

  for (const n of network.nodes) {
    const vals = formatWeightValuesSequence(n, defs);
    if (vals.length > 0) {
      lines.push(`${n.label}: ${vals.join(' ')}`);
    } else if (!usedNodeIds.has(n.id)) {
      lines.push(`${n.label}:`);
    }
  }

  return lines.join('\n');
}

function splitTokens(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

function isNonNegativeInt(token: string): boolean {
  return /^(?:0|[1-9]\d*)$/.test(token);
}

function isNodeWeightLine(trimmed: string): {label: string; weights: string[]} | null {
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx <= 0) return null;
  const labelPart = trimmed.slice(0, colonIdx).trim();
  const afterPart = trimmed.slice(colonIdx + 1).trim();
  if (!labelPart || /\s/.test(labelPart)) return null;
  return {label: labelPart, weights: afterPart ? splitTokens(afterPart) : []};
}

export function getNetworkIndexBase(network: GraphNetworkData): 0 | 1 {
  return network.indexBase === 0 ? 0 : 1;
}

export function cloneNetworkData(network: GraphNetworkData): GraphNetworkData {
  return {
    directed: network.directed,
    ...(network.indexBase !== undefined ? {indexBase: network.indexBase} : {}),
    ...(network.weightDefs ? {weightDefs: network.weightDefs.map((d) => ({...d}))} : {}),
    nodes: network.nodes.map((n) => ({
      ...n,
      ...(n.weights ? {weights: {...n.weights}} : {}),
    })),
    edges: network.edges.map((e) => ({
      ...e,
      ...(e.weights ? {weights: {...e.weights}} : {}),
    })),
  };
}

export interface NumericShiftAnalysis {
  hasNumericNodes: boolean;
  canShift: boolean;
  reason?: 'hasZero' | 'collision';
}

export function analyzeNumericShift(
  nodes: GraphNode[],
  delta: 1 | -1,
): NumericShiftAnalysis {
  const numericNodes = nodes.filter((n) => isNonNegativeInt(n.label.trim()));
  if (numericNodes.length === 0) {
    return {hasNumericNodes: false, canShift: false};
  }
  const nonNumericLabels = new Set(
    nodes.filter((n) => !isNonNegativeInt(n.label.trim())).map((n) => n.label),
  );
  for (const node of numericNodes) {
    const val = Number(node.label.trim());
    const nextVal = val + delta;
    if (nextVal < 0) {
      return {hasNumericNodes: true, canShift: false, reason: 'hasZero'};
    }
    if (nonNumericLabels.has(String(nextVal))) {
      return {hasNumericNodes: true, canShift: false, reason: 'collision'};
    }
  }
  return {hasNumericNodes: true, canShift: true};
}

export function shiftNumericNodeLabels(
  network: GraphNetworkData,
  delta: 1 | -1,
): GraphNetworkData {
  return {
    ...network,
    nodes: network.nodes.map((node) => {
      const trimmed = node.label.trim();
      if (!isNonNegativeInt(trimmed)) return node;
      const nextVal = Number(trimmed) + delta;
      if (nextVal < 0) return node;
      return {...node, label: String(nextVal)};
    }),
  };
}

export interface ParseNetworkResult {
  network: GraphNetworkData;
  autoSwitchedToZero: boolean;
}

/**
 * Parses Text tab content back into `GraphNetworkData` while strictly preserving
 * existing node IDs, positions, colors, label offsets, and edge IDs/labels/colors/offsets.
 *
 * Format:
 * - Edge: `u v [w1 w2 ...]`
 * - Node weights / isolated node: `u: [w1 w2 ...]` or single token `u`
 */
export function parseNetworkFromText(
  rawText: string,
  prev: GraphNetworkData,
): GraphNetworkData {
  return parseNetworkFromTextWithMeta(rawText, prev).network;
}

export function parseNetworkFromTextWithMeta(
  rawText: string,
  prev: GraphNetworkData,
): ParseNetworkResult {
  const prevIndexBase = getNetworkIndexBase(prev);
  let effectiveIndexBase: 0 | 1 = prevIndexBase;
  let explicitZeroFound = false;

  const defs = getNetworkWeightDefs(prev).map((d) => ({...d}));
  const ensureDefAt = (index: number): GraphWeightDef => {
    while (defs.length <= index) {
      const id = createWeightDefId(defs);
      const name = defs.length === 0 ? 'w' : `w${defs.length + 1}`;
      defs.push({id, name, visible: true});
    }
    return defs[index];
  };

  const prevNodeByLabel = new Map<string, GraphNode>();
  for (const n of prev.nodes) {
    if (!prevNodeByLabel.has(n.label)) prevNodeByLabel.set(n.label, n);
  }

  const orderedNodes: GraphNode[] = [];
  const nodeByLabel = new Map<string, GraphNode>();
  const newNodeLabels: string[] = [];

  const getOrCreateNode = (rawLabel: string): GraphNode => {
    const label = rawLabel.trim().slice(0, 24);
    const existing = nodeByLabel.get(label);
    if (existing) return existing;

    const prevMatch = prevNodeByLabel.get(label);
    if (prevMatch) {
      const cloned: GraphNode = {
        ...prevMatch,
        ...(prevMatch.weights ? {weights: {...prevMatch.weights}} : {}),
      };
      orderedNodes.push(cloned);
      nodeByLabel.set(label, cloned);
      return cloned;
    }

    const created: GraphNode = {
      id: createUniqueGraphNodeId([...prev.nodes, ...orderedNodes]),
      label,
      x: 0.5,
      y: 0.5,
    };
    orderedNodes.push(created);
    nodeByLabel.set(label, created);
    newNodeLabels.push(label);
    return created;
  };

  const parsedEdges: Array<{from: string; to: string; weightTokens: string[]}> = [];
  const explicitNodeWeights = new Map<string, string[]>();

  const nonEmptyLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = 0; i < nonEmptyLines.length; i += 1) {
    const trimmed = nonEmptyLines[i];

    const nodeLine = isNodeWeightLine(trimmed);
    if (nodeLine) {
      if (nodeLine.label === '0') {
        explicitZeroFound = true;
        effectiveIndexBase = 0;
      }
      const node = getOrCreateNode(nodeLine.label);
      explicitNodeWeights.set(node.id, nodeLine.weights);
      continue;
    }

    const parts = splitTokens(trimmed);
    if (parts.length === 1) {
      if (parts[0] === '0') {
        explicitZeroFound = true;
        effectiveIndexBase = 0;
      }
      getOrCreateNode(parts[0]);
      continue;
    }

    if (parts[0] === '0' || parts[1] === '0') {
      explicitZeroFound = true;
      effectiveIndexBase = 0;
    }
    const u = getOrCreateNode(parts[0]);
    const v = getOrCreateNode(parts[1]);
    const weightTokens = parts.slice(2, 14);
    parsedEdges.push({from: u.id, to: v.id, weightTokens});
  }

  // Place brand-new nodes one by one without ever moving existing nodes.
  // Prioritize new nodes connected to already-placed nodes (ties: higher degree, original order).
  if (newNodeLabels.length > 0) {
    const newLabelSet = new Set(newNodeLabels);
    const adjacency = new Map<string, Set<string>>();
    for (const pe of parsedEdges) {
      if (pe.from === pe.to) continue;
      let sFrom = adjacency.get(pe.from);
      if (!sFrom) {
        sFrom = new Set();
        adjacency.set(pe.from, sFrom);
      }
      sFrom.add(pe.to);
      let sTo = adjacency.get(pe.to);
      if (!sTo) {
        sTo = new Set();
        adjacency.set(pe.to, sTo);
      }
      sTo.add(pe.from);
    }

    const placedNodes: GraphNode[] = orderedNodes.filter((n) => !newLabelSet.has(n.label));
    const placedIds = new Set(placedNodes.map((n) => n.id));
    const pendingNew: GraphNode[] = newNodeLabels
      .map((lbl) => nodeByLabel.get(lbl))
      .filter((n): n is GraphNode => Boolean(n));

    // Reuse existing edges whose endpoints are already placed (including labels & offsets) as obstacles
    const activeEdgesForPlacement: GraphEdge[] = prev.edges.filter(
      (e) => placedIds.has(e.from) && placedIds.has(e.to),
    );

    while (pendingNew.length > 0) {
      let bestIdx = 0;
      let bestPlacedDeg = -1;
      let bestTotalDeg = -1;
      for (let i = 0; i < pendingNew.length; i += 1) {
        const nbrs = adjacency.get(pendingNew[i].id);
        let placedDeg = 0;
        const totalDeg = nbrs ? nbrs.size : 0;
        if (nbrs) {
          for (const nid of nbrs) {
            if (placedIds.has(nid)) placedDeg += 1;
          }
        }
        if (
          placedDeg > bestPlacedDeg ||
          (placedDeg === bestPlacedDeg && totalDeg > bestTotalDeg)
        ) {
          bestIdx = i;
          bestPlacedDeg = placedDeg;
          bestTotalDeg = totalDeg;
        }
      }

      const [nextNode] = pendingNew.splice(bestIdx, 1);
      const nbrs = adjacency.get(nextNode.id);
      const placedNeighborIds: string[] = [];
      if (nbrs) {
        for (const nid of nbrs) {
          if (placedIds.has(nid)) placedNeighborIds.push(nid);
        }
      }

      const pos = findBestNewNodePosition(
        placedNodes,
        activeEdgesForPlacement,
        defs,
        prev.directed,
        placedNeighborIds,
      );
      nextNode.x = pos.x;
      nextNode.y = pos.y;
      placedNodes.push(nextNode);
      placedIds.add(nextNode.id);

      // Add newly active edges incident to this node as obstacles for subsequent placements
      for (const pe of parsedEdges) {
        if (
          (pe.from === nextNode.id && placedIds.has(pe.to)) ||
          (pe.to === nextNode.id && placedIds.has(pe.from))
        ) {
          activeEdgesForPlacement.push({
            id: `tmp-${activeEdgesForPlacement.length}`,
            from: pe.from,
            to: pe.to,
          });
        }
      }
    }
  }

  // Apply explicit node weights (clearing ones no longer listed on `u:` line; preserving others)
  for (const node of orderedNodes) {
    if (!explicitNodeWeights.has(node.id)) continue;
    const tokens = explicitNodeWeights.get(node.id)!;
    const nextWeights: Record<string, string> = {};
    tokens.forEach((tok, idx) => {
      if (tok === '-') return;
      const def = ensureDefAt(idx);
      nextWeights[def.id] = tok.slice(0, 32);
    });
    if (Object.keys(nextWeights).length > 0) {
      node.weights = nextWeights;
    } else {
      delete node.weights;
    }
  }

  // Group previous edges by pair key so multi-edges preserve their IDs, labels, colors, and label offsets
  const pairKey = (from: string, to: string) =>
    prev.directed ? `${from}->${to}` : from < to ? `${from}<->${to}` : `${to}<->${from}`;

  const prevBuckets = new Map<string, GraphEdge[]>();
  for (const e of prev.edges) {
    const k = pairKey(e.from, e.to);
    const list = prevBuckets.get(k);
    if (list) list.push(e);
    else prevBuckets.set(k, [e]);
  }

  const usedEdgeIds = new Set<string>();
  const nextEdges: GraphEdge[] = [];

  for (const pe of parsedEdges.slice(0, 200)) {
    const k = pairKey(pe.from, pe.to);
    const bucket = prevBuckets.get(k);
    const reused = bucket && bucket.length > 0 ? bucket.shift() : undefined;

    let id = reused?.id ?? '';
    if (!id || usedEdgeIds.has(id)) {
      id = createUniqueGraphEdgeId([...prev.edges, ...nextEdges]);
      while (usedEdgeIds.has(id)) {
        id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      }
    }
    usedEdgeIds.add(id);

    const nextWeights: Record<string, string> = {};
    pe.weightTokens.forEach((tok, idx) => {
      if (tok === '-') return;
      const def = ensureDefAt(idx);
      nextWeights[def.id] = tok.slice(0, 32);
    });

    const baseEdge: GraphEdge = {
      id,
      from: pe.from,
      to: pe.to,
      ...(reused?.label ? {label: reused.label} : {}),
      ...(reused?.color ? {color: reused.color} : {}),
      ...(reused?.labelOffsetX !== undefined ? {labelOffsetX: reused.labelOffsetX} : {}),
      ...(reused?.labelOffsetY !== undefined ? {labelOffsetY: reused.labelOffsetY} : {}),
      ...(Object.keys(nextWeights).length > 0 ? {weights: nextWeights} : {}),
    };

    nextEdges.push(syncLegacyEdgeWeight(baseEdge, defs));
  }

  return {
    network: {
      directed: prev.directed,
      indexBase: effectiveIndexBase,
      weightDefs: defs,
      nodes: orderedNodes.slice(0, 80),
      edges: nextEdges,
    },
    autoSwitchedToZero: prevIndexBase !== 0 && explicitZeroFound,
  };
}

export function layoutNodesInCircle(nodes: GraphNode[]): GraphNode[] {
  const n = nodes.length;
  if (n === 0) return nodes;
  if (n === 1) return [{...nodes[0], x: 0.5, y: 0.5}];
  return nodes.map((node, idx) => {
    const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
    return {
      ...node,
      x: Number((0.5 + Math.cos(angle) * 0.35).toFixed(4)),
      y: Number((0.5 + Math.sin(angle) * 0.35).toFixed(4)),
    };
  });
}

/**
 * Lightweight, zero-dependency Fruchterman-Reingold force-directed layout
 * that separates vertices cleanly inside normalized [0..1] canvas coordinates.
 */
export function layoutNodesForce(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] {
  const n = nodes.length;
  if (n === 0) return nodes;
  if (n === 1) return [{...nodes[0], x: 0.5, y: 0.5}];
  if (n === 2) {
    return [
      {...nodes[0], x: 0.28, y: 0.5},
      {...nodes[1], x: 0.72, y: 0.5},
    ];
  }

  const aspect = 540 / 340;
  const W = aspect;
  const H = 1;
  const area = W * H;
  const k = Math.sqrt(area / n) * 0.85;

  const indexMap = new Map<string, number>();
  nodes.forEach((node, i) => indexMap.set(node.id, i));

  // Initialize from current positions (jittering identical overlaps deterministically)
  const px = nodes.map((node, i) => {
    const seed = (i * 0.61803398875) % 1;
    const base = node.x * W;
    return base + (seed - 0.5) * 0.02;
  });
  const py = nodes.map((node, i) => {
    const seed = (i * 0.38196601125) % 1;
    const base = node.y * H;
    return base + (seed - 0.5) * 0.02;
  });

  // Deduplicate undirected edge pairs for spring calculation
  const pairs: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const e of edges) {
    if (e.from === e.to) continue;
    const u = indexMap.get(e.from);
    const v = indexMap.get(e.to);
    if (u === undefined || v === undefined) continue;
    const key = u < v ? `${u}-${v}` : `${v}-${u}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push([u, v]);
  }

  const iterations = Math.min(180, Math.max(90, 40 + n * 6));
  let temp = 0.28;
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);

  for (let iter = 0; iter < iterations; iter += 1) {
    dx.fill(0);
    dy.fill(0);

    // Repulsive forces between every pair
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let vx = px[i] - px[j];
        let vy = py[i] - py[j];
        let dist = Math.hypot(vx, vy);
        if (dist < 1e-4) {
          vx = Math.cos(i + j * 1.7) * 0.01;
          vy = Math.sin(i + j * 1.7) * 0.01;
          dist = Math.hypot(vx, vy);
        }
        const force = (k * k) / dist;
        const fx = (vx / dist) * force;
        const fy = (vy / dist) * force;
        dx[i] += fx;
        dy[i] += fy;
        dx[j] -= fx;
        dy[j] -= fy;
      }
    }

    // Attractive spring forces along edges
    for (let e = 0; e < pairs.length; e += 1) {
      const [u, v] = pairs[e];
      const vx = px[u] - px[v];
      const vy = py[u] - py[v];
      const dist = Math.hypot(vx, vy) || 1e-4;
      const force = (dist * dist) / k;
      const fx = (vx / dist) * force;
      const fy = (vy / dist) * force;
      dx[u] -= fx;
      dy[u] -= fy;
      dx[v] += fx;
      dy[v] += fy;
    }

    // Mild gravity toward center so disconnected components stay framed
    for (let i = 0; i < n; i += 1) {
      dx[i] += (W / 2 - px[i]) * 0.14;
      dy[i] += (H / 2 - py[i]) * 0.14;

      const disp = Math.hypot(dx[i], dy[i]) || 1;
      const step = Math.min(disp, temp);
      px[i] += (dx[i] / disp) * step;
      py[i] += (dy[i] / disp) * step;
    }

    temp *= 0.965;
  }

  // Fit comfortably inside padded canvas box
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (px[i] < minX) minX = px[i];
    if (px[i] > maxX) maxX = px[i];
    if (py[i] < minY) minY = py[i];
    if (py[i] > maxY) maxY = py[i];
  }
  const spanX = Math.max(0.001, maxX - minX);
  const spanY = Math.max(0.001, maxY - minY);
  const padX = 0.12;
  const padY = 0.15;

  return nodes.map((node, i) => ({
    ...node,
    x: Number((padX + ((px[i] - minX) / spanX) * (1 - padX * 2)).toFixed(4)),
    y: Number((padY + ((py[i] - minY) / spanY) * (1 - padY * 2)).toFixed(4)),
  }));
}

type LabelPattern =
  | {kind: 'number'}
  | {kind: 'alpha'; upper: boolean}
  | {kind: 'prefixNum'; prefix: string};

function indexToAlpha(index: number, upper: boolean): string {
  let n = index;
  let result = '';
  const baseCode = upper ? 65 : 97;
  do {
    result = String.fromCharCode(baseCode + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

function classifyNodeLabel(rawLabel: string): LabelPattern | null {
  const s = rawLabel.trim();
  if (!s) return null;
  if (isNonNegativeInt(s)) {
    return {kind: 'number'};
  }
  // 1..2 ASCII letters covers A..Z, AA..ZZ (702 nodes) while avoiding words like "src"/"end"/"start"
  if (/^[A-Z]{1,2}$/.test(s)) {
    return {kind: 'alpha', upper: true};
  }
  if (/^[a-z]{1,2}$/.test(s)) {
    return {kind: 'alpha', upper: false};
  }
  const prefixMatch = /^([^\d\s]+)(0|[1-9]\d*)$/.exec(s);
  if (prefixMatch) {
    return {kind: 'prefixNum', prefix: prefixMatch[1]};
  }
  return null;
}

function patternKey(p: LabelPattern | null): string {
  if (!p) return 'none';
  if (p.kind === 'number') return 'num';
  if (p.kind === 'alpha') return p.upper ? 'alphaU' : 'alphaL';
  return `pref:${p.prefix}`;
}

/**
 * Generates the next unused node label following the active naming convention:
 * - Empty graph: starts at `indexBase` (0 or 1).
 * - Numbers: smallest unused integer >= `indexBase` (mode 1 never generates 0).
 * - Letters: A..Z then AA.. (preserves uppercase/lowercase), smallest unused.
 * - Prefix + number (v1, x2...): preserves prefix, smallest unused number >= `indexBase`.
 * - Mixed labels: follows the most recently added node; unrecognized falls back to numbers.
 */
export function nextNodeLabel(nodes: GraphNode[], indexBase: 0 | 1 = 1): string {
  const existing = new Set(nodes.map((n) => n.label));
  const nextNumber = (start: number) => {
    let n = start;
    while (existing.has(String(n))) n += 1;
    return String(n);
  };
  const nextAlpha = (upper: boolean) => {
    for (let i = 0; i < 1000; i += 1) {
      const candidate = indexToAlpha(i, upper);
      if (!existing.has(candidate)) return candidate;
    }
    return nextNumber(indexBase);
  };
  const nextPrefixNum = (prefix: string, start: number) => {
    let n = start;
    while (existing.has(`${prefix}${n}`)) n += 1;
    return `${prefix}${n}`;
  };

  if (nodes.length === 0) {
    return String(indexBase);
  }

  const patterns = nodes.map((n) => classifyNodeLabel(n.label));
  const firstKey = patternKey(patterns[0]);
  const allSame = patterns.every((p) => patternKey(p) === firstKey);
  const chosen = allSame ? patterns[0] : patterns[patterns.length - 1];

  if (!chosen || chosen.kind === 'number') {
    return nextNumber(indexBase);
  }
  if (chosen.kind === 'alpha') {
    return nextAlpha(chosen.upper);
  }
  return nextPrefixNum(chosen.prefix, indexBase);
}

export function normalizeHexColor(color: string | undefined, fallback: string): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return fallback;
}

export const BASE_CANVAS_W = 540;
export const BASE_CANVAS_H = 340;
export const MIN_NODE_DIST_FACTOR = 2.6; // Strictly >= 2.5x node radius with rounding buffer

export function getGraphNodeRadius(width: number, height: number): number {
  return Math.max(12, Math.min(18, Math.min(width, height) * 0.068));
}

export interface NetworkViewportFit {
  scale: number;
  tx: number;
  ty: number;
}

/**
 * Computes a uniform camera transform inside [0..width] × [0..height] so every
 * node (including padding for circle + label pill) fits inside the frame without
 * mutating any stored node coordinates. Returns identity when all nodes fit.
 */
export function computeNetworkFit(
  nodes: GraphNode[],
  width: number,
  height: number,
  nodeRadius?: number,
): NetworkViewportFit {
  if (nodes.length === 0 || width <= 0 || height <= 0) {
    return {scale: 1, tx: 0, ty: 0};
  }
  const r = nodeRadius ?? getGraphNodeRadius(width, height);
  const padX = r * 1.9;
  const padY = r * 2.1;

  let minX = 0;
  let maxX = width;
  let minY = 0;
  let maxY = height;

  for (const n of nodes) {
    const cx = n.x * width;
    const cy = n.y * height;
    if (cx - padX < minX) minX = cx - padX;
    if (cx + padX > maxX) maxX = cx + padX;
    if (cy - padY < minY) minY = cy - padY;
    if (cy + padY > maxY) maxY = cy + padY;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX <= width + 1e-6 && spanY <= height + 1e-6) {
    return {scale: 1, tx: 0, ty: 0};
  }

  const scale = Math.min(width / spanX, height / spanY);
  const tx = (width - spanX * scale) / 2 - minX * scale;
  const ty = (height - spanY * scale) / 2 - minY * scale;
  return {scale, tx, ty};
}

export function worldToScreenRatio(
  worldX: number,
  worldY: number,
  fit: NetworkViewportFit,
  width: number,
  height: number,
): {xRatio: number; yRatio: number} {
  return {
    xRatio: (worldX * width * fit.scale + fit.tx) / width,
    yRatio: (worldY * height * fit.scale + fit.ty) / height,
  };
}

export function screenRatioToWorld(
  rx: number,
  ry: number,
  fit: NetworkViewportFit,
  width: number,
  height: number,
): {x: number; y: number} {
  const safeScale = Math.max(1e-6, fit.scale);
  return {
    x: (rx * width - fit.tx) / safeScale / width,
    y: (ry * height - fit.ty) / safeScale / height,
  };
}

interface SegmentObstacle {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

interface CircleObstacle {
  x: number;
  y: number;
  r: number;
}

interface RectObstacle {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface PlacementObstacles {
  segments: SegmentObstacle[];
  circles: CircleObstacle[];
  rects: RectObstacle[];
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-8) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function pointToRectDist(px: number, py: number, rect: RectObstacle): number {
  const cx = Math.max(rect.minX, Math.min(rect.maxX, px));
  const cy = Math.max(rect.minY, Math.min(rect.maxY, py));
  return Math.hypot(px - cx, py - cy);
}

function outOfFrameDistance(
  px: number,
  py: number,
  width: number,
  height: number,
  padX: number,
  padY: number,
): number {
  const dx = Math.max(0, padX - px, px - (width - padX));
  const dy = Math.max(0, padY - py, py - (height - padY));
  return Math.hypot(dx, dy);
}

function buildPlacementObstacles(
  nodes: GraphNode[],
  edges: GraphEdge[],
  defs: GraphWeightDef[],
  directed: boolean,
  width: number,
  height: number,
  r: number,
): PlacementObstacles {
  const segments: SegmentObstacle[] = [];
  const circles: CircleObstacle[] = [];
  const rects: RectObstacle[] = [];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const fontSize = Math.max(9.5, Math.min(11, Math.min(width, height) * 0.036));
  const pillH = Math.max(14, fontSize + 5);
  const scaleX = width / BASE_CANVAS_W;
  const scaleY = height / BASE_CANVAS_H;

  const measurePillW = (text: string) => Math.max(18, text.length * (fontSize * 0.62) + 10);

  // Node weight pill rectangles
  for (const n of nodes) {
    const wt = formatVisibleWeights(n, defs);
    if (!wt) continue;
    const pw = measurePillW(wt);
    const lx = n.x * width + (n.labelOffsetX ?? 0) * scaleX;
    const ly = n.y * height + r + pillH / 2 + 3 + (n.labelOffsetY ?? 0) * scaleY;
    rects.push({
      minX: lx - pw / 2,
      maxX: lx + pw / 2,
      minY: ly - pillH / 2,
      maxY: ly + pillH / 2,
    });
  }

  // Group edges to mirror GraphSvg curve offsets & self-loop angles
  const selfLoopGroups = new Map<string, string[]>();
  const pairGroups = new Map<
    string,
    {minId: string; maxId: string; fwd: string[]; bwd: string[]; all: string[]}
  >();
  for (const e of edges) {
    if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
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

  const edgeCurve = new Map<string, number>();
  for (const grp of pairGroups.values()) {
    const hasBoth = directed && grp.fwd.length > 0 && grp.bwd.length > 0;
    if (hasBoth) {
      grp.fwd.forEach((id, i) => edgeCurve.set(id, 1 + i * 0.92));
      grp.bwd.forEach((id, i) => edgeCurve.set(id, -(1 + i * 0.92)));
    } else if (grp.all.length === 1) {
      edgeCurve.set(grp.all[0], 0);
    } else {
      const count = grp.all.length;
      grp.all.forEach((id, i) => edgeCurve.set(id, (i - (count - 1) / 2) * 0.95));
    }
  }

  for (const edge of edges) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const ax = a.x * width;
    const ay = a.y * height;
    const bx = b.x * width;
    const by = b.y * height;
    const labelText = formatEdgeDisplayLabel(edge, defs);
    const offX = (edge.labelOffsetX ?? 0) * scaleX;
    const offY = (edge.labelOffsetY ?? 0) * scaleY;

    if (edge.from === edge.to) {
      const info = loopInfo.get(edge.id) ?? {index: 0, total: 1};
      const ring = Math.floor(info.index / 8);
      const slot = info.index % 8;
      const totalInRing = Math.min(8, info.total - ring * 8);
      const baseStep =
        totalInRing <= 1 ? 0 : Math.min(Math.PI * 0.42, (Math.PI * 2) / totalInRing);
      const angle =
        totalInRing <= 1
          ? -Math.PI / 2 + ring * 0.45
          : -Math.PI / 2 + (slot - (totalInRing - 1) / 2) * baseStep + ring * 0.35;
      const rOut = r * (2.55 + ring * 0.85);
      const lx = ax + Math.cos(angle) * (rOut * 0.78);
      const ly = ay + Math.sin(angle) * (rOut * 0.78);
      circles.push({x: lx, y: ly, r: r * 0.95});
      if (labelText) {
        const pw = measurePillW(labelText);
        rects.push({
          minX: lx + offX - pw / 2,
          maxX: lx + offX + pw / 2,
          minY: ly + offY - pillH / 2,
          maxY: ly + offY + pillH / 2,
        });
      }
      continue;
    }

    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const curveFactor = edgeCurve.get(edge.id) ?? 0;

    if (Math.abs(curveFactor) > 0.001) {
      const isCanon = edge.from < edge.to;
      const cx0 = isCanon ? ax : bx;
      const cy0 = isCanon ? ay : by;
      const cx1 = isCanon ? bx : ax;
      const cy1 = isCanon ? by : ay;
      const clen = Math.hypot(cx1 - cx0, cy1 - cy0) || 1;
      const nx = -(cy1 - cy0) / clen;
      const ny = (cx1 - cx0) / clen;
      const bend = Math.min(72, Math.max(24, clen * 0.24)) * curveFactor;
      const qx = (ax + bx) / 2 + nx * bend;
      const qy = (ay + by) / 2 + ny * bend;

      const steps = 6;
      let prevPx = ax;
      let prevPy = ay;
      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const mt = 1 - t;
        const px = mt * mt * ax + 2 * mt * t * qx + t * t * bx;
        const py = mt * mt * ay + 2 * mt * t * qy + t * t * by;
        segments.push({ax: prevPx, ay: prevPy, bx: px, by: py});
        prevPx = px;
        prevPy = py;
      }

      if (labelText) {
        const mx = 0.25 * ax + 0.5 * qx + 0.25 * bx + offX;
        const my = 0.25 * ay + 0.5 * qy + 0.25 * by + offY;
        const pw = measurePillW(labelText);
        rects.push({
          minX: mx - pw / 2,
          maxX: mx + pw / 2,
          minY: my - pillH / 2,
          maxY: my + pillH / 2,
        });
      }
    } else {
      segments.push({ax, ay, bx, by});
      if (labelText) {
        const mx = (ax + bx) / 2 + offX;
        const my = (ay + by) / 2 + offY;
        const pw = measurePillW(labelText);
        rects.push({
          minX: mx - pw / 2,
          maxX: mx + pw / 2,
          minY: my - pillH / 2,
          maxY: my + pillH / 2,
        });
      }
    }
  }

  return {segments, circles, rects};
}

function scoreObstacleOverlap(
  px: number,
  py: number,
  r: number,
  obstacles: PlacementObstacles,
): number {
  let penalty = 0;

  const segClearance = r * 1.7;
  const segCore = r * 1.15;
  for (let i = 0; i < obstacles.segments.length; i += 1) {
    const s = obstacles.segments[i];
    const d = pointToSegmentDist(px, py, s.ax, s.ay, s.bx, s.by);
    if (d < segClearance) {
      penalty += (segClearance - d) * 3.0;
      if (d < segCore) {
        penalty += (segCore - d) * 6.0;
      }
    }
  }

  for (let i = 0; i < obstacles.circles.length; i += 1) {
    const c = obstacles.circles[i];
    const d = Math.hypot(px - c.x, py - c.y);
    const minC = r + c.r + 4;
    if (d < minC) {
      penalty += (minC - d) * 4.5;
    }
  }

  const rectClearance = r + 6;
  for (let i = 0; i < obstacles.rects.length; i += 1) {
    const rect = obstacles.rects[i];
    const d = pointToRectDist(px, py, rect);
    if (d < rectClearance) {
      penalty += (rectClearance - d) * 5.0;
    }
  }

  return penalty;
}

function isNodeSpotClear(
  px: number,
  py: number,
  nodes: GraphNode[],
  width: number,
  height: number,
  minDist: number,
): boolean {
  const minDistSq = minDist * minDist;
  for (let i = 0; i < nodes.length; i += 1) {
    const dx = px - nodes[i].x * width;
    const dy = py - nodes[i].y * height;
    if (dx * dx + dy * dy < minDistSq) return false;
  }
  return true;
}

/**
 * Click-to-add placement: puts the new node right at the clicked position when
 * clear; otherwise shifts it to the nearest empty spot >= 2.6x radius from all
 * existing nodes while preferring to avoid edges and labels.
 */
export function findNearestFreeNodePosition(
  targetRx: number,
  targetRy: number,
  existingNodes: GraphNode[],
  edges: GraphEdge[],
  defs: GraphWeightDef[],
  directed: boolean,
  innerHeight = BASE_CANVAS_H,
): {x: number; y: number} {
  const width = BASE_CANVAS_W;
  const height = Math.max(36, innerHeight);
  const r = getGraphNodeRadius(width, height);
  const minDist = r * MIN_NODE_DIST_FACTOR;
  const padX = r * 1.9;
  const padY = r * 2.1;

  const tx = targetRx * width;
  const ty = targetRy * height;

  if (
    existingNodes.length === 0 ||
    isNodeSpotClear(tx, ty, existingNodes, width, height, minDist)
  ) {
    return {
      x: Number(targetRx.toFixed(4)),
      y: Number(targetRy.toFixed(4)),
    };
  }

  const obstacles = buildPlacementObstacles(
    existingNodes,
    edges,
    defs,
    directed,
    width,
    height,
    r,
  );

  // Bias initial search angle away from the nearest overlapping node
  let nearestNode = existingNodes[0];
  let nearestDist = Infinity;
  for (const n of existingNodes) {
    const d = Math.hypot(tx - n.x * width, ty - n.y * height);
    if (d < nearestDist) {
      nearestDist = d;
      nearestNode = n;
    }
  }
  const baseAngle =
    nearestDist > 1e-3
      ? Math.atan2(ty - nearestNode.y * height, tx - nearestNode.x * width)
      : -Math.PI / 2;

  let bestX = tx + Math.cos(baseAngle) * minDist;
  let bestY = ty + Math.sin(baseAngle) * minDist;
  let bestScore = Infinity;

  const maxRadius = Math.max(width, height) * 2.0;
  const step = r * 0.35;

  for (let rad = step; rad <= maxRadius; rad += step) {
    // Once we already have a clean hit and the ring itself is clearly worse, stop early
    if (bestScore < rad * 0.85 && rad > minDist * 1.8) break;
    const angles = rad <= minDist * 2.5 ? 28 : 36;
    for (let i = 0; i < angles; i += 1) {
      const a = baseAngle + (i / angles) * Math.PI * 2;
      const cx = tx + Math.cos(a) * rad;
      const cy = ty + Math.sin(a) * rad;
      if (!isNodeSpotClear(cx, cy, existingNodes, width, height, minDist)) continue;

      const obsPen = scoreObstacleOverlap(cx, cy, r, obstacles);
      const outPen = outOfFrameDistance(cx, cy, width, height, padX, padY);
      const score = rad + obsPen * 0.25 + outPen * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestX = cx;
        bestY = cy;
      }
    }
  }

  return {
    x: Number((bestX / width).toFixed(4)),
    y: Number((bestY / height).toFixed(4)),
  };
}

/**
 * Automatic placement for Text and Table tabs:
 * - If connected to existing node(s), places right beside those neighbor(s)
 *   (fanning outward into open space).
 * - Otherwise, places snugly beside the existing graph region.
 * Never moves existing nodes and strictly maintains >= 2.6x radius spacing.
 */
export function findBestNewNodePosition(
  existingNodes: GraphNode[],
  edges: GraphEdge[],
  defs: GraphWeightDef[],
  directed: boolean,
  neighborIds: string[],
  innerHeight = BASE_CANVAS_H,
): {x: number; y: number} {
  if (existingNodes.length === 0) {
    return {x: 0.5, y: 0.5};
  }

  const width = BASE_CANVAS_W;
  const height = Math.max(36, innerHeight);
  const r = getGraphNodeRadius(width, height);
  const minDist = r * MIN_NODE_DIST_FACTOR;
  const padX = r * 1.9;
  const padY = r * 2.1;

  const obstacles = buildPlacementObstacles(
    existingNodes,
    edges,
    defs,
    directed,
    width,
    height,
    r,
  );

  // Current graph bounding box and centroid
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const n of existingNodes) {
    const cx = n.x * width;
    const cy = n.y * height;
    if (cx < bMinX) bMinX = cx;
    if (cx > bMaxX) bMaxX = cx;
    if (cy < bMinY) bMinY = cy;
    if (cy > bMaxY) bMaxY = cy;
    sumX += cx;
    sumY += cy;
  }
  const graphCx = sumX / existingNodes.length;
  const graphCy = sumY / existingNodes.length;

  const neighborSet = new Set(neighborIds);
  const neighbors = existingNodes.filter((n) => neighborSet.has(n.id));

  let bestX = bMaxX + minDist * 1.4;
  let bestY = graphCy;
  let bestScore = Infinity;

  const evalCandidate = (cx: number, cy: number, baseCost: number) => {
    if (!isNodeSpotClear(cx, cy, existingNodes, width, height, minDist)) return;
    const obsPen = scoreObstacleOverlap(cx, cy, r, obstacles);
    const outPen = outOfFrameDistance(cx, cy, width, height, padX, padY);
    const score = baseCost + obsPen * 2.2 + outPen * 1.35;
    if (score < bestScore) {
      bestScore = score;
      bestX = cx;
      bestY = cy;
    }
  };

  if (neighbors.length > 0) {
    let ax = 0;
    let ay = 0;
    for (const nb of neighbors) {
      ax += nb.x * width;
      ay += nb.y * height;
    }
    ax /= neighbors.length;
    ay /= neighbors.length;

    const idealDist = r * 5.6;

    // Preferred outward direction away from neighbor's existing incident edges (or graph center)
    let prefAngle = -Math.PI / 4;
    if (neighbors.length === 1) {
      const nb = neighbors[0];
      const nbx = nb.x * width;
      const nby = nb.y * height;
      let vx = 0;
      let vy = 0;
      const nodeMap = new Map(existingNodes.map((n) => [n.id, n]));
      for (const e of edges) {
        if (e.from === e.to) continue;
        const otherId = e.from === nb.id ? e.to : e.to === nb.id ? e.from : null;
        if (!otherId) continue;
        const other = nodeMap.get(otherId);
        if (!other) continue;
        const dx = other.x * width - nbx;
        const dy = other.y * height - nby;
        const d = Math.hypot(dx, dy);
        if (d > 1e-3) {
          vx += dx / d;
          vy += dy / d;
        }
      }
      if (Math.hypot(vx, vy) > 1e-3) {
        prefAngle = Math.atan2(-vy, -vx);
      } else if (existingNodes.length > 1) {
        const dx = nbx - graphCx;
        const dy = nby - graphCy;
        if (Math.hypot(dx, dy) > 1e-3) {
          prefAngle = Math.atan2(dy, dx);
        }
      }
    }

    const radii =
      neighbors.length === 1
        ? [
            idealDist,
            idealDist * 0.78,
            idealDist * 1.25,
            idealDist * 1.65,
            idealDist * 2.1,
            idealDist * 2.6,
            idealDist * 3.2,
          ]
        : [
            0,
            r * 1.5,
            r * 2.9,
            r * 4.4,
            r * 5.9,
            r * 7.6,
            r * 9.5,
            r * 11.8,
          ];

    for (const rad of radii) {
      if (rad === 0) {
        let avgDist = 0;
        for (const nb of neighbors) {
          avgDist += Math.hypot(ax - nb.x * width, ay - nb.y * height);
        }
        avgDist /= neighbors.length;
        evalCandidate(ax, ay, avgDist * 0.85);
        continue;
      }
      const angles = rad <= r * 6 ? 24 : 32;
      for (let i = 0; i < angles; i += 1) {
        const a = prefAngle + (i / angles) * Math.PI * 2;
        const cx = ax + Math.cos(a) * rad;
        const cy = ay + Math.sin(a) * rad;

        if (neighbors.length === 1) {
          const angleDiff = Math.abs(Math.atan2(Math.sin(a - prefAngle), Math.cos(a - prefAngle)));
          const baseCost = Math.abs(rad - idealDist) * 1.15 + angleDiff * 10;
          evalCandidate(cx, cy, baseCost);
        } else {
          let avgDist = 0;
          let maxDist = 0;
          for (const nb of neighbors) {
            const d = Math.hypot(cx - nb.x * width, cy - nb.y * height);
            avgDist += d;
            if (d > maxDist) maxDist = d;
          }
          avgDist /= neighbors.length;
          evalCandidate(cx, cy, avgDist * 0.8 + maxDist * 0.25);
        }
      }
    }

    // Fallback expanding rings if extremely crowded
    if (!Number.isFinite(bestScore)) {
      for (let rad = r * 13; rad <= Math.max(width, height) * 2.5; rad += r * 2) {
        for (let i = 0; i < 36; i += 1) {
          const a = (i / 36) * Math.PI * 2;
          evalCandidate(ax + Math.cos(a) * rad, ay + Math.sin(a) * rad, rad);
        }
        if (Number.isFinite(bestScore)) break;
      }
    }
  } else {
    // Isolated vertex: hug the current graph bounding box closely
    const targetGap = r * 3.5;
    const distToBbox = (cx: number, cy: number) => {
      const dx = Math.max(0, bMinX - cx, cx - bMaxX);
      const dy = Math.max(0, bMinY - cy, cy - bMaxY);
      return Math.hypot(dx, dy);
    };

    // Sample perimeter bands around the existing bounding box
    const gapSteps = [targetGap, targetGap * 1.55, targetGap * 2.2, targetGap * 3.0, targetGap * 4.0];
    for (const gap of gapSteps) {
      const left = bMinX - gap;
      const right = bMaxX + gap;
      const top = bMinY - gap;
      const bottom = bMaxY + gap;
      const stepsX = Math.max(6, Math.round((right - left) / (r * 2.1)));
      const stepsY = Math.max(5, Math.round((bottom - top) / (r * 2.1)));

      for (let i = 0; i <= stepsX; i += 1) {
        const cx = left + (i / stepsX) * (right - left);
        for (const cy of [top, bottom]) {
          const d = distToBbox(cx, cy);
          // Slight preference for right/bottom side near vertical/horizontal center
          const balanceBias =
            Math.hypot(cx - (bMaxX + targetGap * 0.6), cy - graphCy) * 0.08;
          evalCandidate(cx, cy, Math.abs(d - targetGap) * 1.2 + d * 0.55 + balanceBias);
        }
      }
      for (let i = 1; i < stepsY; i += 1) {
        const cy = top + (i / stepsY) * (bottom - top);
        for (const cx of [right, left]) {
          const d = distToBbox(cx, cy);
          const balanceBias =
            Math.hypot(cx - (bMaxX + targetGap * 0.6), cy - graphCy) * 0.08;
          evalCandidate(cx, cy, Math.abs(d - targetGap) * 1.2 + d * 0.55 + balanceBias);
        }
      }
    }

    // Also inspect clean interior grid cells within the graph bbox (in case a hollow ring exists)
    if (bMaxX - bMinX > minDist * 1.6 && bMaxY - bMinY > minDist * 1.6) {
      const step = r * 1.4;
      for (let cx = bMinX + r; cx <= bMaxX - r; cx += step) {
        for (let cy = bMinY + r; cy <= bMaxY - r; cy += step) {
          evalCandidate(cx, cy, targetGap * 0.35 + Math.hypot(cx - graphCx, cy - graphCy) * 0.12);
        }
      }
    }

    // Guarantee a valid position even for extremely packed large graphs
    if (!Number.isFinite(bestScore)) {
      const maxSpan = Math.max(bMaxX - bMinX, bMaxY - bMinY, width);
      for (let rad = maxSpan * 0.6; rad <= maxSpan * 3.5; rad += r * 2) {
        for (let i = 0; i < 36; i += 1) {
          const a = (i / 36) * Math.PI * 2;
          evalCandidate(graphCx + Math.cos(a) * rad, graphCy + Math.sin(a) * rad, rad);
        }
        if (Number.isFinite(bestScore)) break;
      }
    }
  }

  return {
    x: Number((bestX / width).toFixed(4)),
    y: Number((bestY / height).toFixed(4)),
  };
}

