import {describe, expect, it} from 'vitest';
import type {GraphNetworkData} from '../src/types/notebook';
import {
  analyzeNumericShift,
  nextNodeLabel,
  parseNetworkFromTextWithMeta,
  serializeNetworkToText,
  shiftNumericNodeLabels,
} from '../src/utils/graphNetwork';

function emptyNetwork(indexBase: 0 | 1 = 1, directed = false): GraphNetworkData {
  return {
    directed,
    indexBase,
    weightDefs: [],
    nodes: [],
    edges: [],
  };
}

describe('graphNetwork', () => {
  it('nextNodeLabel đặt nhãn đúng quy luật số, chữ cái, tiền tố+số, nhãn lẫn lộn và không trùng', () => {
    // Empty graph respects indexBase
    expect(nextNodeLabel([], 1)).toBe('1');
    expect(nextNodeLabel([], 0)).toBe('0');

    // Numbers: smallest unused >= indexBase
    const nums = [
      {id: '1', label: '1', x: 0, y: 0},
      {id: '2', label: '2', x: 0, y: 0},
      {id: '3', label: '4', x: 0, y: 0},
    ];
    expect(nextNodeLabel(nums, 1)).toBe('3');
    expect(nextNodeLabel(nums, 0)).toBe('0');

    // Never generates 0 in mode 1
    expect(nextNodeLabel([{id: '1', label: '2', x: 0, y: 0}], 1)).toBe('1');

    // Letters A..Z -> AA, preserves case
    const allUpper = Array.from({length: 26}, (_, i) => ({
      id: `n-${i}`,
      label: String.fromCharCode(65 + i),
      x: 0,
      y: 0,
    }));
    expect(nextNodeLabel(allUpper, 1)).toBe('AA');
    expect(nextNodeLabel([{id: '1', label: 'a', x: 0, y: 0}, {id: '2', label: 'c', x: 0, y: 0}], 1)).toBe('b');

    // Prefix + number
    expect(
      nextNodeLabel(
        [
          {id: '1', label: 'v1', x: 0, y: 0},
          {id: '2', label: 'v3', x: 0, y: 0},
        ],
        1,
      ),
    ).toBe('v2');

    // Mixed labels follow most recently added node
    expect(
      nextNodeLabel(
        [
          {id: '1', label: 'A', x: 0, y: 0},
          {id: '2', label: 'x1', x: 0, y: 0},
        ],
        1,
      ),
    ).toBe('x2');
  });

  it('bỏ nhận dạng "n m" ở dòng đầu: mọi dòng "u v" đều là cạnh, một token là đỉnh cô lập', () => {
    const res = parseNetworkFromTextWithMeta('4 3\n1 2 5\n9\n10: 7', emptyNetwork(1));
    expect(res.autoSwitchedToZero).toBe(false);
    // "4 3" is parsed as an edge between node 4 and node 3, NOT as header
    expect(res.network.edges).toHaveLength(2);
    const labels = res.network.nodes.map((n) => n.label);
    expect(labels).toEqual(expect.arrayContaining(['4', '3', '1', '2', '9', '10']));
    const node10 = res.network.nodes.find((n) => n.label === '10');
    expect(Object.values(node10?.weights ?? {})).toContain('7');
  });

  it('tự chuyển sang chế độ 0 khi dán danh sách cạnh có đỉnh 0', () => {
    const res = parseNetworkFromTextWithMeta('0 1\n1 2', emptyNetwork(1));
    expect(res.autoSwitchedToZero).toBe(true);
    expect(res.network.indexBase).toBe(0);
    expect(nextNodeLabel(res.network.nodes, 0)).toBe('3');
  });

  it('giữ nguyên id, màu, độ lệch nhãn khi phân tích lại đa cạnh và serialize khứ hồi', () => {
    const prev: GraphNetworkData = {
      directed: true,
      indexBase: 1,
      weightDefs: [{id: 'w-1', name: 'w', visible: true}],
      nodes: [
        {id: 'n-1', label: 'A', x: 0.2, y: 0.3, color: '#dc2626'},
        {id: 'n-2', label: 'B', x: 0.8, y: 0.3},
      ],
      edges: [
        {id: 'e-1', from: 'n-1', to: 'n-2', color: '#15803d', labelOffsetX: 12, weights: {'w-1': '5'}},
        {id: 'e-2', from: 'n-1', to: 'n-2', color: '#d97706', labelOffsetY: -8, weights: {'w-1': '9'}},
      ],
    };

    const text = serializeNetworkToText(prev);
    const reparsed = parseNetworkFromTextWithMeta(text, prev).network;
    expect(reparsed.edges).toHaveLength(2);
    expect(reparsed.edges[0].id).toBe('e-1');
    expect(reparsed.edges[0].color).toBe('#15803d');
    expect(reparsed.edges[0].labelOffsetX).toBe(12);
    expect(reparsed.edges[1].id).toBe('e-2');
    expect(reparsed.edges[1].color).toBe('#d97706');
    expect(reparsed.edges[1].labelOffsetY).toBe(-8);
    expect(reparsed.nodes[0].color).toBe('#dc2626');
    expect(reparsed.nodes[0].x).toBe(0.2);
  });

  it('dịch nhãn số +1 / -1 giữ nguyên cạnh, vị trí và trọng số', () => {
    const net: GraphNetworkData = {
      directed: false,
      indexBase: 0,
      weightDefs: [{id: 'w-1', name: 'w', visible: true}],
      nodes: [
        {id: 'n-1', label: '0', x: 0.1, y: 0.2},
        {id: 'n-2', label: '1', x: 0.5, y: 0.6},
      ],
      edges: [{id: 'e-1', from: 'n-1', to: 'n-2', weight: '4', weights: {'w-1': '4'}}],
    };

    expect(analyzeNumericShift(net.nodes, -1)).toEqual({
      hasNumericNodes: true,
      canShift: false,
      reason: 'hasZero',
    });
    expect(analyzeNumericShift(net.nodes, 1)).toEqual({
      hasNumericNodes: true,
      canShift: true,
    });

    const shifted = shiftNumericNodeLabels(net, 1);
    expect(shifted.nodes.map((n) => n.label)).toEqual(['1', '2']);
    expect(shifted.nodes[0].x).toBe(0.1);
    expect(shifted.edges).toEqual(net.edges);
  });
});
