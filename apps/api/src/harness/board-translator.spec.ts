import type { Board, BoardEdge, BoardNode, ScreenBlock } from '../sessions/board';
import { boardChanges, describeBoard } from './board-translator';

function node(id: string, type: string, text: string, x = 0): BoardNode {
  return { id, type, position: { x, y: 0 }, data: { text } };
}

function edge(id: string, source: string, target: string, label?: string): BoardEdge {
  return label === undefined ? { id, source, target } : { id, source, target, label };
}

const board: Board = {
  nodes: [
    node('n1', 'client', 'Mobile app'),
    node('n2', 'service', 'API'),
    node('n3', 'db', 'Postgres'),
    node('n4', 'service', 'Worker'),
    node('n5', 'cache', '  Redis \n cache '),
  ],
  edges: [edge('e1', 'n1', 'n2', 'calls'), edge('e2', 'n2', 'n3')],
};

describe('describeBoard', () => {
  it('says that an empty board is empty', () => {
    expect(describeBoard({ nodes: [], edges: [] }, { nodes: [], edges: [] })).toBe(
      'The board is empty.\nChanges since your last turn: none.',
    );
  });

  it('lists elements by type, connections with labels and unconnected elements', () => {
    const text = describeBoard(board, board);

    expect(text).toContain(
      [
        'Elements by type:',
        '- client: "Mobile app"',
        '- service: "API", "Worker"',
        '- db: "Postgres"',
        '- cache: "Redis cache"',
        'Connections:',
        '- "Mobile app" -> "API" (calls)',
        '- "API" -> "Postgres"',
        'Unconnected elements: "Worker", "Redis cache"',
        'Changes since your last turn: none.',
      ].join('\n'),
    );
  });

  it('names an element without text by its type', () => {
    const text = describeBoard({ nodes: [node('n1', 'queue', ' ')], edges: [] }, { nodes: [], edges: [] });

    expect(text).toContain('- queue: (queue without text)');
  });

  it('says when there are no connections', () => {
    const text = describeBoard({ nodes: [node('n1', 'db', 'Users')], edges: [] }, { nodes: [], edges: [] });

    expect(text).toContain('Connections: none.');
  });

  it('lists the changes since the last agent turn', () => {
    const text = describeBoard(board, { nodes: [], edges: [] });

    expect(text).toContain('Changes since your last turn:\n- added client "Mobile app"');
  });
});

describe('UI screens (spec 004/R2)', () => {
  function screen(id: string, title: string, blocks: ScreenBlock[]): BoardNode {
    return { id, type: 'screen', position: { x: 0, y: 0 }, data: { title, blocks } };
  }

  const uiBoard: Board = {
    nodes: [
      screen('s1', 'Mapa', [
        { kind: 'map', text: 'Mapa miasta' },
        { kind: 'button', text: ' Zarezerwuj ' },
        { kind: 'legend', text: '' },
      ]),
      screen('s2', ' ', []),
    ],
    edges: [edge('e1', 's1', 's2', 'klik')],
  };

  it('names a screen by its title and lists its blocks in order', () => {
    const text = describeBoard(uiBoard, uiBoard);

    expect(text).toContain('- screen: "Mapa", (screen without text)');
    expect(text).toContain(
      ['Screens and their blocks:', '- "Mapa": map "Mapa miasta", button "Zarezerwuj", legend', '- (screen without text): no blocks'].join('\n'),
    );
    expect(text).toContain('- "Mapa" -> (screen without text) (klik)');
  });

  it('reports a changed title and changed blocks of a screen', () => {
    const previous: Board = { nodes: [screen('s1', 'Start', [{ kind: 'map', text: 'Mapa miasta' }])], edges: [] };
    const current: Board = { nodes: [uiBoard.nodes[0]!], edges: [] };

    expect(boardChanges(current, previous)).toEqual([
      'changed text of screen "Start" to "Mapa"',
      'changed blocks of screen "Mapa" to: map "Mapa miasta", button "Zarezerwuj", legend',
    ]);
  });

  it('reports nothing for a screen that only moved', () => {
    const moved: Board = { ...uiBoard, nodes: uiBoard.nodes.map((item) => ({ ...item, position: { x: 40, y: 40 } })) };

    expect(boardChanges(moved, uiBoard)).toEqual([]);
  });
});

describe('boardChanges', () => {
  it('reports added, removed and renamed elements, and added, removed and relabelled connections', () => {
    const previous: Board = {
      nodes: [node('n1', 'client', 'Mobile app'), node('n2', 'service', 'Api'), node('n9', 'queue', 'Jobs')],
      edges: [edge('e1', 'n1', 'n2'), edge('e9', 'n2', 'n9', 'sends')],
    };
    const current: Board = {
      nodes: [node('n1', 'client', 'Mobile app'), node('n2', 'service', 'API'), node('n3', 'db', 'Postgres')],
      edges: [edge('e1', 'n1', 'n2', 'calls'), edge('e2', 'n2', 'n3')],
    };

    expect(boardChanges(current, previous)).toEqual([
      'added db "Postgres"',
      'removed queue "Jobs"',
      'changed text of service "Api" to "API"',
      'added connection "API" -> "Postgres"',
      'removed connection "Api" -> "Jobs" (sends)',
      'changed label of connection "Mobile app" -> "API" from none to "calls"',
    ]);
  });

  it('reports nothing when elements only moved', () => {
    const moved: Board = { ...board, nodes: board.nodes.map((item, index) => ({ ...item, position: { x: index * 50, y: 90 } })) };

    expect(boardChanges(moved, board)).toEqual([]);
    expect(describeBoard(moved, board)).toContain('Changes since your last turn: none.');
  });
});
