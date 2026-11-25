import type { Board, BoardEdge, BoardNode } from '../sessions/board';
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
