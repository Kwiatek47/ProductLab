import { SYSTEM_DESIGN_PHASE } from '../catalog/definitions';
import { Board, boardProblems, sameContent } from './board';

const palette = SYSTEM_DESIGN_PHASE.palette;

function node(id: string, type = 'service', text = id) {
  return { id, type, position: { x: 0, y: 0 }, data: { text } };
}

describe('boardProblems', () => {
  it('accepts nodes of the phase palette and edges between them', () => {
    const board: Board = {
      nodes: [node('a', 'client'), node('b', 'service'), node('c', 'db'), node('d', 'cache'), node('e', 'queue')],
      edges: [{ id: 'e1', source: 'a', target: 'b', label: 'calls' }, { id: 'e2', source: 'b', target: 'c' }],
    };

    expect(boardProblems(board, palette)).toEqual([]);
  });

  it('rejects a node type of another phase', () => {
    const board: Board = { nodes: [node('a', 'metric')], edges: [] };

    expect(boardProblems(board, palette)).toEqual(['nodes[0].type is not in the palette of the phase']);
  });

  it('rejects an edge to a missing node', () => {
    const board: Board = { nodes: [node('a')], edges: [{ id: 'e1', source: 'a', target: 'missing' }] };

    expect(boardProblems(board, palette)).toEqual(['edges[0].target is not a node of the board']);
  });

  it('rejects an edge from a missing node', () => {
    const board: Board = { nodes: [node('a')], edges: [{ id: 'e1', source: 'missing', target: 'a' }] };

    expect(boardProblems(board, palette)).toEqual(['edges[0].source is not a node of the board']);
  });

  it('rejects repeated node and edge ids', () => {
    const board: Board = {
      nodes: [node('a'), node('a')],
      edges: [
        { id: 'e1', source: 'a', target: 'a' },
        { id: 'e1', source: 'a', target: 'a' },
      ],
    };

    expect(boardProblems(board, palette)).toEqual(['nodes[1].id is repeated', 'edges[1].id is repeated']);
  });
});

describe('sameContent', () => {
  const before: Board = { nodes: [node('a'), node('b')], edges: [{ id: 'e1', source: 'a', target: 'b', label: 'x' }] };

  it('is true when only positions differ', () => {
    const moved: Board = {
      ...before,
      nodes: before.nodes.map((item) => ({ ...item, position: { x: 100, y: 50 } })),
    };

    expect(sameContent(before, moved)).toBe(true);
  });

  it('is false when a text, an element or a label differs', () => {
    expect(sameContent(before, { ...before, nodes: [node('a', 'service', 'API'), node('b')] })).toBe(false);
    expect(sameContent(before, { ...before, nodes: [node('a')] })).toBe(false);
    expect(sameContent(before, { ...before, edges: [{ id: 'e1', source: 'a', target: 'b', label: 'y' }] })).toBe(false);
  });
});
