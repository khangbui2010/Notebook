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

/**
 * Parses Text tab content back into `GraphNetworkData` while strictly preserving
 * existing node IDs, positions, colors, label offsets, and edge IDs/colors/offsets.
 */
export function parseNetworkFromText(
  rawText: string,
  prev: GraphNetworkData,
): GraphNetworkData {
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
      // Reset node weights only if explicitly defined on a `u:` line below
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

  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Node line: `u: w1 w2 ...` or `u:`
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx > 0) {
      const labelPart = trimmed.slice(0, colonIdx).trim();
      const afterPart = trimmed.slice(colonIdx + 1).trim();
      if (labelPart && !/\s/.test(labelPart)) {
        const node = getOrCreateNode(labelPart);
        const wTokens = afterPart ? splitTokens(afterPart) : [];
        explicitNodeWeights.set(node.id, wTokens);
        continue;
      }
    }

    const parts = splitTokens(trimmed);
    if (parts.length === 1) {
      getOrCreateNode(parts[0]);
      continue;
    }

    const u = getOrCreateNode(parts[0]);
    const v = getOrCreateNode(parts[1]);
    const weightTokens = parts.slice(2, 14);
    parsedEdges.push({from: u.id, to: v.id, weightTokens});
  }

  // Place brand-new nodes neatly on a circle without touching existing nodes' positions
  if (newNodeLabels.length > 0) {
    const total = newNodeLabels.length;
    newNodeLabels.forEach((lbl, idx) => {
      const node = nodeByLabel.get(lbl);
      if (!node) return;
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      const rx = prev.nodes.length === 0 ? 0.34 : 0.38;
      const ry = prev.nodes.length === 0 ? 0.34 : 0.36;
      node.x = Math.max(0.08, Math.min(0.92, Number((0.5 + Math.cos(angle) * rx).toFixed(4))));
      node.y = Math.max(0.1, Math.min(0.9, Number((0.5 + Math.sin(angle) * ry).toFixed(4))));
    });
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

  // Group previous edges by pair key so multi-edges preserve their IDs, colors, and label offsets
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
      ...(reused?.color ? {color: reused.color} : {}),
      ...(reused?.labelOffsetX !== undefined ? {labelOffsetX: reused.labelOffsetX} : {}),
      ...(reused?.labelOffsetY !== undefined ? {labelOffsetY: reused.labelOffsetY} : {}),
      ...(Object.keys(nextWeights).length > 0 ? {weights: nextWeights} : {}),
    };

    nextEdges.push(syncLegacyEdgeWeight(baseEdge, defs));
  }

  return {
    directed: prev.directed,
    weightDefs: defs,
    nodes: orderedNodes.slice(0, 80),
    edges: nextEdges,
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

export function nextNodeLabel(nodes: GraphNode[]): string {
  const existing = new Set(nodes.map((n) => n.label));
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < letters.length; i += 1) {
    if (!existing.has(letters[i])) return letters[i];
  }
  for (let i = 1; i <= 200; i += 1) {
    const candidate = `v${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `n${nodes.length + 1}`;
}

export function normalizeHexColor(color: string | undefined, fallback: string): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return fallback;
}
