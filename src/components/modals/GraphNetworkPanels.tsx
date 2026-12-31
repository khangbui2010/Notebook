import {
  ArrowLeftRight,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import React from 'react';
import type {
  GraphEdge,
  GraphNetworkData,
  GraphNode,
  GraphWeightDef,
} from '../../types/notebook';
import {
  GRAPH_EDGE_COLOR_PRESETS,
  GRAPH_NODE_COLOR_PRESETS,
  getItemWeight,
  normalizeHexColor,
} from '../../utils/graphNetwork';

interface NetworkInspectorPanelProps {
  network: GraphNetworkData;
  weightDefs: GraphWeightDef[];
  selectedNode: GraphNode | null;
  selectedEdge: GraphEdge | null;
  onUpdateNode: (nodeId: string, updater: (node: GraphNode) => GraphNode) => void;
  onUpdateEdge: (edgeId: string, updater: (edge: GraphEdge) => GraphEdge) => void;
  onSetNodeWeight: (nodeId: string, defId: string, value: string) => void;
  onSetEdgeWeight: (edgeId: string, defId: string, value: string) => void;
  onReverseEdge: (edgeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onAddWeightDef: () => void;
}

export const NetworkInspectorPanel: React.FC<NetworkInspectorPanelProps> = ({
  network,
  weightDefs,
  selectedNode,
  selectedEdge,
  onUpdateNode,
  onUpdateEdge,
  onSetNodeWeight,
  onSetEdgeWeight,
  onReverseEdge,
  onDeleteNode,
  onDeleteEdge,
  onAddWeightDef,
}) => {
  const nodeMap = new Map(network.nodes.map((n) => [n.id, n]));

  if (!selectedNode && !selectedEdge) {
    return (
      <div className="flex min-h-[160px] flex-col items-center justify-center rounded-lg border border-dashed border-[var(--chrome-border)] bg-[var(--surface-card)] p-4 text-center">
        <p className="text-xs font-medium text-[var(--text-secondary)]">Chưa chọn đối tượng</p>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
          Bấm vào một đỉnh hoặc cạnh để đổi nhãn, màu sắc và trọng số. Bấm đúp để sửa nhanh ngay trên đồ thị, nhấn Delete để xóa.
        </p>
      </div>
    );
  }

  if (selectedNode) {
    const hasLabelOffset = Boolean(selectedNode.labelOffsetX || selectedNode.labelOffsetY);
    const activeColor = normalizeHexColor(selectedNode.color, GRAPH_NODE_COLOR_PRESETS[0]);

    return (
      <div className="flex flex-col gap-3 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] p-3">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--chrome-border)] pb-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">Thuộc tính đỉnh</span>
          <span
            className="rounded bg-[var(--desk-bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
            title="ID duy nhất của đỉnh"
          >
            {selectedNode.id}
          </span>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Nhãn đỉnh</span>
          <input
            type="text"
            value={selectedNode.label}
            maxLength={24}
            onChange={(e) =>
              onUpdateNode(selectedNode.id, (n) => ({...n, label: e.target.value}))
            }
            className="h-7 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Màu sắc</span>
            {selectedNode.color && (
              <button
                type="button"
                onClick={() =>
                  onUpdateNode(selectedNode.id, (n) => {
                    const copy = {...n};
                    delete copy.color;
                    return copy;
                  })
                }
                className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Mặc định
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {GRAPH_NODE_COLOR_PRESETS.map((hex) => {
              const isActive = selectedNode.color?.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onUpdateNode(selectedNode.id, (n) => ({...n, color: hex}))}
                  className={`h-5 w-5 rounded-full border transition-transform ${
                    isActive
                      ? 'scale-110 border-[var(--text-primary)] ring-2 ring-[var(--accent)]/40'
                      : 'border-black/15 hover:scale-105'
                  }`}
                  style={{backgroundColor: hex}}
                  aria-label={`Chọn màu ${hex}`}
                />
              );
            })}
            <input
              type="color"
              value={activeColor}
              onChange={(e) =>
                onUpdateNode(selectedNode.id, (n) => ({...n, color: e.target.value}))
              }
              className="h-5 w-6 cursor-pointer rounded border border-[var(--chrome-border)] bg-transparent p-0"
              title="Chọn màu tùy ý"
              aria-label="Màu tùy ý cho đỉnh"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Trọng số</span>
            <button
              type="button"
              onClick={onAddWeightDef}
              className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[var(--accent)] hover:underline"
            >
              <Plus className="h-3 w-3" />
              <span>Thêm loại</span>
            </button>
          </div>
          {weightDefs.length === 0 ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Chưa có loại trọng số. Bấm &ldquo;Thêm loại&rdquo; để gán.
            </p>
          ) : (
            <div className="space-y-1.5">
              {weightDefs.map((def) => (
                <label key={def.id} className="flex items-center gap-2">
                  <span
                    className={`w-14 shrink-0 truncate font-mono text-[11px] ${
                      def.visible
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] line-through'
                    }`}
                    title={def.visible ? def.name : `${def.name} (đang ẩn)`}
                  >
                    {def.name || 'w'}
                  </span>
                  <input
                    type="text"
                    value={getItemWeight(selectedNode, def.id, weightDefs)}
                    maxLength={32}
                    placeholder="—"
                    onChange={(e) => onSetNodeWeight(selectedNode.id, def.id, e.target.value)}
                    className="h-7 min-w-0 flex-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        {hasLabelOffset && (
          <button
            type="button"
            onClick={() =>
              onUpdateNode(selectedNode.id, (n) => {
                const copy = {...n};
                delete copy.labelOffsetX;
                delete copy.labelOffsetY;
                return copy;
              })
            }
            className="inline-flex h-7 items-center justify-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] text-[11px] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Đặt lại vị trí nhãn</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onDeleteNode(selectedNode.id)}
          className="inline-flex h-7 items-center justify-center gap-1.5 rounded border border-red-500/30 bg-red-500/5 text-xs font-medium text-[#b91c1c] hover:bg-red-500/15 dark:text-red-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Xóa đỉnh (Delete)</span>
        </button>
      </div>
    );
  }

  // Selected edge
  const edge = selectedEdge!;
  const fromLabel = nodeMap.get(edge.from)?.label ?? edge.from;
  const toLabel = nodeMap.get(edge.to)?.label ?? edge.to;
  const isLoop = edge.from === edge.to;
  const hasLabelOffset = Boolean(edge.labelOffsetX || edge.labelOffsetY);
  const activeColor = normalizeHexColor(edge.color, GRAPH_EDGE_COLOR_PRESETS[0]);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)] p-3">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--chrome-border)] pb-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          {isLoop ? 'Thuộc tính khuyên' : 'Thuộc tính cạnh'}
        </span>
        <span
          className="rounded bg-[var(--desk-bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
          title="ID duy nhất của cạnh"
        >
          {edge.id}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 rounded bg-[var(--desk-bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]">
        <span className="truncate">
          {fromLabel} {network.directed ? '→' : '–'} {toLabel}
        </span>
        {network.directed && !isLoop && (
          <button
            type="button"
            onClick={() => onReverseEdge(edge.id)}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-1.5 py-0.5 text-[10.5px] font-normal text-[var(--text-secondary)] hover:bg-[var(--chrome-hover)] hover:text-[var(--text-primary)]"
            title="Đảo chiều cạnh"
          >
            <ArrowLeftRight className="h-3 w-3" />
            <span>Đảo</span>
          </button>
        )}
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Nhãn cạnh (tùy chọn)
        </span>
        <input
          type="text"
          value={edge.label ?? ''}
          maxLength={32}
          placeholder="Ví dụ: e1, đường A"
          onChange={(e) =>
            onUpdateEdge(edge.id, (ed) => {
              const nextVal = e.target.value;
              if (nextVal) return {...ed, label: nextVal};
              const copy = {...ed};
              delete copy.label;
              return copy;
            })
          }
          className="h-7 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Màu cạnh</span>
          {edge.color && (
            <button
              type="button"
              onClick={() =>
                onUpdateEdge(edge.id, (ed) => {
                  const copy = {...ed};
                  delete copy.color;
                  return copy;
                })
              }
              className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Mặc định
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {GRAPH_EDGE_COLOR_PRESETS.map((hex) => {
            const isActive = edge.color?.toLowerCase() === hex.toLowerCase();
            return (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateEdge(edge.id, (ed) => ({...ed, color: hex}))}
                className={`h-5 w-5 rounded-full border transition-transform ${
                  isActive
                    ? 'scale-110 border-[var(--text-primary)] ring-2 ring-[var(--accent)]/40'
                    : 'border-black/15 hover:scale-105'
                }`}
                style={{backgroundColor: hex}}
                aria-label={`Chọn màu ${hex}`}
              />
            );
          })}
          <input
            type="color"
            value={activeColor}
            onChange={(e) => onUpdateEdge(edge.id, (ed) => ({...ed, color: e.target.value}))}
            className="h-5 w-6 cursor-pointer rounded border border-[var(--chrome-border)] bg-transparent p-0"
            title="Chọn màu tùy ý"
            aria-label="Màu tùy ý cho cạnh"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Trọng số</span>
          <button
            type="button"
            onClick={onAddWeightDef}
            className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[var(--accent)] hover:underline"
          >
            <Plus className="h-3 w-3" />
            <span>Thêm loại</span>
          </button>
        </div>
        {weightDefs.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">
            Chưa có loại trọng số. Bấm &ldquo;Thêm loại&rdquo; để gán.
          </p>
        ) : (
          <div className="space-y-1.5">
            {weightDefs.map((def) => (
              <label key={def.id} className="flex items-center gap-2">
                <span
                  className={`w-14 shrink-0 truncate font-mono text-[11px] ${
                    def.visible
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] line-through'
                  }`}
                  title={def.visible ? def.name : `${def.name} (đang ẩn)`}
                >
                  {def.name || 'w'}
                </span>
                <input
                  type="text"
                  value={getItemWeight(edge, def.id, weightDefs)}
                  maxLength={32}
                  placeholder="—"
                  onChange={(e) => onSetEdgeWeight(edge.id, def.id, e.target.value)}
                  className="h-7 min-w-0 flex-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-2 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      {hasLabelOffset && (
        <button
          type="button"
          onClick={() =>
            onUpdateEdge(edge.id, (ed) => {
              const copy = {...ed};
              delete copy.labelOffsetX;
              delete copy.labelOffsetY;
              return copy;
            })
          }
          className="inline-flex h-7 items-center justify-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] text-[11px] text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Đặt lại vị trí nhãn</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onDeleteEdge(edge.id)}
        className="inline-flex h-7 items-center justify-center gap-1.5 rounded border border-red-500/30 bg-red-500/5 text-xs font-medium text-[#b91c1c] hover:bg-red-500/15 dark:text-red-300"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Xóa cạnh (Delete)</span>
      </button>
    </div>
  );
};

interface NetworkTablePanelProps {
  network: GraphNetworkData;
  weightDefs: GraphWeightDef[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onSelectEdge: (edgeId: string) => void;
  onSetNodeWeight: (nodeId: string, defId: string, value: string) => void;
  onSetEdgeWeight: (edgeId: string, defId: string, value: string) => void;
  onSetEdgeLabel: (edgeId: string, label: string) => void;
  onToggleWeightDef: (defId: string) => void;
  onAddWeightDef: () => void;
  onAddNode?: () => void;
}

export const NetworkTablePanel: React.FC<NetworkTablePanelProps> = ({
  network,
  weightDefs,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onSetNodeWeight,
  onSetEdgeWeight,
  onSetEdgeLabel,
  onToggleWeightDef,
  onAddWeightDef,
  onAddNode,
}) => {
  const nodeMap = new Map(network.nodes.map((n) => [n.id, n]));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          Chỉnh nhanh nhãn & nhiều trọng số
        </span>
        <button
          type="button"
          onClick={onAddWeightDef}
          className="inline-flex h-6 items-center gap-1 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)]"
        >
          <Plus className="h-3 w-3" />
          <span>Cột trọng số</span>
        </button>
      </div>

      {/* Edges table */}
      <div className="overflow-hidden rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)]">
        <div className="border-b border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] px-2 py-1 text-[10.5px] font-semibold text-[var(--text-secondary)]">
          Cạnh ({network.edges.length})
        </div>
        {network.edges.length === 0 ? (
          <p className="px-2.5 py-2 text-[11px] text-[var(--text-muted)]">Chưa có cạnh nào.</p>
        ) : (
          <div className="max-h-44 overflow-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-[var(--chrome-border)] bg-[var(--surface-card)] text-left text-[10px] text-[var(--text-muted)]">
                  <th className="sticky top-0 bg-[var(--surface-card)] px-2 py-1 font-medium">
                    Cạnh
                  </th>
                  <th className="sticky top-0 bg-[var(--surface-card)] px-1 py-1 font-medium">
                    Nhãn
                  </th>
                  {weightDefs.map((def) => (
                    <th
                      key={def.id}
                      className="sticky top-0 bg-[var(--surface-card)] px-1 py-1 font-mono font-medium"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleWeightDef(def.id)}
                        className={`inline-flex items-center gap-0.5 hover:text-[var(--text-primary)] ${
                          def.visible ? '' : 'line-through opacity-60'
                        }`}
                        title={def.visible ? `Ẩn cột ${def.name || 'w'}` : `Hiện cột ${def.name || 'w'}`}
                      >
                        {def.visible ? (
                          <Eye className="h-2.5 w-2.5 shrink-0" />
                        ) : (
                          <EyeOff className="h-2.5 w-2.5 shrink-0" />
                        )}
                        <span>{def.name || 'w'}</span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {network.edges.map((edge) => {
                  const u = nodeMap.get(edge.from)?.label ?? edge.from;
                  const v = nodeMap.get(edge.to)?.label ?? edge.to;
                  const active = selectedEdgeId === edge.id;
                  return (
                    <tr
                      key={edge.id}
                      onClick={() => onSelectEdge(edge.id)}
                      className={`cursor-pointer border-b border-[var(--chrome-border)]/60 last:border-b-0 ${
                        active ? 'bg-[var(--accent)]/10' : 'hover:bg-[var(--chrome-hover)]/60'
                      }`}
                    >
                      <td className="whitespace-nowrap px-2 py-1 font-medium text-[var(--text-primary)]">
                        <span
                          className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                          style={{
                            backgroundColor: edge.color ?? '#475569',
                          }}
                        />
                        <span>
                          {u}
                          {network.directed ? '→' : '–'}
                          {v}
                        </span>
                      </td>
                      <td className="px-1 py-0.5">
                        <input
                          type="text"
                          value={edge.label ?? ''}
                          maxLength={32}
                          placeholder="—"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEdge(edge.id);
                          }}
                          onChange={(e) => onSetEdgeLabel(edge.id, e.target.value)}
                          className="h-6 w-full min-w-[44px] rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        />
                      </td>
                      {weightDefs.map((def) => (
                        <td key={def.id} className="px-1 py-0.5">
                          <input
                            type="text"
                            value={getItemWeight(edge, def.id, weightDefs)}
                            maxLength={32}
                            placeholder="—"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectEdge(edge.id);
                            }}
                            onChange={(e) => onSetEdgeWeight(edge.id, def.id, e.target.value)}
                            className="h-6 w-full min-w-[44px] rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Nodes table */}
      <div className="overflow-hidden rounded-lg border border-[var(--chrome-border)] bg-[var(--surface-card)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--chrome-border)] bg-[var(--desk-bg-subtle)] px-2 py-1 text-[10.5px] font-semibold text-[var(--text-secondary)]">
          <span>Đỉnh ({network.nodes.length})</span>
          {onAddNode && (
            <button
              type="button"
              disabled={network.nodes.length >= 80}
              onClick={onAddNode}
              className="inline-flex h-5 items-center gap-0.5 rounded border border-[var(--chrome-border)] bg-[var(--surface-card)] px-1.5 text-[10px] font-medium text-[var(--text-primary)] hover:bg-[var(--chrome-hover)] disabled:opacity-40"
              title="Thêm đỉnh mới ở chỗ trống sát đồ thị hiện tại"
            >
              <Plus className="h-2.5 w-2.5" />
              <span>Thêm đỉnh</span>
            </button>
          )}
        </div>
        {network.nodes.length === 0 ? (
          <p className="px-2.5 py-2 text-[11px] text-[var(--text-muted)]">Chưa có đỉnh nào.</p>
        ) : (
          <div className="max-h-40 overflow-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-[var(--chrome-border)] bg-[var(--surface-card)] text-left text-[10px] text-[var(--text-muted)]">
                  <th className="sticky top-0 bg-[var(--surface-card)] px-2 py-1 font-medium">
                    Đỉnh
                  </th>
                  {weightDefs.map((def) => (
                    <th
                      key={def.id}
                      className={`sticky top-0 bg-[var(--surface-card)] px-1 py-1 font-mono font-medium ${
                        def.visible ? '' : 'line-through opacity-60'
                      }`}
                    >
                      {def.name || 'w'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {network.nodes.map((node) => {
                  const active = selectedNodeId === node.id;
                  return (
                    <tr
                      key={node.id}
                      onClick={() => onSelectNode(node.id)}
                      className={`cursor-pointer border-b border-[var(--chrome-border)]/60 last:border-b-0 ${
                        active ? 'bg-[var(--accent)]/10' : 'hover:bg-[var(--chrome-hover)]/60'
                      }`}
                    >
                      <td className="whitespace-nowrap px-2 py-1 font-medium text-[var(--text-primary)]">
                        <span
                          className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                          style={{
                            backgroundColor: node.color ?? '#1e3a5f',
                          }}
                        />
                        <span>{node.label}</span>
                      </td>
                      {weightDefs.map((def) => (
                        <td key={def.id} className="px-1 py-0.5">
                          <input
                            type="text"
                            value={getItemWeight(node, def.id, weightDefs)}
                            maxLength={32}
                            placeholder="—"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectNode(node.id);
                            }}
                            onChange={(e) => onSetNodeWeight(node.id, def.id, e.target.value)}
                            className="h-6 w-full min-w-[44px] rounded border border-[var(--chrome-border)] bg-[var(--surface-input)] px-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
