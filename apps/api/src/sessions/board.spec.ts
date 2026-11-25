import { SYSTEM_DESIGN_PHASE, UI_PHASE } from '../catalog/definitions';
import { Board, BLOCK_KINDS, BoardNode, boardProblems, sameContent, ScreenBlock } from './board';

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

describe('boardProblems with UI screens (spec 004/R2, R5)', () => {
  const uiPalette = UI_PHASE.palette;

  function screen(id: string, data: BoardNode['data']): BoardNode {
    return { id, type: 'screen', position: { x: 0, y: 0 }, data };
  }

  it('accepts a screen with a title and up to 8 blocks of the known kinds', () => {
    const blocks = BLOCK_KINDS.map((kind) => ({ kind, text: kind }));
    const board: Board = {
      nodes: [screen('s1', { title: 'Mapa', blocks: [...blocks, ...blocks.slice(0, 3)] }), screen('s2', { title: 'Lista', blocks: [] })],
      edges: [{ id: 'e1', source: 's1', target: 's2', label: 'kliknięcie' }],
    };

    expect(boardProblems(board, uiPalette)).toEqual([]);
  });

  it('rejects a screen with 9 blocks', () => {
    const blocks = Array.from({ length: 9 }, () => ({ kind: 'text' as const, text: 'x' }));

    expect(boardProblems({ nodes: [screen('s1', { title: 'A', blocks })], edges: [] }, uiPalette)).toEqual([
      'nodes[0].data.blocks must have at most 8 blocks',
    ]);
  });

  it('rejects a screen without a title or blocks, or with a text', () => {
    expect(boardProblems({ nodes: [screen('s1', { text: 'A' })], edges: [] }, uiPalette)).toEqual([
      'nodes[0].data must have title and blocks, and no text, for a screen',
    ]);
  });

  it('rejects a card with a title or blocks instead of a text', () => {
    expect(boardProblems({ nodes: [node('a', 'service', 'A'), { ...node('b'), data: { title: 'B', blocks: [] } }], edges: [] }, palette)).toEqual([
      'nodes[1].data must have text, and no title or blocks',
    ]);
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

  it('is false when a screen title or its blocks differ', () => {
    const screen = (title: string, blocks: ScreenBlock[]): Board => ({
      nodes: [{ id: 's', type: 'screen', position: { x: 0, y: 0 }, data: { title, blocks } }],
      edges: [],
    });
    const base = screen('Start', [{ kind: 'map', text: 'Mapa' }]);

    expect(sameContent(base, screen('Start', [{ kind: 'map', text: 'Mapa' }]))).toBe(true);
    expect(sameContent(base, screen('Główny', [{ kind: 'map', text: 'Mapa' }]))).toBe(false);
    expect(sameContent(base, screen('Start', [{ kind: 'list', text: 'Mapa' }]))).toBe(false);
    expect(sameContent(base, screen('Start', [{ kind: 'map', text: 'Mapa' }, { kind: 'button', text: 'OK' }]))).toBe(false);
  });
});
